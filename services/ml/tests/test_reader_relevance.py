"""Exercise paraphrase selection and its separate evidence review."""

import pytest
from fastapi.testclient import TestClient

from dinowiki_ml.main import create_app


def ask(reader, question):
    reply = reader.post("/ask/reader/v2", json={"request_id": "test-relevance", "query": question})
    assert reply.status_code == 200
    return reply.json()


def simulated_reader(finding, decision="answered", support=(1,), candidate_id=None):
    calls = []

    def model(stage, schema, _instructions, packet, _deadline, _canceled):
        calls.append((stage, packet))
        if stage == "selector":
            chosen = candidate_id
            if chosen is None:
                chosen = next((item["id"] for item in packet["passages"] if finding in item["text"]), None)
            return schema.model_validate({"id": chosen})
        if stage == "relevance":
            return schema.model_validate({"status": decision, "support": list(support)})
        return None

    return TestClient(create_app(catalog=True, reader_mode="extract", reader_model=model)), calls


@pytest.mark.usefixtures("reader_data")
def test_paper_result_and_method_definition_must_come_from_the_same_study():
    reader, _ = simulated_reader("Frankfurt specimen", support=(2,))
    answer = ask(reader, "What did the researchers use to bring out details of the skin on the Frankfurt Psittacosaurus?")
    result, definition = answer["parts"][0]["blocks"]
    assert "LSF" in result["citation"]["quote"]
    explanation = definition["citation"]["quote"]
    assert "laser-stimulated fluorescence (LSF)" in explanation and "SMF R 4970" in explanation
    assert all("PMC9374759" in b["citation"]["evidence_id"] for b in (result, definition))


@pytest.mark.usefixtures("reader_data")
def test_a_second_accession_in_the_paragraph_does_not_share_the_finding():
    reader, _ = simulated_reader("palatal complex", support=(2,))
    prompt = "Eddy and Clarke's Acrocanthosaurus paper mentions cleaning up a fossil. What part of skull NCSM 14345 did that uncover?"
    answer = ask(reader, prompt)
    assert "nearly complete palatal complex" in answer["parts"][0]["blocks"][0]["citation"]["quote"]
    for query in (prompt.replace("NCSM 14345", "SMU 74646"), prompt.replace("Eddy", "Smith")):
        assert ask(reader, query)["outcome"] == "insufficient"


@pytest.mark.parametrize(("query", "finding", "locator", "status", "support"), [
    ("What was inside a Corythosaurus crest?", "walls surround passages", "corythosaurus-crest", "answered", (2,)),
    ("Did Maiasaura take care of its young?", "motivated the interpretation", "maiasaura-care", "source_uncertain", (1,)),
    ("What was the Spinosaurus tail used for?", "Tail experiments demonstrated thrust", "spinosaurus-swimming",
     "source_uncertain", (1,)),
])
def test_ranked_nomination_then_review_releases_the_exact_finding_and_limits(query, finding, locator, status, support):
    reader, calls = simulated_reader(finding, decision=status, support=support)
    answer = ask(reader, query)
    assert [stage for stage, _ in calls] == ["selector", "relevance"]
    assert calls[-1][1]["question"] == query
    assert "passages" not in calls[-1][1]
    assert answer["outcome"] == "complete"
    part, = answer["parts"]
    source, = answer["evidence"]
    assert source["locator"] == locator
    assert [b["citation"]["quote"] for b in part["blocks"]] == [source["text"], source["competing_interpretation"]]
    assert part["status"] == status
    assert not answer["generation_used"]


@pytest.mark.parametrize(("decision", "support", "candidate_id", "last_stage"), [
    ("insufficient", (), None, "relevance"),
    ("answered", (99,), None, "relevance"),
    ("answered", (1, 1), None, "relevance"),
    ("answered", (3,), None, "relevance"),
    ("answered", (1,), 99, "selector"),
])
def test_invalid_choices_or_unresponsive_passages_do_not_reach_the_reader(decision, support, candidate_id, last_stage):
    reader, calls = simulated_reader("walls surround passages", decision, support, candidate_id)
    result = ask(reader, "What was inside a Corythosaurus crest?")
    assert calls[-1][0] == last_stage
    assert result["outcome"] == "insufficient"
    assert not result["evidence"]
    assert not result["parts"][0]["blocks"]


@pytest.mark.parametrize("query", [
    "Why did the plates on adult Stegosaurus evolve to be so large?",
    "Did Corythosaurus's crest make a very loud sound before it hatched?",
    "How much did a newly hatched Maiasaura weigh in grams?",
    "Did Spinosaurus always catch fish on each dive using its tail?",
    "Which exact musical note was produced by the crest of Parasaurolophus?",
    "What pitch did the call of a Corythosaurus reach?",
])
def test_relevance_never_overrides_protected_scope_or_causal_requests(query):
    reader, calls = simulated_reader("", candidate_id=1)
    assert ask(reader, query)["outcome"] == "insufficient"
    assert not any(stage == "relevance" for stage, _ in calls)


