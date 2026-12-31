"""Assemble a saved research record from existing evidence, without another lookup."""
from functools import cache
import json
from pathlib import Path
import re

from .research_sources import DINOSAUR

# Prefer specific anatomy and observable evidence over an incidental mention.
# Each group can contribute a different aspect of the topic.
TOPICS = {
    "fossils": (
        r"\b(?:holotype|type specimen|known from|known only|preserved|remains consist|fossils? include|partial skeleton|bonebed|fossili[sz]ed remains)\b",
        r"\b(?:specimens?|skeletons?|fossil remains|recovered|excavated|braincase|fossils?)\b",
    ),
    "measurements": (
        r"\b(?:length|long|body mass|weighed|weighing|tall)\b",
    ),
    "anatomy": (
        r"\b(?:snout|muzzle|teeth|skull|jaws?|horns?|crests?|beak|dentition|face|nasal|tooth|frill)\b",
        r"\b(?:neck|spines?|limbs?|tail|arms?|hands?|claws?|legs?|feet|fingers?|armor|armour|feathers?|vertebrae|bipedal|quadrupedal)\b",
    ),
    "behavior": (
        r"\b(?:diet|carnivor\w*|herbivor\w*|prey|hun\w*ing|feeding|fed on|predator\w*|chew\w*|browse[dr]?|fish|piscivor\w*|bite marks|gastroliths?|graz\w+|scaveng\w+)\b",
        r"\b(?:behavior|behaviour|forag\w*|brood\w*|nests?|herds?|defen[cs]e|courtship|mating|social|locomotion|walked|swimming|head movements)\b",
    ),
    "discovery": (
        r"\b(?:discovered|unearthed|excavations?|expedition|first found|first described|named and described|first remains)\b",
        r"\b(?:genus name|specific name|named (?:for|after|in|by)|generic name|the name|type species|formally described)\b",
    ),
    "uncertainty": (
        r"\b(?:unknown|unclear|uncertain|controvers\w+|poorly known|debate[ds]?|disputed|disagreement|not known|no direct evidence|whether|cannot be determined|remains elusive|remains unresolved|poor preservation|possible functions|speculated|no consensus)\b",
    ),
    "setting": (
        r"\b(?:floodplain\w*|rivers?|forests?|dunes?|arid|humid|climate|seasonal|desert|lakes?|shoreline|lagoons?|coastal|environment|habitat|woodlands?|delta|swamps?|sediments?)\b",
        r"\b(?:formation|basin|locality|deposits|million years ago|sedimentary rocks)\b",
    ),
}
PATTERNS = {key: tuple(re.compile(pattern, re.I) for pattern in patterns)
            for key, patterns in TOPICS.items()}

# Avoid dropping the reader into a comparison, an incomplete quotation or a
# study's methods section with no indication of what was found.
INCOMPLETE = re.compile(
    r"^(?:In contrast|As a result|By contrast|For example|Similarly|However|Instead|Earlier|Additionally|The authors|The new|One of the|Most other|The specimen was assigned|The lizards|The first expedition|"
    r"This|These|Those|They|Their|He|She|We|Our|Also|Another|Other|Furthermore|Thus|Accordingly|"
    r"In addition|Therefore|The former|The latter|Nevertheless|Here we)\b|\b(?:Fig\.|et al\.$|see above|"
    r"this (?:paper|study|clade|formation|site|locality|may)|further speculated|thus|similar striations|the authors judged|our (?:study|analysis|results)|we (?:tested|found|investigated))\b", re.I)
SIZE = re.compile(r"\d\s*(?:m|meters?|metres?|kg|kilograms?|tonnes?|tons?)\b", re.I)
PART = re.compile(r"\b(?:skull|jaw|tooth|femur|spine|vertebra\w*|humerus|rib|bone|tibia|snout|claw|horn|neck|tail)s?\b", re.I)
STOP = set("a an in which was and is or the its it that with of at this as by on from to are were".split())


