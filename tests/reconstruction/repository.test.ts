import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadProductionDocuments, validateProductionDocuments } from "../../lib/reconstruction/repository";
import type {
  AnatomyReview,
  CandidateTransformation,
  GeneratorBenchmark,
  ProductionDocument,
  PublicationDecision,
  ReconstructionBrief,
  ReferenceInput,
} from "../../lib/reconstruction/schemas";

const digest = "b".repeat(64);

const brief: ReconstructionBrief = {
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
      requirement: "Balance the torso horizontally.",
      evidenceClass: "biomechanical_inference",
      confidence: "high",
      claimIds: ["trex-horizontal-posture"],
      sourceUrls: ["https://doi.org/10.1371/journal.pone.0026037"],
      mandatory: true,
      verification: "Inspect the lateral silhouette.",
    },
  ],
  colorPolicy: {
    evidenceClass: "plausible",
    statement: "Pigment is unknown.",
    allowed: ["muted countershading"],
    prohibited: ["claims of known pigment"],
  },
};

const reference: ReferenceInput = {
  kind: "reference_input",
  speciesSlug: "tyrannosaurus-rex",
  id: "trex-reference-v1",
  file: "references/trex-reference-v1.png",
  sha256: digest,
  createdAt: "2026-08-12",
  role: "generator_input",
  evidenceRole: "not_evidence",
  source: {
    type: "ai_generated",
    tool: "OpenAI built-in image generation",
    promptFile: "references/trex-reference-v1.prompt.txt",
  },
};

const benchmark: GeneratorBenchmark = {
  kind: "generator_benchmark",
  speciesSlug: "tyrannosaurus-rex",
  id: "trellis-q4-v1",
  inputReferenceId: "trex-reference-v1",
  generator: "TRELLIS.2 GGUF",
  modelId: "Aero-Ex/Trellis2-GGUF",
  modelRevision: "main",
  codeRevision: "main",
  seed: 0,
  status: "selected",
  license: {
    name: "MIT",
    url: "https://huggingface.co/microsoft/TRELLIS.2-4B",
    publicDisplay: "compatible",
    notes: "Code and weights are identified as MIT.",
  },
  startedAt: "2026-08-12T10:00:00Z",
  completedAt: "2026-08-12T10:10:00Z",
  elapsedSeconds: 600,
  config: { quantization: "Q4_K_M" },
  output: {
    candidateId: "trex-candidate-v1",
    file: "candidates/trex-candidate-v1.glb",
    format: "glb",
    sha256: digest,
    fileSizeBytes: 2_000_000,
  },
  logPath: "benchmarks/trellis-q4-v1.log",
};

const review: AnatomyReview = {
  kind: "anatomy_review",
  speciesSlug: "tyrannosaurus-rex",
  id: "candidate-review-v1",
  briefVersion: "1.0.0",
  candidateId: "trex-candidate-v1",
  reviewedAt: "2026-08-12",
  reviewer: {
    type: "human_scientific",
    name: "Qualified reviewer",
    qualification: "Vertebrate paleontology reviewer",
  },
  results: [
    {
      constraintId: "horizontal-posture",
      result: "pass",
      notes: "Matches the brief.",
    },
  ],
  status: "pass",
};

const transformation: CandidateTransformation = {
  kind: "candidate_transformation",
  speciesSlug: "tyrannosaurus-rex",
  id: "trex-correction-v1",
  sourceCandidateId: "trex-candidate-v1",
  createdAt: "2026-08-12T12:00:00Z",
  tool: {
    name: "Blender",
    version: "5.2.0",
    script: "scripts/reconstruction/blender_correct_candidate.py",
  },
  operations: [
    { id: "canonical-orientation", description: "Mapped the raw axes to X length, Y depth, and Z up." },
  ],
  output: {
    candidateId: "trex-corrected-v1",
    file: "candidates/trex-corrected-v1.glb",
    format: "glb",
    sha256: digest,
    fileSizeBytes: 2_000_000,
  },
};

const decision: PublicationDecision = {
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
  humanScientificReview: {
    reviewerName: "Qualified reviewer",
    qualification: "Vertebrate paleontology reviewer",
    reviewedAt: "2026-08-12",
  },
  finalArtifact: {
    candidateId: "trex-candidate-v1",
    file: "candidates/trex-candidate-v1.glb",
    webPath: "/specimens/tyrannosaurus-rex/exterior.glb",
    format: "glb",
    sha256: digest,
    fileSizeBytes: 2_000_000,
  },
  notes: "All gates passed.",
};

describe("production document relationships", () => {
  it("ignores auxiliary JSON generated inside candidate directories", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "dinowiki-production-"));
    const auditDirectory = path.join(root, "production", "tyrannosaurus-rex", "candidates", "run-v1", "audit");
    await mkdir(auditDirectory, { recursive: true });
    await writeFile(path.join(auditDirectory, "audit-manifest.json"), JSON.stringify({ views: ["side.png"] }));

    try {
      expect(await loadProductionDocuments(root)).toEqual({ documents: [], issues: [] });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("accepts one internally consistent publication packet", () => {
    const issues = validateProductionDocuments([brief, reference, benchmark, review, decision]);

    expect(issues).toEqual([]);
  });

  it("rejects a passing review that omits a mandatory constraint", () => {
    const incompleteReview: AnatomyReview = { ...review, results: [] };
    const documents: ProductionDocument[] = [brief, reference, benchmark, incompleteReview, decision];

    expect(validateProductionDocuments(documents)).toContainEqual(
      expect.objectContaining({ code: "missing_constraint_review" }),
    );
  });

  it("rejects a decision whose selected benchmark and final artifact disagree", () => {
    const mismatchedDecision: PublicationDecision = {
      ...decision,
      finalArtifact: decision.finalArtifact
        ? { ...decision.finalArtifact, candidateId: "different-candidate" }
        : null,
    };

    expect(validateProductionDocuments([brief, reference, benchmark, review, mismatchedDecision])).toContainEqual(
      expect.objectContaining({ code: "candidate_mismatch" }),
    );
  });

  it("accepts a reviewed final artifact descended from the selected benchmark through a transformation", () => {
    const correctedReview: AnatomyReview = {
      ...review,
      candidateId: "trex-corrected-v1",
    };
    const correctedDecision: PublicationDecision = {
      ...decision,
      finalArtifact: decision.finalArtifact
        ? { ...decision.finalArtifact, candidateId: "trex-corrected-v1" }
        : null,
    };

    expect(
      validateProductionDocuments([
        brief,
        reference,
        benchmark,
        transformation,
        correctedReview,
        correctedDecision,
      ]),
    ).toEqual([]);
  });
});
