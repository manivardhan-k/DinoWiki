"""A query can return only the measurement supplied by the matching source."""

from dataclasses import asdict

import pytest
from fastapi.testclient import TestClient

from dinowiki_ml.answers import question_scope
from dinowiki_ml.corpus import build_records, load_sources
from dinowiki_ml.main import create_app
from dinowiki_ml.measurements import measure_request, measurement_answer, quantities
from dinowiki_ml.reader_answers import paraphrase_answer, preserves_specific_details
from dinowiki_ml.retrieval import BM25


def from_fields(query, fields):
    # These measurements exist only in this in-memory fixture.
    sources = load_sources()
    sources.dossiers["tyrannosaurus-rex"]["measurements"] = [
        {"label": name, "value": value, "confidence": "medium"} for name, value in fields
    ]
    rows = [asdict(row) for row in build_records(sources) if row.locator.startswith("/measurements/")]
    scope = question_scope(query, sources)
    measure = measure_request(query, scope, sources)
    assert measure is not None
    result = measurement_answer(BM25(rows), None, None, query, scope, measure, sources)
    return result and result["measurement"]


@pytest.mark.parametrize(("query", "source_label", "expected"), [
    ("How much did one T. rex egg weigh in grams?", "Egg mass", "egg mass"),
    ("What was the weight of a newborn T. rex?", "Hatchling body mass", "hatchling body mass"),
    ("In grams, what did a just-hatched T. rex weigh?", "Newborn body mass", "hatchling body mass"),
    ("How heavy was the skull of T. rex?", "Skull mass", "skull mass"),
])
def test_changing_only_the_requested_source_changes_the_answer(query, source_label, expected):
    distractors = [("Adult body mass", "9,999 kg"), ("Juvenile body mass", "888 kg")]
    assert from_fields(query, distractors) is None
    for value in (123, 456):
        measurement = from_fields(query, [*distractors, (source_label, f"{value} g")])
        assert measurement["label"] == expected
        assert [v["low"] for v in measurement["values"]] == [value]


@pytest.mark.parametrize("detail", ["kidney", "pelvis", "last meal", "nest", "eggshell", "newly born calf",
                                     "one-week-old", "unlisted structure", "average", "entire population"])
def test_unresolved_noun_or_qualifier_cannot_use_the_body_mass(detail):
    assert from_fields(f"What was the weight of the {detail} of T. rex?", [("Body mass", "55 kg")]) is None


def test_stage_must_qualify_the_measured_animal_in_the_source():
    sources = load_sources()
    question = "How much did T. rex weigh at hatching?"
    measure = measure_request(question, question_scope(question, sources), sources)

    def find(text):
        item = {"id": "synthetic", "record_type": "claim", "title": "Growth", "text": text}
        return [value["low"] for value, _ in quantities(item, "tyrannosaurus-rex", measure, sources)]

    assert find("A hatchling was found. The body mass was 50 kg.") == []
    assert find("They collected hatchlings, but the adults weighed 50 kg.") == []
    assert find("The newborn body mass of 50 kg was rejected as an overestimate.") == []
    assert find("The hatchling weighed 5 kg.") == [5]


@pytest.mark.parametrize(("wording", "title", "value", "label", "low", "high"), [
    ("upper arm bone", "Type forelimb bone", "Humerus about 2 m long", "humerus length", 2, 2),
    ("forearm bone", "Forelimb bone of the type", "Radius at least 73 cm long", "radius length", 73, None),
    ("thigh bones", "Femora of the type specimen", "Approximately 66–70 cm long", "femur length", 66, 70),
])
def test_type_bone_measurements_link_heading_to_the_local_quantity(wording, title, value, label, low, high):
    query = f"How long were the {wording} on the original T. rex skeleton in meters?"
    result = from_fields(query, [(title, value)])
    assert result["operation"] == "value"
    assert result["label"] == label
    assert result["unit"] == "m"
    reading, = result["values"]
    assert (reading["low"], reading["high"]) == (low, high)
    assert reading["value_text"] in value
    assert reading["value_text"].casefold().startswith(("about", "at least", "approximately"))


