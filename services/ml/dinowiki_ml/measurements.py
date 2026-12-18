"""Retrieve quantities per subject, with a source excerpt for every input."""

import json
import math
import re
from dataclasses import dataclass, replace
from pathlib import Path

from .answers import question_scope
from .evidence import resolve, verified_paper_answer
from .retrieval import STOP, ranked, words


UNITS = {
    "mm": ("length", r"mm|millimet(?:er|re)s?"),
    "cm": ("length", r"cm|centimet(?:er|re)s?"),
    "m": ("length", r"m|met(?:er|re)s?"),
    "ft": ("length", r"ft\.?|feet|foot"),
    "in": ("length", r"inches|inch"),
    "g": ("mass", r"g|grams?"),
    "kg": ("mass", r"kg|kilograms?"),
    "t": ("mass", r"t|tonnes?|metric ton(?:ne)?s?"),
    "lb": ("mass", r"lbs?\.?|pounds?"),
    "N": ("force", r"N|newtons?"),
    "kN": ("force", r"kN|kilonewtons?"),
    "mN": ("force", r"mN|millinewtons?"),
    "days": ("duration", r"days?"),
    "years": ("duration", r"years?|yrs?"),
    "%": ("fraction", r"%|per cent|percent"),
}
DEFAULT_UNIT = {"length": "m", "mass": "kg", "duration": "years", "force": "N", "fraction": "%"}
UNIT_FORMS = "|".join(pattern for _, pattern in UNITS.values())
NUMBER = r"\d{1,3}(?:[,\u00a0\u2009\u202f ]\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?"
VALUE = re.compile(
    rf"(?<![\w.,])(?P<limit>up to|at most|less than|at least|more than|over|under|[<>≤≥])?[ ~∼≈]*"
    rf"(?:(?:about|approximately|roughly|around)\s+)?(?P<first>{NUMBER})"
    rf"(?:\s*(?:to|and|[-–—−‒])\s*(?P<last>{NUMBER}))?\s*"
    rf"[-‑]?(?P<unit>{UNIT_FORMS})(?![\w/−²³^]|\s+m(?:[−^]|\d))(?P<suffix> or (?:more|less)\b)?", re.I,
)
SENTENCE = re.compile(r"(?<=\w\w[.!?])\s+(?=[A-Z][a-z])|;\s*")
# The browser independently checks the label using the same anatomical vocabulary.
VOCABULARY = json.loads(Path(__file__).with_name("measurement_terms.json").read_text())
DIMENSIONS = VOCABULARY["dimensions"]
PARTS = VOCABULARY["parts"]
STAGES = VOCABULARY["stages"]
MASS = re.compile(r"\b(?:mass(?:es)?|weigh(?:ed|s|ing)?|weights?|heavy|heavier|heaviest|lighter|lightest)\b", re.I)
# Keep these distinct even if a nearby discussion uses the same units.
STATISTIC = re.compile(r"\b(?:average|median|mean|standard deviation|combined|sum|aggregate)\b", re.I)
UNSUPPORTED_ESTIMATE = re.compile(
    r"\b(?:would require|hypothetic\w*|(?:achiev\w*|reach) a body mass|prediction interval from the equation|"
    r"overestimat\w*|underestimat\w*|implausible|unrealistic|unreliable|ruled out|rejected)\b", re.I)
SPECIMEN = re.compile(r"\b(?:holotype|type specimen|original specimen|paratype|mounted|mount|skeleton cast)\b", re.I)
TYPE_SPECIMEN = re.compile(r"\b(?:holotype|type specimen|original specimen)\b", re.I)
MOUNT = re.compile(r"\bmount(?:ed)?\b", re.I)
# These reviewed headings identify the measured individual as well as the
# axis. Names elsewhere in a dossier, such as an author's, are not aliases.
MOUNT_LENGTH_FIELD = re.compile(r"(?P<name>[A-Z][a-z]+)(?:['’]s)? mount(?:ed)? length")
ESTIMATED_LENGTH_FIELD = re.compile(
    rf"Estimated length of the (?P<stage>{'|'.join(STAGES.values())}) (?P<name>[A-Z][a-z]+)"
)
LIMB_BONE_FIELD = re.compile(VOCABULARY["limbHeading"], re.I)
LIMB_BONES = {name: set(parts) for name, parts in VOCABULARY["limbBones"].items()}
SIDE = re.compile(r"\b(left|right)\b", re.I)
LANDMARKS = {
    "midpoint": r"midpoint|mid[ -]?shaft|mid[ -]?length|mid[ -](?:trunk|tail|body)|middle|halfway(?: down| along)?",
    "proximal": r"proximal(?: end)?|near end|upper end|top end",
    "distal": r"distal(?: end)?|far end|lower end|bottom end",
    "base": r"base|root",
    "shaft": r"shaft",
}
ACCESSION = re.compile(r"\b[A-Z]{2,8}(?:[ -][A-Z]{1,8})?[ -]+(?:[A-Z]?\d[\d.\-]*[0-9])\b")
DATE = re.compile(r"\b(?:18|19|20)\d{2}\b")
STUDY_WORDS = re.compile(r"\b(?:papers?|stud(?:y|ies)|original description|reanalys\w*|research articles?)\b")
LIMB_METHOD = re.compile(r"\blimb (?:bone )?(?:scaling|method|equation|proportions)\b")
GROWTH_STUDY = re.compile(r"\b(?:growth(?: series)?|ontogenetic) (?:study|paper)\b")
MINIMUM = r"\b(?:leanest|minimum|smallest estimate|lightest|lower (?:end|bound|limit|(?:whole body |body |mass )?estimate)|lowest (?:estimate|mass))\b"
MAXIMUM = r"\b(?:maximum|largest estimate|heaviest|upper (?:end|bound|limit|(?:whole body |body |mass )?estimate)|highest (?:estimate|mass))\b"
AGE_AXIS = r"(?:older|younger|earlier|later) (?:in time|in the fossil record)|(?:whose|which) fossil record is (?:older|younger)|lived (?:first|earlier|later)"
TAIL_EXCLUSION = re.compile(r"\b(?:(?:without|excluding|minus|not counting|omit(?:ting)?) (?:its |the )?tail|"
                            r"leaving (?:its |the )?tail out|to the base of (?:its |the )?tail)\b", re.I)
SAIL_EXCLUSION = re.compile(r"\b(?:without|excluding|minus|not counting|omit(?:ting)?) (?:its |the )?sail\b", re.I)
MUSCLE_NAME = re.compile(r"\bM\.\s*([a-z]{2,12})\b", re.I)


@dataclass(frozen=True)
class Measurement:
    prompt: str
    label: str
    dimension: str
    evidence: str
    operation: str
    unit: str
    stage: str | None
    specimen: str | None
    lower_first: bool
    papers_only: bool
    museum_only: bool
    oldest_study: bool
    study_dates: frozenset[int]
    authors: frozenset[str]
    endpoint: str | None
    also_age: bool
    without_tail: bool
    side: str | None
    sides: tuple[str, ...]
    parts: tuple[str, ...]
    part: str | None
    axis: str | None
    landmarks: tuple[str, ...]
    posture: str | None
    excludes_sail: bool
    muscle: str | None
    qualifiers: frozenset[str] = frozenset()


