import { describe, expect, it } from "vitest";
import { manualCandidateManifestSchema } from "../../lib/reconstruction/schemas";

const validManifest = {
  kind: "manual_candidate_manifest",
  speciesSlug: "tyrannosaurus-rex",
  candidateId: "blender-parametric-anatomy-v1",
  sourceBriefVersion: "1.0.0",
  createdAt: "2026-08-12T09:00:00-04:00",
  tool: {
    name: "Blender",
    version: "5.2.0 LTS",
    script: "scripts/reconstruction/blender_build_trex.py",
  },
  dimensions: {
    targetLengthMeters: 12.3,
    actualLengthMeters: 12.3,
    tailMinimumClearanceMeters: 0.8,
    heelClearanceMeters: [0.45, 0.45],
  },
  anatomy: {
    functionalDigitsPerHand: [2, 2],
    forwardWeightBearingDigitsPerFoot: [3, 3],
    hallucesPerFoot: [1, 1],
    mouth: "closed",
    exposedTeeth: false,
    palms: "non_pronated",
  },
  topology: {
    meshObjects: 42,
    vertexCount: 50000,
    triangleCount: 100000,
  },
  workingFile: {
    file: "candidates/blender-parametric-anatomy-v1/trex-parametric-v1.blend",
    format: "blend",
    sha256: "b".repeat(64),
    fileSizeBytes: 900000,
  },
  output: {
    candidateId: "blender-parametric-anatomy-v1",
    file: "candidates/blender-parametric-anatomy-v1/mesh.glb",
    format: "glb",
    sha256: "a".repeat(64),
    fileSizeBytes: 1000000,
  },
};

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
