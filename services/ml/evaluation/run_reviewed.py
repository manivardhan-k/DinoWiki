"""Score a finalized label review and collect independent judgments of answer support."""

import argparse
import json
import math
from collections import Counter, defaultdict
from pathlib import Path
from tempfile import TemporaryDirectory

from dinowiki_ml.corpus import INDEX, ROOT, digest
from dinowiki_ml.embeddings import atomic_output
from dinowiki_ml.evidence import verified_segments
from evaluation.review_labels import SPLITS, load_packet, reviewed_rows
from evaluation.run_development import current_manifest, evaluate

OUTPUT = INDEX.parent / "evaluation"


def encode(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, indent=2) + "\n").encode()


def finalized_split(directory, split, packet=None):
    raw = (directory / "decisions.json").read_bytes()
    receipt = digest(raw)
    if directory.name != f"reviewed-{receipt}":
        raise ValueError("The finalized directory does not match the SHA-256 of its decisions.")
    delivery = json.loads(raw)
    packet = load_packet() if packet is None else packet
    expected = reviewed_rows(packet, delivery)[split]
    saved = (directory / f"{split}.jsonl").read_bytes()
    if [json.loads(line) for line in saved.splitlines()] != expected:
        raise ValueError("The finalized split differs from the validated reviewer decisions.")
    total = sum(q["split"].replace("_", "-") == split for q in packet["questions"])
    return expected, {"split": split, "corpus_version": packet["corpus_version"],
                      "review_status": "human_reviewed", "label_reviewer": delivery["reviewer"].strip(),
                      "label_review_sha256": receipt, "reviewed_split_sha256": digest(saved),
                      "original_split_sha256": packet["split_hashes"][f"{split}.jsonl"],
                      "frozen_queries": total, "included_queries": len(expected), "excluded_queries": total - len(expected)}


def implementation_hash():
    files = ["lib/search/search.ts", "services/ml/uv.lock", "services/ml/evaluation/atlas-names.mjs"]
    files += [f"services/ml/dinowiki_ml/{name}.py" for name in
              ("answers", "contracts", "corpus", "embeddings", "evidence", "main", "retrieval")]
    files += [f"services/ml/evaluation/{name}.py" for name in ("metrics", "review_labels", "run_development", "run_reviewed")]
    return digest(encode({name: digest((ROOT / name).read_bytes()) for name in files}))


def display(value, places=3):
    return "—" if value is None else f"{value:.{places}f}"


def paired_table(comparisons):
    lines = ["| Method | Metric | Queries | Groups | Wins | Ties | Losses | Mean difference | 95% interval |",
             "| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |"]
    for method, metrics in comparisons.items():
        for metric, values in metrics.items():
            interval = values["interval_95"]
            bounds = " to ".join(display(value) for value in interval) if interval else "—"
            name = {"recall_at_5": "Recall@5", "rr_at_10": "RR@10"}[metric]
            lines.append(f"| {method} | {name} | {values['queries']} | {values['groups']} | {values['wins']} | "
                         f"{values['ties']} | {values['losses']} | {display(values['mean_difference'], 4)} | {bounds} |")
    return lines


def render_report(result):
    lines = [f"# Reviewed {result['split']} evaluation", "",
             f"The reviewer retained {result['included_queries']} of {result['frozen_queries']} frozen questions.",
             "", "## Retrieval", "", "| Cohort | Method | Hit in first five | Mean target recall at 5 | MRR at 10 |",
             "|---|---|---:|---:|---:|"]
    for cohort, methods in result["retrieval"].items():
        for name, metrics in methods.items():
            lines.append(f"| {cohort} | {name} | {metrics['hits_at_5']}/{metrics['queries']} | "
                         f"{display(metrics['macro_recall_at_5'])} | {display(metrics['mrr_at_10'])} |")
    if comparisons := result.get("paired_differences_vs_bm25"):
        lines.extend(["", "## Paired retrieval differences from BM25", "",
                      "Each positive-target question contributes one difference per metric. A win means the method "
                      "scored higher than BM25 on that question. The 95% bootstrap interval resamples whole split "
                      "groups. The benchmark JSON records each question’s difference before rounding.", "",
                      *paired_table(comparisons)])
    lines.extend(["", "## Ask", "", "| Encoder | Answerable with expected citation | Unsupported answered | "
                  "Abstention precision | Abstention recall | Verifiable segments |", "|---|---:|---:|---:|---:|---:|"])
    for name, metrics in result["ask"].items():
        quotes = result["quote_verification"][name]
        lines.append(f"| {name} | {metrics['answerable_target_cited']}/{metrics['answerable']} | "
                     f"{metrics['unsupported_answered']}/{metrics['unsupported']} | {display(metrics['abstention_precision'])} | "
                     f"{display(metrics['abstention_recall'])} | {quotes['verified']}/{quotes['segments']} |")
    lines.extend(["", "The quote check measures literal source agreement. Independent reviewers grade factual support and "
                  "whether an answer meets its requirements in the answer review packet."])
    if result["split"] == "held-out" and result["included_queries"] < 20:
        lines.extend(["", "Fewer than 20 held-out questions remain. Treat these outcomes as indicative."])
    if composition := result.get("sample_composition"):
        lines.extend(["", "## Sample by labeled subject", "",
                      f"{composition['questions']} retained questions cover {composition['split_groups']} frozen split groups. "
                      "A question with several subjects is counted once under their combination.",
                      "", "| Labeled subject | Questions | Groups | Answerable | Name lookup | Insufficient evidence |",
                      "| --- | ---: | ---: | ---: | ---: | ---: |"])
        for row in composition["by_subject"]:
            subjects = " + ".join(row["taxa"]) or "Unspecified"
            lines.append(f"| {subjects} | {row['questions']} | {row['split_groups']} | {row['answerable']} | "
                         f"{row['taxon_lookup']} | {row['insufficient_evidence']} |")
    return "\n".join(lines) + "\n"