def ignores_required_scope(query):
    # Published live-animal models do not weigh the rock and bones.
    return bool(re.search(r"\b(?:fossili[sz]ed (?:weight|mass)|on a scale|"
                          r"(?:actual|physical) (?:weight|mass) of (?:the )?(?:fossil|bones)|"
                          r"rock and bone|without (?:the )?(?:head|neck)|"
                          r"(?:before|prior to) (?:fossili[sz]ation|compression)|"
                          r"(?:including|with) (?:the )?(?:muscles|living soft tissue)|"
                          r"(?:at|from|in) the (?:collection|quarry|museum|formation) of)\b",
                          query, re.I))


def measure_request(query, scope, sources):
    if scope.needs_subject or not 1 <= len(scope.named_subjects) <= 3:
        return None
    focus = re.sub(r"\b(?:from (?:the )?head to (?:the )?tail|head to tail|nose to tail)\b",
                   "body length", scope.without_subject)
    # Normalize specimen roles after taxon removal. Keep the role mandatory
    # when binding a number to the source, including for a named type fossil.
    focus = re.sub(r"\b(?:type|original) (?:fossil|skeleton|specimen)\b", "type specimen", focus)
    focus = re.sub(r"\b(?:really|very) (?=(?:big|large)\b)", "", focus)
    # A single preserved bone can be measured as a vertebra. Keep "backbone"
    # (the whole spine), plurals and anatomical modifiers distinct.
    focus = re.sub(r"\bpreserved back bone\b", "preserved vertebra", focus)
    without_tail = bool(TAIL_EXCLUSION.search(focus))
    excludes_sail = bool(SAIL_EXCLUSION.search(focus))
    metric_prompt = SAIL_EXCLUSION.sub(" ", TAIL_EXCLUSION.sub(" ", focus))
    metric_prompt = re.sub(r"\begg shells?\b", "eggshell", metric_prompt)
    # Drop framing around a cited measurement while keeping its source and condition.
    metric_prompt = re.sub(r"\b(atlas|museum (?:guide|reference)) gives\b", r"\1", metric_prompt)
    metric_prompt = re.sub(r"\bactually (?=preserved\b)", "", metric_prompt)
    metric_prompt = re.sub(r"\b(?:bigger|larger|greater|farther|further|distance) around\b", "circumference", metric_prompt)
    metric_prompt = re.sub(r"\b(how many \w+|how far) across\b", r"\1 of width", metric_prompt)
    metric_prompt = re.sub(r"\b(?:from )?(?:low to high|high to low|lower to upper|minimum to maximum)\b", " ", metric_prompt)
    metric_prompt = re.split(r"\b(?:used (?:when|to|for)|as a proxy for)\b", metric_prompt, maxsplit=1)[0]
    metric_prompt = re.sub(rf"\b(?:rather than|instead of)\b.*?(?=\b(?:what|how|which|in (?:{UNIT_FORMS}))\b|$)",
                           " ", metric_prompt)
    also_age = len(scope.named_subjects) == 2 and bool(
        re.search(AGE_AXIS, focus) or re.search(r"\b(?:longer|shorter|heavier|lighter|larger|bigger)\b.*\b(?:older|younger)\b", focus)
    )
    if re.search(r"\b(?:years ago|how long ago|when (?:did|does|was|were) .*live)\b", focus) and not also_age:
        return None
    # A bare unit may imply what was measured. Require comparative or interrogative wording.
    unit = next((key for key, (_, forms) in UNITS.items()
                 if re.search(rf"\b(?:in|to|as|many|expressed in) (?:{forms})(?!\w)", focus, re.I)), None)
    # Wording such as "the 1.3 m skull model" specifies a model setup and
    # must never override the units requested for the answer.
    operation = "value"
    if re.search(r"\b(?:times as|how many times|what multiple|ratio|fold difference|times (?:longer|heavier|bigger))\b", focus):
        operation = "ratio"
    elif re.search(r"\b(?:spread|range width)\b", focus) or (
        re.search(r"\b(?:difference|how far apart)\b", focus)
        and re.search(r"\b(?:smallest|lowest|minimum|shortest|lightest)\b", focus)
        and re.search(r"\b(?:largest|highest|maximum|longest|heaviest)\b", focus)
    ):
        operation = "spread"
    elif re.search(r"\b(?:difference|how far apart|by (?:roughly |about |approximately )?how (?:far|much|many)|"
                   r"how (?:much|many \w+) (?:longer|shorter|heavier|lighter|bigger|smaller|taller|wider|deeper|thicker|more|less)|"
                   r"how much [\w ]{0,100}\b(?:change|drop|increase|decrease)\b)\b", focus):
        operation = "difference"
    elif re.search(r"\b(?:overlap|same (?:measured )?length|as long as|equal in (?:length|width|depth|height|mass))\b", focus):
        operation = "overlap"
    elif len(scope.named_subjects) > 1 or re.search(r"\b(?:compare|versus|vs|contrast|beside|side by side)\b", focus):
        operation = "comparison"
    stage = life_stages(focus)
    parts = vocabulary_order(metric_prompt, PARTS)
    axes = [key for key, forms in DIMENSIONS.items() if re.search(rf"\b(?:{forms})\b", metric_prompt)]
    is_jaw_force = bool(re.search(r"\b(?:(?:total )?(?:modeled )?jaw muscles? (?:force|load)|muscle force .*skull model)\b", focus))
    muscle = MUSCLE_NAME.search(query) if is_jaw_force else None
    is_bite = bool(re.search(r"\b(?:bite forces?|bit harder|bit more powerfully|how hard .*bite)\b", focus))
    if "hindlimb" in parts and any(bone in parts for bone in ("femur", "tibia", "fibula")):
        parts.remove("hindlimb")
    if (len(axes) > 1 or len(parts) > 2) and not (is_jaw_force or is_bite) or len(stage) > 1:
        return None
    part = axis = None
    if is_jaw_force:
        label, dimension = "jaw muscle force", "force"
        evidence = (rf"(?:jaw )?muscle force\s*\(M\.\s*{re.escape(muscle[1])}" if muscle
                    else r"total (?:jaw )?muscle force|total force")
    elif is_bite:
        label, dimension, evidence = "bite force", "force", r"bite forces?"
    elif MASS.search(focus) or (unit and UNITS[unit][0] == "mass"):
        if set(axes) - {"height"} or re.search(r"\b(?:height|how high|how tall)\b", metric_prompt):
            return None
        part, axis, dimension = parts[0] if parts else None, "mass", "mass"
        label = f"{part or 'body'} mass"
        evidence = anatomical_evidence(part, axis) if part else r"(?:whole[ -]body|body|adult|total) (?:mass(?:es)?|weights?)|weigh(?:ed|s|ing)?"
    elif re.search(r"\b(?:lifespan|life span|life expectancy|how long .*live)\b", focus):
        label, dimension, evidence = "lifespan", "duration", r"life span|lifespan|life expectancy"
    elif re.search(r"\b(?:age at death|old when .*died)\b", focus):
        label, dimension, evidence = "age at death", "duration", r"age at death|died at|aged"
    elif (unit and UNITS[unit][0] == "duration") and re.search(r"\b(?:form|grow|replace|develop|replacement)\b", focus):
        label, dimension, evidence = "tooth formation time", "duration", r"(?:tooth|teeth|dental)[^.!?;]{0,40}(?:formation|form|development)"
        if parts != ["tooth"]:
            return None
    elif axes or (unit and UNITS[unit][0] == "length") or re.search(r"\b(?:how big|how large|bigger|smaller|body size)\b", focus):
        axis = axes[0] if axes else "length"
        if parts:
            part = parts[0]
            label = f"{part} {axis}"
            evidence = anatomical_evidence(part, axis)
        else:
            label = f"body {axis}"
            kind = DIMENSIONS[axis]
            evidence = rf"(?:body|overall|total|adult|mount(?:ed)?|hip|skeleton|individual) (?:{kind})|(?:{kind}) (?:of )?(?:the )?(?:body|mount|skeleton|individual)"
        dimension = "length"
    else:
        return None
    if unit and UNITS[unit][0] != dimension:
        return None
    specimen = SPECIMEN.search(focus)
    lower_first = bool(re.search(r"\b(?:shorter|shortest|smaller|smallest|lighter|lightest)\b", focus))
    # An author named alongside a dinosaur narrows the source, even when no numbers occur in the question.
    query_words = set(words(query))
    author_words = {author.split()[-1].casefold() for ref in sources.references.values() if ref["type"] == "paper"
                    for author in ref["authors"] if len(author.split()) > 1}
    study_dates = frozenset(int(year) for year in DATE.findall(query)
                            if any(ref["year"] == int(year) and ref["type"] == "paper" for ref in sources.references.values()))
    papers_only = bool(STUDY_WORDS.search(focus) or query_words & author_words or study_dates)
    museum_only = bool(re.search(r"\b(?:museum (?:guide|reference|estimate|mount)|atlas(?:'s)?|as mounted)\b", focus))
    sides = tuple(dict.fromkeys(SIDE.findall(metric_prompt))) if part else ()
    if part and not sides and len(scope.named_subjects) == 1 and part in {
        "femur", "humerus", "radius", "tibia", "fibula", "ulna", "scapula", "ilium"
    } and re.search(r"\b(?:both|two|pair of|which of|which side|each side)\b", metric_prompt):
        sides = ("left", "right")
    landmarks = tuple(vocabulary_order(metric_prompt, LANDMARKS)) if part else ()
    if max(len(sides), len(parts), len(landmarks)) > 1 and operation == "value":
        operation = "comparison"
    if len(landmarks) > 2:
        return None
    low, high = bool(re.search(MINIMUM, focus)), bool(re.search(MAXIMUM, focus))
    endpoint = ("low" if low else "high") if part is None and operation == "value" and low != high else None
    return Measurement(
        prompt=metric_prompt,
        label=label, dimension=dimension, evidence=evidence, operation=operation, unit=unit or DEFAULT_UNIT[dimension],
        stage=stage[0] if stage else None, specimen=specimen[0].casefold() if specimen else None,
        lower_first=lower_first, papers_only=papers_only, museum_only=museum_only,
        oldest_study="original description" in focus or "authors of the" in focus and "description" in focus,
        authors=frozenset(query_words & author_words), study_dates=study_dates,
        endpoint=endpoint, also_age=also_age, without_tail=without_tail,
        side=None, sides=sides, parts=tuple(parts) if part else (), part=part, axis=axis, landmarks=landmarks,
        posture=next((word for word in ("straightened", "flexed") if word in words(metric_prompt)), None),
        excludes_sail=excludes_sail, muscle=muscle[1] if muscle else None,
    )


