"""Match anatomical descriptions against direct claims for each species."""

import re

from .evidence import resolve
from .measurements import ACCESSION
from .retrieval import ranked, terms, words

QUERY_PREFIX = re.compile(
    r"^(?:(?:which|what|show me|list|any) )?(?:dinosaurs?|dinos?|species)"
    r"(?: that)? (?:(?:with|have|has|had|are|were|was) )?"
)
UNSUPPORTED_OPERATORS = re.compile(
    r"\b(?:or|nor|not|no|without|except|excluding|outside|always|never|only|least|most|more|less|than|"
    r"biggest|largest|smallest|fastest|heaviest|longest|tallest)\b"
)
QUALIFIED_SOURCE = re.compile(r"\b(?:no|not|never|without|lacks?|may|might|possible|unknown|uncertain)\b", re.I)
NUMBER_WORDS = dict(zip("one two three four five six seven eight nine ten".split(), map(str, range(1, 11))))
NUMBER_PATTERN = "|".join(NUMBER_WORDS) + r"|\d+"
POSITION_FORMS = {"over": "above", "under": "below", "end": "tip"}
WORD_FORMS = {
    "horned": "horn", "frilled": "frill", "feathered": "feather",
    "scaly": "scale", "scaled": "scale", "spiked": "spike",
    "fingered": "finger", "toed": "toe", "ungual": "claw", "teeth": "tooth", "feet": "foot",
    "working": "functional",
    "integument": "skin", "armour": "armor", "armoured": "armor",
    "armored": "armor", "big": "large", "elongated": "long", "single": "1",
    "paired": "2",
    "biped": "bipedal", "bipedality": "bipedal", "bipedalism": "bipedal",
    "quadruped": "quadrupedal", "quadrupedality": "quadrupedal", "quadrupedalism": "quadrupedal",
    **POSITION_FORMS, **NUMBER_WORDS,
}
SENTENCE_BREAK = re.compile(r"(?<=[.!?])\s+")
LIST_BREAK = re.compile(r",\s*(?:and\s+)?|\s+and\s+")
LIST_INTRODUCTION = re.compile(r"\b(?:has|have|had|carries|carry|carried|shows?|preserves?|includes?|documents?|bore|bears?)\s+")
DESCRIPTION_END = re.compile(r"\b(?:above|along|at|behind|below|beside|from|in|of|on|over|under|with)\b")
COUNT_REQUEST = re.compile(r"\b(how many|number of|count of|" + NUMBER_PATTERN + r")\s+")
COUNT_END = re.compile(r"\b(?:and|or|did|does|do|had|has|have|is|was|were|are|could|can|at|in|on|from|per)\b")
PAIR_COUNT = re.compile(r"\b(" + NUMBER_PATTERN + r") pairs? of\b")
NAMED_COUNT = re.compile(
    r"how many (.+?) (?:(?:did|does|do) (?:it |they )?have|(?:are|were) (?:there|documented))"
    r"(?: ((?:above|along|at|behind|below|over|under) .+))?"
)


def normalize_count_phrase(text):
    text = PAIR_COUNT.sub(lambda match: str(2 * int(NUMBER_WORDS.get(match[1], match[1]))), text.lower())
    return re.sub(r"\b(?:a )?pair (?:of )?", "two ", text)


def normalize_locomotion(text):
    text = re.sub(r"\b(?:walk\w* (?:on|using) )?(?:two|2)[ -]leg(?:s|ged)\b", "bipedal", text, flags=re.I)
    return re.sub(r"\b(?:walk\w* (?:on|using) )?(?:four|4)[ -]leg(?:s|ged)\b", "quadrupedal", text, flags=re.I)


def anatomy_terms(text):
    return tuple(WORD_FORMS.get(word, word) for word in terms(normalize_count_phrase(normalize_locomotion(text))))


def catalog_feature_terms(text):
    # Normalize the language of physical descriptions. These are predicates
    # over a finding, with no implications for behavior, cause or extent.
    text = re.sub(r"\bwalk\w* (?=(?:(?:on|using) )?(?:two|four|2|4)[ -]legs?\b)", "", text)
    text = re.sub(r"\b(?:very|notably|along)\b", "", text)
    equivalents = {"billed": "bill", "thickened": "thick"}
    return tuple(equivalents.get(word, word) for word in anatomy_terms(text))


def contains_description(required, phrase, context=()):
    available = set(anatomy_terms(phrase)) | set(context)
    if available & {"broad", "wide", "long", "longer"}:
        available.add("large")
    if available & {"forearm", "forelimb"}:
        available.add("arm")
    return set(required) <= available


