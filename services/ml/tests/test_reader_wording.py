"""Regression cases for constraints that used to be lost in everyday wording."""

import pytest
from fastapi.testclient import TestClient

from dinowiki_ml.main import create_app
from dinowiki_ml.reader_anatomy import anatomy_terms, supports_count
from dinowiki_ml.reader_answers import method_support, preserves_specific_details, supports_requested_detail
from dinowiki_ml.measurements import requires_measurement


@pytest.fixture(scope="module")
def reader(reader_data):
    return TestClient(create_app(catalog=True, reader_mode="extract", reader_model=False, dense_loader=lambda _: None))


def ask(client, query):
    response = client.post("/ask/reader/v2", json={"query": query, "request_id": "wording"})
    assert response.status_code == 200
    return response.json()


def test_named_count_and_unknown_followup(reader):
    result = ask(reader, "How many working fingers did Yutyrannus have, and what color were its claws?")
    assert result["outcome"] == "partial"
    first, second = result["parts"]
    assert first["subjects"] == second["subjects"] == ["yutyrannus-huali"]
    assert "three functional fingers" in first["blocks"][0]["citation"]["quote"]
    assert not second["blocks"] and second["status"] == "missing"


def test_count_binds_the_location_to_the_counted_structure(reader):
    question = "How many bony horns did Carnotaurus have over the eyes?"
    answer = ask(reader, question.replace("over", "above"))
    assert answer["outcome"] == "complete"
    assert "A pair of prominent bony horn cores rises over the eyes" in answer["parts"][0]["blocks"][0]["citation"]["quote"]
    assert ask(reader, question.replace("over", "below"))["outcome"] == "insufficient"
    assert not supports_count(
        anatomy_terms("bony horns"),
        ["The animal had two bony horns behind the skull, with openings above the eyes."],
        None,
        location=anatomy_terms("above the eyes"),
    )


def test_site_context_keeps_the_named_dinosaur_and_region(reader):
    result = ask(reader, "I have Xinjiang in my notes for Monolophosaurus. What's the actual fossil site?")
    row, = result["parts"][0]["blocks"][0]["rows"]
    assert row["site_ids"] == ["monolophosaurus-jiangi:site:471767"]


@pytest.mark.parametrize("query,slug,status", [
    ("Does the Smokejacks Baryonyx fossil date to the Jurassic or Cretaceous?", "baryonyx-walkeri", "answered"),
    ("Why do two sources in the atlas disagree about whether Giganotosaurus was early or late Cretaceous?",
     "giganotosaurus-carolinii", "disputed"),
])
def test_age_choices_are_not_treated_as_simultaneous_filters(reader, query, slug, status):
    part, = ask(reader, query)["parts"]
    assert part["status"] == status
    row, = part["blocks"][0]["rows"]
    assert row["slug"] == slug and any(":age:" in key for key in row["fact_ids"])


@pytest.mark.parametrize("query", [
    "Does the Smokejacks Triceratops fossil date to the Jurassic or Cretaceous?",
    "Does the Paris Baryonyx fossil date to the Jurassic or Cretaceous?",
    "Where exactly was the notch in the lower jaw of Dilophosaurus?",
    "How many working fingers did a newborn Yutyrannus have?",
    "Was the mounted Kentrosaurus in Paris put together from a single animal?",
    "Did every Kentrosaurus live in Berlin?",
    "What colour was the bony hump on Pachyrhinosaurus's nose?",
])
def test_unverified_qualifiers_are_retained(reader, query):
    result = ask(reader, query)
    assert result["outcome"] == "insufficient"
    assert not result["evidence"]


def test_related_excerpts_do_not_establish_a_requested_relationship():
    question = "What kind of injury was found in the jaw?"
    assert not supports_requested_detail(question, "The jaw was intact. The injury was on a rib.")
    assert not supports_requested_detail("What kind of injury in the jaw?", "The jaw was intact. The injury was on a rib.")
    assert supports_requested_detail("What kind of injury in the jaw?", "A small fracture in the jaw was documented.")
    assert not supports_requested_detail("Why did the plates grow tall?", "The tall plates are well preserved.")
    assert not supports_requested_detail("Which fossil defines the species?", "The type material dates to the Jurassic.")
    question = "What kind of plant material was in its last meal?"
    assert supports_requested_detail(question, "Plant fragments were found in the abdominal cavity.")
    assert not supports_requested_detail(question, "Plant remains surrounded the skeleton.")
    assert not supports_requested_detail(question, "Fish remains lay in the stomach. Plant matter was nearby.")


def test_preparation_results_are_bound_to_the_requested_specimen():
    question = "What did cleaning skull NCSM 12345 uncover?"
    finding = "Preparation of NCSM 12345 revealed the palatal bones."
    assert method_support(question, finding)
    assert not method_support(question, finding.replace("palatal bones", "leg bones"))
    assert not method_support(question, "NCSM 12345 was described earlier. " + finding.replace("12345", "54321"))
    assert not method_support(question, finding.replace("revealed", "may have revealed"))


