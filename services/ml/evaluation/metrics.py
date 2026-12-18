"""Source-level metrics for the frozen DinoWiki judgments."""

import random
from collections import Counter, defaultdict
from statistics import mean


def sample_composition(queries):
    groups = defaultdict(list)
    for q in queries:
        groups[tuple(sorted(set(q["subject_slugs"])))].append(q)
    by_subject = []
    for subjects, rows in sorted(groups.items()):
        states = Counter(q["expected_state"] for q in rows)
        by_subject.append({"taxa": list(subjects), "questions": len(rows),
                           "split_groups": len({q["split_group"] for q in rows}),
                           "answerable": states["answerable"], "taxon_lookup": states["taxon_lookup"],
                           "insufficient_evidence": states["insufficient_evidence"]})
    return {"questions": len(queries), "split_groups": len({q["split_group"] for q in queries}),
            "by_subject": by_subject}


def target_matches(target, record):
    kind = {"dossier_field": "field"}.get(target["record_type"], target["record_type"])
    if (target["source_id"], target["taxon_slug"], kind) != (
            record["source_path"], record["taxon_slug"], record["record_type"]):
        return False
    if target["record_version"] is not None and target["record_version"] != record["record_version"]:
        return False
    locator = target["locator"]
    return (record["locator"] == locator or
            (kind == "field" and locator == "/localities" and record["locator"].startswith("/localities/")))


def ranking_metrics(targets, records):
    """One target is one source unit. Multiple hits on one unit count once."""
    if not targets:
        raise ValueError("Ranking metrics require at least one judged target.")
    ranks = [next((i for i, row in enumerate(records[:10], 1) if target_matches(t, row)), None)
             for t in targets]
    first = min((rank for rank in ranks if rank is not None), default=None)
    hits = sum(rank is not None and rank <= 5 for rank in ranks)
    return {"target_ranks_at_10": ranks, "hit_at_5": int(hits > 0),
            "recall_at_5": hits / len(targets), "rr_at_10": 1 / first if first else 0}


def summarize(rows):
    return {"queries": len(rows), "hits_at_5": sum(r["hit_at_5"] for r in rows),
            "macro_recall_at_5": mean(r["recall_at_5"] for r in rows) if rows else None,
            "mrr_at_10": mean(r["rr_at_10"] for r in rows) if rows else None}


def paired_interval(rows, candidate, baseline, metric, draws=2000, seed=42):
    """Resample complete target groups with replacement, retaining paired query differences."""
    groups = defaultdict(list)
    query_differences = []
    for row in rows:
        difference = row["methods"][candidate][metric] - row["methods"][baseline][metric]
        groups[row["split_group"]].append(difference)
        query_differences.append({"id": row.get("id"), "difference": difference})
    blocks = list(groups.values())
    differences = [d for block in blocks for d in block]
    summary = {"queries": len(rows), "groups": len(blocks), "seed": seed, "query_differences": query_differences,
               "wins": sum(d > 0 for d in differences), "ties": sum(d == 0 for d in differences),
               "losses": sum(d < 0 for d in differences)}
    if not rows:
        return {**summary, "mean_difference": None, "interval_95": None, "draws": 0}
    rng = random.Random(seed)
    samples = []
    for _ in range(draws):
        deltas = [d for group in rng.choices(blocks, k=len(blocks)) for d in group]
        samples.append(mean(deltas))
    samples.sort()
    return {**summary, "mean_difference": mean(differences),
            "interval_95": [samples[int(.025 * (draws-1))], samples[int(.975 * (draws-1))]],
            "draws": draws}


def abstention_metrics(rows):
    positive = [r for r in rows if r["expected_state"] == "insufficient_evidence"]
    answerable = [r for r in rows if r["expected_state"] == "answerable"]
    abstained = [r for r in rows if r["abstained"]]
    correct = sum(r["abstained"] for r in positive)
    return {"unsupported": len(positive), "unsupported_answered": len(positive)-correct,
            "abstained": len(abstained), "correct_abstentions": correct,
            "abstention_precision": correct / len(abstained) if abstained else None,
            "abstention_recall": correct / len(positive) if positive else None,
            "answerable": len(answerable), "answerable_answered": sum(not r["abstained"] for r in answerable),
            "answerable_target_cited": sum(r["target_cited"] for r in answerable)}
