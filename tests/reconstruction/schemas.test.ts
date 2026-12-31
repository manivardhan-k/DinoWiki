import { describe, expect, it } from "vitest";
import {
  anatomyReviewSchema,
  candidateTransformationSchema,
  generatorBenchmarkSchema,
  publicationDecisionSchema,
  reconstructionBriefSchema,
  referenceInputSchema,
} from "../../lib/reconstruction/schemas";

const digest = "a".repeat(64);

function makeBrief() {
  return {
    kind: "reconstruction_brief",
    speciesSlug: "tyrannosaurus-rex",
    version: "1.0.0",
    dossierVersion: "1.0.0",
    preparedAt: "2026-08-12",
    specimenBasis: [
      {
        id: "usnm-pal-555000",
        label: "USNM PAL 555000",
        sourceUrl: "https://naturalhistory.si.edu/object/nmnhpaleobiology_10250729",
        role: "whole-body proportions",
      },
    ],
    constraints: [
      {
        id: "horizontal-posture",
        region: "whole_body",
        requirement: "Balance the torso approximately horizontally over the hips.",
        evidenceClass: "biomechanical_inference",
        confidence: "high",
        claimIds: ["trex-horizontal-posture"],
        sourceUrls: ["https://doi.org/10.1371/journal.pone.0026037"],
        mandatory: true,
        verification: "Compare the lateral silhouette and center of mass.",
      },
    ],
    colorPolicy: {
      evidenceClass: "plausible",
      statement: "No direct pigment evidence is known for Tyrannosaurus rex.",
      allowed: ["muted countershading"],
      prohibited: ["labeling a palette as fossil-supported"],
    },
  };
}

describe("reconstruction production schemas", () => {
  it("requires a corrected candidate to record its source, tool, operations, and artifact", () => {
    const transformation = {
      kind: "candidate_transformation",
      speciesSlug: "tyrannosaurus-rex",
      id: "trex-correction-v1",
      sourceCandidateId: "trex-raw-v1",
      createdAt: "2026-08-12T12:00:00Z",
      tool: { name: "Blender", version: "5.2.0", script: "scripts/reconstruction/correct.py" },
      operations: [],
      output: {
        candidateId: "trex-corrected-v1",
        file: "candidates/trex-corrected-v1.glb",
        format: "glb",
        sha256: digest,
        fileSizeBytes: 1_000,
      },
    };

    expect(candidateTransformationSchema.safeParse(transformation).success).toBe(false);
  });

  it("validates the digest of an optional Blender working file", () => {
    const transformation = {
      kind: "candidate_transformation",
      speciesSlug: "tyrannosaurus-rex",
      id: "trex-correction-v1",
      sourceCandidateId: "trex-raw-v1",
      createdAt: "2026-08-12T12:00:00Z",
      tool: { name: "Blender", version: "5.2.0", script: "scripts/reconstruction/correct.py" },
      operations: [{ id: "orient", description: "Set canonical axes." }],
      workingFile: {
        file: "candidates/trex-corrected-v1.blend",
        format: "blend",
        sha256: "not-a-digest",
        fileSizeBytes: 1_000,
      },
      output: {
        candidateId: "trex-corrected-v1",
        file: "candidates/trex-corrected-v1.glb",
        format: "glb",
        sha256: digest,
        fileSizeBytes: 1_000,
      },
    };

    expect(candidateTransformationSchema.safeParse(transformation).success).toBe(false);
  });

  it("requires every visual constraint to name a scientific source", () => {
    const brief = makeBrief();
    brief.constraints[0].sourceUrls = [];

    expect(reconstructionBriefSchema.safeParse(brief).success).toBe(false);
  });

  it("rejects an AI-generated reference presented as scientific evidence", () => {
    const reference = {
      kind: "reference_input",
      speciesSlug: "tyrannosaurus-rex",
      id: "trex-reference-v1",
      file: "references/trex-reference-v1.png",
      sha256: digest,
      createdAt: "2026-08-12",
      role: "generator_input",
      evidenceRole: "scientific_evidence",
      source: {
        type: "ai_generated",
        tool: "OpenAI built-in image generation",
        promptFile: "references/trex-reference-v1.prompt.txt",
      },
    };

    expect(referenceInputSchema.safeParse(reference).success).toBe(false);
  });

  it("records a restricted generator without allowing it to become the selected run", () => {
    const benchmark = {
      kind: "generator_benchmark",
      speciesSlug: "tyrannosaurus-rex",
      id: "hunyuan-license-check",
      inputReferenceId: "trex-reference-v1",
      generator: "Hunyuan3D 2.1 MLX",
      modelId: "dgrauet/hunyuan3d-2.1-mlx",
      modelRevision: "main",
      codeRevision: "main",
      seed: 0,
      status: "selected",
      license: {
        name: "Tencent Hunyuan 3D 2.1 Community License",
        url: "https://github.com/dgrauet/Hunyuan3D-2.1-mlx/blob/main/LICENSE",
        publicDisplay: "restricted",
        notes: "Outputs cannot be displayed in several territories.",
      },
      startedAt: "2026-08-12T10:00:00Z",
      completedAt: "2026-08-12T10:00:01Z",
      elapsedSeconds: 1,
      config: {},
      output: null,
      logPath: null,
    };

    expect(generatorBenchmarkSchema.safeParse(benchmark).success).toBe(false);
  });

  it("requires a human scientific reviewer for a passing anatomy review", () => {
    const review = {
      kind: "anatomy_review",
      speciesSlug: "tyrannosaurus-rex",
      id: "candidate-review-v1",
      briefVersion: "1.0.0",
      candidateId: "trex-candidate-v1",
      candidateSha256: "a".repeat(64),
      reviewedAt: "2026-08-12",
      reviewer: {
        type: "automated",
        name: "DinoWiki production validator",
        qualification: "Deterministic constraint checker",
      },
      results: [
        {
          constraintId: "horizontal-posture",
          result: "pass",
          notes: "Silhouette falls within the target envelope.",
        },
      ],
      status: "pass",
    };

    expect(anatomyReviewSchema.safeParse(review).success).toBe(false);
  });

  it("rejects a publishable decision without a final reviewed GLB", () => {
    const decision = {
      kind: "publication_decision",
      speciesSlug: "tyrannosaurus-rex",
      briefVersion: "1.0.0",
      dossierVersion: "1.0.0",
      decidedAt: "2026-08-12",
      status: "publishable",
      selectedBenchmarkId: "trellis-q4-v1",
      anatomyReviewId: "candidate-review-v1",
      licenseReview: {
        status: "compatible",
        license: "MIT",
        sourceUrl: "https://huggingface.co/microsoft/TRELLIS.2-4B",
        reviewedAt: "2026-08-12",
      },
      performanceReview: {
        status: "pass",
        fileSizeBytes: 2_000_000,
        triangleCount: 100_000,
        reviewedAt: "2026-08-12",
      },
      humanScientificReview: null,
      finalArtifact: null,
      notes: "Not actually ready.",
    };

    expect(publicationDecisionSchema.safeParse(decision).success).toBe(false);
  });
});
