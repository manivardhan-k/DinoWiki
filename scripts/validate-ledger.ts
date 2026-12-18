import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { validateAssetLedger } from "../lib/content/asset-ledger";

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

const ledger: unknown = JSON.parse(await readFile("data/asset-provenance.json", "utf8"));
const issues = validateAssetLedger(ledger, files);
if (issues.length) {
  issues.forEach((issue) => console.error(issue));
  process.exitCode = 1;
} else {
  console.log(`Asset ledger validation passed (${files.size} files)`);
}
