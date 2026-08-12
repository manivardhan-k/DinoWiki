import path from "node:path";

export const TRIPO_MODEL_ALIAS = "tripo-v3.1";
export const TRIPO_MODEL_REVISION = "v3.1-20260211";
export const TRIPO_CLI_VERSION = "0.2.0";

export type TurnaroundViews = {
  front: string;
  left: string;
  back: string;
  right: string;
};

type TurnaroundOptions = {
  source: string;
  outputDirectory: string;
};

type GeometryOptions = {
  views: TurnaroundViews;
  outputDirectory: string;
  seed: number;
};

export type TripoResult = {
  task_id: string;
  status: string;
  output_dir?: string;
  model_file?: string;
  preview?: string;
  credits_consumed?: number;
  files?: string[];
};

export function buildTripoTurnaroundArgs({ source, outputDirectory }: TurnaroundOptions) {
  return [
    "generate",
    "image-to-multiview",
    source,
    "--out",
    outputDirectory,
    "--name",
    "trex-v2-turnaround",
    "--json",
    "--yes",
    "--no-open",
  ];
}

export function buildTripoGeometryArgs({ views, outputDirectory, seed }: GeometryOptions) {
  if (!Number.isSafeInteger(seed) || seed < 0) {
    throw new Error("Tripo geometry seed must be a non-negative safe integer");
  }

  return [
    "generate",
    "multiview-to-model",
    views.front,
    views.left,
    views.back,
    views.right,
    "--model",
    TRIPO_MODEL_ALIAS,
    "--out",
    outputDirectory,
    "--name",
    "trex-v2-geometry",
    "--param",
    "texture=false",
    "--param",
    "pbr=false",
    "--param",
    "geometry_quality=detailed",
    "--param",
    "face_limit=250000",
    "--param",
    `model_seed=${seed}`,
    "--json",
    "--yes",
    "--no-open",
  ];
}

export function resolveTurnaroundViews(outputDirectory: string, files: string[]): TurnaroundViews {
  const canonicalViews = ["front", "left", "back", "right"] as const;
  const resolved = new Map<(typeof canonicalViews)[number], string>();

  for (const file of files) {
    const relative = path.relative(outputDirectory, file);
    if (relative.startsWith("..") || path.isAbsolute(relative)) continue;

    const match = path.basename(file).match(/^(front|left|back|right)_view\.(png|jpe?g|webp)$/i);
    if (!match) continue;

    const view = match[1].toLowerCase() as (typeof canonicalViews)[number];
    if (resolved.has(view)) {
      throw new Error(`multiple downloaded files matched the ${view} view`);
    }
    resolved.set(view, file);
  }

  const missing = canonicalViews.filter((view) => !resolved.has(view));
  if (missing.length > 0) {
    throw new Error(`Tripo turnaround is missing canonical views: ${missing.join(", ")}`);
  }

  return {
    front: resolved.get("front")!,
    left: resolved.get("left")!,
    back: resolved.get("back")!,
    right: resolved.get("right")!,
  };
}

export function parseTripoResult(stdout: string): TripoResult {
  for (const line of stdout.trim().split(/\r?\n/).reverse()) {
    try {
      const value: unknown = JSON.parse(line);
      if (
        value &&
        typeof value === "object" &&
        "task_id" in value &&
        typeof value.task_id === "string" &&
        "status" in value &&
        typeof value.status === "string"
      ) {
        return value as TripoResult;
      }
    } catch {
      // The CLI can emit human-readable lines before its final JSON record.
    }
  }

  throw new Error("Tripo CLI did not return a valid task result");
}
