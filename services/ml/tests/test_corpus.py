import json
import shutil
from collections import Counter
from dataclasses import asdict

import pytest
from fastapi.testclient import TestClient

from dinowiki_ml import corpus
from dinowiki_ml.corpus import ROOT, CorpusError, build_index, build_records, dossier_path, load_sources
from dinowiki_ml.main import create_app


@pytest.fixture
def workspace(tmp_path):
    shutil.copytree(ROOT / "data", tmp_path / "data")
    return tmp_path, tmp_path / "generated" / "tier1.json"


def change(root, slug, edit):
    path = root / dossier_path(slug)
    dossier = json.loads(path.read_bytes())
    edit(dossier)
    path.write_text(json.dumps(dossier))


def test_versioned_records_keep_claim_limits_without_copying_review_metadata():
    sources = load_sources()
    records = build_records(sources)
    counts = Counter(record.record_type for record in records)
    assert counts == {"taxon": 50, "claim": 16, "field": 22}
    record = next(r for r in records if r.locator == "trex-scaled-skin")
    claim = next(c for c in sources.dossiers[record.taxon_slug]["claims"] if c["id"] == record.locator)
    assert claim["competingInterpretation"] in record.search_text
    assert record.href.endswith("#claim-trex-scaled-skin")
    assert {"confidence", "evidenceClass", "reviewedAt", "status"}.isdisjoint(asdict(record))
    assert record.source_hash == sources.hashes[record.source_path]


def test_catalog_populates_dossiers_without_changing_the_benchmark(workspace):
    root, artifact = workspace
    original = load_sources(root)
    catalog = load_sources(root, catalog=True)
    assert catalog.version != original.version
    assert catalog.base_taxa == original.taxa
    assert set(catalog.dossiers) == set(catalog.taxa)
    assert len(catalog.dossiers) == 54
    assert {"brontosaurus-excelsus", "megalosaurus-bucklandii"} <= catalog.dossiers.keys()
    assert len(catalog.taxa.keys() - catalog.archived_slugs) == 50

    target = artifact.with_name("catalog.json")
    build_index(root, target, catalog=True)
    client = TestClient(create_app(root, target, catalog=True, dense_loader=lambda _: None))
    generic = client.post("/search/text", json={"query": "skull crest"}).json()
    assert generic["results"] and not (catalog.archived_slugs & {row["taxon_slug"] for row in generic["results"]})
    explicit = client.post("/search/text", json={"query": "Monolophosaurus",
                                                "filters": {"record_types": ["taxon"]}}).json()
    assert explicit["results"][0]["href"] == "/taxa/monolophosaurus-jiangi"
    reply = client.post("/ask", json={"query": "Velociraptor forearm feathers"}).json()
    assert not reply["insufficient_evidence"]
    assert reply["evidence"][0]["href"].endswith("#claim-velociraptor-forearm-feathers")
    evidence = reply["evidence"][0]
    assert evidence["evidence_class"] == "phylogenetic_inference"
    assert "Pterolestes fenex" in evidence["text"]
    assert {ref["id"] for ref in evidence["references"]} == {"napoli-2026-cryptic-species", "turner-2007-velociraptor"}


def test_asset_metadata_changes_leave_the_frozen_benchmark_reproducible(workspace, monkeypatch):
    root, artifact = workspace
    monkeypatch.setattr(corpus, "ROOT", root)
    receipt = corpus.FROZEN_ROOT.parent / "sources.sha256"
    assert load_sources().version == corpus.digest(receipt.read_bytes())
    live_version = load_sources(catalog=True).version

    change(root, "tyrannosaurus-rex", lambda dossier: dossier["assets"]["illustrativeLife"].update(
        description="Updated fixture description."))
    assert load_sources(catalog=True).version != live_version
    assert build_index(target=artifact)["corpus_version"] == corpus.digest(receipt.read_bytes())
    client = TestClient(create_app(target=artifact, dense_loader=lambda _: None))
    status = client.get("/health").json()
    assert status["index_status"] == "ready" and status["corpus_version"] == corpus.digest(receipt.read_bytes())


def test_same_claim_id_in_two_dossiers_has_distinct_versioned_keys(workspace):
    root, _ = workspace
    for slug in ("triceratops-horridus", "tyrannosaurus-rex"):
        change(root, slug, lambda d: d["claims"][0].update(id="shared"))
    shared = [row for row in build_records(load_sources(root)) if row.locator == "shared"]
    assert len(shared) == len({row.id for row in shared}) == 2
    assert all(r.id == f"claim:{r.taxon_slug}:shared:{r.record_version}" for r in shared)


def test_rebuild_is_repeatable_and_health_fails_closed_on_drift_or_damage(workspace):
    root, artifact = workspace
    client = TestClient(create_app(root, artifact))
    assert client.get("/health").json()["index_status"] == "missing"
    build_index(root, artifact)
    first = artifact.read_bytes()
    build_index(root, artifact)
    assert artifact.read_bytes() == first
    assert client.get("/health").json()["index_status"] == "ready"
    change(root, "tyrannosaurus-rex", lambda d: d["claims"][0].update(confidence="low"))
    assert client.get("/health").json()["index_status"] == "stale"
    build_index(root, artifact)
    altered = json.loads(artifact.read_bytes())
    altered["records"][0]["href"] = "/wrong"
    artifact.write_text(json.dumps(altered))
    assert client.get("/health").json()["index_status"] == "invalid"


def test_unresolved_source_stops_ingestion_and_preserves_previous_artifact(workspace):
    root, artifact = workspace
    build_index(root, artifact)
    before = artifact.read_bytes()
    change(root, "triceratops-horridus", lambda d: d["claims"][0]["referenceIds"].append("absent"))
    with pytest.raises(CorpusError, match="unresolved references"):
        build_index(root, artifact)
    assert artifact.read_bytes() == before