def supports_count(description, passages, expected, *, location=()):
    """Bind a count to its body part. Sum explicitly listed pieces from one description."""
    part_name = DESCRIPTION_END.split(" ".join(description), maxsplit=1)[0].split()
    for passage in passages:
        if QUALIFIED_SOURCE.search(passage):
            continue
        limb_terms = set(anatomy_terms(passage))
        segments = LIST_INTRODUCTION.split(passage.lower(), maxsplit=1)
        list_text = segments[-1]
        shared_location = bool(location and len(segments) == 2 and anatomy_terms(segments[0]) == location)
        counts = []
        for part in LIST_BREAK.split(list_text):
            tokens = words(normalize_count_phrase(part.removeprefix("with ")))
            if not tokens:
                continue
            first, *rest = tokens
            amount = WORD_FORMS.get(first, first)
            is_article = first in {"a", "an"}
            if not (is_article or amount.isdecimal()):
                continue
            # Keep the noun phrase before a locality or a second anatomical structure.
            phrase = " ".join(rest)
            boundary = DESCRIPTION_END.search(phrase)
            noun_phrase = phrase[:boundary.start()] if boundary else phrase
            if location and not shared_location and (
                not boundary or anatomy_terms(phrase[boundary.start():])[:len(location)] != location
            ):
                continue
            digit = "digit" in anatomy_terms(noun_phrase)
            equivalents = {"toe"} if digit and "foot" in limb_terms and "hand" not in limb_terms else ()
            if part_name and contains_description(part_name, noun_phrase, equivalents) and contains_description(description, part, equivalents):
                counts.append((1 if is_article else int(amount), is_article))
        if any(not article for _, article in counts) and (expected is None or sum(count for count, _ in counts) == expected):
            return True
    return False


def requested_counts(question):
    """Keep the noun being counted even when 'many' is removed during retrieval."""
    text = normalize_count_phrase(question)
    requests = []
    for match in COUNT_REQUEST.finditer(text):
        # "The one that ... " is a reference, not an assertion of quantity.
        if match[1] == "one" and re.match(r"(?:that|which|who)\b", text[match.end():]):
            continue
        phrase = COUNT_END.split(text[match.end():], maxsplit=1)[0]
        number = WORD_FORMS.get(match[1], match[1])
        requests.append((anatomy_terms(phrase), int(number) if number.isdecimal() else None))
    return requests


def count_in_claim(item, description, expected):
    if not description:
        return False
    sentences = SENTENCE_BREAK.split(item["text"])
    if supports_count(description, sentences, expected):
        return True
    # A heading can identify the location ("paired skull crests") when the
    # passage gives the corresponding count ("two thin bony crests").
    return (supports_count(description, [item["title"]], expected)
            and supports_count(description[-1:], sentences, expected))


POSITION = re.compile(
    r"\b(?:front|rear|tip|base|edge|upper|lower|above|below|behind|along|midway|between|proximal|distal)\b", re.I,
)
MOUNT = re.compile(r"\b(?:mounted skeleton|skeleton on (?:display|show)|mount)\b", re.I)
DENTITION = re.compile(
    r"(?:did|does|do) (?:it |they )?have (?:any )?teeth(?: in (?:the |its |their )?(?:fossil )?jaws?)?", re.I,
)
INDIVIDUAL = re.compile(r"\b(?:one|a single|single) (?:individual|animal|specimen)\b", re.I)


def mount_origin(text, sentence):
    """An explicit statement of provenance can confirm or refute a single origin."""
    if not (MOUNT.search(sentence) and INDIVIDUAL.search(sentence)):
        return False
    if not re.search(r"\b(?:from|composed of|includes?|incorporates?)\b", sentence, re.I):
        return False
    # Match the requested collection and any other modifiers as well.
    def context(value):
        return set(terms(INDIVIDUAL.sub("", MOUNT.sub("", value))))
    return context(re.sub(r"\ball (?=from\b)", "", text)) <= context(sentence)


def named_observation(scope, sparse, sources):
    """Require a unique direct claim for the named species and requested detail."""
    text = scope.without_subject
    if len(scope.named_subjects) != 1 or UNSUPPORTED_OPERATORS.search(text):
        return None
    count = NAMED_COUNT.fullmatch(text)
    position = re.fullmatch(r"where (?:exactly )?(?:was|is|were|are|on|along|in) (.+)", text)
    origin = MOUNT.search(text) and INDIVIDUAL.search(text) and re.search(r"\bfrom\b", text)
    identifier = re.fullmatch(
        r"(?:what|which)(?: s| is| was)? (?:the )?(?:catalog(?:ue)?|accession|museum|specimen) number "
        r"(?:of|for|identifies) (?:the )?(?:name bearing (?:specimen|fossil)(?: of)?|(?:fossil|specimen) that defines)", text,
    )
    dentition = DENTITION.fullmatch(text)
    jaw_description = re.fullmatch(r"what did (?:the |its |their )?jaws? look like", text)
    if not (count or position or origin or identifier or dentition or jaw_description):
        return None
    nouns = anatomy_terms((count or position)[1]) if count or position else ()
    location = anatomy_terms(count[2]) if count and count[2] else ()
    if (count and (not nouns or (count[2] and not location))) or (position and len(nouns) < 2):
        return None
    matches = []
    for row in sparse.records:
        if (row["taxon_slug"] not in scope.named_subjects or row["record_type"] != "claim"
                or row["review_layer"] != "reviewed_dossier"):
            continue
        item = resolve(row, sources)
        if item["evidence_class"] != "direct" or item["confidence"] != "high":
            continue
        sentences = SENTENCE_BREAK.split(item["text"])
        if identifier:
            supported = any(not QUALIFIED_SOURCE.search(s) and len(ACCESSION.findall(s)) == 1
                            and re.search(r"\bname[ -]bearing (?:specimen|fossil)\b", s, re.I) for s in sentences)
        elif dentition or jaw_description:
            # "Toothless jaws" describes the jaws directly. A mention of the
            # skull alone cannot answer either question.
            supported = any(not QUALIFIED_SOURCE.search(s) and re.search(r"\btoothless jaws?\b", s, re.I)
                            for s in sentences)
        elif origin:
            supported = any(not QUALIFIED_SOURCE.search(s) and mount_origin(text, s) for s in sentences)
        elif count:
            supported = supports_count(nouns, sentences, None, location=location)
        else:
            supported = any(POSITION.search(sentence) and not QUALIFIED_SOURCE.search(sentence)
                            and set(nouns) <= set(anatomy_terms(sentence)) for sentence in sentences)
        if supported:
            matches.append(item)
    return matches[0] if len(matches) == 1 else None


