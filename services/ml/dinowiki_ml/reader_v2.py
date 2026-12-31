"""Plan once, then answer the exact clauses through the existing evidence service."""

import re
from collections import defaultdict
from dataclasses import dataclass, field, replace
from time import monotonic

from .answers import question_scope
from .evidence import resolve, verified_segments
from .reader_anatomy import anatomy_evidence
from .reader_answers import (
    COLOR, SKIN, PaperIndexUnavailable, PaperSource, asks_about_method, method_excerpts, topic_terms,
)
from .reader_contracts import (
    Citation, GlossaryBlock, MeasurementBlock, QuoteBlock, ReaderPart, ReaderResponse, Versions, reader_outcome,
)
from .reader_facts import catalog_age, catalog_request, catalog_rows, make_catalog_block
from .reader_locomotion import stage_gait
from .reader_plan import independent_parts, topic_for
from .reader_query import RULES, catalog_text, example_size, glossary_terms, reference_scope
from .reader_relevance import requested_action, review_excerpt, supports_finding
from .retrieval import ranked

UNKNOWN = re.compile(r"\b(?:unknown|undetermin\w*|uncertain|cannot (?:tell|determine|rule out)|"
                     r"not (?:the .*pigment|reveal|preserve|sample|known)|remain[s]? uncertain)\b", re.I)
SKIN_EXTENT = re.compile(r"\b(?:all over|entire (?:animal|body)|whole (?:animal|body)|everywhere)\b", re.I)
HORN_USE = re.compile(r"\b(?:fought|fight\w*|combat|encounters?|used .*horn|horn.*use)\b", re.I)
FEATHER_EXTENT = re.compile(r"\b(?:covered|covering|all over|everywhere|feathered)\b", re.I)
ENCOUNTER_ORDER = re.compile(
    r"(?:(?:can|could|do) we (?:tell|know) )?(?:who|which (?:animal|dinosaur|one)) "
    r"(?:attacked|struck|charged) first (?:in|from) (?:the |that )?(?:and )?(?:fighting|combat|encounter) fossil"
)
ENCOUNTER_LIMIT = re.compile(
    r"\b(?:cannot|does not|cannot reliably) (?:establish|tell|determine) "
    r"(?:how the (?:confrontation|fight|encounter) (?:began|started)|(?:which (?:animal|one)|who) attacked first)\b", re.I,
)


def extract_citations(items, segments=None):
    if segments is None:
        return [Citation(evidence_id=item["id"], field=source_field, quote=item[source_field])
                for item in items for source_field in ("text", "competing_interpretation") if item[source_field]]
    by_id = {item["id"]: item for item in items}
    citations = []
    for segment in segments:
        item = by_id.get(segment.get("evidence_id"))
        quote = segment.get("quote")
        if not item or not isinstance(quote, str) or not quote.strip() or segment.get("text", quote) != quote:
            return []
        for source_field in ("text", "competing_interpretation"):
            if quote in (item[source_field] or ""):
                citations.append(Citation(evidence_id=item["id"], field=source_field, quote=quote))
                break
        else:
            return []
    return citations


def verified_quotes(items, segments=None):
    citations = extract_citations(items, segments)
    checks = [{"evidence_id": cite.evidence_id, "quote": cite.quote, "text": cite.quote} for cite in citations]
    return [QuoteBlock(citation=cite) for cite in citations] if verified_segments(
        checks, items, extractive=True, allow_papers=True,
    ) else []


def scope_reason(part):
    if part.scope.needs_subject:
        return "missing_subject"
    return "no_supported_value" if part.topic in {"mass", "size"} else "no_relevant_source"


def gap(part, code, status="missing"):
    return ReaderPart(id=part.id, question_span=part.span, topic=part.topic, subjects=list(part.subjects),
                      status=status, gap_code=code, blocks=[])


def complete(part, blocks, status="answered", *, subjects=None, topic=None):
    return ReaderPart(id=part.id, question_span=part.span, topic=topic or part.topic,
                      subjects=list(part.subjects if subjects is None else subjects), status=status, blocks=blocks)