def vocabulary_order(text, vocabulary):
    found = [(match.start(), match.end(), key) for key, forms in vocabulary.items()
             for match in re.finditer(rf"\b(?:{forms})\b", text, re.I)]
    # A short term inside a longer one does not name a second structure.
    # For example, "upper arm bone" names a humerus. A separate "arm"
    # elsewhere in the request still names a forelimb.
    if vocabulary is PARTS:
        found = [(start, end, key) for start, end, key in found if not any(
            other_start <= start and end <= other_end and (other_start, other_end) != (start, end)
            for other_start, other_end, _ in found
        )]
    return list(dict.fromkeys(key for _, _, key in sorted(found)))


def life_stages(text):
    # Avoid matching the "adult" in "sub-adult" twice.
    return vocabulary_order(re.sub(r"\bsub[ -]adult", "subadult", text, flags=re.I), STAGES)


# Only syntax that the measurement planner understands can be discarded.
# An unrecognized noun must never default to the whole animal. Author and
# specimen names are removed only after they resolve against the corpus.
MEASUREMENT_FRAMING = STOP.union("""
    please tell give show me find list get calculate convert express expressed according say
    much many roughly approximately estimated estimates estimate estimating known reported cited
    report reports recorded record listed measured measurement measurements measure published
    paper papers study studies article authors colleagues table model models modeled modelled modeling modelling
    reconstruction reconstructions atlas museum guide reference individual individuals specimen
    specimens animal dinosaur whole body total entire full overall single one reconstruct reconstructed
    compare comparing comparison compared contrast difference between among vs versus each both
    same equal ratio multiple times fold spread range ranges overlap far apart span beside
    larger smaller bigger greater big large size more less lower lowest higher highest
    upper minimum maximum smallest largest end bound limit low high use using main still leanest
    if you they also based sure whether example put
""".split()) - {"why", "where", "when"}


