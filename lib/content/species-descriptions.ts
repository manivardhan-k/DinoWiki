import descriptions from "../../services/ml/sources/pbdb-descriptions.json";
import type { SearchTaxon } from "./schemas";

const descriptionsBySlug = new Map(descriptions.records.map((record) => [record.taxon_slug, record]));

export function getCatalogDescription(slug: string) {
  return descriptionsBySlug.get(slug) ?? null;
}

export function getSpeciesDescription(taxon: Pick<SearchTaxon, "slug" | "status">) {
  if (taxon.status !== "index_only") return null;
  return getCatalogDescription(taxon.slug);
}
