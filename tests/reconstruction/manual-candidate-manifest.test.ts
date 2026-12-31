import { describe, expect, it } from "vitest";
import { manualCandidateManifestSchema } from "../../lib/reconstruction/schemas";

import { validManifest } from "../fixtures/manual-candidate";

describe("manual reconstruction candidate manifests", () => {
  it("accepts an anatomy scaffold with the mandatory countable structures", () => {
    expect(manualCandidateManifestSchema.safeParse(validManifest).success).toBe(true);
  });

  it("rejects extra manual digits and ground-contacting counterbalances", () => {
    const invalid = structuredClone(validManifest);
    invalid.anatomy.functionalDigitsPerHand = [3, 2];
    invalid.dimensions.tailMinimumClearanceMeters = 0;
    expect(manualCandidateManifestSchema.safeParse(invalid).success).toBe(false);
  });

  it("rejects a scaffold outside the declared adult length tolerance", () => {
    const invalid = structuredClone(validManifest);
    invalid.dimensions.actualLengthMeters = 11.8;
    expect(manualCandidateManifestSchema.safeParse(invalid).success).toBe(false);
  });
});