@pytest.mark.parametrize(("wording", "title", "value"), [
    ("upper arm bone", "Forelimb bone", "Humerus about 2 m long"),
    ("upper arm bone", "Type forelimb bone", "Radius about 2 m long"),
    ("upper arm bone", "Type forelimb bone", "Humerus was found, but the radius was about 2 m long"),
    ("upper arm bone", "Type forelimb bone", "Humerus about 2 m wide"),
    ("upper arm bone", "Type hindlimb bone", "Humerus about 2 m long"),
    ("upper arm bone", "Type forelimb width", "Humerus about 2 m long"),
    ("arm", "Type forelimb bone", "Arm about 2 m long"),
    ("thigh bone", "Femora of the type specimen", "Approximately 66–70 cm wide"),
])
def test_bone_fields_reject_a_changed_role_part_or_axis(wording, title, value):
    query = f"How long was the {wording} on the original T. rex skeleton?"
    assert from_fields(query, [(title, value)]) is None


def test_type_bone_wording_keeps_other_requested_qualifiers():
    field = [("Type forelimb bone", "Humerus about 2 m long")]
    assert from_fields("How long was the left upper arm bone of the T. rex holotype?", field) is None
    assert from_fields("How long was the upper arm bone of the adult T. rex holotype?", field) is None
    assert from_fields("How long was the repaired upper arm bone of the T. rex holotype?", field) is None
    sources = load_sources()
    query = "Compare the upper arm bone length and arm length of the T. rex holotype."
    measure = measure_request(query, question_scope(query, sources), sources)
    assert measure.parts == ("humerus", "forelimb")
    assert measure.operation == "comparison"


@pytest.mark.usefixtures("reader_data")
def test_brachiosaurus_type_forelimb_bone_retains_exact_verified_evidence():
    sources = load_sources(catalog=True)
    query = "How long is the upper arm bone on the original Brachiosaurus skeleton?"
    scope = question_scope(query, sources)
    sparse = BM25([asdict(record) for record in build_records(sources)])
    result = measurement_answer(sparse, None, None, query, scope, measure_request(query, scope, sources), sources)
    measurement = result["measurement"]
    assert measurement["label"] == "humerus length"
    assert measurement["operation"] == "value"
    reading, = measurement["values"]
    assert (reading["value_text"], reading["unit"], reading["low"], reading["high"]) == ("about 2 m", "m", 2, 2)
    evidence, = result["evidence"]
    assert evidence["id"] == reading["evidence_id"]
    assert evidence["confidence"] == "high"
    assert evidence["title"] == "Type forelimb bone"
    assert evidence["text"] == result["segments"][0]["quote"] == "Type forelimb bone: Humerus about 2 m long"


def test_requested_unit_keeps_the_preservation_condition_and_axis():
    query = "How many millimetres long was the actually preserved skull of T. rex?"
    fields = [("Estimated skull length", "1.4 m"), ("Length of preserved skull", "0.65 m")]
    result = from_fields(query, fields)
    assert (result["label"], result["unit"]) == ("skull length", "mm")
    reading, = result["values"]
    assert (reading["unit"], reading["low"]) == ("m", 0.65)
    assert from_fields(query, fields[:1]) is None
    assert from_fields(query.replace("long", "wide"), fields) is None
    assert from_fields(query.replace("skull", "left side of the skull"), fields) is None


@pytest.mark.usefixtures("reader_data")
def test_attributed_length_question_keeps_the_museum_source_and_life_stage():
    sources = load_sources(catalog=True)
    sparse = BM25([asdict(record) for record in build_records(sources)])

    def answer(query):
        scope = question_scope(query, sources)
        measure = measure_request(query, scope, sources)
        return measurement_answer(sparse, None, None, query, scope, measure, sources)

    query = "The museum reference gives a body length for Corythosaurus. How many feet is that?"
    result = answer(query)
    measurement = result["measurement"]
    assert (measurement["label"], measurement["unit"]) == ("body length", "ft")
    reading, = measurement["values"]
    assert (reading["unit"], reading["low"], reading["high"]) == ("m", 8, 9)
    evidence, = result["evidence"]
    assert evidence["title"] == "Museum reference body length"
    assert answer(query.replace("body length", "hatchling body length")) is None
    assert answer(query.replace("body length", "skull length")) is None


