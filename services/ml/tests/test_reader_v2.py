"""Reader regressions through the normal v2 endpoint and offline branches."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from dinowiki_ml import main, paper_passages
from dinowiki_ml.corpus import load_sources
from dinowiki_ml.main import create_app
from dinowiki_ml.reader_contracts import ReaderResponse
from dinowiki_ml.reader_facts import FactsUnavailable
from dinowiki_ml.reader_plan import independent_parts


@pytest.fixture(scope="module")
def reader(reader_data):
    return TestClient(create_app(catalog=True, reader_mode="extract", reader_model=False))


def test_profile_measurements_keep_their_own_source_and_value_across_phrasings(reader):
    added = []
    for slug, record in load_sources(catalog=True).dossiers.items():
        genus = record["scientificName"].split()[0]
        for index, measurement in enumerate(record["measurements"]):
            if not measurement.get("referenceId"):
                continue
            mass = "mass" in measurement["label"]
            added.append("mass" if mass else "length")
            questions = [f"How much did {genus} weigh?", f"How heavy was {record['scientificName']}?"] if mass else [
                f"How long was {genus}?", f"What was the body length of {record['scientificName']}?"]
            for question in questions:
                response = ask(reader, question)
                assert response["outcome"] == "complete"
                block, = response["parts"][0]["blocks"]
                evidence, = block["answer"]["evidence"]
                assert (evidence["taxon_slug"], evidence["locator"]) == (slug, f"/measurements/{index}")
                assert [r["id"] for r in evidence["references"]] == [measurement["referenceId"]]
                value, = block["answer"]["measurement"]["values"]
                assert value["value_text"] == measurement["value"]
                assert measurement["scopeNote"]
    assert added.count("length") >= 7 and added.count("mass") >= 13


def ask(client, query):
    response = client.post("/ask/reader/v2", json={"query": query, "request_id": "p-test"})
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["version"] == "reader.v2" and body["request_id"] == "p-test"
    assert not body["generation_used"]
    return body


@pytest.mark.parametrize(("species", "locator"), [
    ("the Oviraptor", "oviraptor-skull"),
    ("Gallimimus", "gallimimus-beak"),
])
def test_jaw_description_and_dentition_share_one_direct_source_without_model(reader, species, locator):
    result = ask(reader, f"What did {species} jaws look like? Did they have teeth?")
    assert result["outcome"] == "complete"
    assert [part["status"] for part in result["parts"]] == ["answered", "answered"]
    source, = result["evidence"]
    assert source["locator"] == locator
    assert source["href"].endswith(f"#claim-{locator}")
    for part in result["parts"]:
        assert {block["citation"]["field"] for block in part["blocks"]} == {"text", "competing_interpretation"}
        assert all(block["citation"]["evidence_id"] == source["id"] for block in part["blocks"])


@pytest.mark.parametrize("subject", ["Oviraptor upper jaw", "Oviraptor hatchling jaws", "Triceratops jaws"])
def test_jaw_description_respects_specific_scope_without_model(reader, subject):
    result = ask(reader, f"What did the {subject} look like?")
    assert result["outcome"] == "insufficient"
    assert not result["evidence"]


def test_catalog_distinguishes_country_union_alias_and_unknown(reader):
    union = ask(reader, "Which dinosaurs are from America?")
    assert len(union["parts"][0]["blocks"][0]["rows"]) == 32
    americas = ask(reader, "Which dinosaurs are from the Americas?")
    assert union["parts"][0]["blocks"] == americas["parts"][0]["blocks"]
    aliases = ask(reader, "Which dinosaurs are from the United States of America?")
    assert len(aliases["parts"][0]["blocks"][0]["rows"]) == 19
    assert ask(reader, "Which dinosaurs are from Nigeria?")["outcome"] == "no_matches"
    unknown = ask(reader, "Which dinos came from Zorpland?")
    assert unknown["outcome"] == "insufficient" and unknown["parts"][0]["gap_code"] == "unresolved_place"
    assert len(ask(reader, "Which dinosaurs are from Afrcia?")["parts"][0]["blocks"][0]["rows"]) == 3


@pytest.mark.parametrize(("query", "slugs", "locators"), [
    ("What Jurassic dinosaurs had spikes on their tails?",
     ["kentrosaurus-aethiopicus", "stegosaurus-stenops"], {"stegosaurus-tail", "kentrosaurus-tail-motion"}),
    ("What Jurassic dinosaurs from Colorado had spikes on their tails?",
     ["stegosaurus-stenops"], {"stegosaurus-tail"}),
    ("Which dinosaurs from Canada had a tail club?", ["ankylosaurus-magniventris"], {"ankylosaurus-tail-club"}),
    ("Of the meat eaters from Mongolia, which ones had a curved claw on the second toe?",
     ["velociraptor-mongoliensis"], {"velociraptor-second-toe"}),
])
def test_all_combined_constraints_and_citations_survive(reader, query, slugs, locators):
    result = ask(reader, query)
    assert result["outcome"] == "complete"
    block, = result["parts"][0]["blocks"]
    assert [row["slug"] for row in block["rows"]] == slugs
    assert all(row["fact_ids"] or row["site_ids"] for row in block["rows"])
    assert {row["locator"] for row in result["evidence"]} == locators


@pytest.mark.parametrize(("query", "locators"), [
    ("Did T. rex have scales, and were they blue?", {"trex-scaled-skin", "trex-color-unknown"}),
    ("Did scientists find scales all over T. rex?", {"trex-scaled-skin"}),
    ("Did T. rex have feathers?", {"trex-scaled-skin"}),
    ("Was Tyrannosaurus feathered?", {"trex-scaled-skin"}),
    ("What did Allosaurus look like?", {"/summary"}),
    ("Tell me about Allosaurus", {"/summary"}),
    ("Do fossils prove Triceratops used its horns to fight?", {"triceratops-horn-use"}),
    ("Was Velociraptor really covered in feathers?", {"velociraptor-forearm-feathers"}),
])
def test_extracts_include_original_limits(reader, query, locators):
    result = ask(reader, query)
    assert result["outcome"] == "complete"
    assert {item["locator"] for item in result["evidence"]} == locators
    for part in result["parts"]:
        for block in part["blocks"]:
            assert block["type"] == "quote"
            citation = block["citation"]
            source = next(item for item in result["evidence"] if item["id"] == citation["evidence_id"])
            assert citation["quote"] in source[citation["field"]]
    cited = {(b["citation"]["evidence_id"], b["citation"]["field"]) for p in result["parts"] for b in p["blocks"]}
    assert all((item["id"], "competing_interpretation") in cited for item in result["evidence"]
               if item["competing_interpretation"])


@pytest.mark.parametrize(("query", "expected", "unit"), [
    ("How big was T. rex?", [12], "m"),
    ("What was the length of a fully grown Mussaurus femur in millimeters?", [.726], "mm"),
    ("How much shorter was Stan’s femur than Sue’s, in millimeters, in the Tyrannosaurus study?", [1.278, 1.312], "mm"),
])
def test_v2_keeps_existing_numeric_inputs(reader, query, expected, unit):
    block, = ask(reader, query)["parts"][0]["blocks"]
    measurement = block["answer"]["measurement"]
    assert block["type"] == "measurement"
    assert [value["low"] for value in measurement["values"]] == expected
    assert measurement["unit"] == unit


@pytest.mark.parametrize("query", [
    "How much did a newborn T. rex weigh?",
    "How heavy was one egg of Triceratops in grams?",
    "What did Triceratops eat and how much did one of its eggs weigh?",
    "Where have T. rex fossils been found and what did a newborn weigh?",
])
def test_missing_values_do_not_remove_other_facts(reader, query):
    result = ask(reader, query)
    multiple = " and " in query
    assert result["outcome"] == ("partial" if multiple else "insufficient")
    assert result["parts"][-1]["gap_code"] == "no_supported_value"
    assert result["parts"][-1]["blocks"] == []
    if multiple:
        assert result["parts"][0]["blocks"][0]["type"] == "catalog"


def test_part_parsing_preserves_constraints_and_binds_only_the_local_subject():
    original = "What did Triceratops eat and how much did one of its eggs weigh?"
    parts = independent_parts(original, load_sources(catalog=True))
    assert len(parts) == 2 and "its eggs" in parts[1].query
    assert parts[1].subjects == ("triceratops-horridus",)
    assert parts[1].span == "how much did one of its eggs weigh"
    assert len(independent_parts("Which dinosaurs from Asia had scales and were blue?", load_sources(catalog=True))) == 1


def test_followup_has_resolved_subject_and_original_stage(reader):
    result = ask(reader, "What did Mussaurus eat and how did it get around as an adult compared to when it hatched?")
    first, followup = result["parts"]
    assert first["subjects"] == followup["subjects"] == ["mussaurus-patagonicus"]
    assert followup["question_span"] == "how did it get around as an adult compared to when it hatched"
    assert followup["status"] == "source_uncertain"
    assert [item["locator"] for item in result["evidence"]] == ["mussaurus-growth-walking"]


def test_one_snapshot_per_request_and_no_unused_v1_selection(reader, monkeypatch):
    from unittest.mock import Mock
    from dinowiki_ml import main, reader_answers

    loads = Mock(wraps=main.load_sources)
    monkeypatch.setattr(main, "load_sources", loads)
    for route in ("paper_answer", "paraphrase_answer", "comparative_paper_answer"):
        monkeypatch.setattr(reader_answers, route, Mock(side_effect=AssertionError(route)))

    result = ask(reader, "What did Baryonyx eat and could it recognize other individuals by their smell?")
    assert result["outcome"] == "partial" and not result["parts"][1]["blocks"]
    assert loads.call_count == 1
    result = ask(reader, "What did Edmontosaurus eat and how much did its eggs weigh?")
    assert result["outcome"] == "partial" and result["parts"][1]["gap_code"] == "no_supported_value"
    assert loads.call_count == 2


def test_location_at_the_start_still_constrains_anatomy(reader):
    question = "From China, which Early Cretaceous dinosaurs had three fingers?"
    response = ask(reader, question)
    block, = response["parts"][0]["blocks"]
    row, = block["rows"]
    assert block["filters"]["locations"] == ["china"]
    assert row["slug"] == "yutyrannus-huali"
    assert all(":site:" in location for location in row["site_ids"])
    assert {item["locator"] for item in response["evidence"]} == {"yutyrannus-hands"}
    unknown = ask(reader, question.replace("China", "Atlantis"))
    assert unknown["outcome"] == "insufficient" and not unknown["evidence"]


def test_limit_on_event_order_requires_the_shared_fossil_and_keeps_its_source(reader):
    context = "which animal struck first in the Velociraptor and Protoceratops fighting fossil"
    result = ask(reader, "Could we tell " + context + "?")
    part, = result["parts"]
    assert sorted(part["subjects"]) == ["protoceratops-andrewsi", "velociraptor-mongoliensis"]
    assert part["status"] == "source_uncertain"
    item, = result["evidence"]
    assert item["locator"] == "velociraptor-prey"
    assert "cannot establish how the confrontation began" in part["blocks"][1]["citation"]["quote"]
    for wrong in (context.replace("Protoceratops", "Baryonyx"), context.replace("struck", "died")):
        assert ask(reader, "Could we tell " + wrong + "?")["outcome"] == "insufficient"


def test_mine_name_uses_the_recorded_type_and_region(reader):
    question = "I'm adding a marker for the Belgian Iguanodon fossils. What was the mine called?"
    block, = ask(reader, question)["parts"][0]["blocks"]
    assert block["rows"][0]["site_ids"] == ["iguanodon-bernissartensis:site:219965"]
    assert ask(reader, question.replace("Belgian", "Spanish"))["outcome"] == "insufficient"


def test_contract_is_strict_and_the_catalog_service_enables_the_reader_by_default(reader, monkeypatch):
    for value in ({}, {"query": " ", "request_id": "a"}, {"query": "x" * 501, "request_id": "a"},
                  {"query": "When?", "request_id": "a", "model": "external"}):
        assert reader.post("/ask/reader/v2", json=value).status_code == 422
    monkeypatch.delenv("DINOWIKI_READER_V2", raising=False)
    default = TestClient(create_app(catalog=True, reader_model=False, dense_loader=lambda _: None))
    query = "How big was T. rex?"
    assert ask(default, query)["parts"][0]["blocks"][0]["type"] == "measurement"
    assert default.post("/ask/reader", json={"query": query}).status_code == 404
    assert default.post("/ask", json={"query": query}).json()["measurement"]


@pytest.mark.parametrize("timeout", [False, True])
def test_verified_endpoint_replaces_rejected_text_with_a_supported_extract(timeout):
    calls = []

    def model(stage, schema, _instructions, packet, _deadline, _canceled):
        calls.append(stage)
        if stage == "writer":
            spans = {part: next(item["id"] for item in packet["spans"] if item["part_id"] == part)
                     for part in ("p1", "p2")}
            return schema.model_validate({"claims": [
                {"id": "invalid", "part_id": "p1", "text": "T. rex had blue stripes over its entire body.",
                 "supports": [spans["p1"]]},
                {"id": "color", "part_id": "p2",
                 "text": "The T. rex skin impressions do not reveal the original color of the scales.",
                 "supports": [spans["p2"]]},
            ]})
        if stage == "verifier" and not timeout:
            assert {item["id"] for item in packet["items"]} == {"color"}
            return schema.model_validate({"decisions": [
                {"id": "color", "verdict": "supported", "addresses_part": True, "retains_limits": True},
            ]})
        return None

    client = TestClient(create_app(catalog=True, reader_mode="verified", reader_model=model, dense_loader=lambda _: None))
    query = "Did T. rex have scales, and were they blue?"
    response = client.post("/ask/reader/v2", json={"query": query, "request_id": "checking"})
    assert response.status_code == 200
    body = response.json()
    assert body["outcome"] == "complete" and body["generation_used"] is not timeout
    assert [part["blocks"][0]["type"] for part in body["parts"]] == ["quote", "quote" if timeout else "claim"]
    assert "blue stripes" not in response.text
    assert calls == ["writer", "verifier"]


def test_missing_color_evidence_does_not_infer_uncertainty_from_a_skin_claim(monkeypatch):
    from dinowiki_ml import reader_v2

    original = reader_v2.responsive_uncertainty
    def only_skin(part, sources, sparse, dense):
        return [] if part.topic == "color" else original(part, sources, sparse, dense)

    monkeypatch.setattr(reader_v2, "responsive_uncertainty", only_skin)
    client = TestClient(create_app(catalog=True, reader_mode="extract", reader_model=False))
    result = ask(client, "Did T. rex have scales, and were they blue?")
    assert result["outcome"] == "partial"
    assert [item["locator"] for item in result["evidence"]] == ["trex-scaled-skin"]


@pytest.mark.parametrize(("query", "locator"), [
    ("Which plant material was preserved in the gut of Borealopelta?", "borealopelta-fern-diet"),
    ("What did the skeleton of Borealopelta preserve inside its gut?", "borealopelta-fern-diet"),
    ("What was found in the stomach region of Baryonyx?", "baryonyx-meal"),
    ("What kind of food did the specimen of Borealopelta preserve in its digestive area?", "borealopelta-fern-diet"),
])
def test_food_preserved_with_a_specimen_gets_a_sourced_answer(reader, query, locator):
    answer = ask(reader, query)
    assert answer["outcome"] == "complete"
    assert [item["locator"] for item in answer["evidence"]] == [locator]


def test_preserved_food_cannot_supply_an_unsupported_diet_or_quantity(reader):
    for query in ("What was the stomach acid concentration of Borealopelta?",
                  "What was the weight of Borealopelta's last meal in grams?",
                  "What did the stomach of a juvenile Baryonyx preserve?"):
        assert ask(reader, query)["outcome"] == "insufficient"


@pytest.mark.parametrize(("query", "expected_slugs", "operation"), [
    ("Where can I find fossil records for Plateosaurus in the atlas?", {"plateosaurus-trossingensis"}, "value"),
    ("How many different dinosaurs have turned up in China according to this atlas?",
     {"microraptor-gui", "psittacosaurus-mongoliensis", "shantungosaurus-giganteus", "yutyrannus-huali"}, "count"),
    ("Which dinosaurs have turned up over in France?", {"compsognathus-longipes"}, "list"),
    ("Are there dinosaur fossils around Belgium?", {"iguanodon-bernissartensis"}, "list"),
    ("Which duck-billed dinosaurs do we know of from Alberta?",
     {"corythosaurus-casuarius", "parasaurolophus-walkeri"}, "list"),
    ("What did Deinocheirs eat?", {"deinocheirus-mirificus"}, "value"),
])
def test_everyday_catalog_wording(reader, query, expected_slugs, operation):
    part, = ask(reader, query)["parts"]
    block, = part["blocks"]
    assert block["type"] == "catalog"
    assert block["operation"] == operation
    assert {row["slug"] for row in block["rows"]} == expected_slugs


@pytest.mark.parametrize("query", [
    "Were Carnotaurus and Allosaurus around at the same time?",
    "Was T. rex alive at the same time as Ankylosaurus?",
    "Did Triceratops and Stegosaurus live in the same period?",
    "What was the earliest dinosaur in the app?",
])
def test_geological_comparison_uses_scoped_interval_data(reader, query):
    body = ask(reader, query)
    part, = body["parts"]
    block, = part["blocks"]
    assert block["type"] == "age"
    assert len(block["rows"]) == (1 if "earliest" in query else 2)
    assert all(row["min_ma"] <= row["max_ma"] for row in block["rows"])
    assert body["versions"]["facts"]


@pytest.mark.parametrize(("query", "location", "expected"), [
    ("Which dinosaurs were found in Switzerland and what did they eat?", "switzerland", {"plateosaurus-trossingensis"}),
    ("What did the Chinese raptor in this atlas feed on?", "china", {"microraptor-gui"}),
    ("Which dinosaurs are from France and what did they eat?", "france", {"compsognathus-longipes"}),
])
def test_locations_and_requested_diet_are_bound_per_species(reader, query, location, expected):
    block, = ask(reader, query)["parts"][0]["blocks"]
    assert block["type"] == "catalog"
    assert block["filters"]["projection"] == "diet"
    assert block["filters"]["locations"] == [location]
    assert {row["slug"] for row in block["rows"]} == expected
    assert all(row["site_ids"] and any(":diet:" in key for key in row["fact_ids"]) for row in block["rows"])


@pytest.mark.parametrize(("query", "group"), [
    ("How big did one of the long-neck dinosaurs get?", "long neck"),
    ("Give me an example of how long a sauropod could be.", "sauropod"),
    ("Give an example of how heavy a sauropod could be in kilograms.", "sauropod"),
])
def test_chooses_an_example_only_for_an_example_request(reader, query, group):
    part, = ask(reader, query)["parts"]
    block, = part["blocks"]
    assert block["type"] == "measurement" and block["sample_group"] == group
    assert len(part["subjects"]) == 1 and block["answer"]["measurement"]["values"]


@pytest.mark.parametrize(("query", "expected_id"), [
    ("Can you tell me which dinosaurs had a club on the tip of the tail?", "ankylosaurus-tail-club"),
    ("Where did they find the dinosaur with the duck bill in China?", "shantungosaurus-skull"),
    ("What is the name of the one with a very thick skull?", "pachycephalosaurus-dome"),
    ("Which dinosaurs were discovered in the Americas and had large plates along their backs?", "stegosaurus-plates"),
])
def test_description_questions_produce_named_results_with_matched_evidence(reader, query, expected_id):
    result = ask(reader, query)
    assert result["outcome"] == "complete"
    assert expected_id in {item["locator"] for item in result["evidence"]}
    assert result["parts"][0]["blocks"][0]["type"] == "catalog"


@pytest.mark.parametrize("query", [
    "What did the raptor from Asia eat?",
    "How many dinosaur fossils were found in China?",
    "Which was the biggest duck-billed dinosaur in this atlas?",
    "How long could a newborn sauropod be?",
    "Which dinosaurs from the Americas had a tail club and a body covered in feathers?",
])
def test_ambiguous_and_constrained_set_questions_cannot_widen(reader, query):
    result = ask(reader, query)
    assert result["outcome"] == "insufficient"
    assert not result["evidence"]


def test_new_growth_data_retains_the_distinction_between_an_egg_and_a_hatchling(reader):
    result = ask(reader, "How much did a newborn Mussaurus weigh in grams and how heavy was one of its eggs?")
    assert result["outcome"] == "partial"
    first, second = result["parts"]
    assert first["blocks"][0]["answer"]["measurement"]["label"] == "hatchling body mass"
    value = first["blocks"][0]["answer"]["measurement"]["values"][0]
    grams = value["low"] * (1000 if value["unit"] == "kg" else 1)
    assert any(grams == pytest.approx(expected) for expected in (67.9, 70, 74))
    assert "egg" in second["question_span"] and not second["blocks"]


def test_growth_posture_requires_the_source_to_bind_each_stage(reader):
    result = ask(reader, "How did Mussaurus get around as an adult compared to when it hatched?")
    assert result["parts"][0]["status"] == "source_uncertain"
    assert "adult Mussaurus walked on two legs" in result["evidence"][0]["text"]
    assert "four legs" in result["evidence"][0]["text"]
    result = ask(reader, "How many legs did the adult Iguanodon walk on?")
    assert result["outcome"] == "insufficient"


OTERO_HATCHLING_QUERY = "What body mass did Otero's 2019 paper estimate for the Mussaurus hatchling in grams?"


def test_growth_study_estimate_points_to_the_correct_table_row(reader):
    result = ask(reader, OTERO_HATCHLING_QUERY)
    assert result["outcome"] == "complete"
    block, = result["parts"][0]["blocks"]
    answer = block["answer"]
    assert answer["measurement"]["label"] == "hatchling body mass"
    assert answer["measurement"]["unit"] == "g"
    value, = answer["measurement"]["values"]
    assert value["unit"] == "kg"
    assert value["low"] == value["high"] == pytest.approx(0.0679)
    assert value["low"] * 1000 == pytest.approx(67.9)
    source, = answer["evidence"]
    assert source["record_type"] == "passage"
    assert source["locator"].startswith("Tab1/")
    assert "hatchling" in source["text"]
    assert source["references"][0]["url"].endswith("/10.1038/s41598-019-44037-1")
    egg = ask(reader, "How heavy was one unhatched Mussaurus egg in Otero's paper?")
    assert egg["outcome"] == "insufficient" and egg["evidence"] == []
    egg_part, = egg["parts"]
    assert (egg_part["status"], egg_part["gap_code"], egg_part["blocks"]) == ("missing", "no_supported_value", [])


@pytest.mark.parametrize("error", [FileNotFoundError, ValueError])
def test_unavailable_literature_preserves_independent_catalog_answer(reader, monkeypatch, error):
    def unavailable(*args, **kwargs):
        raise error("Test literature manifest failure")

    monkeypatch.setattr(paper_passages, "literature_manifest", unavailable)
    result = ask(reader, OTERO_HATCHLING_QUERY)
    part, = result["parts"]
    assert result["outcome"] == "unavailable" and result["evidence"] == []
    assert (part["status"], part["gap_code"], part["blocks"]) == ("unavailable", "source_unavailable", [])

    mixed = ask(reader, "What did Triceratops eat? " + OTERO_HATCHLING_QUERY)
    catalog, missing_source = mixed["parts"]
    assert mixed["outcome"] == "partial" and mixed["evidence"] == []
    assert catalog["status"] == "answered" and catalog["gap_code"] is None
    block, = catalog["blocks"]
    assert block["type"] == "catalog"
    assert block["rows"][0]["slug"] == "triceratops-horridus"
    assert (missing_source["status"], missing_source["gap_code"], missing_source["blocks"]) == (
        "unavailable", "source_unavailable", [],
    )


def test_missing_paper_index_distinguishes_source_gaps_from_atlas_measurements(reader, monkeypatch):
    sue_query = "How long was the femur of Sue according to the study?"
    assert ask(reader, sue_query)["outcome"] == "complete"

    def unavailable(*args, **kwargs):
        raise FileNotFoundError("Test literature manifest failure")

    monkeypatch.setattr(paper_passages, "literature_manifest", unavailable)

    sue = ask(reader, sue_query)
    part, = sue["parts"]
    assert sue["outcome"] == "unavailable" and sue["evidence"] == []
    assert (part["status"], part["gap_code"], part["blocks"]) == ("unavailable", "source_unavailable", [])

    brontosaurus = ask(reader, "How much did a hatchling Brontosaurus weigh?")
    assert brontosaurus["outcome"] == "insufficient"
    assert brontosaurus["parts"][0]["gap_code"] == "no_supported_value"

    atlas = ask(reader, "How big was T. rex?")
    assert atlas["outcome"] == "complete"
    block, = atlas["parts"][0]["blocks"]
    assert block["type"] == "measurement"
    value, = block["answer"]["measurement"]["values"]
    assert (value["low"], value["high"]) == (12, 13)
    assert block["answer"]["evidence"]
    assert all(item["record_type"] != "passage" for item in block["answer"]["evidence"])

    legacy = reader.post("/ask", json={"query": OTERO_HATCHLING_QUERY})
    assert legacy.status_code == 503


def test_missing_reader_facts_preserves_independent_measurements(reader, monkeypatch):
    def unavailable(*args, **kwargs):
        raise FactsUnavailable("Test reader facts failure")

    monkeypatch.setattr(main, "load_reader_facts", unavailable)
    result = ask(reader, "What did Triceratops eat? How big was T. rex?")
    catalog, measurement = result["parts"]
    assert result["outcome"] == "partial"
    assert (catalog["status"], catalog["gap_code"], catalog["blocks"]) == ("unavailable", "index_unavailable", [])
    assert measurement["status"] == "answered" and measurement["gap_code"] is None
    block, = measurement["blocks"]
    assert block["type"] == "measurement"

    america = ask(reader, "Which dinosaurs are from America?")
    part, = america["parts"]
    assert america["outcome"] == "unavailable"
    assert (part["status"], part["gap_code"], part["blocks"]) == ("unavailable", "index_unavailable", [])


def test_reader_response_rejects_inconsistent_source_gap_and_outcome(reader):
    result = ask(reader, "How heavy was one unhatched Mussaurus egg in Otero's paper?")
    part, = result["parts"]
    with pytest.raises(ValidationError):
        ReaderResponse.model_validate({**result, "parts": [{**part, "status": "unavailable"}]})
    with pytest.raises(ValidationError):
        ReaderResponse.model_validate({**result, "parts": [{**part, "gap_code": "source_unavailable"}]})
    with pytest.raises(ValidationError):
        ReaderResponse.model_validate({**result, "outcome": "unavailable"})


def test_back_skin_search_and_terminology_use_pinned_references(reader):
    answer = ask(reader, "Does any dinosaur have skin preserved from its back?")
    assert [item["locator"] for item in answer["evidence"]] == ["borealopelta-dorsal-skin"]
    assert answer["evidence"][0]["references"][0]["url"].endswith("/10.7717/peerj.4066")
    question = "Are feathers and quills the same thing on a dinosaur?"
    block, = ask(reader, question)["parts"][0]["blocks"]
    assert block == {"type": "glossary", "terms": ["feather", "quill"]}


@pytest.mark.parametrize(("query", "label", "unit", "locator", "meters"), [
    ("How tall is the preserved Argentinosaurus vertebra in cm?", "vertebra height", "cm", "/measurements/0", 1.6),
    ("How long was the original specimen of Brontosaurus’s thigh bone in inches?", "femur length", "in", "/measurements/1", 1.73),
])
def test_measurement_binds_anatomy_and_specimen(reader, query, label, unit, locator, meters):
    block, = ask(reader, query)["parts"][0]["blocks"]
    result = block["answer"]["measurement"]
    assert result["label"] == label and result["unit"] == unit
    value, = result["values"]
    assert value["unit"] == "m" and value["low"] == pytest.approx(meters)
    assert block["answer"]["evidence"][0]["locator"] == locator


@pytest.mark.parametrize("query", [
    "What type of injury is visible in the crest of Parasaurolophus?",
    "How long was the preserved Argentinosaurus vertebra in cm?",
])
def test_unrelated_anatomy_cannot_supply_requested_detail(reader, query):
    result = ask(reader, query)
    assert result["outcome"] == "insufficient" and not result["evidence"]
