import { describe, expect, it } from "vitest";
import { deriveViewerCapabilities } from "../../lib/specimen/capabilities";
import {
  makeAssetFile,
  makeValidTaxonRecord,
  reconstructionApprovalFixture,
  trexResearchOnlyFixture,
} from "../fixtures/taxa";

describe("viewer capabilities", () => {
  it("does not expose skeleton mode without an aligned licensed asset", () => {
    expect(deriveViewerCapabilities(trexResearchOnlyFixture).canShowSkeleton).toBe(false);
  });

  it("keeps the primary viewer unavailable for an unreviewed exterior", () => {
    const taxon = makeValidTaxonRecord();
    taxon.assets.reviewedAgainstBrief = false;

    const capabilities = deriveViewerCapabilities(taxon, reconstructionApprovalFixture);

    expect(capabilities.hasReviewedExterior).toBe(false);
  });

  it("derives every control from a reviewed, aligned manifest", () => {
    const taxon = makeValidTaxonRecord();
    taxon.assets = {
      ...taxon.assets,
      skeleton: makeAssetFile({
        id: "trex-skeleton-v1",
        url: "/specimens/tyrannosaurus-rex/skeleton.glb",
        sha256: "b".repeat(64),
        alignedToExterior: true,
      }),
      evidenceSkeleton: null,
      colorVariants: [
        {
          id: "earth-umber",
          label: "Earth umber",
          textureUrl: "/specimens/tyrannosaurus-rex/earth-umber.webp",
          evidenceClaimIds: ["trex-color-unknown"],
        },
      ],
      hotspots: [
        {
          id: "forelimb",
          label: "Forelimb",
          claimId: "trex-short-forelimbs",
          nodeName: "forelimb-left",
        },
      ],
    };

    expect(deriveViewerCapabilities(taxon, reconstructionApprovalFixture)).toEqual({
      hasReviewedExterior: true,
      canShowSkeleton: true,
      canExploreEvidenceSkeleton: false,
      canChangeColor: true,
      hasHotspots: true,
    });
  });

  it("exposes a standalone evidence skeleton without opening the life-reconstruction gate", () => {
    const taxon = structuredClone(trexResearchOnlyFixture);
    taxon.assets.evidenceSkeleton = makeAssetFile({ id: "sample-cast" });

    const capabilities = deriveViewerCapabilities(taxon);

    expect(capabilities.hasReviewedExterior).toBe(false);
    expect(capabilities.canExploreEvidenceSkeleton).toBe(true);
    expect(capabilities.canShowSkeleton).toBe(false);
  });
});
