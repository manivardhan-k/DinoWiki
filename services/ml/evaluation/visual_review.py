"""Build a self-contained, rank-blind visual worksheet from the frozen review rubric."""

import argparse
import base64
import json
import re
from pathlib import Path

from dinowiki_ml.corpus import INDEX, digest
from dinowiki_ml.embeddings import atomic_output
from dinowiki_ml.paper_passages import fingerprint
from dinowiki_ml.visual_corpus import DEFAULT_ROLES, load_manifest, verified_bytes

BASE = Path(__file__).resolve().parent
RUBRIC = BASE / "visual-review.md"
RUBRIC_SHA = "440df574dc55ca8291446a710a31c92a1a9ce781888042abc0ca85e48e92fc86"
REVIEW_ROOT = INDEX.parent / "review"
UNSUPPORTED = {"V13", "V14", "V15"}


def prompts():
    raw = RUBRIC.read_bytes()
    if digest(raw) != RUBRIC_SHA:
        raise ValueError("Visual review rubric differs from its pre-ranking freeze")
    result = []
    for line in raw.decode().splitlines():
        if not re.match(r"^\| V\d{2} \|", line):
            continue
        cells = [cell.strip() for cell in line.strip("|").split("|")]
        qid = cells[0]
        source = cells[1].strip("`") if len(cells) == 3 else None
        result.append({"id": qid, "query": cells[-1], "source_view": source, "unsupported": qid in UNSUPPORTED})
    if [q["id"] for q in result] != [f"V{i:02}" for i in range(1, 19)]:
        raise ValueError("Expected the eighteen frozen prompts")
    return result


def packet():
    version, rows = load_manifest()
    if version not in RUBRIC.read_text():
        raise ValueError("The visual rubric references a different image corpus")
    return review_packet(version, rows)


def review_packet(version, rows):
    public = {r["id"]: r for r in rows if r["parent"]["role"] in DEFAULT_ROLES}
    questions = prompts()
    for q in questions:
        source = public[q["source_view"]] if q["source_view"] else None
        eligible = [key for key, r in public.items() if not source or r["parent"]["family_id"] != source["parent"]["family_id"]]
        q["eligible"] = sorted(eligible, key=lambda key: fingerprint([version, q["id"], key]))
    views = {}
    for key, row in public.items():
        parent = row["parent"]
        views[key] = {"sha256": row["sha256"], "taxon": parent["taxon"], "role": parent["role"],
                      "parent_id": parent["id"], "attribution": parent["attribution"], "license": parent["license"],
                      "rights_note": parent["rights_note"], "view": row["view"]}
    contents = {"format": 1, "corpus_version": version, "rubric_sha256": RUBRIC_SHA,
                "cohort": "public", "questions": questions, "views": views}
    return {**contents, "packet_sha256": fingerprint(contents)}, public


def worksheet(path):
    review, rows = packet()
    review["images"] = {key: base64.b64encode(verified_bytes(row)).decode("ascii") for key, row in rows.items()}
    template = (BASE / "visual_worksheet.html").read_text()
    payload = json.dumps(review, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    path.parent.mkdir(parents=True, exist_ok=True)
    with atomic_output(path) as output:
        output.write(template.replace("__PACKET_JSON__", payload).encode())
    print(f"{len(rows)} verified images · {sum(len(q['eligible']) for q in review['questions'])} judgments · {path}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=REVIEW_ROOT / "visual-review.html")
    worksheet(parser.parse_args().output)