def measurement_qualifiers(measure, specimens):
    """Return details still needing direct support after resolving the plan."""
    text = measure.prompt
    for _, alias, _ in specimens:
        name = re.escape(" ".join(words(alias)))
        text = re.sub(rf"\b(?:(?:called|named|nicknamed) )?{name}\b", " ", text)
    if measure.without_tail:
        text = re.sub(r"\b(?:from the front back|from the front|nose|snout)\b", " ", text)
    if measure.also_age:
        text = re.sub(rf"\b(?:{AGE_AXIS}|older|younger)\b", " ", text)
    if measure.specimen in {"mount", "mounted"}:
        text = re.sub(r"\bactual museum mount\b", "mount", text)
        if measure.part is None and measure.axis == "length":
            text = re.sub(r"\bend to end\b", " ", text)
    if measure.specimen:
        text = SPECIMEN.sub(" ", text)
    if measure.stage:
        text = re.sub(rf"\b(?:{STAGES[measure.stage]})\b", " ", text)
    text = GROWTH_STUDY.sub(" ", text)
    if measure.dimension == "mass":
        text = MASS.sub(" ", text)
        text = re.sub(r"\b(?:body dimensions|light)\b", " ", text)
        if LIMB_METHOD.search(text):
            text = re.sub(r"\b(?:same fossil|later|3 d|change)\b", " ", LIMB_METHOD.sub(" ", text))
    if measure.dimension == "length":
        text = re.sub(rf"\b(?:{DIMENSIONS[measure.axis]})\b", " ", text)
        text = re.sub(r"\b(?:around|across|distance|farther|further)\b", " ", text)
        if measure.axis == "depth":
            text = re.sub(r"\bvertical\b", " ", text)
    if measure.part:
        for name in measure.parts:
            text = re.sub(rf"\b(?:{PARTS[name]})\b", " ", text)
        for key in measure.landmarks:
            text = re.sub(rf"\b(?:{LANDMARKS[key]})\b", " ", text)
        if measure.sides:
            text = SIDE.sub(" ", text)
            text = re.sub(r"\b(?:two|side|sides|pair)\b", " ", text)
        if measure.posture:
            text = re.sub(rf"\b{measure.posture}\b", " ", text)
        if measure.dimension == "length":
            text = re.sub(r"\b(?:limb bone|limb measurement|bone)\b", " ", text)
    if measure.operation != "value":
        text = re.sub(r"\bdescribed as\b", " ", text)
    if specimens:
        text = re.sub(r"\bskeleton\b", " ", text)
    if measure.oldest_study:
        text = re.sub(r"\b(?:original )?description\b", " ", text)
    text = re.sub(r"\bdigital (?=models?|reconstructions?)", " ", text)
    text = re.sub(rf"\b(?:{UNIT_FORMS})\b", " ", text, flags=re.I)
    required = frozenset(words(text)) - MEASUREMENT_FRAMING - measure.authors - {str(y) for y in measure.study_dates}
    if measure.part and re.search(r"\b(?:big|large) preserved\b", text):
        required |= {"large"}
    return required


def anatomical_evidence(part, axis):
    if axis == "mass":
        obj = rf"(?:{PARTS[part]})"
        return (rf"{obj}(?:['’]s)?\s+(?:mass(?:es)?|weights?|weigh(?:ed|s|ing)?)|"
                rf"(?:mass(?:es)?|weights?) (?:of|per) (?:(?:the|a|an|one|single|each) )*{obj}")
    part_form, kind = PARTS[part], DIMENSIONS[axis]
    return rf"(?:{part_form})[^.!?;]{{0,48}}(?:{kind})|(?:{kind})[^.!?;]{{0,30}}(?:{part_form})"


def requires_measurement(text):
    return bool(MASS.search(text) or re.search(
        rf"\b(?:(?:in|how many|to|expressed in) (?:{UNIT_FORMS})|"
        r"(?:length|width|circumference|depth|height|thickness)s?|bite force|"
        r"(?:how much|what (?:fraction|share|percentage|proportion)) of|"
        r"(?:the|what|which|exact) angle|how many degrees)\b", text, re.I
    ))


def may_ask_measurement(text):
    return bool(MASS.search(text)) or any(re.search(rf"\b(?:{forms})\b", text, re.I) for forms in DIMENSIONS.values()) or bool(
        re.search(r"\b(?:mass|weigh\w*|weight|forces?|long|short|size|girth|speed|lifespan|how big)\b", text, re.I)
    )


def numeric_value(match):
    unit = next((key for key, (_, forms) in UNITS.items() if re.fullmatch(forms, match["unit"], re.I)), None)
    if not unit:
        return None
    nums = [float(re.sub(r"[,\s]", "", raw)) for raw in (match["first"], match["last"] or match["first"])]
    if any(not math.isfinite(n) or n <= 0 for n in nums):
        return None
    low, high = sorted(nums)
    limit = (match["limit"] or "").casefold()
    suffix = (match["suffix"] or "").casefold()
    if limit and suffix:
        return None
    if limit in {"up to", "at most", "less than", "under", "<", "≤"} or suffix == " or less":
        low = None
    if limit in {"at least", "more than", "over", ">", "≥"} or suffix == " or more":
        high = None
    return {"value_text": match[0].strip(), "unit": unit, "low": low, "high": high}


def matches_anatomy_context(measure, context):
    if measure.side and {side.casefold() for side in SIDE.findall(context)} != {measure.side}:
        return False
    if measure.posture and not text_contains(context, measure.posture):
        return False
    if measure.excludes_sail and not SAIL_EXCLUSION.search(context):
        return False
    return all(re.search(rf"\b(?:{LANDMARKS[key]})\b", context, re.I) for key in measure.landmarks)


def table_anatomy_matches(measure, context, heading):
    description = f"{context} {heading}"
    part = PARTS[measure.part]
    if not re.search(rf"\b(?:{part})\b", description, re.I) or not matches_anatomy_context(measure, description):
        return False
    if measure.axis == "mass":
        return bool(MASS.search(heading) and not re.search(r"\bbody\b", heading, re.I))
    if not re.search(rf"\b(?:{DIMENSIONS[measure.axis]})\b", description, re.I):
        return False
    # A table can report several widths at different positions on one bone.
    if not measure.landmarks and measure.axis in {"width", "circumference"} and any(
        re.search(rf"\b(?:{forms})\b", description, re.I) for forms in LANDMARKS.values()
    ):
        return False
    # A measurement of a feature on the bone is distinct from its total length.
    length_of = re.search(r"\blength of (?:the )?([^,:]+)", description, re.I)
    return not (measure.axis == "length" and length_of and not re.match(rf"(?:{part})\b", length_of[1], re.I))


def sides_for_part(text, part):
    bone = PARTS[part]
    bones = "|".join(f"(?:{forms})" for forms in PARTS.values())
    listed = re.compile(rf"\b(left|right)\s+(?:{bones})(?:(?:,\s*|\s+and\s+|\s+or\s+)(?:{bones}))*\b", re.I)
    return {match[1].casefold() for match in listed.finditer(text) if re.search(rf"\b(?:{bone})\b", match[0], re.I)}


def coordinated_measurement(measure, before):
    if not measure.part or measure.axis == "mass" or not re.search(
        rf"\b(?:that|those) of (?:the )?(?:{PARTS[measure.part]}) (?:is|are|was|were)\s*$", before, re.I
    ):
        return False
    other_values = list(VALUE.finditer(before))
    other = numeric_value(other_values[0]) if len(other_values) == 1 else None
    if not other or UNITS[other["unit"]][0] != measure.dimension:
        return False
    declaration = before[:other_values[0].start()]
    return (matches_anatomy_context(replace(measure, side=None), declaration)
            and bool(re.search(rf"\b(?:{DIMENSIONS[measure.axis]})\b", declaration, re.I)))


