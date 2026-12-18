import { describe, expect, it } from "vitest";
import {
  buildTripoCandidateReceipt,
  buildTripoGeometryArgs,
  buildTripoTurnaroundArgs,
  parseTripoResult,
  resolveTurnaroundViews,
  verifyReferenceDigest,
} from "../../lib/reconstruction/tripo";

describe("Tripo reconstruction adapter", () => {
  it("builds a noninteractive single-image turnaround task", () => {
    expect(
      buildTripoTurnaroundArgs({
        source: "fixtures/input.png",
        outputDirectory: ".local-tools/tripo-runs/tyrannosaurus-rex",
      }),
    ).toEqual([
      "generate",
      "image-to-multiview",
      "fixtures/input.png",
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
          front: "fixtures/front_view.png",
          left: "fixtures/left_view.png",
          back: "fixtures/back_view.png",
          right: "fixtures/right_view.png",
        },
        outputDirectory: ".local-tools/tripo-runs/tyrannosaurus-rex",
        seed: 260812,
      }),
    ).toEqual([
      "generate",
      "multiview-to-model",
      "fixtures/front_view.png",
      "fixtures/left_view.png",
      "fixtures/back_view.png",
      "fixtures/right_view.png",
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
      resolveTurnaroundViews("fixtures/turnaround", [
        "fixtures/turnaround/right_view.png",
        "fixtures/turnaround/back_view.webp",
        "fixtures/turnaround/front_view.png",
        "fixtures/turnaround/left_view.jpg",
        "fixtures/turnaround/preview.png",
      ]),
    ).toEqual({
      front: "fixtures/turnaround/front_view.png",
      left: "fixtures/turnaround/left_view.jpg",
      back: "fixtures/turnaround/back_view.webp",
      right: "fixtures/turnaround/right_view.png",
    });
  });

  it("rejects incomplete turnaround downloads before spending geometry credits", () => {
    expect(() =>
      resolveTurnaroundViews("fixtures/turnaround", [
        "fixtures/turnaround/front_view.png",
        "fixtures/turnaround/left_view.png",
      ]),
    ).toThrow("missing canonical views: back, right");
  });

  it("parses the final JSON line while tolerating preceding CLI output", () => {
    expect(
      parseTripoResult(
        'task created task_123\n{"task_id":"task_123","status":"success","output_dir":"fixtures/result"}\n',
      ),
    ).toEqual({ task_id: "task_123", status: "success", output_dir: "fixtures/result" });
  });

  it("builds a self-contained audit receipt without claiming scientific approval", () => {
    expect(
      buildTripoCandidateReceipt({
        createdAt: "2026-08-12T14:00:00.000Z",
        source: {
          file: "fixtures/input.png",
          sha256: "a".repeat(64),
        },
        seed: 260812,
        turnaround: { taskId: "turnaround_123", creditsConsumed: 10 },
        geometry: { taskId: "geometry_456", creditsConsumed: 40 },
        output: {
          file: "fixtures/model.glb",
          sha256: "b".repeat(64),
          inspection: {
            format: "glb",
            version: 2,
            fileSizeBytes: 5_000_000,
            meshCount: 1,
            primitiveCount: 1,
            vertexCount: 100_000,
            triangleCount: 200_000,
            materialCount: 0,
            textureCount: 0,
            imageCount: 0,
            animationCount: 0,
            bounds: { minimum: [-1, -2, 0], maximum: [1, 2, 3] },
          },
        },
      }),
    ).toMatchObject({
      kind: "tripo_candidate_receipt",
      reviewStatus: "unreviewed",
      publishable: false,
      provider: { cliVersion: "0.2.0", modelRevision: "v3.1-20260211" },
      costs: { creditsConsumed: 50 },
      output: { sha256: "b".repeat(64), triangleCount: 200_000, textureCount: 0 },
    });
  });

  it("rejects a changed reference before provider submission", () => {
    expect(() => verifyReferenceDigest("a".repeat(64), "b".repeat(64))).toThrow(
      "Registered reconstruction reference digest mismatch",
    );
    expect(() => verifyReferenceDigest("A".repeat(64), "a".repeat(64))).not.toThrow();
  });
});
