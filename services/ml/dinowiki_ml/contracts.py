from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

RecordType = Literal["taxon", "claim", "field", "description", "passage"]
ReviewLayer = Literal["taxon_index", "reviewed_dossier", "supplementary"]
Mode = Literal["keyword", "semantic", "hybrid"]
Query = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class Request(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Filters(Request):
    taxon_slug: str | None = Field(None, min_length=1, max_length=100)
    record_types: list[RecordType] | None = Field(None, max_length=5)
    review_layer: ReviewLayer | None = None
    reference_id: str | None = Field(None, min_length=1, max_length=150)

    def matches(self, row: dict) -> bool:
        return ((self.taxon_slug is None or self.taxon_slug == row["taxon_slug"])
                and (self.record_types is None or row["record_type"] in self.record_types)
                and (self.review_layer is None or self.review_layer == row["review_layer"])
                and (self.reference_id is None or self.reference_id in row["source_ids"]))


class AskRequest(Request):
    query: Query


class SearchRequest(AskRequest):
    mode: Mode = "hybrid"
    top_k: int = Field(6, ge=1, le=20, strict=True)
    filters: Filters = Field(default_factory=Filters)
    include_supplementary: bool = False


class Reference(BaseModel):
    id: str
    title: str
    url: str


class Provenance(BaseModel):
    source_id: str
    source_url: str
    attribution: str
    license: str
    license_url: str
    accessed_at: str
    content_hash: str


class PassageLocation(BaseModel):
    section: str
    paragraph: int
    char_start: int
    char_end: int


class Evidence(BaseModel):
    id: str
    record_type: RecordType
    taxon_slug: str
    taxon_name: str
    title: str
    text: str
    href: str
    review_layer: ReviewLayer
    record_version: str
    locator: str
    evidence_class: str | None
    confidence: str | None
    reviewed_at: str | None
    publication_status: str
    competing_interpretation: str | None
    references: list[Reference]
    provenance: Provenance | None = None
    passage_location: PassageLocation | None = None


class TaxonGroup(BaseModel):
    taxon_slug: str
    href: str
    support_ids: list[str]


class SearchResult(BaseModel):
    corpus_version: str
    requested_mode: Mode
    mode: Mode
    results: list[Evidence]
    taxa: list[TaxonGroup]


class Segment(BaseModel):
    text: str
    evidence_id: str
    quote: str


class MeasuredValue(BaseModel):
    evidence_id: str
    value_text: str
    unit: str
    low: float | None
    high: float | None
    context: str | None = None


class MeasurementResult(BaseModel):
    label: str
    operation: Literal["value", "comparison", "difference", "ratio", "spread", "overlap"]
    unit: str
    lower_first: bool
    values: list[MeasuredValue]
    endpoint: Literal["low", "high"] | None = None
    time_ids: list[str] = Field(default_factory=list)


class AnswerResult(BaseModel):
    corpus_version: str
    insufficient_evidence: bool
    generation_used: Literal[False]
    answer_mode: Literal["insufficient_evidence", "extractive"]
    segments: list[Segment]
    evidence: list[Evidence]
    closest_evidence: list[Evidence]
    measurement: MeasurementResult | None = None