def limb_bone_field_matches(measure, name, segment, match):
    heading = LIMB_BONE_FIELD.fullmatch(name)
    if not heading or not measure.part or measure.axis not in DIMENSIONS:
        return False
    limb = re.sub(r"[ -]", "", heading[1])
    members = LIMB_BONES.get(limb, LIMB_BONES["forelimb"] | LIMB_BONES["hindlimb"])
    if measure.part not in members:
        return False
    label, colon, before = segment[:match.start()].partition(":")
    if not colon or label.casefold() != name:
        return False
    part = PARTS[measure.part]
    axis = DIMENSIONS[measure.axis]
    return bool(re.fullmatch(rf"\s*(?:(?:the|left|right) )*(?:{part})(?: is| was| measures?| measured)?\s*",
                             before, re.I)
                and re.match(rf"\s+(?:{axis})\b", segment[match.end():], re.I))


def closest_metric(measure, source, segment, match, previous=""):
    metric = r"\b(?:" + measure.evidence + r")\b"
    # Field labels describe what the number represents. Paper prose must bind
    # the number to the metric in its immediate clause.
    if source["record_type"] == "field":
        name = source["title"].casefold()
        if measure.qualifiers and not measure.qualifiers <= set(words(name)):
            return False
        # A preserved length and a reconstructed length may share a field.
        # The heading describes only the first, unqualified reading.
        if VALUE.search(segment[:match.start()]):
            return False
        if not matches_anatomy_context(measure, f"{name} {segment[:match.start()]}"):
            return False
        if named_length := named_length_heading(source["title"]):
            _, mounted = named_length
            tail = segment[match.end():].strip()
            alternative = tail[1:-1] if tail.startswith("(") and tail.endswith(")") else ""
            return (measure.label == "body length"
                    and mounted == (measure.specimen in {"mount", "mounted"})
                    and segment[:match.start()].strip().casefold() == name + ":"
                    and (not tail or bool(VALUE.fullmatch(alternative))))
        if LIMB_BONE_FIELD.fullmatch(name):
            return limb_bone_field_matches(measure, name, segment, match)
        if re.search(metric, name, re.I):
            return True
        if measure.part and measure.axis in DIMENSIONS and re.search(rf"\b(?:{PARTS[measure.part]})\b", name, re.I):
            has_heading_axis = any(re.search(rf"\b(?:{forms})\b", name, re.I) for forms in DIMENSIONS.values())
            if not has_heading_axis and re.match(rf"\s+(?:{DIMENSIONS[measure.axis]})\b", segment[match.end():], re.I):
                return True
        return (measure.label == "body length" and re.search(r"\blength\b", name)
                and not any(re.search(rf"\b(?:{part})\b", name) for part in PARTS.values())
                and not re.search(r"\b(?:vertebra|claw|bone)\b", name))
    before = segment[max(0, match.start() - 65):match.start()]
    after = segment[match.end():match.end() + 42]
    if measure.qualifiers:
        return False
    if measure.label == "body mass":
        if source["title"].casefold().startswith("table"):
            return bool(re.search(r"\bwhole[ -]body(?:\s*:\s*|\s+)mass\b", before, re.I))
        # "Weighed" only names an action. Identify what was weighed before
        # treating the number as a mass for the entire animal.
        if re.search(r"\bweigh(?:ed|s|ing)?\b", before, re.I):
            subject = re.split(r"[,;]|\b(?:and|while|but)\b", before, flags=re.I)[-1]
            if any(re.search(rf"\b(?:{forms})\b", subject, re.I) for forms in PARTS.values()):
                return False
    if measure.part and source["title"].casefold().startswith("table") and " — " in segment[:match.start()]:
        context, _, heading = segment[:match.start()].split(" — ", 1)[1].partition(":")
        return table_anatomy_matches(measure, context, heading)
    side_is_bound = not measure.side or sides_for_part(f"{previous} {segment[:match.start()]}", measure.part) == {measure.side}
    local_measure = replace(measure, side=None) if side_is_bound else measure
    if side_is_bound and coordinated_measurement(local_measure, segment[:match.start()]):
        return True
    if not matches_anatomy_context(local_measure, before):
        return False
    hints = list(re.finditer(metric, before, re.I))
    if hints:
        intervening = before[hints[-1].end():]
        if measure.dimension == "mass" and measure.part and (
            MASS.search(intervening) or re.search(r"\bbody\b", intervening, re.I)
        ):
            return False
        if len(intervening) <= 44 and not VALUE.search(intervening) and not re.search(r"\b(?:vs\.?|than|but)\b|[,;]", intervening):
            # Other dimensions often follow the requested one in a list.
            condition = (r"\b(?:proportion|ratio|density)\b" if measure.without_tail
                         else r"\b(?:minus|excluding|without|proportion|ratio|density)\b")
            if not re.search(condition, intervening, re.I) and not any(
                re.search(rf"\b(?:{forms})\b", intervening, re.I) for forms in DIMENSIONS.values()
            ):
                return True
    soon = re.search(metric, after, re.I)
    if soon and soon.start() <= 12 and not re.search(r"[,;.]|\b(?:and|but|vs|than)\b", after[:soon.start()]):
        return True
    if measure.label in {"body length", "body mass"} and source["record_type"] == "claim":
        return bool(re.search(metric, source["title"], re.I)) and not VALUE.search(before)
    if measure.label == "body length" and re.match(r"\s+(?:long|in (?:total )?length)\b", after, re.I):
        return bool(re.search(r"\b(?:animal|body|individual|whole|holotype|skeleton|dinosaur|in length)\b", before, re.I))
    if measure.label.endswith(" length") and measure.label != "body length":
        part = measure.label.removesuffix(" length")
        nearby = before[-45:] + after[:30]
        if re.search(rf"\b(?:{PARTS[part]})\b", nearby, re.I) and re.match(r"\s+long\b", after, re.I):
            return True
    return False


def text_contains(text, phrase):
    return f" {' '.join(words(phrase))} " in f" {' '.join(words(text))} "


def specimen_label(text):
    context = text.partition(" — ")[2].partition(":")[0]
    label = context.removeprefix("historical identification, ").partition(",")[0]
    return label if label.casefold().startswith("specimen ") else ""


def reading_context(quote, measure):
    if measure.muscle and (muscle := MUSCLE_NAME.search(quote)):
        return muscle[0]
    row = quote.partition(" — ")[2].partition(":")[0]
    if row and (measure.side or measure.landmarks or len(measure.parts) > 1):
        return row
    if measure.side:
        side = re.search(rf"\b{measure.side}[ -]+(?:{PARTS[measure.part]})\b", quote, re.I)
        if side:
            return side[0]
    if named_length := named_length_heading(quote.partition(":")[0]):
        # Expose the complete heading so the browser can verify the identity,
        # mount status or life stage, and estimated scope beside the number.
        return quote.partition(":")[0]
    return specimen_label(quote) or None


