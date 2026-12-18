"""Conservative, verbatim answers. Topic support is independent of fused rank."""

from dataclasses import dataclass
from heapq import nlargest
from statistics import median

from .evidence import excerpt_answer, resolve
from .retrieval import STOP, ranked, terms, words

# General question framing alone does not support a scientific answer.
FRAMING = set(terms("""animal atlas according actually anyone could definitely describe dinosaur
document dossier evidence explain find fossil get have having here i if kind know known
many mean must originally part physical prove really record reconstruction say see show
species study suggest supports tell there thing two us whether"""))


@dataclass(frozen=True)
class Question:
    subjects: frozenset[str]
    focus: str
    needs_subject: bool
    family_example: bool
    without_subject: str
    named_subjects: frozenset[str]


def question_scope(query: str, sources) -> Question:
    tokens = words(query)
    names, groups, max_length = sources.subject_terms
    subjects, families, positions = set(), set(), set()
    index = 0
    while index < len(tokens):
        # A species name takes precedence over a shorter, possibly ambiguous genus.
        for length in range(min(max_length, len(tokens) - index), 0, -1):
            phrase = tuple(tokens[index:index + length])
            if phrase in names or phrase in groups:
                if phrase in names:
                    subjects.update(names[phrase])
                else:
                    families.update(groups[phrase])
                positions.update(range(index, index + length))
                index += length
                break
        else:
            index += 1
    named_subjects = frozenset(subjects)
    named = bool(named_subjects)
    if subjects.isdisjoint(families):
        subjects.update(families)
    focus = " ".join(token for i, token in enumerate(tokens)
                     if i not in positions and token not in STOP and set(terms(token)).isdisjoint(FRAMING))
    unbound_pronoun = bool({"it", "its", "they", "their", "them"}.intersection(tokens))
    has_noun = bool({"animal", "animals", "dinosaur", "dinosaurs", "specimen"}.intersection(tokens))
    # A family dossier can give a named example. It cannot establish a universal claim.
    universal = bool(families and not named and {"all", "every", "always"}.intersection(tokens))
    demonstrative = any(a in {"this", "that", "those", "these"} and
                        b in {"animal", "dinosaur", "species", "specimen", "animals", "dinosaurs", "specimens"}
                        for a, b in zip(tokens, tokens[1:]))
    needs_subject = (not subjects and (demonstrative or (unbound_pronoun and not has_noun))) or universal
    without_subject = " ".join(token for i, token in enumerate(tokens) if i not in positions)
    return Question(frozenset(subjects), focus, needs_subject, bool(families and not named), without_subject, named_subjects)


@dataclass(frozen=True)
class Gate:
    prominence: float = 0.10
    separation: float = 0.03


DEFAULT_GATE = Gate()


def topic_support(hit, requested: set[str], background: float, competitor: float, gate: Gate) -> bool:
    if not requested:
        return False
    content = hit.row["search_text"].split("\n", 1)[-1]
    locator = hit.row["locator"].removeprefix(hit.row["taxon_slug"])
    overlap = requested.intersection(terms(content) + terms(locator))
    coverage = len(overlap) / len(requested)
    if hit.cosine is None:
        return coverage >= 2 / 3
    prominence = hit.cosine - background
    if coverage >= 2 / 3 and prominence > 0:
        return True
    if hit.cosine - competitor < gate.separation:
        return False
    return (coverage >= 1 / 3 and prominence >= gate.prominence
            or prominence >= 1.5 * gate.prominence)


def answer(sparse, dense, query, sources, *, gate=DEFAULT_GATE, closest_count=3):
    scope = question_scope(query, sources)
    requested = set(terms(scope.focus)) - FRAMING
    mode = "hybrid" if dense is not None else "keyword"

    def eligible(row):
        slug = row["taxon_slug"]
        return (row["record_type"] in {"claim", "field"} and row["review_layer"] == "reviewed_dossier"
                and (slug in scope.subjects if scope.subjects else slug not in sources.archived_slugs))

    scoped = ranked(sparse, dense, scope.focus or query, mode, eligible)
    supported = []
    compares_family = scope.family_example and len(scope.subjects) > 1
    if (scoped and requested and not scope.needs_subject and (len(scope.subjects) <= 1 or compares_family)
            and scope.subjects.issubset(sources.dossiers)):
        # A high cosine for a taxon name alone carries little evidence about the question.
        # Compare the candidate with the other reviewed records in the same taxon scope.
        candidates = scoped[:5]
        background = best = runner_up = 0.0
        if dense is not None:
            scores = [h.cosine for h in scoped]
            if len(scores) > 1:
                background = median(scores)
                best, runner_up = nlargest(2, scores)
            candidates = sorted(candidates, key=lambda h: -h.cosine)
        for hit in candidates:
            competitor = runner_up if hit.cosine == best else best
            if topic_support(hit, requested, background, competitor, gate):
                # A family lookup can cite one clear example. Several supported
                # species need a narrower question before choosing an answer.
                if supported and hit.row["taxon_slug"] != supported[0].row["taxon_slug"]:
                    supported.clear()
                    break
                if not supported:
                    supported.append(hit)
                if not compares_family:
                    break
    result = excerpt_answer(sources, [resolve(hit.row, sources) for hit in supported])
    if not result["insufficient_evidence"]:
        return result
    nearest = scoped[:closest_count]
    if not nearest:
        # With no lexical hits there is no closest reviewed passage. A matched index
        # entry can still explain what the atlas actually has for the subject.
        nearest = ranked(sparse, dense, query, mode, lambda row: row["record_type"] == "taxon"
                         and (not scope.subjects or row["taxon_slug"] in scope.subjects))[:closest_count]
    result["closest_evidence"] = [resolve(hit.row, sources) for hit in nearest]
    return result
