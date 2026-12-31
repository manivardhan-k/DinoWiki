import pytest

from evaluation.compare_fusion import compare_run
from evaluation.metrics import abstention_metrics, paired_interval, ranking_metrics, sample_composition, target_matches
from evaluation.run_reviewed import render_report


def unit(locator, kind="field", slug="example", version="1.0.0"):
    return {"source_path": "data/taxa/records/example.json", "taxon_slug": slug,
            "record_type": kind, "record_version": version, "locator": locator}


def label(locator):
    return {"source_id": "data/taxa/records/example.json", "taxon_slug": "example",
            "record_type": "dossier_field", "record_version": "1.0.0", "locator": locator}


def test_sample_counts_share_paraphrase_groups_and_count_multi_subject_questions_once():
    positive = {"subject_slugs": ["b", "a", "a"], "split_group": "shared", "expected_state": "answerable"}
    unknown = {"subject_slugs": [], "split_group": "ambiguous", "expected_state": "insufficient_evidence"}
    result = sample_composition([positive, positive, unknown])
    assert result["questions"] == 3 and result["split_groups"] == 2
    other, pair = result["by_subject"]
    assert other["taxa"] == [] and other["insufficient_evidence"] == 1
    assert pair == {"taxa": ["a", "b"], "questions": 2, "split_groups": 1, "answerable": 2,
                    "taxon_lookup": 0, "insufficient_evidence": 0}
    assert sample_composition([]) == {"questions": 0, "split_groups": 0, "by_subject": []}


def test_multiple_localities_count_once_and_partial_target_recall_is_visible():
    targets = [label("/localities"), label("/discovery")]
    rows = [unit("/localities/0"), unit("/localities/1"), unit("/summary"), unit("/diet"),
            unit("/measurements/0"), unit("/discovery")]
    assert ranking_metrics(targets, rows) == {
        "target_ranks_at_10": [1, 6], "hit_at_5": 1, "recall_at_5": .5, "rr_at_10": 1}
    assert not target_matches(targets[0], unit("/localities/0", slug="other"))
    assert not target_matches(targets[0], unit("/localities/0", version="1.0.1"))
    assert not target_matches(targets[0], unit("/localitiesX"))


def test_missing_target_and_cutoff_are_scored_as_zero():
    row = ranking_metrics([label("/discovery")], [unit("/summary")]*10 + [unit("/discovery")])
    assert row["recall_at_5"] == row["rr_at_10"] == row["hit_at_5"] == 0
    with pytest.raises(ValueError):
        ranking_metrics([], [])


def test_paired_resampling_keeps_paraphrases_together():
    rows = [{"split_group": group, "methods": {"a": {"rr": 1}, "b": {"rr": .5}}}
            for group in ["same-claim", "same-claim", "another-claim"]]
    result = paired_interval(rows, "a", "b", "rr")
    assert result["groups"] == 2 and result["queries"] == 3
    assert result["mean_difference"] == .5 and result["interval_95"] == [.5, .5]


def test_paired_report_keeps_opposing_query_results_even_when_group_means_tie():
    rows = [{"id": query, "split_group": group, "methods": {"dense": {"rr_at_10": value}, "bm25": {"rr_at_10": .5}}}
            for query, group, value in [("first", "paired", 1), ("second", "paired", 0), ("third", "other", .5)]]
    values = paired_interval(rows, "dense", "bm25", "rr_at_10")
    assert (values["wins"], values["ties"], values["losses"]) == (1, 1, 1)
    assert values["query_differences"] == [{"id": "first", "difference": .5}, {"id": "second", "difference": -.5},
                                           {"id": "third", "difference": 0}]
    assert values["mean_difference"] == 0 and values["interval_95"] == [0, 0]
    empty = paired_interval([], "dense", "bm25", "rr_at_10")
    assert empty["query_differences"] == [] and empty["draws"] == 0
    report = render_report({"split": "dev", "included_queries": 3, "frozen_queries": 3, "retrieval": {}, "ask": {},
                            "paired_differences_vs_bm25": {"dense": {"rr_at_10": values}, "empty": {"rr_at_10": empty}}})
    assert "| dense | RR@10 | 3 | 2 | 1 | 1 | 1 | 0.0000 | 0.000 to 0.000 |" in report
    assert "| empty | RR@10 | 0 | 0 | 0 | 0 | 0 | — | — |" in report


def test_fusion_comparison_pairs_named_queries_and_records_a_changed_citation():
    def run(rows, citations):
        return {"retrieval": {}, "ask": {"minilm": {}},
                "retrieval_by_query": [{"id": key, "split_group": key, "methods": {
                    "minilm_hybrid": {"recall_at_5": value, "rr_at_10": value}}} for key, value in rows],
                "ask_by_query": {"minilm": [{"id": key, "abstained": False, "cited_ids": [value]}
                                           for key, value in citations]}}

    baseline = run([("first", 0), ("second", 1)], [("first", "a"), ("second", "b")])
    trial = run([("second", 1), ("first", 1)], [("second", "b"), ("first", "c")])
    result = compare_run(trial, baseline, "minilm")
    deltas = result["paired_vs_default"]["recall_at_5"]
    assert deltas["wins"] == deltas["ties"] == 1 and deltas["losses"] == 0
    change, = result["changed_ask_citations_or_abstentions"]
    assert change["id"] == "first" and change["default"]["cited_ids"] == ["a"] and change["candidate"]["cited_ids"] == ["c"]


def test_abstention_precision_and_recall_have_different_denominators():
    rows = [{"expected_state": state, "abstained": abstained, "target_cited": False}
            for state, abstained in [("answerable", True), ("answerable", True),
                                     ("insufficient_evidence", True), ("insufficient_evidence", False)]]
    score = abstention_metrics(rows)
    assert score["abstention_precision"] == pytest.approx(1/3)
    assert score["abstention_recall"] == .5 and score["unsupported_answered"] == 1