def specimen_keys(context):
    simplified = context.split("specimen ")[-1]
    name, _, tail = simplified.partition("(")
    parts = [name.split(",")[0].strip()]
    if tail and (accession := ACCESSION.search(tail)):
        parts.append(accession[0])
    if match := ACCESSION.search(name):
        parts.append(match[0])
    return {part for part in parts if part}


def requested_specimens(records, slugs, query):
    by_label = {}
    for row in records:
        if slugs is not None and row["taxon_slug"] not in slugs or not row["title"].casefold().startswith("table"):
            continue
        label = specimen_label(row["text"])
        for phrase in sorted(specimen_keys(label), key=lambda name: (-len(words(name)), name)) if label else ():
            if text_contains(query, phrase):
                group = row["taxon_slug"], phrase
                by_label.setdefault(group, label)
    keys = []
    for (slug, alias), label in by_label.items():
        if (slug, label) not in {(stored_slug, stored_label) for stored_slug, _, stored_label in keys}:
            keys.append((slug, alias, label))
    return keys


def named_length_heading(title):
    if match := MOUNT_LENGTH_FIELD.fullmatch(title):
        return match["name"], True
    if match := ESTIMATED_LENGTH_FIELD.fullmatch(title):
        return match["name"], False
    return None


def named_length_fields(index, slugs, query):
    return [(row["taxon_slug"], name, row["title"]) for row in index.records
            if row["taxon_slug"] in slugs and row["record_type"] == "field"
            and row["locator"].startswith("/measurements/")
            and (heading := named_length_heading(row["title"]))
            and text_contains(query, (name := heading[0]))]


def measurement_scope(query, scope, records):
    specimens = requested_specimens(records, None, query)
    inferred = frozenset(slug for slug, _, _ in specimens)
    if inferred - scope.named_subjects:
        return replace(scope, subjects=scope.subjects | inferred, named_subjects=scope.named_subjects | inferred,
                       needs_subject=False)
    return scope


def matching_slots(phrase, slots, sources):
    subjects = question_scope(phrase, sources).named_subjects
    return [slot for slot in slots if (text_contains(phrase, slot[1]) if slot[1] else slot[0] in subjects)]


def stage_targets(query, slots, stage, sources):
    """Bind a stage to its noun phrase, or share it across the comparison."""
    if not stage or len(slots) == 1:
        return set(slots)
    phrases = re.split(r"\b(?:than|versus|vs|compared (?:to|with))\b", query, flags=re.I)
    targets = set()
    if len(phrases) == 2:
        for phrase in phrases:
            prefix = re.search(rf"\b(?:a|an|the)\s+(?:{STAGES[stage]})\s+", phrase, re.I)
            if prefix:
                targets.update(matching_slots(phrase[prefix.end():], slots, sources))
    return targets or set(slots)


def plan_measurements(query, slots, measure, sources, *, reverse_parts=False):
    parts = tuple(reversed(measure.parts)) if reverse_parts else measure.parts
    dimensions = (tuple(slots), parts or (None,), measure.sides or (None,), measure.landmarks or (None,))
    variable = [values for values in dimensions if len(values) > 1]
    if len(variable) <= 1:
        return [tuple(values[index] if len(values) > 1 else values[0] for values in dimensions)
                for index in range(max(map(len, dimensions)))]

    # Mixed qualifiers must be explicitly bound within each comparison phrase.
    # A lone qualifier is shared, while two qualifiers can't be assigned by guessing.
    phrases = re.split(r"\b(?:than|versus|vs\.?|compared (?:with|to)|and|or|whereas)\b", query.casefold())
    plans = []
    for phrase in phrases:
        hits = (
            matching_slots(phrase, slots, sources), vocabulary_order(phrase, PARTS),
            SIDE.findall(phrase), vocabulary_order(phrase, LANDMARKS),
        )
        choices = [set(values).intersection(allowed) if len(allowed) > 1 else set(allowed)
                   for allowed, values in zip(dimensions, hits)]
        if all(len(choice) == 1 for choice in choices):
            plans.append(tuple(next(iter(choice)) for choice in choices))
    plans = list(dict.fromkeys(plans))
    if any({plan[index] for plan in plans} != set(values) for index, values in enumerate(dimensions)):
        return []
    return plans


def quantities(item, slug, measure, sources, *, specimen=None):
    paper = item["record_type"] == "passage"
    title = item["title"].casefold()
    type_requested = bool(measure.specimen and TYPE_SPECIMEN.fullmatch(measure.specimen))
    type_heading = item["record_type"] == "field" and (
        TYPE_SPECIMEN.search(title)
        or LIMB_BONE_FIELD.fullmatch(title) and (title.startswith("type ") or title.endswith(" of the type"))
    )
    starts = [0, *(match.end() for match in SENTENCE.finditer(item["text"]))]
    ends = [*(match.start() for match in SENTENCE.finditer(item["text"])), len(item["text"])]
    for index, (start, stop) in enumerate(zip(starts, ends)):
        sentence = item["text"][start:stop]
        if UNSUPPORTED_ESTIMATE.search(sentence):
            continue
        # Preserve the quote byte-for-byte, including separators in the paper.
        earlier = starts[max(0, index - (2 if measure.side else 1))]
        previous = item["text"][earlier:start]
        quote = item["text"][earlier:stop]
        article_subject = (paper and re.search(r"\b(?:results|dimensions)\b", item["title"], re.I)
                           and question_scope(item["references"][0]["title"], sources).named_subjects == {slug})
        # A preceding sentence or a different animal in the same comparison
        # cannot establish the age of the measured individual.
        stages = life_stages(sentence)
        if measure.stage and stages != [measure.stage]:
            continue
        without_tail = bool(TAIL_EXCLUSION.search(sentence))
        if measure.without_tail != without_tail and (measure.without_tail or measure.label == "body length"):
            continue
        if specimen and not text_contains(sentence, specimen):
            continue
        if measure.specimen and not type_requested:
            role = MOUNT if named_length_heading(item["title"]) and measure.specimen in {"mounted", "mount"} else re.compile(
                rf"\b{re.escape(measure.specimen)}\b", re.I
            )
            if not role.search(f"{item['title']} {quote}"):
                continue
        if not measure.stage and not (measure.specimen or specimen) and set(stages) - {"adult"}:
            continue
        if paper:
            direct = question_scope(sentence, sources).named_subjects
            in_context = question_scope(quote, sources).named_subjects
            if (direct and direct != {slug}) or (
                not direct and in_context != {slug} and not (article_subject and not in_context or specimen)
            ):
                continue
            if item["title"].casefold().startswith("table"):
                context = sentence.partition(" — ")[2].partition(":")[0].casefold()
                if not measure.without_tail and ("minus tail" in context or "excluding" in context):
                    continue
                if measure.label == "body mass" and not re.search(r"\bwhole[- ]body\b", sentence, re.I):
                    continue
                if specimen_label(sentence) and not specimen and not (measure.part and (measure.side or measure.landmarks)):
                    # A row for one accession cannot serve as an estimate for
                    # the whole species. Explicit named specimens use it.
                    continue
        candidates = []
        for match in VALUE.finditer(sentence):
            if type_requested and not type_heading:
                before = re.split(r"\b(?:and|but|while|whereas)\b", sentence[:match.start()], flags=re.I)[-1]
                if not TYPE_SPECIMEN.search(before):
                    continue
            nearby = sentence[max(0, match.start() - 40):match.start()]
            if re.search(r"\b(?:not|cannot|unknown|unlikely|body density)\b", nearby, re.I):
                continue
            if measure.stage and measure.stage not in life_stages(
                re.split(r",|\b(?:but|while|whereas|and)\b", sentence[:match.start()], flags=re.I)[-1]
            ):
                continue
            data = numeric_value(match)
            if data and UNITS[data["unit"]][0] == measure.dimension and closest_metric(measure, item, sentence, match, previous):
                candidates.append({**data, "evidence_id": item["id"]})
        if candidates:
            # Multiple different numbers in one clause require an explicit metric association.
            if len(candidates) > 1:
                continue
            yield candidates[0], quote


