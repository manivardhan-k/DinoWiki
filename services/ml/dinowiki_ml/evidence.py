"""Resolve display metadata and quotes against the source snapshot used for retrieval."""

from .corpus import Sources


def resolve(row: dict, sources: Sources) -> dict:
    slug = row["taxon_slug"]
    taxon = sources.taxa[slug]
    result = {k: row[k] for k in ("id", "record_type", "taxon_slug", "title", "text", "href",
                                  "review_layer", "record_version", "locator")}
    result.update(taxon_name=taxon["scientificName"], publication_status=taxon["status"],
                  evidence_class=None, confidence=None, reviewed_at=None,
                  competing_interpretation=None, references=[])
    if row["review_layer"] == "supplementary" and row["record_type"] in {"description", "passage"}:
        result["provenance"] = row["provenance"]
        if row["record_type"] == "passage":
            ref = sources.references[row["reference_id"]]
            result["references"] = [{"id": ref["id"], "title": ref["title"], "url": f"https://doi.org/{ref['doi']}"}]
            result["passage_location"] = {k: row[k] for k in ("section", "paragraph", "char_start", "char_end")}
        return result
    if row["record_type"] == "taxon":
        return result
    record = sources.dossiers[slug]
    result["reviewed_at"] = record["reviewedAt"]
    if row["record_type"] == "claim":
        claim = next(c for c in record["claims"] if c["id"] == row["locator"])
        result.update(text=claim["claim"], confidence=claim["confidence"], evidence_class=claim["evidenceClass"],
                      reviewed_at=claim["reviewedAt"], competing_interpretation=claim.get("competingInterpretation"))
        for ref_id in claim["referenceIds"]:
            ref = sources.references[ref_id]
            url = f"https://doi.org/{ref['doi']}" if ref.get("doi") else ref["url"]
            result["references"].append({"id": ref_id, "title": ref["title"], "url": url})
    elif row["locator"].startswith("/measurements/"):
        position = int(row["locator"].split("/")[-1])
        result["confidence"] = record["measurements"][position]["confidence"]
    return result


def normalize_quote(text: str) -> str:
    return " ".join(text.casefold().split())


def verified_segments(segments: list, evidence: list[dict], *, extractive: bool, allow_papers=False) -> bool:
    by_id = {source["id"]: source for source in evidence}
    if not segments:
        return False
    for segment in segments:
        if not isinstance(segment, dict):
            return False
        values = [segment.get(key) for key in ("evidence_id", "text", "quote")]
        if not all(isinstance(v, str) and v.strip() for v in values):
            return False
        evidence_id, statement, quote = values
        source = by_id.get(evidence_id)
        if not source:
            return False
        dossier = source["review_layer"] == "reviewed_dossier" and source["record_type"] in {"claim", "field"}
        paper = (allow_papers and extractive and source["review_layer"] == "supplementary"
                 and source["record_type"] == "passage" and source.get("passage_location") and source.get("provenance"))
        if not (dossier or paper):
            return False
        quote = normalize_quote(quote)
        parts = [source["text"], source["competing_interpretation"] or ""]
        if not any(quote in normalize_quote(part) for part in parts):
            return False
        if extractive and normalize_quote(statement) != quote:
            return False
    return True


def _extractive_answer(version, evidence, excerpts, *, closest=None, allow_papers=False):
    segments = [{"text": quote, "quote": quote, "evidence_id": item["id"]} for item, quote in excerpts]
    supported = verified_segments(segments, evidence, extractive=True, allow_papers=allow_papers)
    return {"corpus_version": version, "insufficient_evidence": not supported,
            "generation_used": False, "answer_mode": "extractive" if supported else "insufficient_evidence",
            "segments": segments if supported else [], "evidence": evidence if supported else [],
            "closest_evidence": [] if supported else (closest or [])}


def excerpt_answer(sources, evidence, closest=None):
    excerpts = ((item, text) for item in evidence
                for text in (item["text"], item["competing_interpretation"]) if text)
    return _extractive_answer(sources.version, evidence, excerpts, closest=closest)


def verified_paper_answer(version, excerpts):
    evidence = [item for item, _ in excerpts]
    result = _extractive_answer(version, evidence, excerpts, allow_papers=True)
    return None if result["insufficient_evidence"] else result
