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
        source: "production/tyrannosaurus-rex/references/trex-reference-v2.png",
        outputDirectory: ".local-tools/tripo-runs/tyrannosaurus-rex",
      }),
    ).toEqual([
      "generate",
      "image-to-multiview",
      "production/tyrannosaurus-rex/references/trex-reference-v2.png",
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

  it("builds a self-contained audit receipt without claiming scientific approval", () => {
    expect(
      buildTripoCandidateReceipt({
        createdAt: "2026-08-12T14:00:00.000Z",
        source: {
          file: "production/tyrannosaurus-rex/references/trex-reference-v2.png",
          sha256: "a".repeat(64),
        },
        seed: 260812,
        turnaround: { taskId: "turnaround_123", creditsConsumed: 10 },
        geometry: { taskId: "geometry_456", creditsConsumed: 40 },
        output: {
          file: "/tmp/model.glb",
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
