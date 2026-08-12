type GlbAccessor = {
  count?: number;
  min?: number[];
  max?: number[];
};

type GlbPrimitive = {
  attributes?: { POSITION?: number };
  indices?: number;
  mode?: number;
};

type GlbDocument = {
  accessors?: GlbAccessor[];
  meshes?: Array<{ primitives?: GlbPrimitive[] }>;
  materials?: unknown[];
  textures?: unknown[];
  images?: unknown[];
  animations?: unknown[];
};

export type GlbInspection = {
  format: "glb";
  version: number;
  fileSizeBytes: number;
  meshCount: number;
  primitiveCount: number;
  vertexCount: number;
  triangleCount: number;
  materialCount: number;
  textureCount: number;
  imageCount: number;
  animationCount: number;
  bounds: { minimum: number[]; maximum: number[] } | null;
};

const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

function triangleCount(mode: number, elementCount: number) {
  if (mode === 4) return Math.floor(elementCount / 3);
  if (mode === 5 || mode === 6) return Math.max(elementCount - 2, 0);
  return 0;
}

export function inspectGlbBuffer(contents: Uint8Array): GlbInspection {
  const buffer = Buffer.from(contents.buffer, contents.byteOffset, contents.byteLength);
  if (buffer.length < 20 || buffer.readUInt32LE(0) !== GLB_MAGIC) {
    throw new Error("Invalid GLB header");
  }

  const version = buffer.readUInt32LE(4);
  const declaredLength = buffer.readUInt32LE(8);
  if (declaredLength !== buffer.length) {
    throw new Error(`GLB length mismatch: declared ${declaredLength}, received ${buffer.length}`);
  }

  const jsonLength = buffer.readUInt32LE(12);
  if (buffer.readUInt32LE(16) !== JSON_CHUNK || 20 + jsonLength > buffer.length) {
    throw new Error("Invalid GLB JSON chunk");
  }

  const document = JSON.parse(buffer.subarray(20, 20 + jsonLength).toString("utf8")) as GlbDocument;
  const accessors = document.accessors ?? [];
  const meshes = document.meshes ?? [];
  const primitives = meshes.flatMap((mesh) => mesh.primitives ?? []);

  let vertexCount = 0;
  let triangles = 0;
  let minimum: number[] | null = null;
  let maximum: number[] | null = null;

  for (const primitive of primitives) {
    const position = primitive.attributes?.POSITION;
    const positionAccessor = position === undefined ? undefined : accessors[position];
    const indicesAccessor = primitive.indices === undefined ? undefined : accessors[primitive.indices];
    const elements = indicesAccessor?.count ?? positionAccessor?.count ?? 0;

    vertexCount += positionAccessor?.count ?? 0;
    triangles += triangleCount(primitive.mode ?? 4, elements);

    if (positionAccessor?.min?.length === 3 && positionAccessor.max?.length === 3) {
      minimum = minimum
        ? minimum.map((value, index) => Math.min(value, positionAccessor.min![index]))
        : [...positionAccessor.min];
      maximum = maximum
        ? maximum.map((value, index) => Math.max(value, positionAccessor.max![index]))
        : [...positionAccessor.max];
    }
  }

  return {
    format: "glb",
    version,
    fileSizeBytes: buffer.length,
    meshCount: meshes.length,
    primitiveCount: primitives.length,
    vertexCount,
    triangleCount: triangles,
    materialCount: document.materials?.length ?? 0,
    textureCount: document.textures?.length ?? 0,
    imageCount: document.images?.length ?? 0,
    animationCount: document.animations?.length ?? 0,
    bounds: minimum && maximum ? { minimum, maximum } : null,
  };
}
