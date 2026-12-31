import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { validateAssetLedger } from "../lib/content/asset-ledger";
import models from "../data/taxa/assets/models.json";

const files = new Map<string, string>();

async function inventory(path: string) {
  const info = await lstat(path);
  if (info.isDirectory()) {
    for (const name of await readdir(path)) await inventory(`${path}/${name}`);
  } else if (!info.isFile()) {
    throw new Error(`Unsupported media entry or symlink: ${path}`);
  } else if (!path.endsWith("/OFL.txt") || !path.startsWith("app/fonts/")) {
    files.set(path, createHash("sha256").update(await readFile(path)).digest("hex"));
  }
}

for (const root of ["public", "app/fonts"]) await inventory(root);

const ledger = JSON.parse(await readFile("data/asset-provenance.json", "utf8"));
const issues = validateAssetLedger(ledger, files);
const publicPaths = new Set<string>();
const entries = new Map<string, { license: string; sourceUrl: string; licenseUrl: string; attribution: string; transformations: string; sourceRecord: string }>(
  ledger.assets.map((entry: { path: string }) => [entry.path, entry]),
);
for (const [slug, views] of Object.entries(models)) {
  const thumbnail = `public/gallery/${slug}.webp`;
  publicPaths.add(thumbnail);
  if (!files.has(thumbnail)) issues.push(`Missing model thumbnail: ${slug}`);
  for (const [index, view] of views.entries()) {
    const path = "public" + view.url;
    publicPaths.add(path);
    const entry = entries.get(path);
    if (entry?.license !== view.license || entry.sourceUrl !== view.sourceUrl || entry.licenseUrl !== view.licenseUrl) {
      issues.push(`Model license or source differs from its ledger entry: ${slug}`);
    }
    if ("modificationSummary" in view &&
        (entry?.attribution !== view.attribution || entry.transformations !== view.modificationSummary)) {
      issues.push(`Model credit or changes differ from the ledger: ${slug}`);
    }
    const image = entries.get(thumbnail);
    if (index === 0 && (image?.sourceRecord !== path || image.license !== view.license ||
        image.sourceUrl !== view.sourceUrl || (view.license === "CC BY 4.0" && image.attribution !== view.attribution))) {
      issues.push(`Thumbnail does not match its parent model: ${slug}`);
    }
  }
}
for (const file of files.keys()) {
  if (file.startsWith("public/") && !publicPaths.has(file)) issues.push(`Unreferenced public file: ${file}`);
}
if (issues.length) {
  issues.forEach((issue) => console.error(issue));
  process.exitCode = 1;
} else {
  console.log(`Asset ledger validation passed (${files.size} files)`);
}