@dataclass(frozen=True)
class Reading:
    rank: tuple
    reference: str
    year: int
    item: dict
    value: dict
    quote: str


def readings(index, dense, query, slug, measure, sources, *, papers, specimen=None, named_fields=()):
    if index is None:
        return []
    mode = "hybrid" if dense is not None else "keyword"
    hint = f"{measure.label} {query}"
    hits = ranked(index, dense, hint, mode, lambda r: r["taxon_slug"] == slug and (
        r["record_type"] == "passage" if papers else r["record_type"] in {"field", "claim"}))
    matches = []
    tokens = set(words(query))
    requested_authors = measure.authors
    for hit in hits:
        item = resolve(hit.row, sources)
        if named_fields and (item["record_type"] != "field" or item["title"] not in named_fields):
            continue
        if item["record_type"] == "field" and named_length_heading(item["title"]) and not named_fields:
            continue
        if measure.museum_only and "museum" not in f"{item['title']} {item['text']}".casefold():
            museum_reference = any(sources.references[ref["id"]]["type"] == "museum" for ref in item["references"])
            if named_fields and measure.specimen in {"mount", "mounted"}:
                museum_reference = any(
                    sources.references[ref]["type"] == "museum"
                    for claim in sources.dossiers[slug]["claims"]
                    if text_contains(claim["claim"], specimen) and MOUNT.search(claim["claim"])
                    for ref in claim["referenceIds"]
                )
            if "atlas" not in tokens and "mounted" not in tokens and not museum_reference:
                continue
        if "historical identification" in item["text"] and (
            not specimen or not (measure.study_dates or requested_authors or STUDY_WORDS.search(query.casefold()))
        ):
            continue
        args = next(quantities(item, slug, measure, sources, specimen=specimen), None)
        if not args:
            continue
        value, quote = args
        refs = [sources.references[ref["id"]] for ref in item["references"]]
        if GROWTH_STUDY.search(measure.prompt) and not any(
            re.search(r"\b(?:growth|ontogen\w*)\b", ref["title"], re.I) for ref in refs
        ):
            continue
        authors = {author.split()[-1].casefold() for ref in refs for author in ref["authors"] if author.split()}
        key = item["references"][0]["id"] if item["references"] else item["id"]
        year = refs[0]["year"] if refs else 0
        context = reading_context(quote, measure)
        if context:
            value["context"] = context
        named = bool(requested_authors & authors)
        if requested_authors and not named:
            continue
        if measure.study_dates and year not in measure.study_dates and not re.search(
            r"\b(?:later|subsequent|revised|reappraisal|recent)\b", query, re.I
        ):
            continue
        if measure.operation == "overlap" and (value["low"] is None or value["high"] is None):
            continue
        if measure.endpoint and (value[measure.endpoint] is None or value["low"] == value["high"]):
            continue
        if measure.operation == "spread" and (value["low"] is None or value["high"] is None or value["low"] == value["high"]):
            continue
        if (re.search(r"\b(?:range of|(?:mass|weight|size|length|force|estimate) range)\b", measure.prompt)
                and value["low"] == value["high"]):
            continue
        if "scaling equation" in quote and not (
            year in measure.study_dates or named or measure.oldest_study or "limb bone" in " ".join(words(query))
        ):
            continue
        priority = (year in measure.study_dates, named, bool(context and specimen),
                    not item["locator"].startswith("dataset-"),
                    "model range" in item["title"], -year if measure.oldest_study else 0,
                    item["record_type"] != "field", value["low"] != value["high"], hit.cosine or 0, hit.keyword)
        matches.append(Reading(priority, key, year, item, value, quote))
    return sorted(matches, key=lambda match: match.rank, reverse=True)


