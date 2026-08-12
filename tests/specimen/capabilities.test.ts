import { describe, expect, it } from "vitest";
import { deriveViewerCapabilities } from "../../lib/specimen/capabilities";
import type { SpecimenAssetManifest } from "../../lib/content/schemas";
import { makeAssetFile } from "../fixtures/taxa";

const emptyManifest: SpecimenAssetManifest = {
  exterior: null,
  skeleton: null,
  colorVariants: [],
  hotspots: [],
  reviewedAgainstBrief: false,
};

describe("viewer capabilities", () => {
  it("does not expose skeleton mode without an aligned licensed asset", () => {
    expect(deriveViewerCapabilities(emptyManifest).canShowSkeleton).toBe(false);
  });

  it("keeps the primary viewer unavailable for an unreviewed exterior", () => {
    const capabilities = deriveViewerCapabilities({
      ...emptyManifest,
      exterior: makeAssetFile(),
      reviewedAgainstBrief: false,
    });

    expect(capabilities.hasReviewedExterior).toBe(false);
  });

  it("derives every control from a reviewed, aligned manifest", () => {
    const capabilities = deriveViewerCapabilities({
      exterior: makeAssetFile(),
      skeleton: makeAssetFile({
        id: "trex-skeleton-v1",
        alignedToExterior: true,
      }),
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
      reviewedAgainstBrief: true,
    });

    expect(capabilities).toEqual({
      hasReviewedExterior: true,
      canShowSkeleton: true,
      canChangeColor: true,
      hasHotspots: true,
    });
  });
});
