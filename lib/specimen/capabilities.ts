import { matchesPublication, type PublicationBinding } from "../content/publication";
import type { TaxonRecord } from "../content/schemas";
import type { ViewerCapabilities } from "./types";

export function deriveViewerCapabilities(
  taxon: TaxonRecord,
  approval?: PublicationBinding,
): ViewerCapabilities {
  const manifest = taxon.assets;
  const hasReviewedExterior = matchesPublication(taxon, approval);

  return {
    hasReviewedExterior,
    canShowSkeleton: Boolean(
      hasReviewedExterior &&
        manifest.skeleton &&
        manifest.skeleton.alignedToExterior === true,
    ),
    canExploreEvidenceSkeleton: Boolean(manifest.evidenceSkeleton),
    canChangeColor: hasReviewedExterior && manifest.colorVariants.length > 0,
    hasHotspots: hasReviewedExterior && manifest.hotspots.length > 0,
  };
}
