import json
from dataclasses import asdict

import pytest

from dinowiki_ml.corpus import CATALOG_INDEX, build_records, load_sources
from dinowiki_ml.embeddings import load_dense
from dinowiki_ml.reader_anatomy import count_in_claim, supports_feature
from dinowiki_ml.reader_answers import paraphrase_answer, preserves_specific_details, reader_answer
from dinowiki_ml.retrieval import BM25


@pytest.fixture(scope="module")
def reader():
    sources = load_sources(catalog=True)
    sparse = BM25([asdict(record) for record in build_records(sources)])

    def no_model(*_):
        pytest.fail("Direct fossil lookups should not require the local language model.")

    return lambda query: reader_answer(sparse, None, query, sources, selector=no_model)


@pytest.mark.parametrize(("query", "claims"), [
    ("What is the name of the dinosaur with a thick skull?", {"pachycephalosaurus-dome"}),
    ("Dinosaurs with a duck bill", {"shantungosaurus-skull"}),
    ("Which dinosaurs had large plates along their backs?", {"stegosaurus-plates"}),
    ("Does any dinosaur have skin preserved from its back?", {"borealopelta-dorsal-skin"}),
    ("dinosaurs with three horns and a large frill", {"triceratops-horn-and-frill-shape"}),
    ("Which dinosaurs had horns and a frill?", {"triceratops-horn-and-frill-shape", "torosaurus-horns", "styracosaurus-frill"}),
    ("Which dinosaurs had tail spikes and back plates?", {"stegosaurus-tail", "stegosaurus-plates"}),
    ("Which dinosaurs had a tail club?", {"ankylosaurus-tail-club"}),
    ("What evidence supports the skin reconstruction of T. rex?", {"trex-scaled-skin"}),
])
def test_reader_returns_direct_claims_and_preserves_their_limits(reader, query, claims):
    answer = reader(query)
    assert not answer["insufficient_evidence"]
    assert {item["locator"] for item in answer["evidence"]} == claims
    for item in answer["evidence"]:
        assert item["evidence_class"] == "direct"
        assert item["href"].endswith(f"#claim-{item['locator']}")
        assert item["references"]
        assert [part["text"] for part in answer["segments"] if part["evidence_id"] == item["id"]] == [
            text for text in (item["text"], item["competing_interpretation"]) if text
        ]


@pytest.mark.parametrize("query", [
    "Which dinosaurs had duck bills on their tails?",
    "Which dinosaurs had thick jaw bones with a tail club?",
    "Dinosaurs with the biggest spikes",
    "Which was the biggest carnivore?",
    "Do any dinosaurs have a skull preserved with blue skin?",
    "Which dinosaurs had four horns and a large frill?",
    "Which dinosaurs had a large frill without horns?",
    "Which dinosaurs had horns and a frill but lived in Africa?",
    "Which dinosaurs had a tail club and back plates?",
    "What is known about Velociraptor skin?",
])
def test_reader_abstains_when_any_requested_trait_is_unverified(reader, query):
    answer = reader(query)
    assert answer["insufficient_evidence"]
    assert not answer["segments"] and not answer["evidence"]


def test_claim_matching_does_not_need_a_known_trait_or_species():
    claim = {"title": "Jaw details", "text": "The lower jaw preserves leaf-shaped teeth."}
    assert supports_feature(("leaf", "shaped", "tooth"), claim)
    assert not supports_feature(("large", "leaf", "shaped", "tooth"), claim)
    absent = {"title": "Brow horns", "text": "No brow horns were preserved."}
    assert not supports_feature(("brow", "horn"), absent)


def test_number_modifies_the_requested_part():
    claim = {"title": "Finger counts", "text": "The skeleton preserves three vertebrae and two fingers."}
    assert supports_feature(("2", "finger"), claim)
    assert not supports_feature(("3", "finger"), claim)
    horns = {"title": "Skull ornament", "text": "A pair of horn cores rises over the eyes."}
    assert supports_feature(("2", "horn", "above", "eye"), horns)
    assert not supports_feature(("2", "horn", "below", "eye"), horns)
    assert not supports_feature(("2", "crest"), {"title": "Two skull crests", "text": "No crests survived."})
    spines = {"title": "Bony spikes", "text": "The end of the tail bore two pairs of large pointed spikes."}
    assert count_in_claim(spines, ("spike",), 4)
    assert not count_in_claim(spines, ("spike",), 2)


@pytest.fixture(scope="module")
def live_reader():
    sources = load_sources(catalog=True)
    sparse = BM25([asdict(record) for record in build_records(sources)])
    dense = load_dense(json.loads(CATALOG_INDEX.read_bytes())) if CATALOG_INDEX.is_file() else None
    return lambda query, research: reader_answer(sparse, dense, query, sources, research=research, selector=lambda *_: None)


@pytest.mark.parametrize("research", [False, True])
@pytest.mark.parametrize("query", [
    "What did adult T. rex sound like?",
    "What color were T. rex's tail scales?",
    "Did Triceratops have striped skin on the underside of its tail?",
    "Did Triceratops' horns prove it fought predators?",
    "How many feathers did Yutyrannus have?",
    "How many scales were on T. rex's tail?",
    "What did an adult tyrannosaur sound like?",
    "Did Triceratops have two nasal horns?",
])
def test_related_anatomy_is_insufficient_when_other_conditions_are_unanswered(live_reader, research, query):
    reply = live_reader(query, research)
    assert reply["insufficient_evidence"] and reply["segments"] == []


def test_observed_count_is_admissible_and_reassigned_fossils_are_not_direct(reader, live_reader):
    for research in (False, True):
        counted = live_reader("How many fingers did Allosaurus have?", research)
        assert [item["locator"] for item in counted["evidence"]] == ["allosaurus-hand"]
    matches = reader("dinosaurs with forearm feathers")
    assert "velociraptor-mongoliensis" not in {item["taxon_slug"] for item in matches["evidence"]}


def test_paraphrase_keeps_the_requested_detail_and_requires_a_selected_source():
    sources = load_sources(catalog=True)
    sparse = BM25([asdict(record) for record in build_records(sources)])

    def select(_, candidates, **_options):
        return next((i for i, item in enumerate(candidates, 1) if item["locator"] == "trex-horizontal-posture"), None)

    query = "What helped balance T. rex's head and trunk while it walked?"
    result = paraphrase_answer(sparse, None, query, sources, selector=select)
    assert result["evidence"][0]["locator"] == "trex-horizontal-posture"
    assert paraphrase_answer(sparse, None, query, sources, selector=lambda *_args, **_kwargs: None) is None
    unrelated = "What was the voltage of T. rex's tail?"
    assert paraphrase_answer(sparse, None, unrelated, sources, selector=select) is None


def test_detail_matching_handles_plural_forms_and_time_precision():
    assert preserves_specific_details("What was its skin color?", "The skin impressions preserve no original colors.")
    assert not preserves_specific_details("Can fossils show the exact day it hatched?", "The fossils indicate a group burial.")
    assert not preserves_specific_details("Can tooth enamel tell us its horn color?", "Flank skin shows scales. The colors are unknown.")
