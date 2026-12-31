import { z } from "zod";
import { confidenceSchema, evidenceClassSchema } from "../content/schemas";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected an ISO calendar date");
const isoTimestamp = z.string().datetime({ offset: true });
const semver = z.string().regex(/^\d+\.\d+\.\d+$/, "Expected semantic versioning");
const sha256 = z.string().regex(/^[a-f0-9]{64}$/i, "Expected a SHA-256 digest");
const slug = z.string().min(1).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const reconstructionConstraintSchema = z.object({
  id: z.string().min(1),
  region: z.string().min(1),
  requirement: z.string().min(1),
  evidenceClass: evidenceClassSchema,
  confidence: confidenceSchema,
  claimIds: z.array(z.string().min(1)).min(1),
  sourceUrls: z.array(z.string().url()).min(1),
  mandatory: z.boolean(),
  verification: z.string().min(1),
});

export const reconstructionBriefSchema = z.object({
  kind: z.literal("reconstruction_brief"),
  speciesSlug: slug,
  version: semver,
  dossierVersion: semver,
  preparedAt: isoDate,
  specimenBasis: z
    .array(
      z.object({
        id: z.string().min(1),
        label: z.string().min(1),
        sourceUrl: z.string().url(),
        role: z.string().min(1),
      }),
    )
    .min(1),
  constraints: z.array(reconstructionConstraintSchema).min(1),
  colorPolicy: z.object({
    evidenceClass: z.literal("plausible"),
    statement: z.string().min(1),
    allowed: z.array(z.string().min(1)).min(1),
    prohibited: z.array(z.string().min(1)).min(1),
  }),
});

const aiReferenceSourceSchema = z.object({
  type: z.literal("ai_generated"),
  tool: z.string().min(1),
  model: z.string().min(1).optional(),
  promptFile: z.string().min(1),
  promptSha256: sha256.optional(),
  chroma: z.object({ file: z.string().min(1), sha256 }).optional(),
});

const sourcedReferenceSchema = z.object({
  type: z.enum(["institutional", "publication", "artist_created"]),
  sourceUrl: z.string().url(),
  license: z.string().min(1),
  attribution: z.string().min(1),
});

export const referenceInputSchema = z
  .object({
    kind: z.literal("reference_input"),
    speciesSlug: slug,
    id: z.string().min(1),
    file: z.string().min(1),
    sha256,
    createdAt: isoDate,
    role: z.enum(["generator_input", "proportion_reference", "texture_reference"]),
    evidenceRole: z.enum(["not_evidence", "scientific_reference"]),
    source: z.union([aiReferenceSourceSchema, sourcedReferenceSchema]),
    notes: z.string().min(1).optional(),
  })
  .superRefine((reference, context) => {
    if (reference.source.type === "ai_generated" && reference.evidenceRole !== "not_evidence") {
      context.addIssue({
        code: "custom",
        message: "AI-generated references must be labeled not_evidence",
        path: ["evidenceRole"],
      });
    }
  });

export const generatorOutputSchema = z.object({
  candidateId: z.string().min(1),
  file: z.string().min(1),
  format: z.literal("glb"),
  sha256,
  fileSizeBytes: z.number().int().positive(),
});

export const candidateTransformationSchema = z.object({
  kind: z.literal("candidate_transformation"),
  speciesSlug: slug,
  id: z.string().min(1),
  sourceCandidateId: z.string().min(1),
  createdAt: isoTimestamp,
  tool: z.object({
    name: z.string().min(1),
    version: z.string().min(1),
    script: z.string().min(1),
  }),
  operations: z
    .array(
      z.object({
        id: z.string().min(1),
        description: z.string().min(1),
      }),
    )
    .min(1),
  workingFile: z
    .object({
      file: z.string().min(1),
      format: z.literal("blend"),
      sha256,
      fileSizeBytes: z.number().int().positive(),
    })
    .optional(),
  output: generatorOutputSchema,
});

