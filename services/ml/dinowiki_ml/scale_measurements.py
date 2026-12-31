"""Recover fossil observations from source-aligned comparative prose."""

import re
from collections import defaultdict

from .evidence import resolve, verified_paper_answer
from .measurements import DIMENSIONS, MASS, STATISTIC, UNITS, VALUE, life_stages, numeric_value, text_contains
from .retrieval import words


SCALE = re.compile(r"\b(?:scales?|scutes?)\b", re.I)
FLANK = re.compile(r"\b(?:flanks?|body sides?|sides? of (?:its|the|their) body|lateral torso)\b", re.I)
SIZE = re.compile(r"\b(?:size|dimens\w*|diameter|big\w*|large\w*|small\w*|width|wide\w*|length|"
                  r"millimet(?:er|re)s?|centimet(?:er|re)s?|\d+\s*(?:mm|cm)|mm|cm|inches|compare)\b", re.I)
OTHER_DETAIL = re.compile(r"\b(?:spacing|spaced|distance between|thickness|height|tall|average|mean|"
                          r"underbelly|underside|belly|backs?|dorsal|necks?|forelimbs?|hindlimbs?|shoulders?|"
                          r"tails?|cheeks?|faces?|frills?|feet|pelvic|cloaca|spines?|"
                          r"(?:whole|entire) body|all over|covered entirely|always)\b", re.I)
BACKGROUND = re.compile(r"\b(?:basement|background) scales?\b", re.I)
FEATURE = re.compile(r"\bfeature scales? (?:are|were)\b", re.I)
END = re.compile(r"(?<=[.!?])\s+(?=[A-Z][a-z]{2,}\b)")
FOSSIL = re.compile(r"\b(?P<genus>[A-Z][a-z]{4,}) \((?P<accession>[A-Z]{2,8}(?: [A-Z]{1,8})?[ .-]+[A-Z]?\d[\d.]*)(?=[;, )]|$)")
SPECIES_LEVEL = re.compile(r"\b(?:to species|(?:what|which) species|identif\w* (?:to|as)|"
                           r"species identification|at species level|just the genus|only the genus|specifically|confirm that)\b", re.I)


def asks_for_scale_size(query):
    return bool(SCALE.search(query) and (SIZE.search(query) or SPECIES_LEVEL.search(query)))


def comparison_paragraph(rows):
    """Recover the contiguous source prefix across the original chunk boundaries."""
    by_start = {row["char_start"]: row for row in rows}
    parts = []
    end = 0
    for start, row in sorted(by_start.items()):
        if start - end not in (0, 1) or not parts and start:
            break
        parts.append(" " * (start - end) + row["text"])
        end = row["char_end"]
    return "".join(parts)


def flank_observations(rows):
    paragraph = comparison_paragraph(rows)
    if not (lead := FEATURE.search(paragraph)):
        return []
    # The preceding context establishes both the sampled region and the
    # type of scale. Stop at the end of the list, before other dimensions.
    if not FLANK.search(paragraph[max(0, lead.start() - 220):lead.start()]):
        return []
    stop = END.search(paragraph, lead.end())
    end = stop.start() if stop else len(paragraph)
    measurements = list(VALUE.finditer(paragraph, lead.end(), end))
    observations = []
    for index, match in enumerate(measurements):
        value = numeric_value(match)
        if not value or UNITS[value["unit"]][0] != "length":
            continue
        next_value = measurements[index + 1].start() if index + 1 < len(measurements) else end
        for fossil in FOSSIL.finditer(paragraph, match.end(), next_value):
            # A catalog identifier belongs to the preceding value only
            # inside the description of that same set of scales.
            context = paragraph[fossil.start():fossil.end()]
            if paragraph[fossil.end():].startswith(")"):
                context += ")"
            candidates = [
                row for row in rows
                if row["char_start"] <= match.start() and row["char_end"] >= fossil.end()
                and context in row["text"]
            ]
            if candidates:
                genus = fossil["genus"]
                row = min(candidates, key=lambda item: (not item["taxon_slug"].startswith(genus.casefold() + "-"), item["id"]))
                observations.append((genus, fossil["accession"], context, value, row))
    return observations