def answer_form(run_id, cases):
    return {"run_id": run_id, "reviewer": "", "elapsed_minutes": None,
            "cases": [{**case, "judgment": {"acceptable": None, "reason": "",
                      "segment_support": [{"rating": None, "reason": ""} for _ in case["segments"]]}} for case in cases]}


def write_run(result, cases, output=OUTPUT, *, report_renderer=render_report):
    key = digest(encode([result, cases]))
    target = output / f"{result['split']}-{key}"
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as temporary:
        draft = Path(temporary) / "run"
        draft.mkdir()
        (draft / "benchmark.json").write_bytes(encode(result))
        (draft / "report.md").write_text(report_renderer(result))
        (draft / "answer-review.json").write_bytes(encode(answer_form(key, cases)))
        try:
            draft.rename(target)
        except OSError:
            if not target.is_dir() or any((target / file.name).read_bytes() != file.read_bytes() for file in draft.iterdir()):
                raise
    return target


def score(directory, split, *, output=OUTPUT):
    rows, info = finalized_split(directory, split)
    manifest = current_manifest()
    if info["corpus_version"] != manifest["corpus_version"]:
        raise ValueError("The index changed after the labels were reviewed.")
    cases = []
    result = evaluate(manifest, rows, answer_cases=cases)
    result.update(info, implementation_sha256=implementation_hash())
    checks = {name: {"segments": 0, "verified": 0} for name in result["model_revisions"]}
    for case in cases:
        counters = checks[case["model"]]
        for segment in case["segments"]:
            counters["segments"] += 1
            counters["verified"] += verified_segments([segment], case["evidence"], extractive=case["answer_mode"] == "extractive")
    result["quote_verification"] = checks
    return write_run(result, cases, output)


def grade(directory, completed):
    if not isinstance(completed, dict):
        raise ValueError("Expected a completed answer review form.")
    result = json.loads((directory / "benchmark.json").read_bytes())
    original = json.loads((directory / "answer-review.json").read_bytes())
    cases = [{k: v for k, v in row.items() if k != "judgment"} for row in original["cases"]]
    run_id = digest(encode([result, cases]))
    if directory.name != f"{result['split']}-{run_id}" or completed.get("run_id") != run_id:
        raise ValueError("The grades do not belong to this evaluation run.")
    reviewer, minutes = completed.get("reviewer"), completed.get("elapsed_minutes")
    if (not isinstance(reviewer, str) or not reviewer.strip() or type(minutes) not in (float, int)
            or not math.isfinite(minutes) or minutes <= 0):
        raise ValueError("Supply the answer reviewer's name and positive elapsed minutes.")
    received = completed.get("cases")
    if not isinstance(received, list) or len(received) != len(cases):
        raise ValueError("Every answer case requires a judgment.")
    counts = defaultdict(Counter)
    grades = {}
    for case, given in zip(cases, received, strict=True):
        if not isinstance(given, dict) or {k: v for k, v in given.items() if k != "judgment"} != case:
            raise ValueError("A question, source, segment or case order differs from the scored outputs.")
        judgment = given.get("judgment")
        if not isinstance(judgment, dict):
            raise ValueError(f"Missing judgment for {case['id']}.")
        accepted, reason, support = (judgment.get(k) for k in ("acceptable", "reason", "segment_support"))
        if (type(accepted) is not bool or not isinstance(support, list) or len(support) != len(case["segments"])
                or not isinstance(reason, str) or (not accepted and not reason.strip())):
            raise ValueError(f"Incomplete judgment or missing failure reason for {case['id']}.")
        for segment in support:
            if not isinstance(segment, dict):
                raise ValueError(f"Missing segment assessment for {case['id']}.")
            label, explanation = segment.get("rating"), segment.get("reason")
            if (label not in ("supported", "partial", "unsupported") or not isinstance(explanation, str)
                    or (label != "supported" and not explanation.strip())):
                raise ValueError(f"Each segment needs a rating and each support failure needs a reason for {case['id']}.")
            counts[case["model"]][label] += 1
        counts[case["model"]].update({"acceptable": int(accepted), "cases": 1, "segments": len(support)})
        grades[case["id"]] = judgment
    return {"run_id": run_id, "reviewer": reviewer.strip(), "elapsed_minutes": minutes,
            "summary": dict(counts), "judgments": grades}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    measure = commands.add_parser("score")
    measure.add_argument("finalized_review", type=Path)
    measure.add_argument("--split", choices=SPLITS, required=True)
    judging = commands.add_parser("grade")
    judging.add_argument("run_directory", type=Path)
    judging.add_argument("completed_form", type=Path)
    args = parser.parse_args()
    if args.command == "score":
        print(score(args.finalized_review, args.split))
        return
    completed = json.loads(args.completed_form.read_bytes())
    report = grade(args.run_directory, completed)
    raw = encode(report)
    path = args.run_directory / f"answer-grades-{digest(raw)}.json"
    with atomic_output(path) as output:
        output.write(raw)
    print(path)


if __name__ == "__main__":
    main()
