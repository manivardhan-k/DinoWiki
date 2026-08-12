import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { access, readdir, stat } from "node:fs/promises";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { inspectGlbBuffer } from "../../lib/reconstruction/glb";
import {
  buildTripoCandidateReceipt,
  buildTripoGeometryArgs,
  buildTripoTurnaroundArgs,
  parseTripoResult,
  resolveTurnaroundViews,
  TRIPO_CLI_VERSION,
  TRIPO_MODEL_REVISION,
  verifyReferenceDigest,
} from "../../lib/reconstruction/tripo";

const DEFAULT_SOURCE = "production/tyrannosaurus-rex/references/trex-reference-v2.png";
const DEFAULT_SOURCE_SHA256 = "24ca98e0e57b1c6b8d74e8eb1cd5919c5338ebd9e38590f9403332208497fe5f";
const DEFAULT_OUTPUT_DIRECTORY = ".local-tools/tripo-runs/tyrannosaurus-rex";
const DEFAULT_SEED = 260812;
const MAX_INPUT_BYTES = 20 * 1024 * 1024;

type Options = {
  source: string;
  outputDirectory: string;
  seed: number;
  dryRun: boolean;
};

function parseArguments(args: string[]): Options {
  const options: Options = {
    source: DEFAULT_SOURCE,
    outputDirectory: DEFAULT_OUTPUT_DIRECTORY,
    seed: DEFAULT_SEED,
    dryRun: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    const value = args[index + 1];
    if (!value) throw new Error(`${argument} requires a value`);
    if (argument === "--source") options.source = value;
    else if (argument === "--out") options.outputDirectory = value;
    else if (argument === "--seed") options.seed = Number(value);
    else throw new Error(`Unknown argument: ${argument}`);
    index += 1;
  }

  if (!Number.isSafeInteger(options.seed) || options.seed < 0) {
    throw new Error("--seed must be a non-negative safe integer");
  }
  return options;
}

async function collectFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = await Promise.all(
    entries.map(async (entry) => {
      const file = path.join(directory, entry.name);
      return entry.isDirectory() ? collectFiles(file) : entry.isFile() ? [file] : [];
    }),
  );
  return files.flat();
}

async function digestFile(file: string) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

async function runTripo(arguments_: string[]) {
  const executable = path.join(process.cwd(), "node_modules", ".bin", "tripo");
  await access(executable);

  return new Promise<string>((resolve, reject) => {
    const child = spawn(executable, arguments_, {
      cwd: process.cwd(),
      env: process.env,
      stdio: ["ignore", "pipe", "inherit"],
    });
    let stdout = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`Tripo CLI exited with code ${code ?? "unknown"}`));
    });
  });
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const source = path.resolve(options.source);
  const outputDirectory = path.resolve(options.outputDirectory);
  const sourceStats = await stat(source);

  if (!sourceStats.isFile()) throw new Error(`Reference input is not a file: ${source}`);
  if (sourceStats.size > MAX_INPUT_BYTES) throw new Error("Reference input exceeds Tripo's 20 MB image limit");
  const sourceSha256 = await digestFile(source);
  if (path.relative(process.cwd(), source) === DEFAULT_SOURCE) {
    verifyReferenceDigest(sourceSha256, DEFAULT_SOURCE_SHA256);
  }

  const turnaroundArgs = buildTripoTurnaroundArgs({ source, outputDirectory });
  if (options.dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: "dry_run",
          provider: "Tripo API through official tripo-cli",
          cliVersion: TRIPO_CLI_VERSION,
          modelRevision: TRIPO_MODEL_REVISION,
          source,
          sourceSha256,
          seed: options.seed,
          outputDirectory,
          turnaroundCommand: ["tripo", ...turnaroundArgs],
          geometryPolicy: {
            model: "tripo-v3.1",
            texture: false,
            pbr: false,
            geometryQuality: "detailed",
            faceLimit: 250000,
            canonicalViewOrder: ["front", "left", "back", "right"],
          },
          next: "Run without --dry-run only after `npx tripo login` and `npm run tripo:doctor` succeed.",
        },
        null,
        2,
      ),
    );
    return;
  }

  const turnaround = parseTripoResult(await runTripo(turnaroundArgs));
  if (turnaround.status !== "success" || !turnaround.output_dir) {
    throw new Error(`Turnaround task did not complete successfully: ${turnaround.task_id}`);
  }

  const views = resolveTurnaroundViews(
    turnaround.output_dir,
    await collectFiles(turnaround.output_dir),
  );
  const geometryArgs = buildTripoGeometryArgs({
    views,
    outputDirectory,
    seed: options.seed,
  });
  const geometry = parseTripoResult(await runTripo(geometryArgs));
  if (geometry.status !== "success" || !geometry.model_file) {
    throw new Error(`Geometry task did not return a model: ${geometry.task_id}`);
  }

  const modelFile = path.resolve(geometry.model_file);
  const modelContents = await readFile(modelFile);
  const receipt = buildTripoCandidateReceipt({
    createdAt: new Date().toISOString(),
    source: { file: source, sha256: sourceSha256 },
    seed: options.seed,
    turnaround: {
      taskId: turnaround.task_id,
      creditsConsumed: turnaround.credits_consumed,
    },
    geometry: {
      taskId: geometry.task_id,
      creditsConsumed: geometry.credits_consumed,
    },
    output: {
      file: modelFile,
      sha256: createHash("sha256").update(modelContents).digest("hex"),
      inspection: inspectGlbBuffer(modelContents),
    },
  });
  const receiptFile = path.join(path.dirname(modelFile), "dinowiki-candidate-receipt.json");
  await writeFile(receiptFile, `${JSON.stringify(receipt, null, 2)}\n`, "utf8");

  console.log(
    JSON.stringify(
      {
        status: "candidate_ready_for_internal_audit",
        turnaroundTaskId: turnaround.task_id,
        geometryTaskId: geometry.task_id,
        creditsConsumed:
          (turnaround.credits_consumed ?? 0) + (geometry.credits_consumed ?? 0),
        modelFile,
        preview: geometry.preview,
        receiptFile,
        warning:
          "Generated geometry is an unreviewed production candidate, not paleontological evidence or a publishable reconstruction.",
      },
      null,
      2,
    ),
  );
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