def test_an_egg_weight_cannot_supply_the_animals_weight_or_the_reverse():
    sources = load_sources()
    def find(query, text):
        measure = measure_request(query, question_scope(query, sources), sources)
        item = {"id": "synthetic", "record_type": "claim", "title": "Measurements", "text": text}
        return [value["low"] for value, _ in quantities(item, "tyrannosaurus-rex", measure, sources)]

    egg = "How much did an egg of T. rex weigh?"
    body = "What did T. rex weigh?"
    assert find(egg, "The egg weighed 212 g.") == [212]
    assert find(body, "The egg weighed 212 g.") == []
    assert find(egg, "The egg was recovered nearby. The adult body mass was 789 kg.") == []
    assert find(egg, "The egg mass was unknown but the body mass was 789 kg.") == []


def test_named_mount_length_uses_its_own_measurement_field():
    fields = [("Betsy’s mounted length", "Approximately 6.2 m"), ("Ernie mount length", "About 5.1 m (17 ft)"),
              ("Estimated body length", "12 m")]
    query = "How long is the actual museum mount of Ernie the T. rex from end to end?"
    # The synthetic record does not supply a museum attribution.
    assert from_fields(query, fields) is None
    query = "How long is the mounted Ernie T. rex from end to end?"
    result = from_fields(query, fields)
    reading, = result["values"]
    assert reading["value_text"] == "About 5.1 m"
    assert reading["context"] == "Ernie mount length"
    assert from_fields("How long was the mounted T. rex called Ernie?", fields) == result
    for changed in (
        "How long is the mounted Earl T. rex?",
        "How long was the mounted T. rex named Earl?",
        "How long is the mounted Ernie T. rex skull?",
        "How tall is the mounted Ernie T. rex?",
        "How long is the mounted adult Ernie T. rex?",
        "How long was the living Ernie T. rex?",
        "How long was the repaired mount of Ernie the T. rex?",
    ):
        assert from_fields(changed, fields) is None
    assert from_fields(query, [("Ernie mount length", "Skull length 5.1 m")]) is None
    assert from_fields(query, [("Ernie mount length", "5.1 m without the tail")]) is None


def test_named_juvenile_length_keeps_estimate_and_stage():
    fields = [("Estimated length of the juvenile Ernie", "About 2.3 m"), ("Estimated body length", "12 m")]
    result = from_fields("Can you give me the length in centimeters of the juvenile Ernie T. rex?", fields)
    assert result["label"] == "juvenile body length"
    assert result["unit"] == "cm"
    reading, = result["values"]
    assert reading["value_text"] == "About 2.3 m"
    assert reading["context"] == "Estimated length of the juvenile Ernie"
    assert from_fields("How long was the juvenile T. rex named Ernie in centimeters?", fields) == result
    assert from_fields("How long was the newborn T. rex named Ernie?", fields) is None
    assert from_fields("How long was the newborn Ernie T. rex?", fields) is None
    assert from_fields("How long was the little Ernie T. rex?", fields) is None


def test_selector_cannot_approve_a_related_passage_with_missing_details():
    sources = load_sources(catalog=True)
    sparse = BM25([asdict(record) for record in build_records(sources)])
    for question in ("What color were Triceratops eyes?", "Did Triceratops have blue eyes?",
                     "What colour was the tip of the snout of Triceratops?",
                     "Did newborn Velociraptor have feathers?", "How did a Triceratops egg look?"):
        assert paraphrase_answer(sparse, None, question, sources, selector=lambda *args, **kwargs: 1) is None


