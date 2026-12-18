"""Keep the visitor's original wording and resolve independent parts."""

import re
from dataclasses import dataclass
from .answers import Question, question_scope
from .measurements import MASS, PARTS, STAGES, requires_measurement
from .reader_contracts import Topic
from .reader_facts import CatalogQuery, catalog_request
from .reader_query import RULES, catalog_projection, catalog_text, corrected_subject

INTERROGATIVE = re.compile(RULES["question_start"], re.I)
SPLIT = re.compile(r"(?:[?;]\s*|,?\s+and\s+(?:also\s+)?)(?=" + INTERROGATIVE.pattern + ")", re.I)
PRONOUN = re.compile(RULES["pronoun"], re.I)
COLOR_HYPOTHESIS = re.compile(RULES["skin_appearance"], re.I)
SHARED_CONSTRAINT = re.compile(RULES["shared_constraint"], re.I)
SPECIFIC = re.compile(RULES["specific_subject"] + r"|\b(?:" + "|".join(STAGES.values()) + r")\b", re.I)
BODY_PART = re.compile(r"\b(?:" + "|".join(PARTS.values()) + r")\b", re.I)
SKIN = re.compile(r"\b(?:skin|integument|scaly|scales?|scaled)\b", re.I)


@dataclass(frozen=True)
class Part:
    id: str
    span: str
    query: str
    subjects: tuple[str, ...]
    topic: Topic
    scope: Question
    ambiguous_reference: bool = False


def topic_for(query: str) -> Topic:
    text = query.lower()
    if MASS.search(text):
        return "mass"
    if requires_measurement(text) or re.search(r"\b(?:how (?:big|tall|long)|body size)\b", text):
        if not re.search(r"\b(?:how long ago|how long did .*live)\b", text):
            return "size"
    if COLOR_HYPOTHESIS.search(text):
        return "color"
    if SKIN.search(text):
        return "skin"
    if re.search(r"\bwhere (?:on|along|inside)\b|\b(?:mount|skeleton) on display\b", text):
        return "anatomy"
    if re.search(r"\b(?:where|country|countries|sites?|quarr(?:y|ies)|mine|localit(?:y|ies)|continent)\b|\bfrom\b(?!\s+(?:an? |the )?eggs?\b)", text):
        return "place"
    if re.search(r"\b(?:period|when|years ago|era|overlap in time)\b", text):
        return "age"
    if re.search(r"\b(?:eat|ate|eating|feed|fed|diet|food|predators?)\b", text):
        return "diet"
    if re.search(r"\b(?:kind|type|group|classified)\b", text):
        return "group"
    return "other"


def split_question(query: str):
    spans = [span.strip().rstrip("?,;").rstrip() for span in SPLIT.split(query)]
    if len(spans) > 6 or not all(spans) or (len(spans) > 1 and any(
        not INTERROGATIVE.match(span) for span in spans
    )):
        return [query]
    return spans


def independent_parts(query, sources, *, facts=None) -> list[Part]:
    spans = split_question(query)
    # A site name can be supplied by the location answer when it identifies
    # one documented site of the requested kind.
    if facts and len(spans) == 2 and re.fullmatch(RULES["site_name_followup"], catalog_text(query)):
        subjects = tuple(question_scope(spans[0], sources).named_subjects)
        if len(subjects) == 1:
            lookup = catalog_request(query, facts, subjects)
            if isinstance(lookup, CatalogQuery) and lookup.filters.fact == "place":
                spans = [query]
    if len(spans) > 1 and not question_scope(query, sources).named_subjects:
        _, projection, single = catalog_projection(catalog_text(query))
        if projection and not single:
            spans = [query]
    # A conjunction inside a list or comparison can qualify the whole request.
    if len(spans) > 1:
        first = spans[0]
        if SHARED_CONSTRAINT.search(first) or (
            first.lower().startswith("how many ") and len(question_scope(first, sources).named_subjects) != 1
        ):
            spans = [query]
    parts = []
    earlier: tuple[str, ...] = ()
    ambiguous = False
    for index, span in enumerate(spans):
        text = span if len(spans) > 1 else query
        scope = question_scope(text, sources)
        subjects = tuple(sorted(scope.named_subjects))
        # Spelling corrections help the catalog only. The evidence reader
        # still requires an unambiguous name in the resolved question.
        if not subjects and (correction := corrected_subject(span, sources.taxa)):
            subjects = (correction,)
        if subjects:
            ambiguous = False
        elif len(earlier) == 1 and PRONOUN.search(span):
            # A species name alone cannot carry a stage, specimen or measured
            # object into a new request. Refuse to silently broaden the scope.
            prior = spans[index - 1]
            # Scales are skin. A question about their colour can use the
            # skin evidence, including a source that says pigment is unknown.
            anatomy = re.sub(r"\bscales?\b", "", prior, flags=re.I) if COLOR_HYPOTHESIS.search(span) else prior
            ambiguous = ambiguous or bool(SPECIFIC.search(prior) or re.search(RULES["named_individual"], prior)
                or BODY_PART.search(anatomy) and re.search(RULES["object_pronoun"], span, re.I))
            subjects = earlier
            text += " " + sources.taxa[earlier[0]]["scientificName"]
            scope = question_scope(text, sources)
        parts.append(Part("p" + str(index + 1), span, text, subjects, topic_for(span), scope, ambiguous))
        earlier = subjects
    return parts