# A mention of a locality in an etymology paragraph is not a habitat account.
HEADINGS = {
    "anatomy": r"description|anatomy|appearance|morphology",
    "behavior": r"pala?eobiology|diet|feeding|behaviou?r|locomotion",
    "setting": r"pala?eoecology|pala?eoenvironment|distribution|habitat",
    "discovery": r"discovery|history|naming|etymology",
}


def article_topic(row):
    if row["source"].startswith("Wikipedia · "):
        heading = row["source"].split(" · ")[2:]
        return next((k for k, pattern in HEADINGS.items() if re.search(pattern, " ".join(heading), re.I)), None)
    return None


def reference(row):
    ref = {key: row[key] for key in ("source", "credit", "url", "accessed")}
    if ref["source"].startswith("Wikipedia · "):
        ref["source"] = " · ".join(ref["source"].split(" · ")[:2])
    return ref


def tokens(text):
    return set(re.findall(r"[a-z0-9]+", text.lower())) - STOP


def usable(name, row):
    body = row["body"]
    if (not 40 <= len(body) <= 380 or not body[0].isupper() or not body.endswith(".")
            or body.count("(") != body.count(")") or INCOMPLETE.search(body)
            or "http" in body or "==" in body or "<" in body or "[]" in body):
        return False
    if " " in name:
        # A redirected genus article may discuss several different species.
        genus, species = name.split()
        specific = rf"\b(?:{genus}|{genus[0]}\.)\s+{species}\b"
        if not re.search(specific, body, re.I) and not (
                row["kind"] == "Study" and name in row["source"]):
            return False
    return True


def topical_score(key, body, named):
    """Drop common false matches, e.g. a museum display as animal behavior."""
    def has(pattern):
        return re.search(pattern, body, re.I)

    if key == "measurements" and (not SIZE.search(body) or PART.search(body) or not named):
        return None
    if key == "anatomy" and has(r"\b(?:found|discovered|known from|holotype|named|specimens?|fragmentary|type material|referred material|formation)\b"):
        return None
    if key == "behavior" and (has(r"\b(?:exhibit|mounted|speculated|trap|possible functions|assemblages?|formation)\b")
                              or not (named or body.startswith(("It ", "Its ")))):
        return None
    if key == "uncertainty" and (not named or "at first" in body.lower()):
        return None
    if key == "discovery":
        if not named and not has(r"\b(?:18|19|20)\d{2}\b|(?:generic|genus|specific) name"):
            return None
        if has(r"was named|first discovered|formally described|was discovered|in \d{4}|named after"):
            return 4
    if key == "setting":
        if has(r"\b(?:named|name|filmed|predators?|specimens?|skeleton|excavat\w*|bonebed)\b"):
            return None
        if has(r"formation|basin|floodplain|forest|river|deposited"):
            return 4
    if key == "fossils" and SIZE.search(body):
        return None
    if key == "fossils" and has(r"holotype|known from|bonebed|fossili[sz]ed remains"):
        return 4
    return 0


