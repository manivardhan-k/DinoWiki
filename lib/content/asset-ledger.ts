import { z } from "zod";

const text = z.string().trim().min(1);
const entry = z.object({
  path: text,
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  visibility: z.enum(["public", "internal"]),
  sourceRecord: text.nullable(),
  sourceUrl: z.url().nullable(),
  license: text.nullable(),
  licenseUrl: z.url().optional(),
  downloadUrl: z.url().optional(),
  adaptationUrl: z.url().optional(),
  attribution: text.nullable(),
  commercial: z.boolean().nullable(),
  noncommercial: z.boolean().nullable(),
  shareAlike: z.boolean().nullable(),
  transformations: text,
  status: z.enum(["verified", "partially verified", "unverified"]),
  evidence: z.array(text).min(1),
});

const ledgerSchema = z.object({ assets: z.array(entry).min(1) });

export function validateAssetLedger(ledger: unknown, files: ReadonlyMap<string, string>): string[] {
  const result = ledgerSchema.safeParse(ledger);
  if (!result.success) {
    return result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`);
  }

  const errors: string[] = [];
  const listed = new Set<string>();
  const internalHashes = new Set<string>();
  for (const asset of result.data.assets) {
    const { path, visibility, sha256 } = asset;
    const allowed = path.startsWith("app/fonts/") ? asset.license === "OFL-1.1"
      : asset.license === "CC0 1.0" ||
        (asset.license === "CC BY 4.0" && asset.licenseUrl === "https://creativecommons.org/licenses/by/4.0/" &&
          asset.sourceUrl?.startsWith("https://sketchfab.com/3d-models/"));
    if (asset.status !== "verified" || visibility !== "public" || asset.commercial !== true ||
        asset.noncommercial !== false || asset.shareAlike !== false ||
        !allowed) {
      errors.push(`Asset outside export policy: ${path}`);
    }
    if (listed.has(path)) errors.push(`Duplicate ledger entry: ${path}`);
    listed.add(path);
    if (visibility === "internal") internalHashes.add(sha256);
    if ((visibility === "internal") !== path.startsWith("internal/benchmarks/")) {
      errors.push(`Visibility conflicts with asset location: ${path}`);
    }
    if (!files.has(path)) errors.push(`Missing ledger file: ${path}`);
    else if (files.get(path) !== sha256) errors.push(`Asset SHA-256 mismatch: ${path}`);
    if (asset.status !== "unverified" && (!asset.sourceUrl || !asset.sourceRecord || !asset.license || !asset.attribution)) {
      errors.push(`Missing source, license or attribution: ${path}`);
    }
  }
  for (const [path, sha256] of files) {
    if (!listed.has(path)) errors.push(`Missing ledger entry: ${path}`);
    if (!path.startsWith("internal/") && internalHashes.has(sha256)) {
      errors.push(`Internal-only asset found in public media: ${path}`);
    }
  }
  return errors;
}
