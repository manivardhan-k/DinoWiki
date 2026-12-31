import pytest

from evaluation.review_labels import key, reviewed_rows


def packet():
    catalog, rows = {}, []
    for split, label in [("dev", "one"), ("held_out", "two")]:
        target = dict(source_id="fixture", taxon_slug="test-taxon", record_type="claim",
                      locator=label, record_version="v1")
        catalog[key(target)] = {"target": target}
        rows.append(dict(id=label, split=split, split_group=label, targets=[target],
                         expected_state="answerable", subject_slugs=["test-taxon"],
                         answer_requirements=["Quote the source."]))
    return dict(format=1, corpus_version="test-fixture", split_hashes={"dev": "a", "held-out": "b"},
                questions=rows, catalog=catalog)


def test_finalize_synthetic_accept_correct_and_exclude_without_modifying_drafts():
    p = packet()
    decisions = {"one": {"action": "accept"}, "two": {
        "action": "correct", "note": "The fixture lacks this measurement.", "outcome": "insufficient_evidence",
        "target_keys": [], "requirements": ["Abstain."]}}
    export = dict(format=1, corpus_version=p["corpus_version"], split_hashes=p["split_hashes"],
                  reviewer="fixture", decisions=decisions)
    rows = reviewed_rows(p, export)
    assert rows["held-out"][0]["targets"] == [] and p["questions"][1]["targets"]
    assert rows["dev"][0]["review_action"] == "accept"
    decisions["two"] = {"action": "exclude", "note": "Ambiguous fixture question."}
    assert reviewed_rows(p, export)["held-out"] == []
    for invalid in [None, [], {"action": "exclude"}, {"action": "correct", "note": "Overlap.",
                    "outcome": "answerable", "requirements": ["Use fixture."],
                    "target_keys": [next(iter(p["catalog"]))]}]:
        decisions["two"] = invalid
        with pytest.raises(ValueError):
            reviewed_rows(p, export)
    del decisions["two"]
    with pytest.raises(ValueError, match="Every frozen query"):
        reviewed_rows(p, export)
