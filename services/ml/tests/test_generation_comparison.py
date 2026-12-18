import copy
import json

import httpx
import pytest

from evaluation import compare_generation as compare
from evaluation.run_reviewed import grade, write_run

SOURCE = {"id": "fixture-claim", "taxon_name": "Fixture taxon", "review_layer": "reviewed_dossier",
          "record_type": "claim", "text": "A fracture is visible.", "competing_interpretation": "The cause is unknown."}
SEGMENT = {"text": SOURCE["text"], "quote": SOURCE["text"], "evidence_id": SOURCE["id"]}
QUESTION = {"id": "test", "query": "What can the fracture show?", "expected_state": "answerable",
            "answer_requirements": ["Preserve the limitation."]}
ANSWER = {"evidence": [SOURCE], "closest_evidence": [], "segments": [SEGMENT], "insufficient_evidence": False,
          "answer_mode": "extractive"}


def mock_runtime(respond, observed):
    def handle(request):
        payload = json.loads(request.content)
        observed.append(payload)
        candidate = respond(json.loads(payload["messages"][1]["content"])["evidence"])
        return httpx.Response(200, json={"message": {"content": json.dumps(candidate)}})
    return httpx.Client(base_url="http://127.0.0.1", transport=httpx.MockTransport(handle))


def test_only_context_changes_and_reference_labels_never_reach_the_model(tmp_path):
    def respond(records):
        return {"insufficient_evidence": False, "segments": [SEGMENT if records else
                {"text": "A claim from prior knowledge.", "evidence_id": "", "quote": ""}]}

    calls = []
    with mock_runtime(respond, calls) as runtime:
        cases = compare.comparison(QUESTION, ANSWER, 1, [{"id": "reviewer-only"}], runtime, first=False)
    a, b = copy.deepcopy(calls)
    first, second = [json.loads(x["messages"].pop()["content"]) for x in (a, b)]
    assert a == b and first.pop("evidence") == [] and second.pop("evidence")[0]["id"] == SOURCE["id"]
    assert first == second == {"question": QUESTION["query"]}
    assert "reviewer-only" not in json.dumps(calls)
    assert cases[1]["verified_quotes"] == 1 and cases[2]["verified_quotes"] is None
    assert cases[1]["delivered_mode"] == "citation_checked_candidate" and cases[2]["delivered_segments"] == []
    summary = compare.summarize(cases)
    assert summary["without_context"]["model_calls"] == 1 and summary["extractive"]["model_calls"] == 0

    result = {"split": "public", "review_status": "synthetic", "questions": 1, "arms": summary}
    directory = write_run(result, cases, tmp_path, report_renderer=compare.render)
    form = json.loads((directory / "answer-review.json").read_bytes())
    form.update(reviewer="Synthetic tester", elapsed_minutes=2)
    for case in form["cases"]:
        case["judgment"].update(acceptable=False, reason="Fixture omission.",
                                segment_support=[{"rating": "partial", "reason": "Fixture omission."}])
    assert grade(directory, form)["summary"]["without_context"]["partial"] == 1
    form["cases"][1]["segments"][0]["text"] = "Changed after scoring"
    with pytest.raises(ValueError, match="differs"):
        grade(directory, form)


def test_model_failure_false_citations_and_gate_abstention_are_counted_separately():
    calls = []
    bad = {"insufficient_evidence": False, "segments": [{**SEGMENT, "evidence_id": "absent"}]}
    with mock_runtime(lambda records: bad if records else {}, calls) as runtime:
        rows = compare.comparison(QUESTION, ANSWER, 9, [], runtime, first=True)
    assert rows[1]["segments"] == bad["segments"] and rows[1]["verified_quotes"] == 0
    assert rows[1]["delivered_segments"] == ANSWER["segments"] and rows[1]["delivered_mode"] == "extractive_fallback"
    assert rows[2]["candidate_state"] == "invalid_output"
    none = {**ANSWER, "evidence": [], "segments": [], "insufficient_evidence": True, "answer_mode": "insufficient_evidence"}
    calls.clear()
    with mock_runtime(lambda records: bad, calls) as runtime:
        rows = compare.comparison({**QUESTION, "expected_state": "insufficient_evidence"}, none, 3, [], runtime, first=True)
    totals = compare.summarize(rows)
    assert len(calls) == 1 and totals["with_context"]["model_calls"] == 0
    assert totals["with_context"]["unsupported_abstained"] == 1
    assert totals["without_context"]["unsupported_answered"] == 1


def test_runtime_error_is_recorded_without_substituting_an_answer_for_the_control():
    def fail(request):
        raise httpx.ConnectError("fixture", request=request)
    with httpx.Client(transport=httpx.MockTransport(fail), base_url="http://127.0.0.1") as runtime:
        rows = compare.comparison(QUESTION, ANSWER, 3, [], runtime, first=True)
    assert all(r["candidate_state"] == "runtime_error" for r in rows[1:])
    assert rows[1]["delivered_segments"] == [SEGMENT] and rows[2]["delivered_segments"] == []


def test_truncated_reply_falls_back_even_when_its_first_segment_verifies():
    def truncated(request):
        value = json.dumps({"insufficient_evidence": False, "segments": [SEGMENT]})
        return httpx.Response(200, json={"message": {"content": value}, "done_reason": "length"})
    with httpx.Client(transport=httpx.MockTransport(truncated), base_url="http://127.0.0.1") as runtime:
        rows = compare.comparison(QUESTION, ANSWER, 1, [], runtime, first=True)
    assert rows[1]["candidate_state"] == "output_limit" and rows[1]["verified_quotes"] == 1
    assert rows[1]["delivered_mode"] == "extractive_fallback"


def test_held_out_scoring_requires_a_finalized_label_export_before_any_corpus_access(monkeypatch):
    monkeypatch.setattr(compare, "current_manifest", lambda: pytest.fail("unexpected source access"))
    with pytest.raises(ValueError, match="Independent finalized labels"):
        compare.run(split="held-out")