def extract(name, rows, facts, sites):
    """Rank standalone, cited sentences. Never infer missing details from a relative."""
    genus = name.split()[0]
    named = re.compile(r"\b" + genus + r"\b", re.I)
    pool = []
    for position, row in enumerate(r for r in rows if r["kind"] in ("Excerpt", "Study")):
        if not usable(name, row):
            continue
        body = row["body"]
        match = named.search(body)
        study = row["kind"] == "Study"
        if study and not match:
            continue
        if re.search(r"\b[A-Z][a-z]+(?:saurus|raptor|mimus|ceratops|titan|venator)\b", body[:match.start()] if match else body):
            continue
        # Favor the introductory summary, papers about this animal, and complete thoughts.
        score = 5 * bool(match) + 3 * study + 4 * (position < 16) + 2 * (position < 32)
        score += 3 * bool(named.match(body)) - 2 * (len(body) > 260)
        pool.append((score, row, tokens(body), bool(match), article_topic(row)))

    used = [tokens(row["body"]) for row in facts.values() if row["kind"] == "Overview"]
    result = {}
    for topic, patterns in PATTERNS.items():
        if topic == "measurements" and {"Length", "Weight"} & facts.keys():
            continue
        for pattern in patterns:
            best = None
            for score, row, words, mentions, heading in pool:
                if heading and topic in HEADINGS:
                    if topic != heading:
                        continue
                    score += 5
                body = row["body"]
                if not pattern.search(body) or any(len(words & seen) / max(1, min(len(words), len(seen))) > .60
                                                   for seen in used):
                    continue
                if topic in ("anatomy", "behavior") and SIZE.search(body) and "Length" in facts:
                    continue
                bonus = topical_score(topic, body, mentions)
                if bonus is None:
                    continue
                if best is None or score + bonus > best[0]:
                    best = score + bonus, row, words
            if best:
                _, row, words = best
                used.append(words)
                result.setdefault(topic, []).append({"body": row["body"], "excerpt": True,
                                                      "references": [reference(row)]})
                if topic in ("fossils", "setting") and (len(row["body"]) >= 170 or (topic == "setting" and sites)):
                    break
    return result


@cache
def notes():
    path = Path(__file__).resolve().parents[1] / "sources" / "research-notes.json"
    return {name: record for record in json.loads(path.read_text()) for name in record["subjects"]}


def sections(name, rows, facts, sites):
    # Notes are keyed by the exact taxon and are only served after the user's
    # saved record has been found. Other profiles use the same section format.
    record = notes().get(name)
    result = {} if record and PATTERNS.keys() <= record["sections"].keys() else extract(name, rows, facts, sites)
    if record:
        for key, paragraphs in record["sections"].items():
            result[key] = [{"body": text, "excerpt": False,
                            "references": [record["sources"][ref] for ref in refs]}
                           for text, refs in paragraphs]
    return result


def build_profile(saved, rows):
    facts, studies, sites = {}, {}, {}
    # Older caches can contain articles about a namesake. Check across the
    # paper, since individual sentences may refer to anatomy alone.
    relevant = {row["url"] for row in rows if row["kind"] == "Study"
                and DINOSAUR.search(row["source"] + " " + row["body"])}
    rows = [row for row in rows if row["kind"] != "Study" or row["url"] in relevant]
    for row in rows:
        kind = row["kind"]
        if kind == "Study":
            if saved["name"].lower() in row["source"].lower():
                studies.setdefault(row["url"], dict(row))
        elif kind == "Locality":
            sites.setdefault(row["body"], dict(row))
        elif kind not in ("Excerpt", "Type species"):
            fact = dict(row)
            if fact["source"] == "Paleobiology Database":
                if fact["body"].startswith("NO_"):
                    continue
                if kind == "Classification":
                    fact["body"] = fact["body"].replace(" in the family NO_FAMILY_SPECIFIED.", ".")
            facts.setdefault(kind, fact)
    if "Period" in facts:
        # The directory and the fossil database can disagree on subdivisions.
        # In that case retain the explicitly labeled fossil interval instead.
        period = facts["Period"]["body"].lower().replace("mid ", "middle ")
        intro = facts["Overview"]["body"].lower() if "Overview" in facts else ""
        epoch = re.search(r"\b(?:early|middle|late) (?:triassic|jurassic|cretaceous)\b", intro)
        if epoch and epoch[0] != period and "First fossil interval" in facts:
            facts.pop("Period")
        else:
            facts.pop("First fossil interval", None)
    localities = list(sites.values())[:3]
    return {**saved, "facts": list(facts.values()), "studies": list(studies.values())[:3],
            "sites": localities, "sections": sections(saved["name"], rows, facts, localities)}