def responsive_uncertainty(part, sources, sparse, dense):
    """Find evidence that explicitly answers a scoped uncertainty question."""
    scope = part.scope
    focus = scope.without_subject
    required = topic_terms(focus)
    if len(scope.named_subjects) == 2 and ENCOUNTER_ORDER.fullmatch(focus):
        # A shared fossil can document contact and explicitly leave the
        # sequence unknown. Both named animals must appear in the finding.
        query = part.query
        def accepts(entry):
            return (entry["evidence_class"] == "direct"
                    and question_scope(entry["text"], sources).named_subjects == scope.named_subjects
                    and re.search(r"\bfossil\b.*\b(?:contact|encounter)\b", entry["text"], re.I)
                    and ENCOUNTER_LIMIT.search(entry["competing_interpretation"] or ""))
    elif len(scope.named_subjects) != 1:
        return []
    elif part.topic == "color":
        # A whole-animal/skin pigment limitation cannot answer an eye,
        # feather, region, or exact-pattern question.
        general = {"original", "exact", "really", "actually", "definitely", "probably", "they", "them",
                   "color", "colour", "pigment", "blue", "green", "brown", "red", "orange", "yellow",
                   "black", "white", "purple", "pink", "gray", "grey"} | SKIN
        if not required <= general:
            return []
        query = "skin original color pigment known"
        accepts = lambda entry: COLOR.search(entry["title"]) and UNKNOWN.search(entry["text"])
    elif part.topic == "skin" and SKIN_EXTENT.search(focus):
        remaining = re.sub(SKIN_EXTENT, " ", focus)
        if not topic_terms(remaining) <= SKIN | {"find", "scientist", "preserved", "preserve", "fossil"}:
            return []
        query = "preserved skin scales sampled all over whole animal"
        accepts = lambda entry: bool(
            topic_terms(entry["title"]) & SKIN and topic_terms(entry["text"]) & SKIN
            and UNKNOWN.search(entry["competing_interpretation"] or "") and SKIN_EXTENT.search(entry["competing_interpretation"] or ""))
    elif HORN_USE.search(focus) and "horn" in required:
        if not required <= {"horn", "use", "used", "fight", "fighting", "fought", "combat", "definitely",
                            "encounter", "clear", "evidence", "prove", "fossils", "always"}:
            return []
        query = "horn use fighting injury inference encounters display"
        accepts = lambda entry: ("horn" in topic_terms(entry["title"]) and
                                HORN_USE.search(entry["text"]) and entry["competing_interpretation"])
    elif required & {"feather", "feathered"} and (FEATHER_EXTENT.search(part.query)
                                               or required <= {"feather", "feathered", "really", "had", "probably"}):
        if not required <= {"feather", "feathered", "covering", "covered", "whole", "really", "actually",
                            "probably", "extent", "had"}:
            return []
        query = "feather plumage extent covering integument"

        def accepts(entry):
            limitation = entry["competing_interpretation"]
            # Scale impressions alone cannot settle the presence of feathers.
            return bool(limitation and ("feather" in topic_terms(entry["title"])
                                        or "filamentous covering" in limitation.casefold()))
    else:
        return []

    allowed = lambda row: (row["taxon_slug"] in scope.named_subjects and row["record_type"] == "claim"
                           and row["review_layer"] == "reviewed_dossier")
    for hit in ranked(sparse, dense, query, "hybrid" if dense is not None else "keyword", allowed)[:6]:
        item = resolve(hit.row, sources)
        if accepts(item):
            return [item]
    return []


