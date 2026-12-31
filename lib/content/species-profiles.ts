import snapshot from "../../services/ml/sources/pbdb-taxa.json";
import type { SearchTaxon } from "./schemas";
import { getSpeciesDescription } from "./species-descriptions";

const sourceTaxa = new Map(snapshot.records.map((taxon) => [`pbdb:${taxon.accepted_no}`, taxon]));

export function getSpeciesProfile(taxon: SearchTaxon) {
  const description = getSpeciesDescription(taxon);
  if (!description) return null;

  const { provenance } = description;
  const source = sourceTaxa.get(provenance.source_id);
  if (!source || source.accepted_name !== taxon.scientificName || source.accepted_rank !== "species") {
    throw new Error(`No matching PBDB species record for ${taxon.slug}`);
  }

  const interval = source.late_interval && source.late_interval !== source.early_interval
    ? `${source.early_interval}–${source.late_interval}`
    : source.early_interval;

  return {
    interval,
    family: source.family.startsWith("NO_") ? null : source.family,
    nameAttribution: source.taxon_attr,
    specimen: source.type_specimen,
    specimenMaterial: source.type_body_part === "other" ? null : source.type_body_part,
    occurrenceCount: source.n_occs,
    diet: source.diet && source.diet_basis ? { category: source.diet, basis: source.diet_basis } : null,
    snapshotDate: provenance.accessed_at.match(/\b\d{4}-\d{2}-\d{2}\b/)?.[0],
    provenance,
  };
}

export type SpeciesProfile = NonNullable<ReturnType<typeof getSpeciesProfile>>;