def measurement_answer(sparse, dense, papers, query, scope, measure, sources):
    # Subject ordering follows the question so that ratios use the requested numerator.
    tokens = words(query)
    def first_mention(slug):
        taxon = sources.taxa[slug]
        names = [taxon["scientificName"], taxon["commonName"], taxon["scientificName"].split()[0], *taxon["aliases"]]
        sequences = [words(alias) for alias in names if alias]
        return next((i for i in range(len(tokens)) if any(tokens[i:i + len(name)] == name for name in sequences if name)), len(tokens))

    paper_version, paper_sparse, paper_dense = papers or (None, None, None)
    targets = sorted(scope.named_subjects, key=lambda slug: (first_mention(slug), slug))
    reverse = measure.operation == "ratio" and bool(re.search(r"\bmultiple of\b.+\b(?:was|is)\b", query, re.I))
    if reverse:
        targets.reverse()
    specimens = requested_specimens(paper_sparse.records if paper_sparse else [], scope.named_subjects, query)
    headings = (named_length_fields(sparse, scope.named_subjects, query)
                if sparse is not None and measure.label == "body length" else [])
    for slug, name, _ in headings:
        if not any(spec[:2] == (slug, name) for spec in specimens):
            specimens.append((slug, name, name))
    if not specimens and ACCESSION.search(query):
        # A source can quote its accession in prose rather than a table. It
        # must still explicitly address that individual.
        if len(targets) != 1:
            return None
        specimens = [(targets[0], match[0], match[0]) for match in ACCESSION.finditer(query)]
    if specimens:
        specimens.sort(key=lambda spec: (" ".join(tokens).find(" ".join(words(spec[1]))), spec[1]))
    if len(specimens) > 3:
        return None
    if not specimens and re.search(r"""\b(?:nicknamed|called|named)\s+[‘“"']?[A-Z][a-z]+\b""", query):
        return None
    if STATISTIC.search(scope.without_subject):
        # We have no population or sample aggregation operation. A single
        # point estimate is not a mean, even if it comes from a large study.
        return None
    if measure.dimension in {"mass", "length"}:
        qualifiers = measurement_qualifiers(measure, specimens)
        measure = replace(measure, qualifiers=qualifiers)

    slots = [(slug, specimen) for slug, specimen, _ in specimens]
    slots.extend((slug, None) for slug in targets if all(slug != item[0] for item in specimens))
    plans = plan_measurements(query, slots, measure, sources, reverse_parts=reverse)
    if not plans or len(plans) > 3:
        return None
    if measure.operation in {"difference", "comparison", "ratio"} and len(plans) > 1 and measure.part is None:
        minima, maxima = len(re.findall(MINIMUM, query, re.I)), len(re.findall(MAXIMUM, query, re.I))
        if minima >= len(plans) and not maxima or maxima >= len(plans) and not minima:
            measure = replace(measure, endpoint="low" if minima else "high")
    preferred_specimen_slots = set(slots)
    if measure.specimen and len(slots) > 1:
        preferred_specimen_slots = {slot for phrase in re.split(r"\b(?:than|versus|vs|and|or)\b", query, flags=re.I)
                                    if SPECIMEN.search(phrase) for slot in matching_slots(phrase, slots, sources)}
        if len(preferred_specimen_slots) != 1:
            return None
    staged = stage_targets(query, slots, measure.stage, sources)
    shared_stage = len(staged) == len(slots)
    per_target = []
    for (slug, specimen), part, side, landmark in plans:
        if slug not in sources.dossiers:
            return None
        current = replace(
            measure, side=side, landmarks=(landmark,) if landmark else (), part=part,
            excludes_sail=measure.excludes_sail and part == "trunk",
            label=f"{part} {measure.axis}" if part else measure.label,
            evidence=anatomical_evidence(part, measure.axis) if part else measure.evidence,
            specimen=measure.specimen if (slug, specimen) in preferred_specimen_slots else None,
            stage=measure.stage if (slug, specimen) in staged else None,
        )
        named_fields = {title for owner, alias, title in headings if (slug, specimen) == (owner, alias)}
        literature = [] if measure.museum_only or named_fields else readings(
            paper_sparse, paper_dense, query, slug, current, sources, papers=True, specimen=specimen
        )
        atlas = [] if measure.papers_only and not measure.museum_only else readings(
            sparse, dense, query, slug, current, sources, papers=False, specimen=specimen, named_fields=named_fields
        )
        # A bound in a paper introduction is less informative than a
        # complete interval for the same metric in a cited dossier.
        options = literature or atlas
        if literature and atlas and None in (literature[0].value["low"], literature[0].value["high"]):
            complete = [option for option in literature + atlas
                        if option.value["low"] is not None and option.value["high"] is not None]
            options = complete or options
        # A study's length range need not coincide with the atlas estimate.
        # Keep the two sources separate for an unqualified size question.
        if (len(plans) == 1 and measure.operation == "value" and current.label == "body length"
                and not any((specimen, current.specimen, current.stage, measure.study_dates, measure.authors,
                             measure.oldest_study, measure.endpoint, measure.qualifiers))
                and literature and atlas and options is literature):
            field = atlas[0]
            if field.item["record_type"] == "field" and None not in (field.value["low"], field.value["high"]):
                options = [literature[0], field, *literature[1:]]
        if not options:
            return None
        per_target.append(options)
    chosen = [options[0] for options in per_target]
    if len(plans) == 2 and plans[0][0] == plans[1][0]:
        # Two measurements on one animal must come from the same study and individual.
        left, right = per_target
        matched = next(((a, b) for a in left for b in right if a.reference == b.reference
                        and specimen_label(a.quote) == specimen_label(b.quote)), None)
        if not matched:
            return None
        chosen = list(matched)
    if len(plans) == 1 and not measure.oldest_study and measure.operation != "spread":
        primary = chosen[0]
        alternatives = [option for option in per_target[0][1:] if option.reference != primary.reference
                        and (option.value["low"], option.value["high"]) != (primary.value["low"], primary.value["high"])]
        if measure.study_dates and re.search(r"\b(?:later|subsequent|revised|reappraisal|recent)\b", query, re.I):
            alternatives = [option for option in alternatives if option.year > primary.year]
        elif measure.study_dates:
            alternatives = [option for option in alternatives if option.year in measure.study_dates]
        if alternatives and (measure.operation != "value" or (
            not plans[0][0][1] and primary.item["record_type"] != "field"
        )):
            chosen.append(alternatives[0])

    if measure.study_dates and not measure.study_dates <= {choice.year for choice in chosen}:
        return None
    if measure.authors and not measure.authors <= {
        author.split()[-1].casefold() for choice in chosen for ref in choice.item["references"]
        for author in sources.references[ref["id"]]["authors"] if author.split()
    }:
        return None
    if measure.dimension == "mass" and LIMB_METHOD.search(measure.prompt):
        if not any(re.search(r"\b(?:scaling equation|limb[ -]bone (?:scaling|proportions))\b", choice.quote, re.I)
                   for choice in chosen):
            return None
        if "3 d" in measure.prompt and not any(re.search(r"\b(?:volumetric|3D)\b", choice.quote, re.I) for choice in chosen):
            return None
    if measure.operation in {"difference", "ratio", "overlap"} and len(chosen) != 2:
        return None
    if measure.operation == "comparison" and len(chosen) < 2:
        return None
    if len({choice.item["id"] for choice in chosen}) != len(chosen):
        return None
    values = [choice.value for choice in chosen]
    if measure.stage and not shared_stage:
        for (slot, *_), choice in zip(plans, chosen):
            if slot in staged and not choice.value.get("context"):
                # Retain the actual wording in the relevant result card.
                stage = re.search(rf"\b(?:{STAGES[measure.stage]})\b", choice.quote, re.I)
                if not stage:
                    return None
                choice.value["context"] = stage[0]
    excerpts = [(choice.item, choice.quote) for choice in chosen]
    time_ids = []
    if measure.also_age:
        age_rows = [row for row in sparse.records if row["record_type"] == "field"
                    and row["locator"] == "/temporalRange" and row["taxon_slug"] in targets]
        if len(age_rows) != len(targets):
            return None
        for row in age_rows:
            age = resolve(row, sources)
            time_ids.append(age["id"])
            excerpts.append((age, age["text"]))
    version = paper_version if any(item["record_type"] == "passage" for item, _ in excerpts) else sources.version
    result = verified_paper_answer(version, excerpts)
    if result is None:
        return None
    label = f"{' and '.join(measure.parts)} {measure.axis}" if len(measure.parts) > 1 else measure.label
    if measure.stage and shared_stage:
        label = f"{measure.stage} {label}"
    result["measurement"] = {"label": f"{label} excluding tail" if measure.without_tail else label,
                             "operation": measure.operation, "unit": measure.unit,
                             "lower_first": measure.lower_first, "values": values, "endpoint": measure.endpoint,
                             "time_ids": time_ids}
    return result