@dataclass
class ReaderInputs:
    sources: object
    sparse: object
    dense: object
    facts: dict | None
    papers: PaperSource
    answer: object
    model: object
    canceled: object
    deadline: float
    evidence: dict = field(default_factory=dict)
    packets: dict = field(default_factory=dict)
    metrics: dict = field(default_factory=dict)

    def remember(self, items):
        self.evidence.update((item["id"], item) for item in items)

    def quoted(self, part, items, status="answered", *, segments=None):
        blocks = verified_quotes(items, segments)
        if not blocks:
            return gap(part, scope_reason(part))
        self.remember(items)
        return complete(part, blocks, status)

    def review(self, part, trace, *, required_slug=None):
        picked = review_excerpt(part, self.sources, self.sparse, self.dense, self.model,
                                self.deadline - 2, self.canceled, trace, papers=self.papers)
        if not picked:
            return None
        item, status, segments = picked
        if required_slug is not None and item["taxon_slug"] != required_slug:
            return None
        if segments and self.papers.index and item["record_type"] == "passage" and asks_about_method(part.query):
            excerpts = method_excerpts(self.papers.index[1], self.sources, item, segments[0]["quote"])
            segments = [{"evidence_id": source["id"], "quote": text} for source, text in excerpts]
            return self.quoted(part, [source for source, _ in excerpts], status, segments=segments)
        return self.quoted(part, [item], status, segments=segments)

    def resolve_catalog(self, part, plan):
        rows = list(catalog_rows(plan, self.facts))
        if plan.filters.features:
            if not self.sparse:
                return gap(part, "index_unavailable", "unavailable")
            allowed = {row.slug for row in rows}
            query = "dinosaurs with " + " and ".join(plan.filters.features)
            found = anatomy_evidence(self.sparse, self.dense, query, self.sources,
                                     taxon_slugs=allowed, catalog=True) if allowed else []
            features = defaultdict(list)
            for item in found:
                features[item["taxon_slug"]].extend(extract_citations([item]))
            self.remember(found)
            rows = [row.model_copy(update={"feature_citations": features[row.slug]}) for row in rows if row.slug in features]
            if not rows and (plan.unique_subject or not allowed or not anatomy_evidence(
                self.sparse, self.dense, query, self.sources, catalog=True
            )):
                # An unrecognized or unverified feature is an evidence gap.
                # A documented feature with zero matches under the catalog
                # filters can be reported as a scoped zero.
                return gap(part, "no_relevant_source")
        if plan.unique_subject and len(rows) != 1:
            return gap(part, "missing_subject")
        status = "answered"
        if not rows:
            status = "no_matches"
        elif plan.filters.fact == "age" and any(self.facts["by_slug"][row.slug]["disputedEpoch"] for row in rows):
            status = "disputed"
        elif plan.filters.exclusion_test:
            excluded = set(plan.filters.exclude_locations)
            if not any(excluded.intersection(site["labels"]) for row in rows
                       for site in self.facts["by_slug"][row.slug]["sites"] if site["id"] in row.site_ids):
                return gap(part, "no_relevant_source")
        return complete(part, [make_catalog_block(plan, rows)], status)

    def resolve_size_example(self, part, example):
        dimension, group, unit = example
        unavailable = False
        for record in self.facts["records"]:
            if (record["archived"] or record["group"] not in self.facts["groups"][group]
                    or not any(fact["topic"] == "group" for fact in record["facts"])):
                continue
            if self.canceled.is_set() or monotonic() >= self.deadline:
                return gap(part, "deadline", "unavailable")
            # Use the numeric reader for the same dimension and unit. The
            # question leaves the choice of a named example open.
            subject = record["scientificName"]
            query = f"How {dimension} was {subject}" + (f" in {unit}" if unit else "")
            try:
                result = self.answer(query)
            except PaperIndexUnavailable:
                unavailable = True
                continue
            if result.get("measurement") and {item["taxon_slug"] for item in result["evidence"]} == {record["slug"]}:
                return complete(part, [MeasurementBlock(answer=result, sample_group=group)], subjects=(record["slug"],))
        if unavailable:
            return gap(part, "source_unavailable", "unavailable")
        return gap(part, "no_supported_value")

    def resolve_reference(self, part, trace):
        if not self.facts or part.subjects:
            return None
        reference = reference_scope(catalog_text(part.query), self.facts["groups"], self.facts["places"])
        if not reference:
            return None
        predicate, opening, remainder, example = reference
        selected = catalog_request(predicate, self.facts, ())
        if not selected or isinstance(selected, str) or selected.filters.features:
            return None
        rows = {row.slug: row for row in catalog_rows(selected, self.facts)}
        if not rows or (not example and len(rows) != 1):
            return gap(part, "missing_subject")
        if example:
            mode = "hybrid" if self.dense is not None else "keyword"
            hits = ranked(self.sparse, self.dense, remainder, mode, lambda row: (
                row["taxon_slug"] in rows and row["record_type"] == "claim" and row["review_layer"] == "reviewed_dossier"
            ))
            # Rank which named examples to check. A ranking cannot prove a
            # group-wide answer, and the interface labels this as an example.
            candidates = list(dict.fromkeys(hit.row["taxon_slug"] for hit in hits))[:2]
        else:
            candidates = list(rows)
        trace["eligible_taxa"] = list(rows)
        for slug in candidates:
            query = f"{opening} {self.sources.taxa[slug]['scientificName']} {remainder}?"
            scoped = replace(part, query=query, subjects=(slug,), topic=topic_for(query),
                             scope=question_scope(query, self.sources))
            reviewed = self.review(scoped, trace, required_slug=slug)
            if reviewed and reviewed.blocks:
                selection = replace(selected, filters=selected.filters.model_copy(update={"projection": "evidence"}))
                return complete(part, [make_catalog_block(selection, [rows[slug]]), *reviewed.blocks], reviewed.status)
        return None

    def resolve_part(self, part):
        if self.canceled.is_set() or monotonic() >= self.deadline:
            return gap(part, "deadline", "unavailable")
        if part.ambiguous_reference:
            return gap(part, "no_supported_value" if part.topic in {"size", "mass"} else "missing_subject")
        if self.facts and not part.subjects and (terms := glossary_terms(catalog_text(part.query))):
            return complete(part, [GlossaryBlock(terms=terms)])
        if self.facts and (age := catalog_age(part.query, self.facts, part.subjects)):
            disputed = any(self.facts["by_slug"][row.slug]["disputedEpoch"] for row in age.rows)
            return complete(part, [age], "disputed" if disputed else "answered", topic="age")
        lookup = catalog_request(part.query, self.facts, part.subjects) if self.facts else None
        if lookup == "unresolved_place":
            return gap(part, "unresolved_place")
        action = requested_action(part.query, part.scope.without_subject)
        if lookup and not action:
            return self.resolve_catalog(part, lookup)
        if not self.sparse:
            return gap(part, "index_unavailable", "unavailable")
        focus = catalog_text(part.scope.without_subject)
        if len(part.subjects) == 1 and any(re.fullmatch(RULES[key], focus) for key in ("profile_summary", "overview")):
            row = next((row for row in self.sparse.records if row["taxon_slug"] == part.subjects[0]
                        and row["record_type"] == "field" and row["locator"] == "/summary"), None)
            if row:
                return self.quoted(part, [resolve(row, self.sources)])
        if gait := stage_gait(part.scope, self.sources, self.sparse, self.dense):
            status = "source_uncertain" if gait["evidence_class"] != "direct" else "answered"
            return self.quoted(part, [gait], status)
        if self.facts and not part.subjects and (example := example_size(catalog_text(part.query), self.facts["groups"])):
            return self.resolve_size_example(part, example)
        if items := responsive_uncertainty(part, self.sources, self.sparse, self.dense):
            return self.quoted(part, items, "source_uncertain")
        result = self.answer(part.query, scope=part.scope)
        if result.get("measurement"):
            subjects = part.subjects or tuple(sorted({item["taxon_slug"] for item in result["evidence"]}))
            return complete(part, [MeasurementBlock(answer=result)], subjects=subjects)
        if result["insufficient_evidence"]:
            return gap(part, scope_reason(part))

        items = result["evidence"]
        blocks = verified_quotes(items, result["segments"])
        by_id = {item["id"]: item for item in items}
        findings = (b.citation for b in blocks if b.citation.field == "text")
        if not any(supports_finding(part.scope.without_subject, action, by_id[c.evidence_id], c.quote)
                   for c in findings):
            return gap(part, scope_reason(part))
        self.remember(items)
        uncertain = part.topic == "color" and any(UNKNOWN.search(x["text"]) for x in items)
        return complete(part, blocks, "source_uncertain" if uncertain else "answered")

    def extract(self, request):
        started = monotonic()
        parts = independent_parts(request.query, self.sources, facts=self.facts)
        fallback = []
        for part in parts:
            try:
                fallback.append(self.resolve_part(part))
            except PaperIndexUnavailable:
                fallback.append(gap(part, "source_unavailable", "unavailable"))
        self.metrics["retrieval_ms"] = round(1000 * (monotonic() - started))
        if self.model and self.sparse:
            trace = {}
            for index, (part, initial) in enumerate(zip(parts, fallback)):
                if initial.gap_code != "no_relevant_source":
                    continue
                part_trace = {}
                try:
                    reviewed = self.resolve_reference(part, part_trace) or self.review(part, part_trace)
                except PaperIndexUnavailable:
                    reviewed = gap(part, "source_unavailable", "unavailable")
                if reviewed:
                    fallback[index] = reviewed
                if part_trace:
                    trace[part.id] = part_trace
            self.metrics["relevance"] = trace
        if self.facts is None:
            # Keep independent measurements and excerpts. Only unresolved
            # catalog lookups depend on the missing or stale facts export.
            for index, (part, result) in enumerate(zip(parts, fallback)):
                if result.gap_code == "no_relevant_source" and part.topic in {"place", "age", "diet", "group"}:
                    fallback[index] = gap(part, "index_unavailable", "unavailable")
        return fallback

    def response(self, request, parts):
        # Return only sources cited by the final blocks. Measurements carry
        # their own evidence, but still depend on the same versioned indexes.
        evidence_ids = set()
        uses_facts = uses_papers = generated = False
        for part in parts:
            for block in part.blocks:
                if block.type == "quote":
                    evidence_ids.add(block.citation.evidence_id)
                elif block.type == "claim":
                    generated = True
                    evidence_ids.update(c.evidence_id for c in block.citations)
                elif block.type == "measurement":
                    uses_facts |= bool(block.sample_group)
                    uses_papers |= any(item.record_type == "passage" for item in block.answer.evidence)
                elif block.type in {"catalog", "age", "glossary"}:
                    uses_facts = True
                    if block.type == "catalog":
                        evidence_ids.update(c.evidence_id for row in block.rows for c in row.feature_citations)

        sources = [self.evidence[key] for key in sorted(evidence_ids)]
        uses_papers |= any(item["record_type"] == "passage" for item in sources)
        versions = Versions(atlas=self.sources.version, facts=self.facts["digest"] if uses_facts else None,
                            literature=self.papers.index[0] if uses_papers else None)
        return ReaderResponse(request_id=request.request_id, outcome=reader_outcome(parts), generation_used=generated,
                              versions=versions, parts=parts, evidence=sources)