def test_modifiers_are_not_inferred_from_a_list_of_finds_or_a_different_region():
    assert preserves_specific_details("juvenile femur", "They found a juvenile thigh bone.")
    assert not preserves_specific_details("juvenile eggs", "The site preserves eggs, juveniles and adults.")
    assert preserves_specific_details("eggs and juveniles", "The site preserves eggs, juveniles and adults.")
    assert not preserves_specific_details("nose color", "The nose is preserved. Skin color is unknown.")
    assert preserves_specific_details("nose color", "The nose preserves original pigment.")


@pytest.mark.usefixtures("reader_data")
@pytest.mark.parametrize("route", ["/ask", "/ask/reader/v2"])
def test_unresolved_measurement_never_falls_back_to_a_related_excerpt(route):
    client = TestClient(create_app(catalog=True, reader_model=False, dense_loader=lambda _: None))
    for query in (
        "What did a single egg of Velociraptor weigh in grams?",
        "What is the body weight of a newborn Allosaurus in pounds?",
        "Compare how much a Triceratops egg and an Apatosaurus egg weighed.",
        "What was the mass of Borealopelta's stomach contents?",
        "What was the mean femur length of all mature Mussaurus fossils?",
        "How big were newborn Triceratops flank feature scales in cm?",
        "How wide were Triceratops forehead scales?",
        "Compare the weights of Triceratops and Psittacosaurus flank scales in grams.",
        "How deep were the flank scales of Psittacosaurus in mm?",
        "Compare the feature scales on the sides of Triceratops and an unknown species.",
        "How heavy was the limb bone of Microraptor?",
        "How much did a juvenile and an adult Triceratops weigh?",
        "How much did Stegosaurus weigh according to Benson?",
    ):
        request = {"query": query}
        if route.endswith("/v2"):
            request["request_id"] = "measure-scope"
        response = client.post(route, json=request)
        assert response.status_code == 200
        result = response.json()
        assert not result["evidence"], query
        if route.endswith("/v2"):
            assert result["outcome"] == "insufficient", query
            assert all(not part["blocks"] for part in result["parts"])
        else:
            assert result["insufficient_evidence"], query
            assert not result["segments"] and not result["measurement"]


@pytest.mark.usefixtures("reader_data")
@pytest.mark.parametrize("route", ["/ask", "/ask/reader/v2"])
def test_simple_length_returns_one_sourced_estimate(route):
    client = TestClient(create_app(catalog=True, reader_model=False, dense_loader=lambda _: None))
    for query, source, bounds in [
        ("How long was T. rex?", "field", (12, 13)),
        ("What was the body length of Tyrannosaurus rex?", "field", (12, 13)),
        ("How long was an adult T. rex?", "field", (12, 13)),
        ("How long was T. rex in the 2011 study?", "passage", (11, 12)),
        ("How long was T. rex in the atlas?", "field", (12, 13)),
    ]:
        request = {"query": query}
        if route.endswith("/v2"):
            request["request_id"] = "one-length"
        response = client.post(route, json=request)
        assert response.status_code == 200
        data = response.json()
        answer = data["parts"][0]["blocks"][0]["answer"] if route.endswith("v2") else data
        reading, = answer["measurement"]["values"]
        item, = answer["evidence"]
        assert (reading["low"], reading["high"]) == bounds
        assert reading["evidence_id"] == item["id"]
        assert item["record_type"] == source


@pytest.mark.usefixtures("reader_data")
def test_a_stage_in_one_comparison_phrase_only_qualifies_its_own_subject():
    client = TestClient(create_app(catalog=True, reader_model=False, dense_loader=lambda _: None))
    query = "Was Giganotosaurus longer than an adult T. rex in the atlas?"
    route = "/ask/reader/v2"
    response = client.post(route, json={"query": query, "request_id": "adult-comparison"})
    assert response.status_code == 200
    block, = response.json()["parts"][0]["blocks"]
    assert block["answer"]["measurement"]["label"] == "body length"
    assert [v["context"] for v in block["answer"]["measurement"]["values"]] == [None, "Adult"]
    unsupported = client.post(route, json={"query": query.replace("an adult", "a newborn"), "request_id": "newborn-comparison"})
    assert unsupported.status_code == 200
    assert unsupported.json()["outcome"] == "insufficient"
