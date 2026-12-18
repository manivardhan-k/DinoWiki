import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { getTaxon, listTaxa } from "../lib/content/repository";

const issues: string[] = [];
const records = listTaxa().map((taxon) => getTaxon(taxon.slug)).filter(Boolean);

for (const record of records) {
  if (!record) continue;
  const { assets } = record;

  if (record.status === "reconstruction_available" && !assets.reviewedAgainstBrief) {
    issues.push(`${record.slug}: published exterior has not been reviewed against its brief`);
  }

  const lifeModelCount = Number(Boolean(assets.illustrativeLife))
    + Number(assets.webModel?.kind === "Life illustration")
    + (assets.mintModels ?? []).filter((asset) => asset.kind === "Life illustration").length;
  if (lifeModelCount > 1) issues.push(`${record.slug}: publish one life illustration`);

  const localAssets = [assets.exterior, assets.skeleton, assets.evidenceSkeleton, assets.illustrativeLife, assets.webModel, ...(assets.mintModels ?? [])];
  const assetIds = new Set<string>();
  for (const asset of localAssets) {
    if (!asset) continue;
    if (assetIds.has(asset.id)) issues.push(`${record.slug}: duplicate asset id ${asset.id}`);
    assetIds.add(asset.id);
    if (!asset.license || !asset.sourceUrl) {
      issues.push(`${record.slug}/${asset.id}: source URL and license are required`);
    }
    if (asset === assets.skeleton && asset.alignedToExterior !== true) {
      issues.push(`${record.slug}/${asset.id}: skeleton is not aligned to the exterior`);
    }

    const relativePath = asset.url.replace(/^\/+/, "");
    if (!relativePath.startsWith("specimens/")) {
      issues.push(`${record.slug}/${asset.id}: asset must live under public/specimens`);
      continue;
    }
    try {
      const contents = await readFile(path.join(process.cwd(), "public", relativePath));
      const digest = createHash("sha256").update(contents).digest("hex");
      if (digest !== asset.sha256.toLowerCase()) {
        issues.push(`${record.slug}/${asset.id}: SHA-256 does not match the asset manifest`);
      }
    } catch {
      issues.push(`${record.slug}/${asset.id}: missing public/${relativePath}`);
    }
  }

  const variantIds = new Set<string>();
  for (const variant of assets.colorVariants) {
    if (variantIds.has(variant.id)) {
      issues.push(`${record.slug}: duplicate color variant ${variant.id}`);
    }
    variantIds.add(variant.id);
  }

  const claimIds = new Set(record.claims.map((claim) => claim.id));
  for (const hotspot of assets.hotspots) {
    if (!claimIds.has(hotspot.claimId)) {
      issues.push(`${record.slug}/${hotspot.id}: hotspot references unknown claim ${hotspot.claimId}`);
    }
    if (!hotspot.nodeName && !hotspot.position) {
      issues.push(`${record.slug}/${hotspot.id}: hotspot requires a node or normalized position`);
    }
  }
}

if (issues.length > 0) {
  issues.forEach((issue) => console.error(issue));
  process.exitCode = 1;
} else {
  console.log("Asset validation passed");
}
