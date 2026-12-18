"""Create a controlled Blender correction artifact from a raw GLB candidate.

Usage:
  blender --background --python scripts/reconstruction/blender_correct_candidate.py -- \
    INPUT.glb OUTPUT.blend OUTPUT.glb
"""

from __future__ import annotations

import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

import bpy
from mathutils import Vector


TARGET_LENGTH_METERS = 12.3


def arguments() -> tuple[Path, Path, Path]:
    if "--" not in sys.argv:
        raise SystemExit("Expected INPUT.glb, OUTPUT.blend, and OUTPUT.glb after --")
    values = sys.argv[sys.argv.index("--") + 1 :]
    if len(values) != 3:
        raise SystemExit("Expected exactly INPUT.glb, OUTPUT.blend, and OUTPUT.glb")
    return tuple(Path(value).resolve() for value in values)  # type: ignore[return-value]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def find(values: list[int], value: int) -> int:
    while values[value] != value:
        values[value] = values[values[value]]
        value = values[value]
    return value


def union(values: list[int], sizes: list[int], left: int, right: int) -> None:
    left_root = find(values, left)
    right_root = find(values, right)
    if left_root == right_root:
        return
    if sizes[left_root] < sizes[right_root]:
        left_root, right_root = right_root, left_root
    values[right_root] = left_root
    sizes[left_root] += sizes[right_root]


def collect_world_geometry(objects: list[bpy.types.Object]) -> tuple[list[Vector], list[list[int]]]:
    vertices: list[Vector] = []
    faces: list[list[int]] = []
    for obj in objects:
        offset = len(vertices)
        vertices.extend(obj.matrix_world @ vertex.co for vertex in obj.data.vertices)
        faces.extend([[offset + index for index in polygon.vertices] for polygon in obj.data.polygons])
    return vertices, faces


def largest_component(vertices: list[Vector], faces: list[list[int]]) -> tuple[list[Vector], list[list[int]], int]:
    parents = list(range(len(faces)))
    sizes = [1] * len(faces)
    edge_owner: dict[tuple[int, int], int] = {}
    for face_index, face in enumerate(faces):
        for index in range(len(face)):
            left = face[index]
            right = face[(index + 1) % len(face)]
            if left == right:
                continue
            edge = (min(left, right), max(left, right))
            previous_face = edge_owner.setdefault(edge, face_index)
            if previous_face != face_index:
                union(parents, sizes, face_index, previous_face)

    roots = [find(parents, index) for index in range(len(faces))]
    main_root = Counter(roots).most_common(1)[0][0]
    main_faces_unmapped = [face for face, root in zip(faces, roots) if root == main_root]
    kept = sorted({index for face in main_faces_unmapped for index in face})
    remap = {old: new for new, old in enumerate(kept)}
    main_faces = [[remap[index] for index in face] for face in main_faces_unmapped]
    return [vertices[index] for index in kept], main_faces, len(set(roots))


def orient_and_scale(vertices: list[Vector]) -> tuple[list[Vector], float]:
    # Blender imports the raw generator axes as: Z=head-to-tail, Y=image height,
    # X=predicted depth. Map them to X=length, Y=depth, Z=up while preserving
    # a right-handed coordinate frame; the imported image-height sign is down.
    oriented = [Vector((vertex.z, -vertex.x, -vertex.y)) for vertex in vertices]
    minimum = Vector(tuple(min(vertex[axis] for vertex in oriented) for axis in range(3)))
    maximum = Vector(tuple(max(vertex[axis] for vertex in oriented) for axis in range(3)))
    scale = TARGET_LENGTH_METERS / (maximum.x - minimum.x)
    center_x = (minimum.x + maximum.x) * 0.5
    center_y = (minimum.y + maximum.y) * 0.5
    return [
        Vector(((vertex.x - center_x) * scale, (vertex.y - center_y) * scale, (vertex.z - minimum.z) * scale))
        for vertex in oriented
    ], scale


def main() -> None:
    source, blend_output, glb_output = arguments()
    if not source.is_file():
        raise SystemExit(f"Missing GLB: {source}")
    blend_output.parent.mkdir(parents=True, exist_ok=True)
    glb_output.parent.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    source_objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not source_objects:
        raise SystemExit("GLB contains no mesh objects")

    vertices, faces = collect_world_geometry(source_objects)
    source_vertex_count = len(vertices)
    source_face_count = len(faces)
    vertices, faces, component_count = largest_component(vertices, faces)
    vertices, scale = orient_and_scale(vertices)

    for obj in source_objects:
        bpy.data.objects.remove(obj, do_unlink=True)

    mesh = bpy.data.meshes.new("Tyrannosaurus rex draft correction")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    for polygon in mesh.polygons:
        polygon.use_smooth = True

    specimen = bpy.data.objects.new("trex_candidate_corrected", mesh)
    bpy.context.collection.objects.link(specimen)

    material = bpy.data.materials.new("Neutral audit clay")
    material.diffuse_color = (0.20, 0.105, 0.045, 1.0)
    material.roughness = 0.88
    mesh.materials.append(material)

    bpy.context.view_layer.objects.active = specimen
    specimen.select_set(True)
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_output))
    bpy.ops.export_scene.gltf(
        filepath=str(glb_output),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
    )

    manifest = {
        "kind": "candidate_correction_manifest",
        "source": str(source.relative_to(Path.cwd())),
        "sourceSha256": sha256(source),
        "sourceVertices": source_vertex_count,
        "sourceFaces": source_face_count,
        "sourceConnectedComponents": component_count,
        "operations": [
            (
                "evaluated edge-connected topology and retained the unified imported surface"
                if component_count == 1
                else (
                    f"evaluated {component_count} edge-connected components and retained the largest surface; "
                    f"discarded {source_vertex_count - len(vertices)} vertices and "
                    f"{source_face_count - len(faces)} faces from minor components"
                )
            ),
            "mapped imported Z length to canonical X length",
            "mapped negative imported Y image height to canonical Z up",
            f"normalized snout-to-tail extent to {TARGET_LENGTH_METERS} meters",
            "centered horizontal axes and placed lowest point at Z=0",
            "assigned neutral non-evidentiary audit material",
        ],
        "uniformScale": scale,
        "outputVertices": len(vertices),
        "outputFaces": len(faces),
        "blendFile": blend_output.name,
        "glbFile": glb_output.name,
        "glbSha256": sha256(glb_output),
    }
    (glb_output.parent / "correction-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