@pytest.mark.parametrize("question,fragment", [
    ("What did scientists find inside the Borealopelta fossil?", "plant fragments"),
    ("What was found inside a Baryonyx specimen?", "Fish remains"),
    ("What did researchers find inside that Microraptor fossil?", "small bird"),
    ("What was inside the Borealopelta specimen?", "plant fragments"),
])
def test_observed_contents_require_an_internal_find(reader, question, fragment):
    item, = ask(reader, question)["evidence"]
    assert item["evidence_class"] == "direct" and fragment in item["text"]


@pytest.mark.parametrize("question", [
    "What did researchers find inside the Microraptor skull?",
    "What was found inside a newborn Baryonyx fossil?",
    "What was found inside a Suchomimus fossil?",
    "What did scientists find inside the Borealopelta eggs?",
    "What was preserved inside an Oviraptor nest?",
])
def test_internal_find_does_not_imply_other_objects_or_stages(reader, question):
    assert not ask(reader, question)["evidence"]


def test_moving_a_structure_is_not_just_having_it():
    question = "Could the spikes move independently?"
    for text in ("The fossil preserves spikes.", "Its spikes were large. The tail could move independently.",
                 "The spikes moved with the tail.", "The spikes could move. The jaws moved independently.",
                 "The tail moved independently of the spikes."):
        assert not preserves_specific_details(question, text)
        assert not supports_requested_detail(question, text)
    assert preserves_specific_details(question, "The spikes could move independently.")
    assert not preserves_specific_details("Could the plates move?", "The plates were upright.")
    assert not preserves_specific_details("How often did it eat plants?", "Plant remains were preserved.")
    assert not preserves_specific_details("How often did it eat plants?", "Plant remains were found. It frequently ate fish.")


def test_internal_find_requires_evidence_of_location_in_the_same_observation():
    focus = "what was found inside a fossil"
    assert not supports_requested_detail(focus, "In the rock the bones lay beside the stomach.")
    assert not supports_requested_detail(focus, "In a specimen the bones overlapped the stomach region.")
    assert not supports_requested_detail(focus, "Plant remains lay outside the abdominal cavity.")
    assert supports_requested_detail(focus, "The specimen preserves plant fragments inside its gut.")


def test_ordering_keeps_both_subjects_and_does_not_strip_extra_conditions(reader):
    prompt = "On my timeline, should I place Triceratops after Allosaurus?"
    result = ask(reader, prompt)
    block, = result["parts"][0]["blocks"]
    assert block["operation"] == "later"
    assert {r["slug"] for r in block["rows"]} == {"triceratops-horridus", "allosaurus-fragilis"}
    assert ask(reader, prompt[:-1] + " in Brazil?")["outcome"] == "insufficient"


def test_measurement_of_one_bone_is_not_a_spinal_column_length(reader):
    prompt = "How tall in centimeters was the large preserved back bone of Argentinosaurus?"
    result = ask(reader, prompt)
    block, = result["parts"][0]["blocks"]
    assert block["answer"]["segments"][0]["quote"] == "Large preserved vertebra: About 1.6 m tall"
    for substitute in ("backbone", "neck bone", "back bone of a hatchling"):
        assert ask(reader, prompt.replace("back bone", substitute))["outcome"] == "insufficient"


@pytest.mark.parametrize("query,slug,quote", [
    ("Which accession number identifies the name-bearing specimen of Diplodocus?", "diplodocus-carnegii", "CM 84"),
    ("Did Oviraptor have teeth in its jaws?", "oviraptor-philoceratops", "toothless jaws"),
    ("What kind of leaves were most common in Borealopelta's last meal?", "borealopelta-markmitchelli", "dominated"),
    ("What was found in the belly of Deinocheirus?", "deinocheirus-mirificus", "fish remains"),
])
def test_a_single_direct_finding_supplies_the_requested_detail(reader, query, slug, quote):
    response = ask(reader, query)
    part, = response["parts"]
    assert part["subjects"] == [slug]
    assert quote in part["blocks"][0]["citation"]["quote"]
    assert response["evidence"][0]["taxon_slug"] == slug


@pytest.mark.parametrize("query", [
    "Did a newborn Oviraptor have teeth in its jaws?",
    "Did Gallimimus have teeth in its upper jaw?",
    "What type of leaves were most common in the stomach of Deinocheirus?",
    "What is the museum number of the juvenile Diplodocus?",
    "Which accession number identifies the holotype of Diplodocus?",
])
def test_same_species_is_not_enough_for_a_qualified_observation(reader, query):
    assert not ask(reader, query)["evidence"]


@pytest.mark.parametrize("query", [
    "Can we tell the angle its neck rested at?",
    "How much of its food consisted of insects?",
    "What proportion of the skeleton was preserved?",
])
def test_descriptive_passages_cannot_fill_a_numerical_gap(query):
    assert requires_measurement(query)


