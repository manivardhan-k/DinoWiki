"""The v2 reader has a separate, closed wire contract."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from .contracts import AnswerResult, Evidence, Query

Identifier = Annotated[str, StringConstraints(min_length=1, max_length=500)]
RequestID = Annotated[str, StringConstraints(min_length=1, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")]
Digest = Annotated[str, StringConstraints(pattern=r"^[a-f0-9]{64}$")]
Topic = Literal["place", "age", "group", "diet", "size", "mass", "skin", "color", "anatomy", "behavior", "other"]
Status = Literal["answered", "source_uncertain", "disputed", "no_matches", "missing", "unavailable"]
Outcome = Literal["complete", "partial", "no_matches", "insufficient", "unavailable"]
Gap = Literal["unresolved_place", "missing_subject", "no_supported_value", "no_relevant_source", "index_unavailable", "source_unavailable", "deadline"]
UNAVAILABLE = {"index_unavailable", "source_unavailable", "deadline"}
RESOLVED = {"answered", "source_uncertain", "disputed", "no_matches"}
CitationField = Literal["text", "competing_interpretation"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class ReaderRequest(Strict):
    query: Query
    request_id: RequestID


class Versions(Strict):
    atlas: Digest
    facts: Digest | None = None
    literature: Digest | None = None


class Citation(Strict):
    evidence_id: Identifier
    field: CitationField
    quote: Annotated[str, StringConstraints(min_length=1, max_length=10000)]


class QuoteBlock(Strict):
    type: Literal["quote"] = "quote"
    citation: Citation


class ClaimBlock(Strict):
    type: Literal["claim"] = "claim"
    text: Annotated[str, StringConstraints(min_length=1, max_length=480)]
    citations: list[Citation] = Field(min_length=1, max_length=2)


class CatalogFilters(Strict):
    locations: list[Identifier] = Field(default_factory=list, max_length=8)
    exclude_locations: list[Identifier] = Field(default_factory=list, max_length=8)
    location_mode: Literal["any", "all"] = "all"
    period: Identifier | None = None
    diet: Literal["plant eater", "meat eater", "mixed diet", "predator"] | None = None
    groups: list[Identifier] = Field(default_factory=list)
    features: list[Identifier] = Field(default_factory=list, max_length=6)
    fact: Literal["place", "age", "diet", "group", "predator"] | None = None
    projection: Literal["diet", "evidence"] | None = None
    # An observed excluded site can contradict a universal claim.
    exclusion_test: bool = False


class CatalogRow(Strict):
    slug: Identifier
    fact_ids: list[Identifier]
    site_ids: list[Identifier]
    feature_citations: list[Citation] = Field(default_factory=list)


class CatalogBlock(Strict):
    type: Literal["catalog"] = "catalog"
    operation: Literal["value", "list", "count"]
    filters: CatalogFilters
    rows: list[CatalogRow] = Field(max_length=54)


class MeasurementBlock(Strict):
    type: Literal["measurement"] = "measurement"
    answer: AnswerResult
    sample_group: Identifier | None = None


class AgeRow(Strict):
    slug: Identifier
    min_ma: Annotated[float, Field(ge=0, allow_inf_nan=False)]
    max_ma: Annotated[float, Field(ge=0, allow_inf_nan=False)]


class AgeBlock(Strict):
    type: Literal["age"] = "age"
    operation: Literal["period", "overlap", "earlier", "later", "oldest"]
    rows: list[AgeRow] = Field(min_length=1, max_length=54)


class GlossaryBlock(Strict):
    type: Literal["glossary"] = "glossary"
    terms: list[Identifier] = Field(min_length=1, max_length=2)


Block = Annotated[QuoteBlock | ClaimBlock | CatalogBlock | MeasurementBlock | AgeBlock | GlossaryBlock,
                  Field(discriminator="type")]


class ReaderPart(Strict):
    id: Identifier
    question_span: Query | None = None
    topic: Topic
    subjects: list[Identifier] = Field(max_length=8)
    status: Status
    gap_code: Gap | None = None
    blocks: list[Block] = Field(max_length=128)

    @model_validator(mode="after")
    def check_gap(self):
        resolved = self.status in RESOLVED
        if resolved != bool(self.blocks) or resolved == bool(self.gap_code):
            raise ValueError("Only unresolved parts have a gap and no blocks")
        if (self.status == "unavailable") != (self.gap_code in UNAVAILABLE):
            raise ValueError("Availability status and gap disagree")
        return self


class ReaderResponse(Strict):
    version: Literal["reader.v2"] = "reader.v2"
    request_id: RequestID
    versions: Versions
    outcome: Outcome
    generation_used: bool
    parts: list[ReaderPart] = Field(min_length=1, max_length=6)
    evidence: list[Evidence] = Field(max_length=256)

    @model_validator(mode="after")
    def check_outcome(self):
        if self.outcome != reader_outcome(self.parts):
            raise ValueError("Reader outcome disagrees with its parts")
        return self


def reader_outcome(parts: list[ReaderPart]) -> Outcome:
    if all(part.status == "no_matches" for part in parts):
        return "no_matches"
    if all(part.status in RESOLVED for part in parts):
        return "complete"
    if any(part.status in RESOLVED for part in parts):
        return "partial"
    return "unavailable" if any(part.status == "unavailable" for part in parts) else "insufficient"