export const manualCandidateManifestSchema = z
  .object({
    kind: z.literal("manual_candidate_manifest"),
    speciesSlug: slug,
    candidateId: z.string().min(1),
    sourceBriefVersion: semver,
    inputReferenceIds: z.array(z.string().min(1)).min(1).optional(),
    createdAt: isoTimestamp,
    tool: z.object({
      name: z.string().min(1),
      version: z.string().min(1),
      script: z.string().min(1),
      scriptSha256: sha256.optional(),
    }),
    dimensions: z.object({
      targetLengthMeters: z.number().positive(),
      actualLengthMeters: z.number().positive(),
      tailMinimumClearanceMeters: z.number().positive(),
      heelClearanceMeters: z.tuple([z.number().positive(), z.number().positive()]),
    }),
    anatomy: z.object({
      functionalDigitsPerHand: z.tuple([z.literal(2), z.literal(2)]),
      forwardWeightBearingDigitsPerFoot: z.tuple([z.literal(3), z.literal(3)]),
      hallucesPerFoot: z.tuple([z.literal(1), z.literal(1)]),
      mouth: z.literal("closed"),
      exposedTeeth: z.literal(false),
      palms: z.literal("non_pronated"),
    }),
    topology: z.object({
      meshObjects: z.number().int().positive(),
      vertexCount: z.number().int().positive(),
      triangleCount: z.number().int().positive(),
    }),
    workingFile: z.object({
      file: z.string().min(1),
      format: z.literal("blend"),
      sha256,
      fileSizeBytes: z.number().int().positive(),
    }),
    output: generatorOutputSchema,
  })
  .superRefine((manifest, context) => {
    if (Math.abs(manifest.dimensions.actualLengthMeters - manifest.dimensions.targetLengthMeters) > 0.01) {
      context.addIssue({
        code: "custom",
        message: "Manual candidate length must be within 0.01 m of its declared target",
        path: ["dimensions", "actualLengthMeters"],
      });
    }
    if (manifest.output.candidateId !== manifest.candidateId) {
      context.addIssue({
        code: "custom",
        message: "Manual candidate output must preserve the manifest candidate ID",
        path: ["output", "candidateId"],
      });
    }
  });

export const twoViewExperimentSchema = z.object({
  config: z.object({
    fusionMode: z.enum(["stochastic", "multidiffusion"]),
    experimentalPatch: z.url(),
    experimentalPatchCommit: z.string().regex(/^[a-f0-9]{40}$/),
    secondaryReferenceId: z.string().min(1),
    inputs: z.tuple([z.string().min(1), z.string().min(1)]),
  }),
  logPath: z.string().min(1),
  logSha256: sha256,
});

export const generatorBenchmarkSchema = z
  .object({
    kind: z.literal("generator_benchmark"),
    speciesSlug: slug,
    id: z.string().min(1),
    inputReferenceId: z.string().min(1),
    generator: z.string().min(1),
    modelId: z.string().min(1),
    modelRevision: z.string().min(1),
    codeRevision: z.string().min(1),
    seed: z.number().int(),
    status: z.enum(["planned", "rejected_license", "failed", "completed", "selected"]),
    license: z.object({
      name: z.string().min(1),
      url: z.string().url(),
      publicDisplay: z.enum(["compatible", "restricted", "unknown"]),
      notes: z.string().min(1),
    }),
    startedAt: isoTimestamp.nullable(),
    completedAt: isoTimestamp.nullable(),
    elapsedSeconds: z.number().nonnegative().nullable(),
    peakMemoryMb: z.number().nonnegative().nullable().optional(),
    config: z.record(z.string(), z.unknown()),
    output: generatorOutputSchema.nullable(),
    logPath: z.string().min(1).nullable(),
    logSha256: sha256.optional(),
    failureReason: z.string().min(1).optional(),
  })
  .superRefine((benchmark, context) => {
    if (benchmark.status === "selected" && benchmark.license.publicDisplay !== "compatible") {
      context.addIssue({
        code: "custom",
        message: "A selected generator run must permit public display",
        path: ["license", "publicDisplay"],
      });
    }

    if (["completed", "selected"].includes(benchmark.status) && !benchmark.output) {
      context.addIssue({
        code: "custom",
        message: "A completed generator run requires an output artifact",
        path: ["output"],
      });
    }

    if (benchmark.status === "rejected_license" && benchmark.license.publicDisplay === "compatible") {
      context.addIssue({
        code: "custom",
        message: "A license-rejected run cannot have a compatible license assessment",
        path: ["license", "publicDisplay"],
      });
    }
  });

