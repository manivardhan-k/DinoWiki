import json
from dataclasses import asdict
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient

from dinowiki_ml.answers import Gate, question_scope, topic_support
from dinowiki_ml.corpus import CATALOG_INDEX, INDEX, build_records, load_sources
from dinowiki_ml.embeddings import load_dense
from dinowiki_ml.main import create_app
from dinowiki_ml.reader_answers import reader_answer
from dinowiki_ml.retrieval import BM25, Hit


def test_scope_removes_complete_names_and_preserves_other_query_words():
    sources = load_sources()
    for alias in ("T. rex", "T-Rex", "Tyrannosaurus rex", "Tyranosaurus rex"):
        scope = question_scope(f"What color was {alias}?", sources)
        assert scope.subjects == {"tyrannosaurus-rex"} and scope.focus == "color"
    scope = question_scope("Did Hatcher and T. rex have horns?", sources)
    assert scope.subjects == {"triceratops-horridus", "tyrannosaurus-rex"}


def test_family_examples_stay_within_registered_family_and_universal_claims_abstain():
    sources = load_sources()
    scope = question_scope("An adult tyrannosaur's outer covering?", sources)
    assert scope.subjects == {"tyrannosaurus-rex"} and not scope.needs_subject
    assert "tyrannosaur" not in scope.focus
    assert question_scope("Did all tyrannosaurs have scales?", sources).needs_subject
    assert question_scope("How long did it live?", sources).needs_subject
    assert question_scope("How long was this specimen?", sources).needs_subject


def test_near_tie_with_only_partial_lexical_overlap_fails_the_gate():
    hit = Hit({"search_text": "Species\nMuscle attachment", "locator": "neck", "taxon_slug": "species"}, 1, .55)
    assert not topic_support(hit, {"arm", "muscle", "strength"}, .35, .54, Gate())
    assert topic_support(hit, {"arm", "muscle", "strength"}, .35, .48, Gate())


@pytest.mark.parametrize("model", ["minilm", "bge"])
def test_real_ask_abstains_on_missing_subject_and_cannot_cite_an_unrelated_family(model):
    if not INDEX.is_file() or not load_dense(json.loads(INDEX.read_bytes()), model):
        pytest.skip("Requires provisioned Tier 1 corpus and encoder.")
    client = TestClient(create_app(dense_loader=lambda manifest: load_dense(manifest, model)))
    reply = client.post("/ask", json={"query": "How long did it live?"}).json()
    assert reply["insufficient_evidence"] and reply["closest_evidence"] and not reply["segments"]
    related = client.post("/ask", json={"query": "Is there physical evidence of an adult tyrannosaur's outer covering?"}).json()
    assert all(r["taxon_slug"] == "tyrannosaurus-rex" for r in related["evidence"] + related["closest_evidence"])
    index_only = client.post("/ask", json={"query": "What is known about Velociraptor skin?"}).json()
    assert index_only["insufficient_evidence"] and index_only["closest_evidence"]
    assert all(r["taxon_slug"] == "velociraptor-mongoliensis" for r in index_only["closest_evidence"])


def test_expanded_catalog_can_cite_one_family_example_without_answering_for_all():
    if not CATALOG_INDEX.is_file() or not load_dense(json.loads(CATALOG_INDEX.read_bytes())):
        pytest.skip("Requires the current atlas corpus and MiniLM encoder.")
    sources = load_sources(catalog=True)
    assert question_scope("Were tyrannosaur scales preserved everywhere?", sources).subjects == {
        "albertosaurus-sarcophagus", "tyrannosaurus-rex",
    }
    client = TestClient(create_app(target=CATALOG_INDEX, catalog=True))
    example = client.post("/ask", json={"query": "Were tyrannosaur scales preserved everywhere?"}).json()
    assert not example["insufficient_evidence"]
    assert example["evidence"][0]["locator"] == "trex-scaled-skin"
    universal = client.post("/ask", json={"query": "Did all tyrannosaurs have scales?"}).json()
    assert universal["insufficient_evidence"]


def test_reader_resolves_only_a_selected_and_topic_matched_quote():
    sources = load_sources(catalog=True)
    sparse = BM25([asdict(record) for record in build_records(sources)])
    ranked_fields = {"/measurements/0", "/measurements/1", "/diet"}
    dense = Mock()
    dense.scores.return_value = [
        .6 if row["taxon_slug"] == "tyrannosaurus-rex" and row["locator"] in ranked_fields else .1
        for row in sparse.records
    ]
    selector = Mock(return_value=1)
    result = reader_answer(sparse, dense, "How big was T. rex?", sources, selector=selector)
    _, candidates = selector.call_args.args
    assert {row["title"] for row in candidates} >= {"Adult length", "Adult mass"}
    assert all(row["title"] != "Diet" and row["taxon_slug"] == "tyrannosaurus-rex" for row in candidates)
    assert result["segments"] == [{"text": candidates[0]["text"], "quote": candidates[0]["text"],
                                    "evidence_id": candidates[0]["id"]}]

    selector.return_value = len(candidates) + 1
    invalid = reader_answer(sparse, dense, "How big was T. rex?", sources, selector=selector)
    assert invalid["insufficient_evidence"] and not invalid["segments"]

    selector.reset_mock()
    for query in ("How much did Triceratops weigh?", "Did T. rex have a smartphone?", "How long did T. rex live?"):
        result = reader_answer(sparse, dense, query, sources, selector=selector)
        assert result["insufficient_evidence"] and not result["segments"]
    selector.assert_not_called()
