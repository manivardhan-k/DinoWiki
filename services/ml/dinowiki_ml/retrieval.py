"""BM25 and rank fusion over the published offline manifest."""

import math
import re
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass

DEFAULT_RRF_CONSTANT = 60

# Function words carry little evidence about the subject of a scientific question.
STOP = set("""a about an and any are as at be been by can could did do does during for
from had has have how in into is it its of on or our than that the their these this
those to was we what when where which who why will with would were s t""".split())


def words(text: str) -> list[str]:
    normalized = unicodedata.normalize("NFKD", text.casefold())
    return re.findall(r"[a-z]+|\d+(?:\.\d+)?", normalized)


def terms(text: str) -> list[str]:
    result = []
    for word in words(text):
        if word in STOP:
            continue
        if word.endswith("ies") and len(word) > 4:
            word = word[:-3] + "y"
        elif word.endswith("s") and len(word) > 3 and not word.endswith(("ss", "us", "is")):
            word = word[:-1]
        result.append(word)
    return result


def _normalize_catalog_text(text: str) -> str:
    return " ".join(unicodedata.normalize("NFKC", text).casefold().replace("–", "-").split())


def _primary_catalog_pattern(field: str) -> re.Pattern[str] | None:
    # The first catalog value may be followed by a comment or additional accessions.
    identifier = _normalize_catalog_text(re.split(r"[(,]", field, maxsplit=1)[0])
    if not re.fullmatch(r"[a-z][a-z0-9 ./-]*[0-9]", identifier):
        return None
    # Preserve boundaries inside catalog strings, but allow punctuation at the end of a sentence.
    return re.compile(rf"(?<![\w./-]){re.escape(identifier)}(?![\w/-]|\.[\w./-])")


class BM25:
    def __init__(self, records: list[dict], k1: float = 1.2, b: float = 0.75):
        self.records = records
        counts = [Counter(terms(row["search_text"])) for row in records]
        frequencies = Counter(term for row in counts for term in row)
        sizes = [sum(row.values()) for row in counts]
        avg = sum(sizes) / max(1, len(sizes)) or 1.0
        self.specimen_patterns = {}
        for idx, row in enumerate(records):
            if row.get("record_type") == "description" and (field := row.get("type_specimen")):
                if pattern := _primary_catalog_pattern(field):
                    self.specimen_patterns[idx] = pattern
        self.postings = defaultdict(list)
        for idx, row in enumerate(counts):
            norm = k1 * (1 - b + b * sizes[idx] / avg)
            for term, frequency in row.items():
                df = frequencies[term]
                idf = math.log1p((len(records) - df + 0.5) / (df + 0.5))
                self.postings[term].append((idx, idf * frequency * (k1 + 1) / (frequency + norm)))

    def scores(self, query: str) -> list[float]:
        scores = [0.0] * len(self.records)
        for term in set(terms(query)):
            for idx, contribution in self.postings.get(term, ()):
                scores[idx] += contribution
        return scores


def reciprocal_rank_fusion(rankings: list[list[int]], constant: int = DEFAULT_RRF_CONSTANT) -> dict[int, float]:
    scores = defaultdict(float)
    for ranking in rankings:
        for rank, idx in enumerate(ranking, start=1):
            scores[idx] += 1 / (constant + rank)
    return dict(scores)


@dataclass(frozen=True)
class Hit:
    row: dict
    keyword: float
    cosine: float | None


class JoinedDense:
    """Both indexes use the same query encoder and normalized cosine scale."""

    def __init__(self, first, second):
        self.first, self.second = first, second

    def scores(self, query):
        return [*self.first.scores(query), *self.second.scores(query)]


def ranked(index: BM25, dense, query: str, mode: str, allowed=None) -> list[Hit]:
    indexes = [i for i, row in enumerate(index.records) if allowed is None or allowed(row)]
    lexical = index.scores(query) if mode != "semantic" else [0.0] * len(index.records)
    cosines = dense.scores(query) if mode != "keyword" and dense is not None else None

    def ordered(scores, positive):
        return sorted((i for i in indexes if not positive or scores[i] > 0),
                      key=lambda i: (-scores[i], index.records[i]["id"]))

    sparse_rank = ordered(lexical, True)
    dense_rank = ordered(cosines, False) if cosines is not None else []
    if mode == "hybrid" and cosines is not None:
        fused = reciprocal_rank_fusion([sparse_rank, dense_rank])
        ranking = sorted(fused, key=lambda i: (-fused[i], index.records[i]["id"]))
        if index.specimen_patterns:
            catalog_query = _normalize_catalog_text(query)
            matches = [i for i, pattern in index.specimen_patterns.items() if pattern.search(catalog_query)]
            if len(matches) == 1 and matches[0] in fused:
                match = matches[0]
                ranking.remove(match)
                ranking.insert(0, match)
    elif mode == "semantic":
        ranking = dense_rank
    else:
        ranking = sparse_rank
    return [Hit(index.records[i], lexical[i], float(cosines[i]) if cosines is not None else None)
            for i in ranking]


def aggregate(hits: list[Hit], limit: int) -> list[dict]:
    groups = {}
    for hit in hits:
        slug = hit.row["taxon_slug"]
        if slug not in groups:
            if len(groups) >= limit:
                continue
            groups[slug] = {"taxon_slug": slug, "href": f"/taxa/{slug}", "support_ids": []}
        ids = groups[slug]["support_ids"]
        if len(ids) < 3:
            ids.append(hit.row["id"])
    return list(groups.values())