def test_mixed_source_answer_keeps_missing_measurement_visible():
    reader, _ = simulated_reader("walls surround passages", support=(2,))
    answer = ask(reader, "What was inside Corythosaurus's crest, and how many grams did one of its eggs weigh?")
    assert answer["outcome"] == "partial"
    assert answer["parts"][0]["blocks"]
    assert answer["parts"][1]["gap_code"] == "no_supported_value"
    assert not answer["parts"][1]["blocks"]


def test_review_cannot_substitute_a_part_description_for_its_function():
    reader, calls = simulated_reader("Fragments from several skulls")
    answer = ask(reader, "What use might Dilophosaurus have had for its pair of crests?")
    assert not calls
    assert answer["outcome"] == "insufficient"
    assert not answer["evidence"]


def test_disputed_finding_retains_uncertainty_even_if_review_labels_it_answered():
    reader, _ = simulated_reader("Tail experiments demonstrated thrust")
    answer = ask(reader, "Could the shape of Spinosaurus's tail propel it through water?")
    assert answer["parts"][0]["status"] == "source_uncertain"
    assert "Whole-body models disagree" in answer["parts"][0]["blocks"][0]["citation"]["quote"]


def test_existing_extracts_and_measurements_work_when_the_model_is_off():
    reader = TestClient(create_app(catalog=True, reader_mode="extract", reader_model=False))
    assert ask(reader, "What was inside a Corythosaurus crest?")["outcome"] == "insufficient"
    assert ask(reader, "How big was T. rex?")["parts"][0]["blocks"][0]["type"] == "measurement"
    assert ask(reader, "Where did they find Albertosaurus?")["outcome"] == "complete"


@pytest.mark.parametrize(("query", "finding"), [
    ("Did Microraptor use the feathers on its back legs to carry fruit?", "pennaceous feathers"),
    ("What animal did Kentrosaurus actually kill with a swing of its tail?", "tail could swing"),
    ("Did Stegosaurus use its tail spikes to dig burrows?", "tail bore two"),
    ("Did Triceratops use its brow horns to strip bark off trees?", "pattern consistent"),
    ("Did Protoceratops use its cheek teeth to make noises?", "helped process food"),
    ("Did Ankylosaurus use its tail club to break open termite mounds?", "club-bearing tail"),
    ("Could Microraptor use the feathers on its arms to collect water?", "pennaceous feathers"),
    ("To knock fruit off a tree, could Ankylosaurus have used its tail club?", "club-bearing tail"),
    ("Could a Corythosaurus have used its crest for scraping the ground?", "walls surround passages"),
])
def test_forged_approval_of_a_real_excerpt_cannot_resolve_a_different_action(query, finding):
    reader, _ = simulated_reader(finding, support=(1, 2))
    answer = ask(reader, query)
    assert answer["outcome"] == "insufficient"
    assert not answer["parts"][0]["blocks"]
    assert not answer["evidence"]


def test_feeding_finding_answers_an_open_function_question():
    reader, _ = simulated_reader("helped process food")
    answer = ask(reader, "What did Protoceratops use its cheek teeth for?")
    assert answer["parts"][0]["status"] == "answered"
    assert "cheek teeth behind it helped process food" in answer["parts"][0]["blocks"][0]["citation"]["quote"]


@pytest.mark.parametrize(("query", "finding", "slug", "required_location"), [
    ("What did the dinosaur from Tanzania use its tail for?", "tail could swing", "kentrosaurus-aethiopicus", "tanzania"),
    ("Did horned dinosaurs fight each other?", "pattern consistent", "triceratops-horridus", None),
])
def test_descriptive_reference_links_the_same_taxon_to_its_finding(query, finding, slug, required_location):
    reader, _ = simulated_reader(finding)
    result = ask(reader, query)
    part, = result["parts"]
    assert result["outcome"] == "complete"
    assert part["status"] == "source_uncertain"
    selection, finding, limit = part["blocks"]
    assert selection["filters"]["projection"] == "evidence"
    assert selection["filters"]["locations"] == ([required_location] if required_location else [])
    assert [row["slug"] for row in selection["rows"]] == [slug]
    assert finding["citation"]["evidence_id"] == limit["citation"]["evidence_id"]
    assert result["evidence"][0]["taxon_slug"] == slug


def test_descriptive_reference_does_not_relax_the_requested_event():
    reader, _ = simulated_reader("tail could swing")
    result = ask(reader, "Which animal did the dinosaur from Tanzania actually kill with a swing of its tail?")
    assert result["outcome"] == "insufficient"
    assert not result["evidence"]
