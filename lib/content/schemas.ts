import { z } from "zod";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected an ISO calendar date");

export const publicationStatusSchema = z.enum([
  "reconstruction_available",
  "research_available",
  "index_only",
]);

export const evidenceClassSchema = z.enum([
  "direct",
  "phylogenetic_inference",
  "biomechanical_inference",
  "plausible",
  "disputed",
]);

export const confidenceSchema = z.enum(["high", "medium", "low"]);

export const taxonomicStatusSchema = z.enum(["valid", "synonym", "dubious", "uncertain"]);

export const searchTaxonSchema = z.object({
  slug: z.string().min(1).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  scientificName: z.string().min(3),
  commonName: z.string().min(1).nullable(),
  aliases: z.array(z.string().min(1)),
  status: publicationStatusSchema,
  taxonomicStatus: taxonomicStatusSchema,
  acceptedSlug: z.string().min(1).nullable(),
});

export const evidenceClaimSchema = z.object({
  id: z.string().min(1),
  topic: z.string().min(1),
  claim: z.string().min(1),
  evidenceClass: evidenceClassSchema,
  confidence: confidenceSchema,
  referenceIds: z.array(z.string().min(1)).min(1),
  competingInterpretation: z.string().min(1).optional(),
  reviewedAt: isoDate,
});

export const referenceRecordSchema = z.object({
  id: z.string().min(1),
  type: z.enum(["paper", "museum", "database", "institutional"]),
  title: z.string().min(1),
  authors: z.array(z.string().min(1)).min(1),
  year: z.number().int().min(1700).max(2100).nullable(),
  url: z.string().url(),
  doi: z.string().min(1).optional(),
});

export const assetFileSchema = z.object({
  id: z.string().min(1),
  url: z.string().min(1),
  format: z.literal("glb"),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  sourceUrl: z.string().url(),
  license: z.string().min(1),
  attribution: z.string().min(1),
  alignedToExterior: z.boolean().optional(),
});

export const colorVariantSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  textureUrl: z.string().min(1),
  evidenceClaimIds: z.array(z.string().min(1)).min(1),
});

export const hotspotSchema = z
  .object({
    id: z.string().min(1),
    label: z.string().min(1),
    claimId: z.string().min(1),
    nodeName: z.string().min(1).optional(),
    position: z.tuple([z.number(), z.number(), z.number()]).optional(),
  })
  .refine((hotspot) => hotspot.nodeName || hotspot.position, {
    message: "A hotspot requires a node name or normalized position",
  });

export const assetManifestSchema = z
  .object({
    exterior: assetFileSchema.extend({ briefVersion: z.string().regex(/^\d+\.\d+\.\d+$/) }).nullable(),
    skeleton: assetFileSchema.nullable(),
    models: z.array(assetFileSchema.extend({
      label: z.string().min(1).optional(),
      license: z.enum(["CC0 1.0", "CC BY 4.0"]),
      kind: z.enum(["Life illustration", "Skeleton illustration", "Skeletal reconstruction"]),
      coverage: z.literal("whole-body"),
      exposure: z.number().positive().optional(),
      rotation: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
      description: z.string().min(1),
      licenseUrl: z.url(),
      downloadUrl: z.url().optional(),
      modificationSummary: z.string().trim().min(1).optional(),
      coveringClaimId: z.string().min(1).optional(),
      initialDirection: z.tuple([z.number(), z.number(), z.number()]).optional(),
    }).refine((view) => view.license === "CC0 1.0"
      ? view.licenseUrl === "https://creativecommons.org/publicdomain/zero/1.0/" && !!view.downloadUrl
      : view.licenseUrl === "https://creativecommons.org/licenses/by/4.0/" &&
        view.sourceUrl.startsWith("https://sketchfab.com/3d-models/") &&
        !!view.attribution.trim() && !!view.modificationSummary,
    "Provide the matching license, source and required model credits")).optional(),
    webModel: assetFileSchema.extend({
      kind: z.enum(["Life illustration", "Skeletal reconstruction", "Mounted skeleton", "Fossil scan"]),
      description: z.string().min(1),
      licenseUrl: z.url(),
      downloadUrl: z.url().optional(),
      adaptationUrl: z.url().optional(),
      initialDirection: z.tuple([z.number(), z.number(), z.number()]).optional(),
    }).optional(),
    evidenceSkeleton: assetFileSchema.extend({
      specimenName: z.string().min(1).optional(),
      licenseUrl: z.url().optional(),
      description: z.string().min(1).optional(),
      rotation: z.tuple([z.number(), z.number(), z.number(), z.number()]).optional(),
      initialDirection: z.tuple([z.number(), z.number(), z.number()])
        .refine((direction) => direction.some((axis) => axis !== 0), "Camera direction must be nonzero")
        .optional(),
    }).nullable().default(null),
    illustrativeLife: assetFileSchema.extend({
      exposure: z.number().positive().optional(),
      coveringClaimId: z.string().min(1).optional(),
      description: z.string().min(1).optional(),
      downloadUrl: z.url().optional(),
      initialDirection: z.tuple([z.number(), z.number(), z.number()]).optional(),
      licenseUrl: z.url().optional(),
    }).optional(),
    colorVariants: z.array(colorVariantSchema),
    hotspots: z.array(hotspotSchema),
    reviewedAgainstBrief: z.boolean(),
  })
  .superRefine((manifest, context) => {
    const views = manifest.models ?? [];
    if (views.length && (views[0].kind !== "Life illustration" || views.slice(1).some(v => v.kind === "Life illustration"))) {
      context.addIssue({ code: "custom", message: "A model needs one full-body life illustration first", path: ["models"] });
    }
    if (manifest.skeleton && manifest.skeleton.alignedToExterior !== true) {
      context.addIssue({
        code: "custom",
        message: "A skeleton must be aligned to the exterior reconstruction",
        path: ["skeleton", "alignedToExterior"],
      });
    }
  });

