"""Compare rank-fusion constants on the frozen development split through the local service."""

from contextlib import nullcontext
from functools import partial
from unittest.mock import patch

from dinowiki_ml.corpus import INDEX
from dinowiki_ml.paper_passages import write_json
from dinowiki_ml.retrieval import DEFAULT_RRF_CONSTANT, reciprocal_rank_fusion
from evaluation.metrics import paired_interval
from evaluation.run_development import current_manifest, development_queries, evaluate


def fusion_setting(constant):
    if constant == DEFAULT_RRF_CONSTANT:
        return nullcontext()
    # Only the evaluation process changes the constant. The running atlas keeps its normal ranking.
    return patch("dinowiki_ml.retrieval.reciprocal_rank_fusion", partial(reciprocal_rank_fusion, constant=constant))


def compare_run(result, baseline, model):
    method = f"{model}_hybrid"
    reference_ranks = {row["id"]: row for row in baseline["retrieval_by_query"]}
    pairs = []
    for row in result["retrieval_by_query"]:
        reference = reference_ranks[row["id"]]
        pairs.append({"id": row["id"], "split_group": row["split_group"],
                      "methods": {"candidate": row["methods"][method], "default": reference["methods"][method]}})

    reference_answers = {row["id"]: row for row in baseline["ask_by_query"][model]}
    changed_answers = []
    for answer in result["ask_by_query"][model]:
        reference = reference_answers[answer["id"]]
        if (answer["abstained"], answer["cited_ids"]) != (reference["abstained"], reference["cited_ids"]):
            changed_answers.append({"id": answer["id"], "default": reference, "candidate": answer})

    return {"retrieval": {scope: methods[method] for scope, methods in result["retrieval"].items()},
            "paired_vs_default": {metric: paired_interval(pairs, "candidate", "default", metric)
                                  for metric in ("recall_at_5", "rr_at_10")},
            "ask": result["ask"][model], "changed_ask_citations_or_abstentions": changed_answers}


def measure():
    manifest = current_manifest()
    queries, split_hash = development_queries(manifest["corpus_version"])
    baseline = evaluate(manifest, queries)
    report = {"split": "dev", "review_status": "ai_draft_pending_human_review", "dev_sha256": split_hash,
              "corpus_version": manifest["corpus_version"], "records": len(manifest["records"]),
              "model_revisions": baseline["model_revisions"], "sample_composition": baseline["sample_composition"],
              "default_constant": DEFAULT_RRF_CONSTANT, "by_constant": {}}
    for constant in dict.fromkeys((DEFAULT_RRF_CONSTANT, 10, 100)):
        result = baseline
        if constant != DEFAULT_RRF_CONSTANT:
            with fusion_setting(constant):
                result = evaluate(manifest, queries)
        report["by_constant"][str(constant)] = {model: compare_run(result, baseline, model)
                                               for model in baseline["model_revisions"]}
    return report


if __name__ == "__main__":
    path = INDEX.parent / "development-rank-fusion.json"
    write_json(path, measure())
    print(path)
