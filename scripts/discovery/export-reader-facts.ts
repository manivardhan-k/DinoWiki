import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { readerFactsData } from "../../lib/discovery/reader-facts";

const inputFiles = [
  "data/references/references.json", "data/taxa/index.json", "data/taxa/fossil-sites.json",
  "data/taxa/research-dossiers.json", "data/taxa/records/triceratops-horridus.json",
  "data/taxa/records/tyrannosaurus-rex.json", "services/ml/sources/pbdb-taxa.json",
  "services/ml/sources/pbdb-model-taxa.json", "lib/content/dino-facts.ts", "lib/content/repository.ts",
  "lib/search/dino-answers.ts", "lib/search/search.ts", "lib/discovery/reader-facts.ts",
  "services/ml/dinowiki_ml/reader_query_rules.json", "services/ml/dinowiki_ml/reader_glossary.json",
  "scripts/discovery/export-reader-facts.ts",
];
const atlasSources = new Set([
  "data/references/references.json", "data/taxa/index.json", "data/taxa/research-dossiers.json",
  "data/taxa/records/triceratops-horridus.json", "data/taxa/records/tyrannosaurus-rex.json",
]);
function sha(value: string | Buffer) {
  return createHash("sha256").update(value).digest("hex");
}
function canonical(value: unknown): string {
  return JSON.stringify(value, (_, entry) => entry && typeof entry === "object" && !Array.isArray(entry)
    ? Object.fromEntries(Object.keys(entry).sort().map(key => [key, entry[key]])) : entry);
}
const inputs = Object.fromEntries(await Promise.all(inputFiles.sort().map(async file => [file, sha(await readFile(file))] as const)));
const version = sha(Object.entries(inputs).filter(([file]) => atlasSources.has(file))
  .map(([file, digest]) => digest + "  " + file + "\n").join(""));
const payload = { format: "reader-facts.v1", atlas: version, inputs, ...readerFactsData() };
const digest = sha(canonical(payload));
const localExport = "services/ml/.artifacts/reader-facts.json";
const outputs = [
  [localExport, canonical({ ...payload, digest }) + "\n"],
  ["data/taxa/reader-facts-version.json", JSON.stringify({ atlas: version, facts: digest }, null, 2) + "\n"],
];
for (const [file, content] of outputs) {
  const target = resolve(file);
  if (process.argv.includes("--check")) {
    if (await readFile(target, "utf8").catch(() => "") !== content) throw new Error(file + " is stale. Run npm run facts:export.");
  } else {
    // Setup may fill an empty checkout, but must never mask a stale export or update the tracked digest.
    if (process.argv.includes("--if-missing") && (file !== localExport || existsSync(target))) continue;
    await mkdir(dirname(target), { recursive: true });
    const temporary = target + "." + process.pid + ".tmp";
    await writeFile(temporary, content, { flag: "wx" });
    await rename(temporary, target);
  }
}
console.log("Reader facts " + digest + " · " + payload.records.length + " records");