def test_named_site_filter_keeps_exact_occurrence(reader):
    result = ask(reader, "Which place in Morocco does the atlas list for the Spinosaurus fossils?")
    row, = result["parts"][0]["blocks"][0]["rows"]
    assert row["site_ids"] == ["spinosaurus-aegyptiacus:site:1243979"]


@pytest.mark.parametrize("query", [
    "Where in Morocco was Spinosaurus found? I'm looking for the name of the site.",
    "What's the name of the Moroccan fossil site listed for Spinosaurus?",
])
def test_requests_for_a_site_name_keep_the_region(reader, query):
    row, = ask(reader, query)["parts"][0]["blocks"][0]["rows"]
    assert row["site_ids"] == ["spinosaurus-aegyptiacus:site:1243979"]


def test_site_name_followup_uses_only_the_confirmed_fossil_site(reader):
    query = "Where did Brontosaurus fossils turn up in Colorado? What was the dig quarry named?"
    result = ask(reader, query)
    assert result["outcome"] == "complete"
    part, = result["parts"]
    row, = part["blocks"][0]["rows"]
    assert row["site_ids"] == ["brontosaurus-excelsus:site:384369"]
    first, second = ask(reader, query.replace("Colorado", "Wyoming"))["parts"]
    row, = first["blocks"][0]["rows"]
    assert row["site_ids"] == ["brontosaurus-excelsus:site:408830"]
    assert not second["blocks"]


def test_fossil_ages_distinguish_specimens_and_comparisons(reader):
    question = "Which fossils are younger, the ones from Plateosaurus or the ones from Triceratops?"
    age, = ask(reader, question)["parts"][0]["blocks"]
    assert age["operation"] == "later" and len(age["rows"]) == 2
    assert ask(reader, question.replace("Triceratops", "Triceratops in Egypt"))["outcome"] == "insufficient"
    reply = ask(reader, "Were the Baryonyx fossils from the Jurassic or Cretaceous, and what color were its toes?")
    assert reply["outcome"] == "partial"
    assert reply["parts"][0]["blocks"][0]["filters"]["fact"] == "age"
    assert not reply["parts"][1]["blocks"]


def test_default_reader_can_use_stage_bound_gait(reader):
    body = ask(reader, "How many legs did an adult Mussaurus walk on?")
    assert "adult Mussaurus walked on two legs" in body["evidence"][0]["text"]


def test_location_exclusion_applies_to_sites_not_the_whole_species(reader):
    result = ask(reader, "Which dinosaurs were found outside Morocco but in Egypt?")
    block, = result["parts"][0]["blocks"]
    assert block["filters"]["exclude_locations"] == ["morocco"]
    assert block["filters"]["locations"] == ["egypt"]
    row = next(row for row in block["rows"] if row["slug"] == "spinosaurus-aegyptiacus")
    assert row["site_ids"] == ["spinosaurus-aegyptiacus:site:259976"]


def test_order_direction_is_part_of_the_timeline_query(reader):
    prompt = "If I put Baryonyx and Triceratops on a timeline from youngest to oldest, which should I list second?"
    assert ask(reader, prompt)["parts"][0]["blocks"][0]["operation"] == "earlier"
    assert ask(reader, prompt.replace("second", "first"))["parts"][0]["blocks"][0]["operation"] == "later"
    assert not ask(reader, prompt.replace("second", "third"))["evidence"]


def test_group_modifying_a_name_must_be_true(reader):
    prompt = "What did sauropod Diplodocus usually eat?"
    row, = ask(reader, prompt)["parts"][0]["blocks"][0]["rows"]
    assert row["slug"] == "diplodocus-carnegii" and any(":diet:" in key for key in row["fact_ids"])
    assert ask(reader, prompt.replace("sauropod", "tyrannosaur"))["outcome"] == "insufficient"


@pytest.mark.parametrize("query", [
    "How large were Tyrannosaurus eggs, and how much did they weigh?",
    "What did a baby Tyrannosaurus eat, and how long was it?",
    "How long was a Triceratops skull, and how much did it weigh?",
    "Where was the young Gallimimus found and how big was it?",
    "What year was Sophie the Stegosaurus found and how long was it?",
    "Where did a newborn Triceratops live and what did it eat?",
])
def test_pronouns_cannot_silently_widen_the_subject_to_a_whole_species(reader, query):
    first, second = ask(reader, query)["parts"]
    assert second["status"] == "missing"
    assert not second["blocks"]


def test_explicit_followup_subject_replaces_the_previous_scope(reader):
    result = ask(reader, "How big was a baby Allosaurus, and where was Stegosaurus found?")
    assert result["parts"][1]["status"] == "answered"
    assert result["parts"][1]["subjects"] == ["stegosaurus-stenops"]
