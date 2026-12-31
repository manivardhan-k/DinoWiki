"""Replay the frozen browser answers without a running server or model."""
import argparse
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re

ROOT = Path(__file__).parent
FIXED = ROOT / "queries/reader-fixed.jsonl"
HOLDOUT = ROOT / "queries/reader-consolidation-holdout.jsonl"
CAPTURE = ROOT / "reader-capture.jsonl"
RESULT = ROOT / "reader-scores.json"
GAP = re.compile(
    r"(?:I couldn’t find a source in DinoWiki that answers this part|"
    r"DinoWiki’s sources don’t give a verified measurement for this part|"
    r"The available fossil evidence doesn’t establish an answer to this follow-up)\. “([^”]+)”"
)
# Each tuple names required facts, source identifiers and the unsupported clause.
RUBRICS = {
    "M001": (["Utahraptor", "Gaston Quarry", "Utah,"], ["occs/single.json?id=284147"], ""),
    "M002": (["Suchomimus", "Gadoufaoua", "Niger"], ["occs/single.json?id=571960"], ""),
    "M003": (["juvenile", "Fabian", "230 cm"], ["plateosaurus-trossingensis#measurements"], ""),
    "M004": (["Dilophosaurus has the earlier", "Triceratops"],
             ["dilophosaurus-wetherilli#time-place", "triceratops-horridus#time-place"], ""),
    "M005": (["two", "bony", "sheath", "unknown"], ["carnotaurus-sastrei#"], ""),
    "M006": (["active growth", "still growing", "without fixing the eventual adult size"],
             ["#claim-dreadnoughtus-growth"], ""),
    "M007": (["Gaston Quarry", "Utah,"], ["occs/single.json?id=284147"], "color.*claw"),
    "M008": (["Diplodocus", "likely ate plants"], ["taxa/single.json?id=65917"], "hatchling.*weigh"),
    "M009": (["Ankylosaurus", "Fossil record"], ["occs/single.json?id="], "independent"),
    "M010": (["Sophie", "5.6 m"], ["stegosaurus-stenops#measurements"], "color"),
    "M011": (["Carnotaurus", "24.61–26.25 ft"], ["carnotaurus-sastrei#measurements"], "siblings"),
}
DETAILS = {
    "F037": [r"Shantungosaurus giganteus about 13\.23 t heavier", "Styracosaurus"],
    "F038": ["Sophie", "right", "45 cm"],
    "F052": ["adult.*two legs", "hatched.*four legs", "did not observe"],
    "F054": ["raised feature scales", "smaller scales", "remain unknown"],
    "F055": ["care", "nest", "difficult to establish"],
    "F058": ["sail", "remain inferred"],
    "F060": ["feathers", "hind limbs", "does not fix"],
}
ALIASES = {"mass": "mass|weigh", "color": "color|red", "sound": "loud|decibels",
           "lifespan": "years", "age at death": "at death"}


def grade(case, answer):
    links = answer["links"]
    gaps = GAP.findall(answer["text"])
    body = " ".join(GAP.sub("", answer["text"]).split())
    key = case["id"]
    if case["lane"] == "unsupported":
        return {"withheld": not body and not links and len(gaps) == 1
                and gaps[0].casefold() in case["query"].casefold()}
    terms, sources, gap = RUBRICS.get(key, (case.get("term", []), [], case.get("gap")))
    facts = {"fact " + term: term.casefold() in body.casefold() for term in terms}
    if "slugs" in case:
        paths = {"/taxa/" + slug for slug in case["slugs"]}
        facts["matching taxa"] = paths == {url for url in links if url.startswith("/taxa/")}
        for slug in case["slugs"]:
            facts[slug] = slug.split("-")[0] in body.casefold()
        if not paths:
            facts["scoped zero"] = "No matching dinosaurs in this atlas" in body and case["scope"] in body
    for url in case.get("urls", []) + case.get("site_urls", []):
        facts[url] = url in links
    for source in sources:
        facts[source] = any(source in url for url in links)
    if "regex" in case:
        for pattern in DETAILS.get(key, [case["regex"]]):
            facts[pattern] = bool(re.search(r"(?<![\d.,])" + pattern + r"(?!\d)", body, re.I))
        # The frozen rubric has the correct DOI but a mismatched PMC number.
        # sources/paper-passages.json identifies the article by both IDs.
        source = r"PMC9711522|10\.7554/eLife\.80092" if key in {"F045", "F048"} else case["source_regex"]
        facts["source"] = any(re.search(source, url, re.I) for url in links)
    facts["gap"] = not gaps
    if gap:
        facts["gap"] = len(gaps) == 1 and bool(re.search(ALIASES.get(gap, gap), gaps[0], re.I))
    return facts


def indexed(path):
    rows = list(map(json.loads, path.read_text().splitlines()))
    by_id = {row["id"]: row for row in rows}
    if len(rows) != len(by_id):
        raise ValueError(f"duplicate ID in {path}")
    return by_id


def replay():
    fixed, holdout, answers = map(indexed, (FIXED, HOLDOUT, CAPTURE))
    cases = fixed | holdout
    if len(fixed) != 100 or len(holdout) != 16 or len(cases) != 116 or cases.keys() != answers.keys():
        raise ValueError("incomplete or unmatched reader capture")
    scores, misses = {}, {}
    for key, case in cases.items():
        checks = grade(case, answers[key])
        lane = scores.setdefault(key[0] + "-" + case["lane"], Counter())
        lane.update(cases=1, passed=int(all(checks.values())), checks=len(checks), met=sum(checks.values()))
        if not all(checks.values()):
            misses[key] = [name for name, ok in checks.items() if not ok]
    return {"sha256": {p.name: sha256(p.read_bytes()).hexdigest() for p in (FIXED, HOLDOUT, CAPTURE)},
            "scores": scores, "misses": misses}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    result = replay()
    if parser.parse_args().check:
        if result != json.loads(RESULT.read_text()):
            raise SystemExit("Reader cases, capture or grades differ from the recorded result")
        print(result["scores"])
    else:
        print(json.dumps(result, indent=2, ensure_ascii=False))
