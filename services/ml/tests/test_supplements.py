import json
import shutil

import pytest
from fastapi.testclient import TestClient

from dinowiki_ml.corpus import ROOT, CorpusError, build_index, digest, load_sources
from dinowiki_ml.main import create_app
from dinowiki_ml.retrieval import BM25, ranked
from dinowiki_ml.supplements import CC0, FROZEN, RAW, catalog


def test_freeze_matches_every_index_only_species_and_qualifies_inherited_traits():
    sources = load_sources()
    frozen = catalog(sources, ROOT)
    assert frozen == json.loads((ROOT / FROZEN).read_bytes())
    expected = {slug for slug, taxon in sources.taxa.items() if taxon["status"] == "index_only"}
    assert {entry["taxon_slug"] for entry in frozen["records"]} == expected
    assert len(expected) == len(frozen["records"]) == 48
    for entry in frozen["records"]:
        provenance = entry["provenance"]
        assert digest(entry["text"].encode()) == provenance["content_hash"]
        assert provenance["license_url"] == CC0
        assert "NO_FAMILY_SPECIFIED" not in entry["text"]
    example = next(r for r in frozen["records"] if r["taxon_slug"] == "coelophysis-bauri")
    assert example["provenance"]["source_id"] == "pbdb:54212"
    assert "on the basis of Coelophysis." in example["text"]


def test_supplement_search_is_separate_from_ask_and_fails_closed_on_drift(tmp_path):
    shutil.copytree(ROOT / "data", tmp_path / "data")
    (tmp_path / RAW).parent.mkdir(parents=True)
    for path in (RAW, FROZEN):
        shutil.copyfile(ROOT / path, tmp_path / path)
    index = tmp_path / "index.json"
    core = build_index(tmp_path, index)
    api = TestClient(create_app(tmp_path, index, dense_loader=lambda _: None))
    query = {"query": "AMNH 2722", "mode": "keyword"}
    health = api.get("/health").json()
    assert health["supplementary_status"] == "ready" and health["supplementary_records"] == 48
    for scope in [{"include_supplementary": True}, {"filters": {"review_layer": "supplementary"}},
                  {"filters": {"reference_id": "pbdb:54212", "record_types": ["description"]}}]:
        reply = api.post("/search/text", json=query | scope).json()
        assert reply["corpus_version"] != core["corpus_version"]
        first = reply["results"][0]
        assert first["taxon_slug"] == "coelophysis-bauri" and first["record_type"] == "description"
        assert first["provenance"]["source_id"] == first["locator"] == "pbdb:54212"
        assert first["review_layer"] == "supplementary" and first["reviewed_at"] is None
    assert all(r["record_type"] != "description" for r in api.post("/search/text", json=query).json()["results"])
    ask = {"query": "What is the type specimen for Coelophysis bauri?"}
    assert api.post("/ask", json=ask | {"include_supplementary": True}).status_code == 422
    answer = api.post("/ask", json=ask).json()
    assert answer["insufficient_evidence"] and answer["corpus_version"] == core["corpus_version"]
    assert all(r["review_layer"] != "supplementary" for r in answer["closest_evidence"])
    path = tmp_path / FROZEN
    frozen = json.loads(path.read_bytes())
    frozen["records"][0]["text"] = "Changed outside the freeze."
    path.write_text(json.dumps(frozen))
    assert api.get("/health").json()["supplementary_status"] == "invalid"
    assert api.post("/search/text", json=query | {"include_supplementary": True}).status_code == 503
    assert api.post("/ask", json=ask).json() == answer
    raw = json.loads((tmp_path / RAW).read_bytes())
    raw["records"][0]["accepted_name"] = "A different species"
    (tmp_path / RAW).write_text(json.dumps(raw))
    with pytest.raises(CorpusError, match="accepted species"):
        catalog(load_sources(tmp_path), tmp_path)


def test_only_one_complete_eligible_catalog_identifier_moves_to_the_top():
    rows = [{"id": key, "record_type": "description", "type_specimen": field, "search_text": "Type specimen"}
            for key, field in [("other", "AMNH 2722, 7224 (neotype)"), ("diplodocus", "CM 84"),
                               ("word", "feather"), ("range", "MB.R.4800.1–37")]]

    class Dense:
        def scores(self, _query):
            return [.99, .3, .2, .1]

    dense = Dense()

    def order(index, query, mode="hybrid", allowed=None):
        return [hit.row["id"] for hit in ranked(index, dense, query, mode, allowed)]

    index = BM25(rows)
    control = BM25([{**row, "type_specimen": None} for row in rows])
    lookup = "Which animal is cataloged as (cm   84)?"
    baseline = order(control, lookup)
    assert baseline[0] == "other"
    assert order(index, lookup) == ["diplodocus", *[key for key in baseline if key != "diplodocus"]]
    assert order(index, "MB.R.4800.1-37.")[0] == "range"
    assert order(BM25(rows[1:] + rows[:1]), "AMNH 2722")[0] == "other"

    for query in ("84", "feather", "CM 840", "CM 84.1", "CM 84/1", "X-CM 84", "7224", "CM 84 or AMNH 2722"):
        assert order(index, query) == order(control, query), query
    for mode in ("semantic", "keyword"):
        assert order(index, lookup, mode) == order(control, lookup, mode)
    assert order(index, lookup, allowed=lambda row: row["id"] != "diplodocus") == ["other", "word", "range"]

    duplicate = {**rows[1], "id": "second-record"}
    ambiguous = BM25([rows[0], rows[1], rows[2], duplicate])
    assert order(ambiguous, lookup)[0] == "other"
