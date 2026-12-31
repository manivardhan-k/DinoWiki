"""Resolve walking posture only where evidence binds it to the requested stage."""

import re

from .evidence import resolve
from .measurements import STAGES, life_stages
from .reader_anatomy import SENTENCE_BREAK
from .reader_query import normalize
from .retrieval import ranked

STAGE_TERM = "(?:" + "|".join(STAGES.values()) + ")"
STAGE_COUNT = re.compile(rf"^how many legs did (?:an? |the )?{STAGE_TERM} (?:use|walk on|move on)$")
STAGE_COMPARE = re.compile(rf"^how did (?:it )?(?:get around|walk|move) (?:as an? |at ){STAGE_TERM} "
                           rf"compared (?:to|with) (?:when it hatched|(?:as an? |at ){STAGE_TERM})$")
HATCHED = re.compile(r"\bwhen it hatched\b")
GAIT = {
    2: re.compile(r"\b(?:biped\w*|(?:two|2)[ -]leg(?:ged|s))\b", re.I),
    4: re.compile(r"\b(?:quadruped\w*|(?:four|4)[ -]leg(?:ged|s)|all fours)\b", re.I),
}


def stage_gait(scope, sources, sparse, dense):
    if len(scope.named_subjects) != 1 or scope.subjects != scope.named_subjects:
        return None
    focus = normalize(scope.without_subject)
    if not (STAGE_COUNT.fullmatch(focus) or STAGE_COMPARE.fullmatch(focus)):
        return None
    stages = set(life_stages(focus))
    if HATCHED.search(focus):
        stages.add("hatchling")
    if not stages:
        return None
    slug, = scope.named_subjects
    mode = "hybrid" if dense is not None else "keyword"
    eligible = lambda row: (row["record_type"] == "claim" and row["taxon_slug"] == slug
                            and row["review_layer"] == "reviewed_dossier")
    valid = []
    all_postures = {stage: set() for stage in stages}
    for hit in ranked(sparse, dense, "walking posture bipedal quadrupedal " + focus, mode, eligible):
        item = resolve(hit.row, sources)
        if item["evidence_class"] not in {"direct", "biomechanical_inference"} or item["confidence"] == "low":
            continue
        supported = {}
        for sentence in SENTENCE_BREAK.split(item["text"]):
            scoped = life_stages(sentence)
            counts = [count for count, label in GAIT.items() if label.search(sentence)]
            if len(scoped) != 1 or scoped[0] not in stages or len(counts) != 1:
                continue
            stage, = scoped
            if re.search(r"\b(?:not|never|unknown|unresolved|may or may not)\b", sentence, re.I):
                continue
            supported.setdefault(stage, set()).update(counts)
            all_postures[stage].update(counts)
        if supported.keys() == stages:
            valid.append(item)
    # Both stages of a comparison must be present in one reviewed finding.
    if valid and all(len(counts) == 1 for counts in all_postures.values()):
        return valid[0]
    return None