export const taxonRecordSchema = searchTaxonSchema
  .extend({
    summary: z.string().min(1),
    classification: z.array(z.string().min(1)).min(2),
    temporalRange: z
      .object({
        minMa: z.number().nonnegative(),
        maxMa: z.number().nonnegative(),
        label: z.string().min(1),
      })
      .refine((range) => range.maxMa >= range.minMa, {
        message: "The older boundary must be greater than or equal to the younger boundary",
      }),
    localities: z.array(z.string().min(1)).min(1),
    diet: z.string().min(1),
    measurements: z
      .array(
        z.object({
          label: z.string().min(1),
          value: z.string().min(1),
          confidence: confidenceSchema,
          referenceId: z.string().min(1).optional(),
          scopeNote: z.string().min(1).optional(),
        }),
      )
      .min(1),
    discovery: z.string().min(1),
    fossilBasis: z.string().min(1),
    claims: z.array(evidenceClaimSchema),
    referenceIds: z.array(z.string().min(1)),
    reviewedAt: isoDate,
    recordVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
    assets: assetManifestSchema,
  })
  .superRefine((record, context) => {
    record.measurements.forEach((measurement, index) => {
      if (measurement.referenceId && !record.referenceIds.includes(measurement.referenceId)) {
        context.addIssue({ code: "custom", path: ["measurements", index], message: "Measurement source missing from this record" });
      }
    });
    for (const view of [record.assets.illustrativeLife, ...record.assets.models ?? []]) {
      if (view?.coveringClaimId && !record.claims.some((claim) => claim.id === view.coveringClaimId)) {
        context.addIssue({ code: "custom", message: "Unknown covering claim for " + view.id, path: ["assets"] });
      }
    }
    if (record.status !== "reconstruction_available") {
      if (record.assets.exterior || record.assets.reviewedAgainstBrief) {
        context.addIssue({ code: "custom", message: "Only a published reconstruction may declare a reviewed exterior", path: ["assets"] });
      }
      return;
    }

    if (!record.assets.exterior) {
      context.addIssue({ code: "custom", message: "A published reconstruction requires an exterior asset", path: ["assets", "exterior"] });
    }
    if (!record.assets.reviewedAgainstBrief) {
      context.addIssue({ code: "custom", message: "A published reconstruction must be reviewed against its brief", path: ["assets", "reviewedAgainstBrief"] });
    }
    if (record.claims.length === 0) {
      context.addIssue({ code: "custom", message: "A published reconstruction requires evidence claims", path: ["claims"] });
    }
    if (record.referenceIds.length === 0) {
      context.addIssue({ code: "custom", message: "A published reconstruction requires references", path: ["referenceIds"] });
    }
  });

export type PublicationStatus = z.infer<typeof publicationStatusSchema>;
export type EvidenceClass = z.infer<typeof evidenceClassSchema>;
export type Confidence = z.infer<typeof confidenceSchema>;
export type SearchTaxon = z.infer<typeof searchTaxonSchema> & { hasModel?: boolean };
export type EvidenceClaim = z.infer<typeof evidenceClaimSchema>;
export type ReferenceRecord = z.infer<typeof referenceRecordSchema>;
export type AssetFile = z.infer<typeof assetFileSchema>;
export type ColorVariant = z.infer<typeof colorVariantSchema>;
export type Hotspot = z.infer<typeof hotspotSchema>;
export type SpecimenAssetManifest = z.infer<typeof assetManifestSchema>;
export type TaxonRecord = z.infer<typeof taxonRecordSchema>;