def supports_feature(required, item, *, catalog=False):
    title = item["title"]
    sentences = SENTENCE_BREAK.split(item["text"])
    if required[0].isdecimal():
        return count_in_claim(item, required[1:], int(required[0]))

    # A short heading can supply context such as "skin". Other qualifiers
    # and the anatomical feature must occur together in a source clause.
    title_terms = anatomy_terms(title)
    context = title_terms if len(title_terms) == 1 else ()
    positive = [sentence for sentence in sentences if not QUALIFIED_SOURCE.search(sentence)]
    if catalog:
        if "horn" in required:
            positive = [re.sub(r"\bhorn sheaths?\b", "sheaths", sentence, flags=re.I) for sentence in positive]
        title_set = set(catalog_feature_terms(title))
        for sentence in positive:
            clause_sets = [set(catalog_feature_terms(clause)) for clause in LIST_BREAK.split(sentence)]
            if any(set(required) <= found for found in clause_sets):
                return True
            if set(required) <= title_set and any(set(required) & found for found in clause_sets):
                return True
            # Section labels can fix body position only when the finding
            # independently identifies the structure named in that label.
            if (position := title_set & {"back", "neck", "skull", "tail", "foot", "arm"}) and len(title_set) == 2:
                structure = title_set - position
                if structure & set(required) and position & set(required):
                    if any(structure <= found and set(required) <= found | position for found in clause_sets):
                        return True
                    noun = re.escape(next(iter(structure)))
                    # Read an adjective list attached to that noun, not a
                    # dimension describing an adjacent part of the skeleton.
                    if set(required) == {"large"} | structure | position and re.search(
                        rf"\b(?:tall|large|broad|wide)(?:,? (?:bony|flat|flattened|pointed|rounded))* {noun}s?\b",
                        sentence, re.I,
                    ):
                        return True
    clauses = [part for sentence in positive for part in LIST_BREAK.split(sentence)]
    if "tip" in required and any(contains_description(required, sentence, context) for sentence in positive):
        return True
    if contains_description(required, title) and any(set(required).intersection(anatomy_terms(part)) for part in clauses):
        return True
    return any(contains_description(required, part, context) for part in clauses)


def anatomy_evidence(sparse, dense, query, sources, *, taxon_slugs=None, catalog=False):
    text = QUERY_PREFIX.sub("", " ".join(words(query)))
    if UNSUPPORTED_OPERATORS.search(text):
        return []
    tokenize = catalog_feature_terms if catalog else anatomy_terms
    features = [tokenize(phrase.removeprefix("both ")) for phrase in text.split(" and ")]
    if not all(features):
        return []

    def eligible(row):
        return (row["record_type"] == "claim" and row["review_layer"] == "reviewed_dossier"
                and row["taxon_slug"] not in sources.archived_slugs
                and (taxon_slugs is None or row["taxon_slug"] in taxon_slugs))

    # Ranking orders candidates. The published claim must cover each feature
    # and the result must cover every feature for the same species.
    mode = "hybrid" if dense is not None else "keyword"
    tokens = " ".join(term for feature in features for term in feature)
    coverage = {}
    for hit in ranked(sparse, dense, f"{text} {tokens}", mode, eligible):
        item = resolve(hit.row, sources)
        if item["evidence_class"] != "direct" and not (
            item["evidence_class"] == "biomechanical_inference" and item["confidence"] != "low"
        ):
            continue
        for index, feature in enumerate(features):
            if supports_feature(feature, item, catalog=catalog):
                coverage.setdefault(item["taxon_slug"], {}).setdefault(index, item)

    evidence = {}
    for matches in coverage.values():
        if len(matches) == len(features):
            for item in sorted(matches.values(), key=lambda entry: entry["locator"]):
                evidence[item["id"]] = item
    return list(evidence.values())
