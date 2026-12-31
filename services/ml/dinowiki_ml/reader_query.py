"""Small shared rules for request framing and conservative name correction."""

import json
import re
import unicodedata
from pathlib import Path

RULES = json.loads(Path(__file__).with_name("reader_query_rules.json").read_text(encoding="utf-8"))
GLOSSARY = json.loads(Path(__file__).with_name("reader_glossary.json").read_text(encoding="utf-8"))
GLOSSARY_TERMS = {alias: key for key, entry in GLOSSARY["entries"].items() for alias in entry["aliases"]}
CLEANUP = [(re.compile(pattern), replacement) for pattern, replacement in RULES["cleanup"]]
NAME_SLOTS = tuple(map(re.compile, RULES["name_slots"]))
AGE_OPERATIONS = ("period", "overlap", "earlier", "later")


def normalize(text: str) -> str:
    normalized = unicodedata.normalize("NFKD", text.lower())
    return " ".join("".join(
        "" if unicodedata.category(char).startswith("M") else
        " " if unicodedata.category(char)[0] in "PS" else char
        for char in normalized
    ).split())


def catalog_text(question):
    text = normalize(question)
    for pattern, replacement in CLEANUP:
        text = pattern.sub(replacement, text)
    return " ".join(text.split())


def same_edit(left, right):
    short, long = sorted((left, right), key=len)
    if short == long or len(long) - len(short) > 1:
        return False
    index = next((i for i, letter in enumerate(short) if letter != long[i]), len(short))
    if len(short) < len(long):
        return short[index:] == long[index + 1:]
    return (short[index + 1:] == long[index + 1:] or (
        short[index:index + 2] == long[index:index + 2][::-1] and short[index + 2:] == long[index + 2:]))


def subject_token(text):
    return next((match[1] for pattern in NAME_SLOTS if (match := pattern.fullmatch(text))), None)


def corrected_subject(question, taxa):
    token = subject_token(catalog_text(question))
    if token is None:
        return None
    matches = set()
    for slug, taxon in taxa.items():
        scientific = taxon["scientificName"]
        aliases = (scientific.split()[0], taxon.get("commonName") or "", *taxon["aliases"])
        for alias in map(normalize, aliases):
            if re.fullmatch(r"[a-z]{5,}", alias) and same_edit(token, alias):
                matches.add(slug)
    return next(iter(matches)) if len(matches) == 1 else None


def age_operation(text, subject_count):
    if not subject_count and re.fullmatch(RULES["oldest"], text):
        return "oldest"
    if subject_count != 2:
        return None
    if re.fullmatch(RULES["coexistence"], text):
        return "overlap"
    if order := re.fullmatch(RULES["timeline"], text):
        oldest_first = order[1].startswith("oldest")
        return "earlier" if oldest_first == (order[2] == "first") else "later"
    prompt = " ".join(re.sub(RULES["age_framing"], " ", text).split())
    for operation in AGE_OPERATIONS:
        candidate = re.sub(r"\bor\b", "", prompt).strip() if text.startswith("which ") and operation in {"earlier", "later"} else prompt
        if re.fullmatch(RULES[operation], candidate):
            return operation
    return None


def catalog_projection(text):
    if listed := re.fullmatch(RULES["list_diet"], text):
        return listed[1], "diet", False
    if referred := re.fullmatch(RULES["descriptive_diet"], text):
        return "which dinosaurs " + referred[1], "diet", True
    return text, None, False


def example_size(text, groups):
    match = next((result for pattern in RULES["size_examples"] if (result := re.fullmatch(pattern, text))), None)
    if not match:
        return None
    dimension, description, unit = match.groups()
    group = re.sub(r" (?:dinosaurs?|dinos?|species)$", "", description)
    return (dimension, group, unit) if group in groups else None


def reference_scope(text, groups, places):
    """Split only a verified noun phrase from its still-unchecked predicate."""
    if match := re.fullmatch(RULES["reference_start"], text):
        starter, remaining = match.groups()
        if boundary := re.fullmatch(r"(.+?) (?:from|found in) (.+)", remaining):
            noun, tail = boundary.groups()
            label = re.sub(r" (?:dinosaur|dino)$", "", noun)
            if label in groups or noun in {"dinosaur", "dino"}:
                for place in sorted(places, key=lambda phrase: (-len(phrase), phrase)):
                    if tail.startswith(place + " "):
                        return "which " + noun + " from " + place, starter, tail[len(place) + 1:], False
    if match := re.fullmatch(RULES["group_example_start"], text):
        starter, remaining = match.groups()
        for group in sorted(groups, key=lambda phrase: (-len(phrase), phrase)):
            for phrase in (group + " dinosaurs", group + " dinos"):
                if remaining.startswith(phrase + " "):
                    return "which " + phrase, starter, remaining[len(phrase) + 1:], True
    return None


def glossary_terms(text):
    for pattern in GLOSSARY["phrases"]:
        if match := re.fullmatch(pattern, text):
            ids = [GLOSSARY_TERMS.get(term) for term in match.groups()]
            if all(ids) and len(set(ids)) == len(ids):
                return ids
    return None
