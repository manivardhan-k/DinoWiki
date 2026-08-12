import { describe, expect, it } from "vitest";
import { inspectGlbBuffer } from "../../lib/reconstruction/glb";

function createGlb(json: Record<string, unknown>) {
  const contents = Buffer.from(JSON.stringify(json), "utf8");
  const padding = (4 - (contents.length % 4)) % 4;
  const jsonChunk = Buffer.concat([contents, Buffer.alloc(padding, 0x20)]);
  const glb = Buffer.alloc(12 + 8 + jsonChunk.length);

  glb.writeUInt32LE(0x46546c67, 0);
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(jsonChunk.length, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  jsonChunk.copy(glb, 20);
  return glb;
}

describe("GLB inspection", () => {
  it("reports geometry, media, animation, and declared position bounds", () => {
    const glb = createGlb({
      asset: { version: "2.0" },
      accessors: [
        { count: 12, componentType: 5125, type: "SCALAR" },
        { count: 8, componentType: 5126, type: "VEC3", min: [-2, -1, 0], max: [3, 4, 5] },
      ],
      meshes: [{ primitives: [{ attributes: { POSITION: 1 }, indices: 0, material: 0, mode: 4 }] }],
      materials: [{}],
      textures: [{}],
      images: [{}],
      animations: [{}],
    });

    expect(inspectGlbBuffer(glb)).toEqual({
      format: "glb",
      version: 2,
      fileSizeBytes: glb.length,
      meshCount: 1,
      primitiveCount: 1,
      vertexCount: 8,
      triangleCount: 4,
      materialCount: 1,
      textureCount: 1,
      imageCount: 1,
      animationCount: 1,
      bounds: { minimum: [-2, -1, 0], maximum: [3, 4, 5] },
    });
  });

  it("rejects a payload without the GLB magic header", () => {
    expect(() => inspectGlbBuffer(Buffer.from("not-a-glb"))).toThrow("Invalid GLB header");
  });

  it("rejects a header whose declared length does not match the payload", () => {
    const glb = createGlb({ asset: { version: "2.0" } });
    glb.writeUInt32LE(glb.length + 4, 8);

    expect(() => inspectGlbBuffer(glb)).toThrow("GLB length mismatch");
  });
});
