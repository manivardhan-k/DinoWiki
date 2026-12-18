from copy import deepcopy

import pytest

from evaluation.score_visual import IDENTITY, measures, parent_coverage, summarize, validate
from dinowiki_ml.visual_corpus import VIEWS
from evaluation.visual_review import review_packet


def packet():
    rows = []
    for index in range(1, 4):
        parent = {
            "id": f"example-{index}", "family_id": str(index), "taxon": "a" if index < 3 else "b",
            "role": "illustrative_life" if index == 2 else "specimen_mount", "attribution": "fixture",
            "license": None, "rights_note": "Synthetic worksheet",
        }
        for view in VIEWS:
            rows.append({"id": f"example-{index}--{view}", "parent": parent, "view": view, "sha256": "0" * 64})
    return review_packet("synthetic", rows)


def test_worksheet_roles_family_exclusion_shuffling_and_review_identity():
    review, public = packet()
    assert len(public) == 18
    assert len({row["parent"]["id"] for row in public.values()}) == 3
    assert all(row["parent"]["role"] != "draft_candidate" for row in public.values())
    by_id = {q["id"]: q for q in review["questions"]}
    assert sum(len(q["eligible"]) for q in by_id.values()) == 306
    assert set(by_id["V01"]["eligible"]) == set(by_id["V02"]["eligible"]) == set(public)
    assert by_id["V01"]["eligible"] != by_id["V02"]["eligible"]
    for q in (by_id["V16"], by_id["V17"], by_id["V18"]):
        family = public[q["source_view"]]["parent"]["family_id"]
        assert len(q["eligible"]) == 12
        assert all(public[key]["parent"]["family_id"] != family for key in q["eligible"])
    decision = {"judgment": "uncertain", "reason": "Synthetic test entry."}
    delivery = {**{k: review[k] for k in IDENTITY}, "reviewer": "test fixture", "minutes": 1,
                "decisions": {"V16": {by_id["V16"]["eligible"][0]: decision}}}
    assert validate(review, delivery) == delivery["decisions"]
    for changes in ({"minutes": True}, {"minutes": 0}, {"minutes": float("nan")}, {"reviewer": "  "},
                    {"corpus_version": "stale"}, {"decisions": {}}, {"decisions": {"V21": {}}},
                    {"decisions": {"V16": {by_id["V16"]["source_view"]: decision}}}):
        with pytest.raises(ValueError):
            validate(review, {**delivery, **changes})
    partial = deepcopy(delivery)
    next(iter(partial["decisions"]["V16"].values()))["reason"] = " "
    with pytest.raises(ValueError, match="Finish the judgment"):
        validate(review, partial)


def test_parent_coverage_counts_each_angle_and_partial_judgment_under_its_model():
    review, public = packet()
    question = next(q for q in review["questions"] if q["source_view"])
    view = question["eligible"][0]
    coverage = parent_coverage(review, public, {question["id"]: {view: {"judgment": "uncertain"}}})
    assert (coverage["parent_models"], coverage["model_families"], coverage["taxa"]) == (3, 3, 2)
    parents = coverage["by_parent"]
    assert all((p["views"], p["source_image_queries"], p["eligible_pairs"]) == (6, 1, 102) for p in parents.values())
    assert sum(p["judged_pairs"] for p in parents.values()) == 1
    assert parents[public[view]["parent"]["id"]]["uncertain_pairs"] == 1
    assert parents[public[question["source_view"]]["parent"]["id"]]["judged_pairs"] == 0


def test_partial_uncertain_and_empty_positives_control_the_metric_denominators():
    eligible = list("abcdef")
    top = list("abcde")
    votes = {k: {"judgment": "yes" if k in "af" else "no"} for k in eligible}
    full = measures(eligible, top, votes)
    assert (full["precision_at_5"], full["recall_at_5"]) == (1 / 5, 1 / 2)
    outside = measures(eligible, top, {k: votes[k] for k in top})
    assert outside["precision_at_5"] == 1 / 5 and outside["recall_at_5"] is None
    uncertain = measures(eligible, top, {**votes, "a": {"judgment": "uncertain"}})
    assert uncertain["precision_at_5"] is None and uncertain["recall_at_5"] is None
    empty = measures(eligible, top, {k: {"judgment": "no"} for k in eligible})
    assert empty["precision_at_5"] == 0 and empty["recall_at_5"] is None and empty["confirmed_empty_positive_set"]
    grouped = summarize([full, outside, uncertain, empty])
    assert grouped["precision_at_5"]["defined_queries"] == 3
    assert grouped["recall_at_5"]["defined_queries"] == 1
    assert grouped["uncertain_pairs"] == grouped["confirmed_empty_positive_sets"] == 1
    for bad in (list("abcda"), list("abcdfg")[:4], list("abcdn")):
        with pytest.raises(ValueError):
            measures(eligible, bad, votes)
