"""Prepare a local human review packet and validate its exported decisions."""

import argparse
import hashlib
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from dinowiki_ml.corpus import INDEX, build_records, dossier_path, load_sources

BASE = Path(__file__).resolve().parent
REVIEW_ROOT = INDEX.parent / "review"
SPLITS = ("dev", "held-out")
OUTCOMES = ("answerable", "insufficient_evidence", "taxon_lookup")


def key(target):
    return "|".join(str(target[k] or "") for k in (
        "source_id", "taxon_slug", "record_type", "locator", "record_version"))


def load_packet():
    sources = load_sources()
    freeze = json.loads((BASE / "split-freeze.json").read_bytes())
    if sources.version != freeze["corpus_version"]:
        raise ValueError("The source corpus differs from the label freeze.")
    questions, catalog = [], {}
    for split in SPLITS:
        raw = (BASE / "queries" / f"{split}.jsonl").read_bytes()
        if hashlib.sha256(raw).hexdigest() != freeze["split_hashes"][f"{split}.jsonl"]:
            raise ValueError(f"{split} draft digest differs from the freeze.")
        questions.extend(json.loads(line) for line in raw.splitlines())
    for row in build_records(sources):
        kind = "dossier_field" if row.record_type == "field" else row.record_type
        target = dict(source_id=row.source_path, taxon_slug=row.taxon_slug, record_type=kind,
                      locator=row.locator, record_version=None if kind == "taxon" else row.record_version)
        catalog[key(target)] = dict(target=target, title=row.title, text=row.search_text)
    for slug, dossier in sources.dossiers.items():
        target = dict(source_id=dossier_path(slug), taxon_slug=slug, record_type="dossier_field",
                      locator="/localities", record_version=dossier["recordVersion"])
        catalog[key(target)] = dict(target=target, title="Localities", text=" · ".join(dossier["localities"]))
    if any(key(t) not in catalog for row in questions for t in row["targets"]):
        raise ValueError("An original target cannot be resolved to a frozen source.")
    return {"format": 1, "corpus_version": sources.version, "split_hashes": freeze["split_hashes"],
            "questions": questions, "catalog": catalog}


def reviewed_rows(packet, delivery):
    if (not isinstance(delivery, dict) or delivery.get("format") != 1 or delivery.get("corpus_version") != packet["corpus_version"]
            or delivery.get("split_hashes") != packet["split_hashes"]):
        raise ValueError("The decisions do not match this frozen packet.")
    reviewer = delivery.get("reviewer")
    if not isinstance(reviewer, str) or not reviewer.strip():
        raise ValueError("Identify the human reviewer.")
    decisions = delivery.get("decisions")
    if not isinstance(decisions, dict) or set(decisions) != {q["id"] for q in packet["questions"]}:
        raise ValueError("Every frozen query needs a decision before finalization.")
    rows, groups = {s: [] for s in SPLITS}, {}
    for original in packet["questions"]:
        qid = original["id"]
        decision = decisions[qid]
        action = decision.get("action") if isinstance(decision, dict) else None
        if action not in ("accept", "correct", "exclude"):
            raise ValueError(f"Missing decision for {qid}.")
        note = decision.get("note", "")
        if not isinstance(note, str) or (action != "accept" and not note.strip()):
            raise ValueError(f"Explain the correction or exclusion for {qid}.")
        if action == "exclude":
            continue
        row = original.copy()
        if action == "correct":
            outcome = decision.get("outcome")
            keys = decision.get("target_keys")
            requirements = decision.get("requirements")
            if (outcome not in OUTCOMES or not isinstance(keys, list)
                    or any(not isinstance(k, str) or k not in packet["catalog"] for k in keys)
                    or len(keys) != len(set(keys)) or bool(keys) != (outcome != "insufficient_evidence")
                    or not isinstance(requirements, list) or not requirements
                    or not all(isinstance(s, str) and s.strip() for s in requirements)):
                raise ValueError(f"Invalid corrected judgment for {qid}.")
            targets = [packet["catalog"][k]["target"] for k in keys]
            if any((t["record_type"] == "taxon") != (outcome == "taxon_lookup") for t in targets):
                raise ValueError(f"Wrong target type for {qid}.")
            row.update(expected_state=outcome, targets=targets, answer_requirements=requirements)
            if targets:
                row["subject_slugs"] = sorted({t["taxon_slug"] for t in targets})
        split = row["split"].replace("_", "-")
        # Both paraphrases and taxon-level targets must stay together across splits.
        protected = [("original", row["split_group"])]
        protected += [(t["taxon_slug"], t["locator"] if t["record_type"] == "claim" else "taxon-level")
                      for t in row["targets"]]
        for group in protected:
            if groups.setdefault(group, split) != split:
                raise ValueError(f"Correction for {qid} would cause overlap between splits.")
        row.update(review_status="human_reviewed", reviewer=reviewer.strip(), review_action=action, review_note=note)
        rows[split].append(row)
    return rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("decisions", type=Path, nargs="?", help="An exported, completed human review.")
    args = parser.parse_args()
    packet = load_packet()
    REVIEW_ROOT.mkdir(parents=True, exist_ok=True)
    if args.decisions is None:
        payload = json.dumps(packet, ensure_ascii=False).replace("<", "\\u003c")
        html = (BASE / "review_labels.html").read_text().replace("__PACKET_JSON__", payload)
        target = REVIEW_ROOT / "label-review.html"
        target.write_text(html)
        print(f"{len(packet['questions'])} questions for independent review: {target}")
        return
    raw = args.decisions.read_bytes()
    rows = reviewed_rows(packet, json.loads(raw))
    target = REVIEW_ROOT / ("reviewed-" + hashlib.sha256(raw).hexdigest())
    if target.exists():
        raise SystemExit(f"This export was already finalized at {target}.")
    with TemporaryDirectory(dir=REVIEW_ROOT) as temp:
        out = Path(temp) / "reviewed"
        out.mkdir()
        (out / "decisions.json").write_bytes(raw)
        for split, items in rows.items():
            (out / f"{split}.jsonl").write_text("".join(json.dumps(r) + "\n" for r in items))
        out.rename(target)
    print(f"Finalized review: {target}")


if __name__ == "__main__":
    main()
