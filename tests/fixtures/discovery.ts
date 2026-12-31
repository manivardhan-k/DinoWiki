import { createRequire } from "node:module";
import type { ReferenceRecord, TaxonRecord } from "../../lib/content/schemas";
import type { Evidence } from "../../lib/discovery/client";

const readJson = createRequire(import.meta.url);
const dossier: TaxonRecord = readJson("../../data/taxa/records/tyrannosaurus-rex.json");
const bibliography: ReferenceRecord[] = readJson("../../data/references/references.json");
const claim = dossier.claims.find((entry) => entry.id === "trex-scaled-skin")!;
const href = `/taxa/${dossier.slug}`;

export const skinEvidence: Evidence = {
  id: `claim:${dossier.slug}:${claim.id}:${dossier.recordVersion}`,
  record_type: "claim", taxon_slug: dossier.slug, taxon_name: dossier.scientificName,
  title: claim.topic, text: claim.claim, href: `${href}#claim-${claim.id}`, locator: claim.id,
  review_layer: "reviewed_dossier", record_version: dossier.recordVersion, publication_status: dossier.status,
  evidence_class: claim.evidenceClass, confidence: claim.confidence, reviewed_at: claim.reviewedAt,
  competing_interpretation: claim.competingInterpretation ?? null,
  references: claim.referenceIds.map((id) => bibliography.find((ref) => ref.id === id)!).map((ref) => ({
    id: ref.id, title: ref.title, url: ref.doi ? `https://doi.org/${ref.doi}` : ref.url,
  })),
};

export const searchResponse = {
  corpus_version: "fixture", mode: "keyword", requested_mode: "hybrid", results: [skinEvidence],
  taxa: [{ taxon_slug: dossier.slug, href, support_ids: [skinEvidence.id] }],
};
export const askResponse = {
  corpus_version: "fixture", insufficient_evidence: false, generation_used: false, answer_mode: "extractive",
  segments: [{ text: skinEvidence.text, quote: skinEvidence.text, evidence_id: skinEvidence.id }],
  evidence: [skinEvidence], closest_evidence: [],
};
export const insufficientResponse = {
  corpus_version: "fixture", insufficient_evidence: true, generation_used: false, answer_mode: "insufficient_evidence",
  segments: [], evidence: [], closest_evidence: [skinEvidence],
};