export const anatomyReviewSchema = z
  .object({
    kind: z.literal("anatomy_review"),
    speciesSlug: slug,
    id: z.string().min(1),
    briefVersion: semver,
    candidateId: z.string().min(1),
    candidateSha256: sha256.optional(),
    reviewedAt: isoDate,
    reviewer: z.object({
      type: z.enum(["automated", "human_scientific"]),
      name: z.string().min(1),
      qualification: z.string().min(1),
    }),
    results: z
      .array(
        z.object({
          constraintId: z.string().min(1),
          result: z.enum(["pass", "fail", "needs_review"]),
          notes: z.string().min(1),
        }),
      )
      .min(1),
    status: z.enum(["pass", "fail", "needs_review"]),
  })
  .superRefine((review, context) => {
    if (review.status === "pass" && !review.candidateSha256) {
      context.addIssue({ code: "custom", message: "Passing review requires the reviewed SHA-256", path: ["candidateSha256"] });
    }
    if (review.status === "pass" && review.reviewer.type !== "human_scientific") {
      context.addIssue({
        code: "custom",
        message: "Only a human scientific reviewer can issue a passing anatomy review",
        path: ["reviewer", "type"],
      });
    }

    if (review.status === "pass" && review.results.some((result) => result.result !== "pass")) {
      context.addIssue({
        code: "custom",
        message: "A passing anatomy review cannot contain unresolved constraint results",
        path: ["results"],
      });
    }
  });

const publicationArtifactSchema = generatorOutputSchema.extend({
  webPath: z.string().regex(/^\/specimens\/[a-z0-9-]+\/[\w.-]+\.glb$/),
});

export const publicationDecisionSchema = z
  .object({
    kind: z.literal("publication_decision"),
    speciesSlug: slug,
    briefVersion: semver,
    dossierVersion: semver,
    decidedAt: isoDate,
    status: z.enum(["draft", "blocked", "publishable"]),
    selectedBenchmarkId: z.string().min(1).nullable(),
    manualCandidateId: z.string().min(1).optional(),
    anatomyReviewId: z.string().min(1).nullable(),
    licenseReview: z.object({
      status: z.enum(["compatible", "restricted", "unknown"]),
      license: z.string().min(1),
      sourceUrl: z.string().url(),
      reviewedAt: isoDate,
    }),
    performanceReview: z.object({
      status: z.enum(["pass", "fail", "pending"]),
      fileSizeBytes: z.number().int().nonnegative().nullable(),
      triangleCount: z.number().int().nonnegative().nullable(),
      reviewedAt: isoDate.nullable(),
    }),
    humanScientificReview: z
      .object({
        reviewerName: z.string().min(1),
        qualification: z.string().min(1),
        reviewedAt: isoDate,
      })
      .nullable(),
    finalArtifact: publicationArtifactSchema.nullable(),
    notes: z.string().min(1),
  })
  .superRefine((decision, context) => {
    if (decision.selectedBenchmarkId && decision.manualCandidateId) {
      context.addIssue({ code: "custom", message: "Select only one candidate origin", path: ["manualCandidateId"] });
    }
    if (decision.status !== "publishable") return;

    const required: Array<[unknown, string, Array<string | number>]> = [
      [decision.selectedBenchmarkId ?? decision.manualCandidateId, "Select a generator run or manual candidate", ["selectedBenchmarkId"]],
      [decision.anatomyReviewId, "A publishable decision requires an anatomy review", ["anatomyReviewId"]],
      [decision.humanScientificReview, "A publishable decision requires human scientific review", ["humanScientificReview"]],
      [decision.finalArtifact, "A publishable decision requires a final GLB", ["finalArtifact"]],
    ];

    for (const [value, message, path] of required) {
      if (!value) context.addIssue({ code: "custom", message, path });
    }

    if (decision.licenseReview.status !== "compatible") {
      context.addIssue({
        code: "custom",
        message: "A publishable artifact requires a compatible license review",
        path: ["licenseReview", "status"],
      });
    }

    if (decision.performanceReview.status !== "pass") {
      context.addIssue({
        code: "custom",
        message: "A publishable artifact must pass its performance budget",
        path: ["performanceReview", "status"],
      });
    }
  });

export const productionDocumentSchema = z.discriminatedUnion("kind", [
  reconstructionBriefSchema,
  referenceInputSchema,
  generatorBenchmarkSchema,
  candidateTransformationSchema,
  manualCandidateManifestSchema,
  anatomyReviewSchema,
  publicationDecisionSchema,
]);

export type ReconstructionBrief = z.infer<typeof reconstructionBriefSchema>;
export type ReferenceInput = z.infer<typeof referenceInputSchema>;
export type GeneratorBenchmark = z.infer<typeof generatorBenchmarkSchema>;
export type CandidateTransformation = z.infer<typeof candidateTransformationSchema>;
export type ManualCandidateManifest = z.infer<typeof manualCandidateManifestSchema>;
export type AnatomyReview = z.infer<typeof anatomyReviewSchema>;
export type PublicationDecision = z.infer<typeof publicationDecisionSchema>;
export type ProductionDocument = z.infer<typeof productionDocumentSchema>;
