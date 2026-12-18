"""Evaluate local CLIP results using an independent reviewer's exported visual judgments."""

import argparse
import json
import math
from collections import Counter
from pathlib import Path
from statistics import mean

from dinowiki_ml.corpus import digest
from dinowiki_ml.paper_passages import fingerprint, write_json
from dinowiki_ml.visual_corpus import DEFAULT_ROLES, verified_bytes
from dinowiki_ml.visual_embeddings import SIGNATURE, get_visual_encoder, load_index, rank_views, similar
from evaluation.visual_review import REVIEW_ROOT, packet

IDENTITY = ("format", "packet_sha256", "corpus_version", "rubric_sha256", "cohort")


def unique_fields(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"Duplicate field in visual review: {key}")
        result[key] = value
    return result


def validate(review, delivery):
    if not isinstance(delivery, dict) or any(delivery.get(key) != review[key] for key in IDENTITY):
        raise ValueError("The export does not match the frozen visual worksheet")
    reviewer = delivery.get("reviewer")
    minutes = delivery.get("minutes")
    if (not isinstance(reviewer, str) or not reviewer.strip() or type(minutes) not in (int, float)
            or not math.isfinite(minutes) or minutes <= 0):
        raise ValueError("Enter the reviewer's name and positive elapsed minutes")
    groups = {q["id"]: set(q["eligible"]) for q in review["questions"]}
    decisions = delivery.get("decisions")
    if not isinstance(decisions, dict) or not decisions.keys() <= groups.keys():
        raise ValueError("Unknown question in the visual review")
    count = 0
    for qid, group in decisions.items():
        if not isinstance(group, dict) or not group.keys() <= groups[qid]:
            raise ValueError(f"Unknown or ineligible view for {qid}")
        for view_id, entry in group.items():
            if (not isinstance(entry, dict) or entry.get("judgment") not in ("yes", "no", "uncertain")
                    or not isinstance(entry.get("reason"), str) or not entry["reason"].strip()):
                raise ValueError(f"Finish the judgment and reason for {qid} / {view_id}")
            count += 1
    if not count:
        raise ValueError("The export has no independent judgments to score")
    return decisions


def measures(eligible, ranked_ids, judgments):
    order = ranked_ids[:5]
    if (len(order) != min(5, len(eligible)) or len(set(order)) != len(order)
            or not set(order) <= set(eligible) or not judgments.keys() <= set(eligible)):
        raise ValueError("Returned views or judgments differ from the eligible candidate set")
    votes = {key: row["judgment"] for key, row in judgments.items()}
    all_counts = Counter(votes.values())
    known = sum(votes.get(key) in ("yes", "no") for key in order)
    hits = sum(votes.get(key) == "yes" for key in order)
    fully_resolved = len(votes) == len(eligible) and not all_counts["uncertain"]
    return {
        "eligible": len(eligible), "judged": len(votes), "unjudged": len(eligible) - len(votes),
        "uncertain": all_counts["uncertain"], "yes": all_counts["yes"], "no": all_counts["no"],
        "top5_resolved": known, "top5_positive": hits, "top5": order,
        "precision_at_5": hits / len(order) if order and known == len(order) else None,
        "recall_at_5": hits / all_counts["yes"] if fully_resolved and all_counts["yes"] else None,
        "confirmed_empty_positive_set": fully_resolved and all_counts["yes"] == 0,
    }


def summarize(cases):
    stats = {"queries": len(cases), "eligible_pairs": sum(c["eligible"] for c in cases),
             "judged_pairs": sum(c["judged"] for c in cases), "uncertain_pairs": sum(c["uncertain"] for c in cases),
             "confirmed_empty_positive_sets": sum(c["confirmed_empty_positive_set"] for c in cases)}
    for key in ("precision_at_5", "recall_at_5"):
        values = [c[key] for c in cases if c[key] is not None]
        stats[key] = {"macro": mean(values) if values else None, "defined_queries": len(values)}
    return stats


def rankings(review, public):
    version, rows, vectors = load_index()
    if version != review["corpus_version"]:
        raise ValueError("CLIP index and review packet reference different corpora")
    for row in public.values():
        verified_bytes(row)
    encoder = get_visual_encoder()
    orders = {}
    for question in review["questions"]:
        view_id = question["source_view"]
        if view_id:
            hits = similar(rows, vectors, view_id, DEFAULT_ROLES, 5, leave_family_out=True)
        else:
            vector, _ = encoder.text(question["query"])
            hits = rank_views(rows, vectors, vector, DEFAULT_ROLES, 5)
        orders[question["id"]] = [hit["id"] for hit in hits]
    return orders


def evaluate(review, decisions, orders):
    cases = []
    for q in review["questions"]:
        qid = q["id"]
        cohort = "image_family_held_out" if q["source_view"] else "text"
        if q["unsupported"]:
            cohort = "unsupported_text"
        metrics = measures(q["eligible"], orders[qid], decisions.get(qid, {}))
        cases.append({"id": qid, "cohort": cohort, **metrics})
    return cases, {key: summarize([c for c in cases if c["cohort"] == key])
                   for key in ("text", "image_family_held_out", "unsupported_text")}


def parent_coverage(review, public, decisions):
    parents = {}
    for view in public.values():
        parent = view["parent"]
        row = parents.setdefault(parent["id"], {"taxon": parent["taxon"], "family_id": parent["family_id"],
                                 "views": 0, "source_image_queries": 0, "eligible_pairs": 0,
                                 "judged_pairs": 0, "uncertain_pairs": 0})
        row["views"] += 1
    for q in review["questions"]:
        if source := q["source_view"]:
            parents[public[source]["parent"]["id"]]["source_image_queries"] += 1
        judgments = decisions.get(q["id"], {})
        for view_id in q["eligible"]:
            row = parents[public[view_id]["parent"]["id"]]
            row["eligible_pairs"] += 1
            if view_id in judgments:
                row["judged_pairs"] += 1
                row["uncertain_pairs"] += int(judgments[view_id]["judgment"] == "uncertain")
    return {"parent_models": len(parents), "model_families": len({p["family_id"] for p in parents.values()}),
            "taxa": len({p["taxon"] for p in parents.values()}), "by_parent": parents}


def score(path):
    review, public = packet()
    raw = path.read_bytes()
    delivery = json.loads(raw, object_pairs_hook=unique_fields)
    decisions = validate(review, delivery)
    cases, cohorts = evaluate(review, decisions, rankings(review, public))
    result = {key: review[key] for key in IDENTITY}
    result.update(encoder=SIGNATURE, reviewer=delivery["reviewer"].strip(), minutes=delivery["minutes"],
                  review_export_sha256=digest(raw), decisions=decisions, cases=cases, cohorts=cohorts,
                  parent_coverage=parent_coverage(review, public, decisions))
    target = REVIEW_ROOT / f"visual-scores-{fingerprint(result)}.json"
    write_json(target, result)
    return target


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("export", type=Path)
    print(score(parser.parse_args().export))
