import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  loadProductionDocuments,
  validateProductionDocuments,
  validateProductionRoot,
} from "../../lib/reconstruction/repository";
import { manualCandidateManifestSchema, productionDocumentSchema } from "../../lib/reconstruction/schemas";
import { validManifest } from "../fixtures/manual-candidate";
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
const otherDigest = "c".repeat(64);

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
  candidateSha256: digest,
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
    sha256: otherDigest,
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

const publishableArtifact = decision.finalArtifact!;

const manualManifest = {
  ...validManifest,
  inputReferenceIds: [reference.id],
  tool: { ...validManifest.tool, scriptSha256: digest },
};

const manualReview: AnatomyReview = {
  ...review,
  candidateId: manualManifest.candidateId,
  candidateSha256: manualManifest.output.sha256,
};

const manualDecision = {
  ...decision,
  selectedBenchmarkId: null,
  manualCandidateId: manualManifest.candidateId,
  performanceReview: {
    ...decision.performanceReview,
    fileSizeBytes: manualManifest.output.fileSizeBytes,
    triangleCount: manualManifest.topology.triangleCount,
  },
  finalArtifact: {
    ...publishableArtifact,
    ...manualManifest.output,
  },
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
    const acceptedDecision = productionDocumentSchema.parse(decision);
    const issues = validateProductionDocuments([brief, reference, benchmark, review, acceptedDecision]);

    expect(issues).toEqual([]);
  });

  it("rejects a species packet with no publication decision", () => {
    expect(validateProductionDocuments([brief, reference, benchmark, review])).toContainEqual(
      expect.objectContaining({ code: "missing_publication_decision" }),
    );
  });

  it("rejects a missing production root", async () => {
    const root = path.join(tmpdir(), `dinowiki-missing-${randomUUID()}`);

    expect(await validateProductionRoot(root)).toContainEqual(
      expect.objectContaining({ code: "missing_production" }),
    );
  });

  it("rejects a human review whose digest differs from the final candidate", () => {
    const mismatchedReview = { ...review, candidateSha256: otherDigest };

    expect(validateProductionDocuments([brief, reference, benchmark, mismatchedReview, decision]))
      .not.toEqual([]);
  });

  it.each([
    { field: "sha256", artifact: { ...publishableArtifact, sha256: otherDigest } },
    { field: "file", artifact: { ...publishableArtifact, file: "candidates/different.glb" } },
  ])("rejects a final artifact with mismatched $field", ({ artifact }) => {
    const mismatchedDecision = { ...decision, finalArtifact: artifact };

    expect(validateProductionDocuments([brief, reference, benchmark, review, mismatchedDecision]))
      .not.toEqual([]);
  });

  it("rejects a decision whose dossier version differs from the brief", () => {
    const mismatchedDecision = { ...decision, dossierVersion: "2.0.0" };

    expect(validateProductionDocuments([brief, reference, benchmark, review, mismatchedDecision]))
      .not.toEqual([]);
  });

  it("rejects a review for a different known brief than the decision", () => {
    const otherBrief = { ...brief, version: "2.0.0" };
    const mismatchedReview = { ...review, briefVersion: otherBrief.version };

    expect(validateProductionDocuments([brief, otherBrief, reference, benchmark, mismatchedReview, decision]))
      .not.toEqual([]);
  });

  it("rejects multiple decisions even when their dates differ", () => {
    const laterDecision = { ...decision, decidedAt: "2026-08-13" };

    expect(validateProductionDocuments([brief, reference, benchmark, review, decision, laterDecision]))
      .not.toEqual([]);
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
      candidateId: transformation.output.candidateId,
      candidateSha256: transformation.output.sha256,
    };
    const correctedDecision: PublicationDecision = {
      ...decision,
      finalArtifact: {
        ...publishableArtifact,
        candidateId: transformation.output.candidateId,
        file: transformation.output.file,
        sha256: transformation.output.sha256,
      },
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

describe("two-view generator benchmarks", () => {
  const frontInput = "candidates/run/front.png";
  const rearInput = "candidates/run/rear.png";
  const patchCommit = "b".repeat(40);
  const secondaryReference: ReferenceInput = {
    ...reference,
    id: "second",
    file: "references/second.png",
    sha256: otherDigest,
  };
  const twoViewConfig = {
    fusionMode: "stochastic",
    experimentalPatch: "https://example.org/patch",
    experimentalPatchCommit: patchCommit,
    secondaryReferenceId: secondaryReference.id,
    inputs: [frontInput, rearInput],
  };
  const twoViewBenchmark: GeneratorBenchmark = {
    ...benchmark,
    id: "trellis-two-view-v1",
    codeRevision: `${"a".repeat(40)}+${patchCommit}`,
    config: twoViewConfig,
    logPath: "benchmarks/run.log",
    logSha256: digest,
  };
  it.each([
    [rearInput, "missing_file"],
    [rearInput, "digest_mismatch"],
    [frontInput, "digest_mismatch"],
    ["benchmarks/run.log", "digest_mismatch"],
    ["references/chroma.png", "digest_mismatch"],
    ["references/input.prompt.txt", "digest_mismatch"],
  ])("checks synthetic two-view input %s for %s", async (file, code) => {
    const root = await mkdtemp(path.join(tmpdir(), "dinowiki-inputs-"));
    const dir = path.join(root, "production", reference.speciesSlug);
    const primary = {
      ...reference,
      source: {
        type: "ai_generated", tool: "fixture", promptFile: "references/input.prompt.txt",
        promptSha256: digest, chroma: { file: "references/chroma.png", sha256: digest },
      },
    };
    try {
      await mkdir(dir, { recursive: true });
      for (const doc of [primary, secondaryReference, twoViewBenchmark, brief]) {
        await writeFile(path.join(dir, doc.kind + ("id" in doc ? doc.id : "") + ".json"), JSON.stringify(doc));
      }
      if (code !== "missing_file") {
        await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
        await writeFile(path.join(dir, file), "changed bytes");
      }
      const issues = await validateProductionRoot(root);
      expect(issues).toContainEqual(expect.objectContaining({ code, message: expect.stringContaining(file) }));
    } finally {
      await rm(root, { recursive: true });
    }
  });

  const twoViewDecision = { ...decision, selectedBenchmarkId: twoViewBenchmark.id };

  it("accepts a selected two-view benchmark with registered references and run provenance", () => {
    expect(validateProductionDocuments([
      brief, reference, secondaryReference, twoViewBenchmark, review, twoViewDecision,
    ])).toEqual([]);
  });

  it.each([
    { detail: "no secondary reference ID", changes: { config: { ...twoViewConfig, secondaryReferenceId: undefined } } },
    { detail: "an unknown secondary reference", changes: { config: { ...twoViewConfig, secondaryReferenceId: "unknown" } } },
    { detail: "the primary reference as the secondary reference", changes: { config: { ...twoViewConfig, secondaryReferenceId: reference.id } } },
    { detail: "no second input path", changes: { config: { ...twoViewConfig, inputs: [frontInput] } } },
    { detail: "duplicate input paths", changes: { config: { ...twoViewConfig, inputs: [frontInput, frontInput] } } },
    { detail: "no log hash", changes: { logSha256: undefined } },
    { detail: "a code revision pinned to a different patch", changes: { codeRevision: `${"a".repeat(40)}+${"c".repeat(40)}` } },
  ] satisfies { detail: string; changes: Partial<GeneratorBenchmark> }[])("rejects $detail", ({ changes }) => {
    expect(validateProductionDocuments([
      brief, reference, secondaryReference, { ...twoViewBenchmark, ...changes }, review, twoViewDecision,
    ])).not.toEqual([]);
  });
});

describe("manual candidate publication", () => {
  it("accepts a reviewed manual output with its brief, registered inputs and script digest", () => {
    expect(validateProductionDocuments([
      brief,
      reference,
      manualCandidateManifestSchema.parse(manualManifest),
      manualReview,
      productionDocumentSchema.parse(manualDecision),
    ])).toEqual([]);
  });

  it("rejects a publication that selects both a manual candidate and a generator benchmark", () => {
    expect(productionDocumentSchema.safeParse({ ...manualDecision, selectedBenchmarkId: benchmark.id }).success)
      .toBe(false);
  });

  it.each([
    { detail: "missing input IDs", manifest: { ...manualManifest, inputReferenceIds: undefined } },
    { detail: "an empty input list", manifest: { ...manualManifest, inputReferenceIds: [] } },
    { detail: "an unknown input", manifest: { ...manualManifest, inputReferenceIds: ["unknown-reference"] } },
    { detail: "a different source brief", manifest: { ...manualManifest, sourceBriefVersion: "2.0.0" } },
    { detail: "a missing script hash", manifest: { ...manualManifest, tool: validManifest.tool } },
  ])("rejects a manual publication with $detail", ({ manifest }) => {
    const parsed = manualCandidateManifestSchema.safeParse(manifest);
    if (parsed.success) {
      expect(validateProductionDocuments([
        brief,
        reference,
        parsed.data,
        manualReview,
        productionDocumentSchema.parse(manualDecision),
      ])).not.toEqual([]);
    } else {
      expect(parsed.error.issues.length).toBeGreaterThan(0);
    }
  });

  it("rejects a manual decision without human signoff or a resolvable anatomy review", () => {
    expect(productionDocumentSchema.safeParse({ ...manualDecision, humanScientificReview: null }).success)
      .toBe(false);
    expect(validateProductionDocuments([
      brief,
      reference,
      manualCandidateManifestSchema.parse(manualManifest),
      productionDocumentSchema.parse(manualDecision),
    ])).toContainEqual(expect.objectContaining({ code: "invalid_anatomy_review" }));
  });
});
