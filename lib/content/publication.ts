import type { TaxonRecord } from "./schemas";

// Only the server validates production documents and the bytes on disk.
export interface PublicationBinding {
  speciesSlug: string;
  dossierVersion: string;
  briefVersion: string;
  candidateId: string;
  webPath: string;
  sha256: string;
}

export function matchesPublication(record: TaxonRecord, approval?: PublicationBinding) {
  const { exterior, reviewedAgainstBrief, illustrativeLife, webModel, mintModels, skeleton, evidenceSkeleton } = record.assets;
  if (!approval || !exterior || !reviewedAgainstBrief || record.status !== "reconstruction_available") return false;

  const otherModels = [illustrativeLife, webModel, skeleton, evidenceSkeleton, ...(mintModels ?? [])];
  return approval.speciesSlug === record.slug &&
    approval.dossierVersion === record.recordVersion &&
    approval.briefVersion === exterior.briefVersion &&
    approval.candidateId === exterior.id &&
    approval.webPath === exterior.url &&
    approval.sha256 === exterior.sha256 &&
    !otherModels.some((model) => model && (model.url === exterior.url || model.sha256 === exterior.sha256));
}
