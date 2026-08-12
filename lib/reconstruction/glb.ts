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

type GlbNode = {
  mesh?: number;
  children?: number[];
  matrix?: number[];
  translation?: number[];
  rotation?: number[];
  scale?: number[];
};

type GlbDocument = {
  accessors?: GlbAccessor[];
  meshes?: Array<{ primitives?: GlbPrimitive[] }>;
  materials?: unknown[];
  textures?: unknown[];
  images?: unknown[];
  animations?: unknown[];
  nodes?: GlbNode[];
  scenes?: Array<{ nodes?: number[] }>;
  scene?: number;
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
const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

function multiplyMatrices(left: number[], right: number[]) {
  const result = new Array<number>(16).fill(0);
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      for (let inner = 0; inner < 4; inner += 1) {
        result[column * 4 + row] += left[inner * 4 + row] * right[column * 4 + inner];
      }
    }
  }
  return result;
}

function nodeMatrix(node: GlbNode) {
  if (node.matrix?.length === 16) return node.matrix;
  const [x, y, z, w] = node.rotation?.length === 4 ? node.rotation : [0, 0, 0, 1];
  const [sx, sy, sz] = node.scale?.length === 3 ? node.scale : [1, 1, 1];
  const [tx, ty, tz] = node.translation?.length === 3 ? node.translation : [0, 0, 0];
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;
  return [
    (1 - 2 * (yy + zz)) * sx,
    2 * (xy + wz) * sx,
    2 * (xz - wy) * sx,
    0,
    2 * (xy - wz) * sy,
    (1 - 2 * (xx + zz)) * sy,
    2 * (yz + wx) * sy,
    0,
    2 * (xz + wy) * sz,
    2 * (yz - wx) * sz,
    (1 - 2 * (xx + yy)) * sz,
    0,
    tx,
    ty,
    tz,
    1,
  ];
}

function transformPoint(matrix: number[], point: number[]) {
  return [
    matrix[0] * point[0] + matrix[4] * point[1] + matrix[8] * point[2] + matrix[12],
    matrix[1] * point[0] + matrix[5] * point[1] + matrix[9] * point[2] + matrix[13],
    matrix[2] * point[0] + matrix[6] * point[1] + matrix[10] * point[2] + matrix[14],
  ];
}

function transformedBounds(minimum: number[], maximum: number[], matrix: number[]) {
  const corners = [
    [minimum[0], minimum[1], minimum[2]],
    [minimum[0], minimum[1], maximum[2]],
    [minimum[0], maximum[1], minimum[2]],
    [minimum[0], maximum[1], maximum[2]],
    [maximum[0], minimum[1], minimum[2]],
    [maximum[0], minimum[1], maximum[2]],
    [maximum[0], maximum[1], minimum[2]],
    [maximum[0], maximum[1], maximum[2]],
  ].map((corner) => transformPoint(matrix, corner));
  return {
    minimum: [0, 1, 2].map((axis) => Math.min(...corners.map((corner) => corner[axis]))),
    maximum: [0, 1, 2].map((axis) => Math.max(...corners.map((corner) => corner[axis]))),
  };
}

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
  const meshBounds = new Map<number, { minimum: number[]; maximum: number[] }>();

  for (const primitive of primitives) {
    const position = primitive.attributes?.POSITION;
    const positionAccessor = position === undefined ? undefined : accessors[position];
    const indicesAccessor = primitive.indices === undefined ? undefined : accessors[primitive.indices];
    const elements = indicesAccessor?.count ?? positionAccessor?.count ?? 0;

    vertexCount += positionAccessor?.count ?? 0;
    triangles += triangleCount(primitive.mode ?? 4, elements);

  }

  for (const [meshIndex, mesh] of meshes.entries()) {
    let meshMinimum: number[] | null = null;
    let meshMaximum: number[] | null = null;
    for (const primitive of mesh.primitives ?? []) {
      const position = primitive.attributes?.POSITION;
      const accessor = position === undefined ? undefined : accessors[position];
      if (accessor?.min?.length !== 3 || accessor.max?.length !== 3) continue;
      meshMinimum = meshMinimum
        ? meshMinimum.map((value, index) => Math.min(value, accessor.min![index]))
        : [...accessor.min];
      meshMaximum = meshMaximum
        ? meshMaximum.map((value, index) => Math.max(value, accessor.max![index]))
        : [...accessor.max];
    }
    if (meshMinimum && meshMaximum) meshBounds.set(meshIndex, { minimum: meshMinimum, maximum: meshMaximum });
  }

  let minimum: number[] | null = null;
  let maximum: number[] | null = null;
  const nodes = document.nodes ?? [];
  const mergeBounds = (bounds: { minimum: number[]; maximum: number[] }) => {
    minimum = minimum
      ? minimum.map((value, index) => Math.min(value, bounds.minimum[index]))
      : [...bounds.minimum];
    maximum = maximum
      ? maximum.map((value, index) => Math.max(value, bounds.maximum[index]))
      : [...bounds.maximum];
  };

  if (nodes.length) {
    const referencedChildren = new Set(nodes.flatMap((node) => node.children ?? []));
    const scene = document.scenes?.[document.scene ?? 0];
    const roots = scene?.nodes ?? nodes.map((_, index) => index).filter((index) => !referencedChildren.has(index));
    const visit = (nodeIndex: number, parentMatrix: number[], ancestors: Set<number>) => {
      if (ancestors.has(nodeIndex)) throw new Error("Invalid cyclic GLB node hierarchy");
      const node = nodes[nodeIndex];
      if (!node) return;
      const worldMatrix = multiplyMatrices(parentMatrix, nodeMatrix(node));
      if (node.mesh !== undefined) {
        const bounds = meshBounds.get(node.mesh);
        if (bounds) mergeBounds(transformedBounds(bounds.minimum, bounds.maximum, worldMatrix));
      }
      const nextAncestors = new Set(ancestors).add(nodeIndex);
      for (const child of node.children ?? []) visit(child, worldMatrix, nextAncestors);
    };
    for (const root of roots) visit(root, IDENTITY_MATRIX, new Set());
  } else {
    for (const bounds of meshBounds.values()) mergeBounds(bounds);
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
