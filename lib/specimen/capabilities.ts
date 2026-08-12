import type { SpecimenAssetManifest } from "../content/schemas";
import type { ViewerCapabilities } from "./types";

export function deriveViewerCapabilities(
  manifest: SpecimenAssetManifest,
): ViewerCapabilities {
  const hasReviewedExterior = Boolean(
    manifest.exterior && manifest.reviewedAgainstBrief,
  );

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
