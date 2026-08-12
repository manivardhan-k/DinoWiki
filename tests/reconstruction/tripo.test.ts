import { describe, expect, it } from "vitest";
import {
  buildTripoGeometryArgs,
  buildTripoTurnaroundArgs,
  parseTripoResult,
  resolveTurnaroundViews,
} from "../../lib/reconstruction/tripo";

describe("Tripo reconstruction adapter", () => {
  it("builds a noninteractive single-image turnaround task", () => {
    expect(
      buildTripoTurnaroundArgs({
        source: "production/tyrannosaurus-rex/references/trex-reference-v2-chroma.png",
        outputDirectory: ".local-tools/tripo-runs/tyrannosaurus-rex",
      }),
    ).toEqual([
      "generate",
      "image-to-multiview",
      "production/tyrannosaurus-rex/references/trex-reference-v2-chroma.png",
      "--out",
      ".local-tools/tripo-runs/tyrannosaurus-rex",
      "--name",
      "trex-v2-turnaround",
      "--json",
      "--yes",
      "--no-open",
    ]);
  });

  it("builds a fixed-seed geometry-only H-series task from canonical views", () => {
    expect(
      buildTripoGeometryArgs({
        views: {
          front: "/tmp/front_view.png",
          left: "/tmp/left_view.png",
          back: "/tmp/back_view.png",
          right: "/tmp/right_view.png",
        },
        outputDirectory: ".local-tools/tripo-runs/tyrannosaurus-rex",
        seed: 260812,
      }),
    ).toEqual([
      "generate",
      "multiview-to-model",
      "/tmp/front_view.png",
      "/tmp/left_view.png",
      "/tmp/back_view.png",
      "/tmp/right_view.png",
      "--model",
      "tripo-v3.1",
      "--out",
      ".local-tools/tripo-runs/tyrannosaurus-rex",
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
      "model_seed=260812",
      "--json",
      "--yes",
      "--no-open",
    ]);
  });

  it("resolves exactly one downloaded file for every canonical view", () => {
    expect(
      resolveTurnaroundViews("/tmp/turnaround", [
        "/tmp/turnaround/right_view.png",
        "/tmp/turnaround/back_view.webp",
        "/tmp/turnaround/front_view.png",
        "/tmp/turnaround/left_view.jpg",
        "/tmp/turnaround/preview.png",
      ]),
    ).toEqual({
      front: "/tmp/turnaround/front_view.png",
      left: "/tmp/turnaround/left_view.jpg",
      back: "/tmp/turnaround/back_view.webp",
      right: "/tmp/turnaround/right_view.png",
    });
  });

  it("rejects incomplete turnaround downloads before spending geometry credits", () => {
    expect(() =>
      resolveTurnaroundViews("/tmp/turnaround", [
        "/tmp/turnaround/front_view.png",
        "/tmp/turnaround/left_view.png",
      ]),
    ).toThrow("missing canonical views: back, right");
  });

  it("parses the final JSON line while tolerating preceding CLI output", () => {
    expect(
      parseTripoResult(
        'task created task_123\n{"task_id":"task_123","status":"success","output_dir":"/tmp/result"}\n',
      ),
    ).toEqual({ task_id: "task_123", status: "success", output_dir: "/tmp/result" });
  });
});