def background_observations(rows, feature_observations):
    paragraph = comparison_paragraph(rows)
    opening = re.search(r"\bbasement scales? on the flanks?\b", paragraph, re.I)
    if not opening:
        return []
    samples = {}
    for genus, accession, *_ in feature_observations:
        samples.setdefault(genus, set()).add(accession)
    measurements = []
    boundaries = list(END.finditer(paragraph, opening.start()))
    starts = [opening.start(), *(boundary.end() for boundary in boundaries)]
    ends = [*(boundary.start() for boundary in boundaries), len(paragraph)]
    for start, end in zip(starts, ends):
        text = paragraph[start:end]
        if not BACKGROUND.search(text):
            continue
        for genus, accessions in samples.items():
            # Match a measurement after its named subject, as in a
            # relative clause. Other taxa in the sentence cannot supply it.
            named = re.search(rf"\b{re.escape(genus)}\s+(?:which,?\s+)?(?:with|has|have)\s+"
                              r"(?:a\s+)?(?:diameter|width)(?:\s+of)?\s*", text)
            if not named or len(accessions) != 1:
                continue
            number = VALUE.match(text, named.end())
            value = numeric_value(number) if number else None
            if not value or UNITS[value["unit"]][0] != "length":
                continue
            candidates = [row for row in rows if row["char_start"] <= start + named.start()
                          and row["char_end"] >= start + number.end()]
            if candidates:
                row = min(candidates, key=lambda item: (not item["taxon_slug"].startswith(genus.casefold() + "-"), item["id"]))
                measurements.append((genus, next(iter(accessions)), genus, value, row))
    return measurements


def explicit_species(query, scope, sources):
    names = set()
    for slug in scope.named_subjects:
        name = sources.taxa[slug]["scientificName"]
        genus, _, species = name.partition(" ")
        if species and (text_contains(query, name) or text_contains(query, f"{genus[0]}. {species}")):
            names.add(genus)
    return names


def scale_size_answer(sparse, query, scope, sources, version):
    # These observations identify a specimen and a sampled region. They do
    # not encode a developmental stage or a population statistic.
    if not (FLANK.search(query) or re.search(r"\bsides?\b", query, re.I) or SPECIES_LEVEL.search(query)):
        return None
    if (OTHER_DETAIL.search(query) or STATISTIC.search(query) or life_stages(query) or MASS.search(query)
            or any(re.search(rf"\b(?:{forms})\b", query, re.I) for axis, forms in DIMENSIONS.items()
                   if axis not in {"length", "width"})
            or any(re.search(rf"\b(?:in|to|as|many) (?:{forms})\b", query, re.I)
                   for dimension, forms in UNITS.values() if dimension != "length")
            or re.search(r"\b(?:eggs?|eggshells?|eyes?|irises?)\b", query, re.I)):
        return None
    paragraphs = defaultdict(list)
    for row in sparse.records:
        key = row["pmcid"], row["section"], row["paragraph"]
        paragraphs[key].append(row)
    name_scope = {sources.taxa[slug]["scientificName"].split()[0].casefold() for slug in scope.named_subjects}
    explicit = explicit_species(query, scope, sources)
    background = bool(BACKGROUND.search(query))
    query_text = " ".join(words(query))
    unit = next((key for key, (dimension, forms) in UNITS.items() if dimension == "length"
                 and re.search(rf"\b(?:in|to|as|many) (?:{forms})\b", query_text)), "mm")
    for rows in paragraphs.values():
        observations = flank_observations(rows)
        if background:
            observations = background_observations(rows, observations)
        selected = [
            item for item in observations
            if text_contains(query, item[0]) or text_contains(query, item[1]) or item[0].casefold() in name_scope
        ]
        found = {item[0].casefold() for item in selected}
        if not selected or not name_scope <= found or len(selected) > 3:
            continue
        if explicit or SPECIES_LEVEL.search(query) and not SIZE.search(query):
            for genus, accession, _, _, row in selected:
                if explicit and genus not in explicit:
                    continue
                pattern = re.compile(rf"\b{re.escape(genus)} sp\.", re.I)
                for method in sparse.records:
                    if (method["pmcid"] == row["pmcid"] and pattern.search(method["text"])
                            and text_contains(method["text"], accession)):
                        return verified_paper_answer(version, [(resolve(method, sources), method["text"])])
            return None
        comparison = len(selected) > 1
        if not comparison and re.search(r"\b(?:versus|vs|than|compar\w*|both|between|difference|ratio)\b", query, re.I):
            continue
        operation = "value"
        if comparison:
            operation = "comparison"
            if re.search(r"\b(?:ratio|times as|times bigger|how many times)\b", query, re.I):
                operation = "ratio"
            elif re.search(r"\b(?:difference|how much (?:bigger|larger|smaller)|how many .* (?:bigger|larger|smaller))\b", query, re.I):
                operation = "difference"
        if operation in {"ratio", "difference"} and len(selected) != 2:
            continue
        selected.sort(key=lambda item: query_text.find(item[0].casefold()) if text_contains(query, item[0])
                      else query_text.find(" ".join(words(item[1]))))
        excerpts, values = [], []
        for _, _, context, value, row in selected:
            excerpts.append((resolve(row, sources), row["text"]))
            values.append({**value, "evidence_id": row["id"], "context": context})
        if len({row["id"] for _, _, _, _, row in selected}) != len(selected):
            continue
        if answer := verified_paper_answer(version, excerpts):
            answer["measurement"] = {
                "label": "flank background scale size" if background else "flank feature scale size",
                "operation": operation, "unit": unit,
                "lower_first": bool(re.search(r"\bsmaller\b", query, re.I)), "values": values,
            }
            return answer
    return None
