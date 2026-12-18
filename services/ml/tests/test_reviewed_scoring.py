import copy
import json

import pytest

from dinowiki_ml.corpus import INDEX, digest
from dinowiki_ml.embeddings import load_dense
from evaluation import run_reviewed as runner
from evaluation.review_labels import reviewed_rows


def synthetic_packet(version):
    shared = {"corpus_version": version, "targets": [], "expected_state": "insufficient_evidence",
              "subject_slugs": [], "category": "fixture", "answer_requirements": ["Abstain."]}
    questions = [dict(shared, id="example", split="dev", split_group="example",
                      query="What is the serial number of a fictional DinoWiki spaceship?"),
                 dict(shared, id="omitted", split="held_out", split_group="omitted", query="Unrelated fixture question")]
    return {"format": 1, "corpus_version": version, "catalog": {}, "questions": questions,
            "split_hashes": {"dev.jsonl": "fixture-dev", "held-out.jsonl": "fixture-held"}}


def finalize_fixture(root, packet):
    export = {"format": 1, "corpus_version": packet["corpus_version"], "split_hashes": packet["split_hashes"],
              "reviewer": "Synthetic test", "decisions": {"example": {"action": "accept"},
              "omitted": {"action": "exclude", "note": "Synthetic unused row."}}}
    raw = runner.encode(export)
    directory = root / f"reviewed-{digest(raw)}"
    directory.mkdir()
    (directory / "decisions.json").write_bytes(raw)
    for split, rows in reviewed_rows(packet, export).items():
        (directory / f"{split}.jsonl").write_text("".join(json.dumps(row) + "\n" for row in rows))
    return directory


def test_only_verified_finalized_labels_can_be_scored(tmp_path):
    packet = synthetic_packet("fixture")
    directory = finalize_fixture(tmp_path, packet)
    rows, info = runner.finalized_split(directory, "dev", packet)
    assert [row["id"] for row in rows] == ["example"] and info["included_queries"] == 1
    assert runner.finalized_split(directory, "held-out", packet)[1]["excluded_queries"] == 1
    (directory / "dev.jsonl").write_text("")
    with pytest.raises(ValueError, match="split differs"):
        runner.finalized_split(directory, "dev", packet)
    (directory / "decisions.json").write_text("{}")
    with pytest.raises(ValueError, match="SHA-256"):
        runner.finalized_split(directory, "dev", packet)


def test_synthetic_score_then_grade_with_real_local_service(tmp_path, monkeypatch):
    if not INDEX.is_file():
        pytest.skip("The optional Tier 1 index is not present")
    manifest = runner.current_manifest()
    if any(load_dense(manifest, model) is None for model in ("minilm", "bge")):
        pytest.skip("Both optional Tier 1 encoders are needed")
    packet = synthetic_packet(manifest["corpus_version"])
    directory = finalize_fixture(tmp_path, packet)
    monkeypatch.setattr(runner, "load_packet", lambda: packet)
    scored = runner.score(directory, "dev", output=tmp_path)
    assert scored == runner.score(directory, "dev", output=tmp_path)
    result = json.loads((scored / "benchmark.json").read_bytes())
    assert result["retrieval"]["all_positive"]["bm25"]["macro_recall_at_5"] is None
    assert result["ask"]["minilm"]["unsupported"] == 1 and result["included_queries"] == 1
    form = json.loads((scored / "answer-review.json").read_bytes())
    with pytest.raises(ValueError, match="reviewer's name"):
        runner.grade(scored, form)
    form.update(reviewer="Synthetic grader", elapsed_minutes=1)
    for row in form["cases"]:
        row["judgment"].update(acceptable=True, segment_support=[{"rating": "supported", "reason": ""} for _ in row["segments"]])
    grades = runner.grade(scored, form)
    assert all(data["acceptable"] == 1 for data in grades["summary"].values())
    changed = copy.deepcopy(form)
    changed["cases"][0]["query"] = "Altered after scoring."
    with pytest.raises(ValueError, match="differs"):
        runner.grade(scored, changed)
    form["cases"][0]["judgment"]["acceptable"] = False
    with pytest.raises(ValueError, match="failure reason"):
        runner.grade(scored, form)


def test_segment_support_counts_and_reasons(tmp_path):
    case = {"id": "fixture/case", "model": "fixture", "segments": [{"text": "Synthetic excerpt."}]}
    report = {"split": "dev", "frozen_queries": 1, "included_queries": 1, "retrieval": {}, "ask": {}}
    directory = runner.write_run(report, [case], tmp_path)
    form = json.loads((directory / "answer-review.json").read_bytes())
    form.update(reviewer="Synthetic grader", elapsed_minutes=1.5)
    form["cases"][0]["judgment"].update(acceptable=False, reason="The answer omits a limitation.",
                                        segment_support=[{"rating": "partial", "reason": "Evidence covers part of the sentence."}])
    assert runner.grade(directory, form)["summary"]["fixture"] == {"partial": 1, "acceptable": 0, "cases": 1, "segments": 1}
    form["cases"][0]["judgment"]["segment_support"] = []
    with pytest.raises(ValueError, match="Incomplete judgment"):
        runner.grade(directory, form)
