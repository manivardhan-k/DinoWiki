"""Replay the museum's profile questions against its local extractive reader.

From the project root run python3 docs/benchmarks/profile-coverage.py
with a provisioned reader on the default port. Only calls /health and
/ask/reader/v2. The results check source agreement, not scientific truth.
"""

from collections import Counter
import json
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[2]
BASE = "http://127.0.0.1:8765"


def load(path):
    return json.loads((ROOT / path).read_text(encoding="utf-8"))


def request(path, payload=None):
    data = None if payload is None else json.dumps(payload).encode()
    req = Request(BASE + path, data=data, headers={"Content-Type": "application/json"})
    with urlopen(req, timeout=22) as response:
        return json.load(response)


def questions(name):
    genus = name.split()[0]
    return {
        "diet": [f"What did {genus} eat?", f"What did {name} feed on?"],
        "when": [f"When did {name} live?", f"When was {genus} alive?"],
        "where": [f"Where did {genus} live?", f"Where were {name} fossils found?"],
        "length": [f"How long was {genus}?", f"What was the body length of {name}?"],
        "mass": [f"How much did {genus} weigh?", f"How heavy was {name}?"],
        "overview": [f"What did {genus} look like?"],
    }


def agrees(topic, result, record, summary):
    """Check single-subject evidence for the 11 question forms in this probe."""
    slug = record["slug"]
    part, = result["parts"]
    if part["subjects"] != [slug]:
        return False
    block, = part["blocks"]
    if topic == "overview":
        citation = block["citation"]
        return citation["quote"] == summary and citation["evidence_id"] == result["evidence"][0]["id"]
    if topic in ("diet", "when", "where"):
        row, = block["rows"]
        if row["slug"] != slug:
            return False
        if topic == "where":
            sites = {s["id"] for s in record["sites"]}
            return bool(sites) and set(row["site_ids"]) == sites
        field = "diet" if topic == "diet" else "age"
        fact, = [f for f in record["facts"] if f["topic"] == field]
        return bool(fact["sources"]) and row["fact_ids"] == [fact["id"]]
    answer = block["answer"]
    value, = answer["measurement"]["values"]
    evidence, = answer["evidence"]
    return (
        answer["measurement"]["label"] == "body " + topic
        and value["evidence_id"] == evidence["id"]
        and evidence["taxon_slug"] == slug
        and value["value_text"] in evidence["text"]
        and all(s["quote"] in evidence["text"] for s in answer["segments"])
    )


def main():
    health = request("/health")
    facts = load("services/ml/.artifacts/reader-facts.json")
    version = load("data/taxa/reader-facts-version.json")
    if (health["reader_v2"]["mode"] != "extract"
            or health["reader_v2"]["facts_version"] != version["facts"]
            or facts["digest"] != version["facts"]
            or health["corpus_version"] != version["atlas"]
            or health["literature_version"] != load("services/ml/sources/paper-passages.json")["version"]):
        raise SystemExit("The reader, facts and source versions must match this extract-mode build.")
    dossiers = load("data/taxa/research-dossiers.json")["records"]
    dossiers.extend(load(p) for p in (ROOT / "data/taxa/records").glob("*.json"))
    summaries = {d["slug"]: d["summary"] for d in dossiers}
    records = [r for r in facts["records"] if not r["archived"]]
    complete, matches, errors = Counter(), Counter(), []
    count = checks = pairs = 0
    for record in records:
        slug = record["slug"]
        for topic, prompts in questions(record["scientificName"]).items():
            responses = []
            for prompt in prompts:
                count += 1
                result = request("/ask/reader/v2", {"query": prompt, "request_id": f"profile{count}"})
                responses.append((result["outcome"], result["parts"][0]["blocks"]))
                if result["outcome"] == "complete":
                    if agrees(topic, result, record, summaries[slug]):
                        checks += 1
                    else:
                        errors.append([slug, topic, prompt])
            if all(outcome == "complete" for outcome, _ in responses):
                complete[topic] += 1
            if len(prompts) == 2:
                pairs += 1
                matches[topic] += int(responses[0] == responses[1])
    print(json.dumps({
        "versions": {**version, "literature": health["literature_version"]},
        "profiles": len(records), "prompts": count, "complete_profiles": complete,
        "paired_questions": pairs, "matching_pairs": matches,
        "source_checks_passed": checks, "source_mismatches": errors,
    }, indent=2))
    if errors or checks != count or sum(matches.values()) != pairs or len(records) != 50:
        raise SystemExit("Coverage or source agreement differs from the museum checkpoint.")


if __name__ == "__main__":
    main()
