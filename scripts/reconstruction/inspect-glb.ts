import { readFile } from "node:fs/promises";
import path from "node:path";
import { inspectGlbBuffer } from "../../lib/reconstruction/glb";

const input = process.argv[2];
if (!input) {
  console.error("Usage: npm run glb:inspect -- path/to/model.glb");
  process.exit(1);
}

const file = path.resolve(input);
const inspection = inspectGlbBuffer(await readFile(file));
console.log(JSON.stringify({ file, ...inspection }, null, 2));
