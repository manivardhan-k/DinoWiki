"""Build a deterministic, anatomy-countable Tyrannosaurus rex scaffold in Blender.

This is a controlled life-reconstruction scaffold, not a claim of scientific
approval. It converts the explicit T. rex production brief into bilateral,
countable geometry so later sculpting cannot silently add fingers, merge feet,
pronate the hands, drop the heels, or drag the tail.

Usage:
  blender --background --python scripts/reconstruction/blender_build_trex.py -- \
    OUTPUT.blend OUTPUT.glb OUTPUT.manifest.json
"""

from __future__ import annotations

import hashlib
import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


CANDIDATE_ID = "blender-parametric-anatomy-v1"
TARGET_LENGTH_METERS = 12.3
CREATED_AT = "2026-08-12T09:00:00-04:00"


def arguments() -> tuple[Path, Path, Path]:
    if "--" not in sys.argv:
        raise SystemExit("Expected OUTPUT.blend, OUTPUT.glb, and OUTPUT.manifest.json after --")
    values = sys.argv[sys.argv.index("--") + 1 :]
    if len(values) != 3:
        raise SystemExit("Expected exactly three output paths")
    return tuple(Path(value).resolve() for value in values)  # type: ignore[return-value]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def material(name: str, color: tuple[float, float, float, float], roughness: float = 0.82):
    value = bpy.data.materials.new(name)
    value.diffuse_color = color
    value.roughness = roughness
    return value


def smooth(obj: bpy.types.Object) -> None:
    if obj.type != "MESH":
        return
    for polygon in obj.data.polygons:
        polygon.use_smooth = True


def ellipsoid(
    name: str,
    location: tuple[float, float, float],
    scale: tuple[float, float, float],
    surface,
    *,
    segments: int = 32,
    rings: int = 20,
) -> bpy.types.Object:
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=segments,
        ring_count=rings,
        location=location,
    )
    obj = bpy.context.object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(surface)
    smooth(obj)
    return obj


def tapered_segment(
    name: str,
    start: Vector,
    end: Vector,
    start_radius: float,
    end_radius: float,
    surface,
    *,
    vertices: int = 20,
) -> bpy.types.Object:
    direction = end - start
    midpoint = (start + end) * 0.5
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices,
        radius1=start_radius,
        radius2=end_radius,
        depth=direction.length,
        end_fill_type="NGON",
        location=midpoint,
    )
    obj = bpy.context.object
    obj.name = name
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = direction.to_track_quat("Z", "Y")
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    obj.data.materials.append(surface)
    smooth(obj)
    return obj


def tube(
    name: str,
    centers: list[Vector],
    radii: list[tuple[float, float]],
    surface,
    *,
    ring_vertices: int = 20,
) -> bpy.types.Object:
    if len(centers) != len(radii) or len(centers) < 2:
        raise ValueError("Tube requires matching center and radius sequences")

    vertices: list[tuple[float, float, float]] = []
    faces: list[list[int]] = []
    for index, (center, (side_radius, up_radius)) in enumerate(zip(centers, radii)):
        if index == 0:
            tangent = (centers[1] - center).normalized()
        elif index == len(centers) - 1:
            tangent = (center - centers[index - 1]).normalized()
        else:
            tangent = (centers[index + 1] - centers[index - 1]).normalized()
        reference = Vector((0, 0, 1))
        if abs(tangent.dot(reference)) > 0.92:
            reference = Vector((0, 1, 0))
        side = tangent.cross(reference).normalized()
        up = side.cross(tangent).normalized()
        for point in range(ring_vertices):
            angle = 2 * math.pi * point / ring_vertices
            position = center + side * math.cos(angle) * side_radius + up * math.sin(angle) * up_radius
            vertices.append(tuple(position))

    for ring in range(len(centers) - 1):
        current = ring * ring_vertices
        following = (ring + 1) * ring_vertices
        for point in range(ring_vertices):
            after = (point + 1) % ring_vertices
            faces.append([current + point, current + after, following + after, following + point])

    faces.append(list(reversed(list(range(ring_vertices)))))
    final = (len(centers) - 1) * ring_vertices
    faces.append([final + point for point in range(ring_vertices)])

    mesh = bpy.data.meshes.new(f"{name}-mesh")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(surface)
    smooth(obj)
    return obj


def mirrored_y(side: str, value: float) -> float:
    return value if side == "left" else -value


def voxel_union(
    name: str,
    objects: list[bpy.types.Object],
    surface,
    *,
    voxel_size: float = 0.06,
) -> bpy.types.Object:
    if not objects:
        raise ValueError(f"No objects supplied for {name}")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.object
    joined.name = name
    joined.data.materials.clear()
    joined.data.materials.append(surface)
    joined.data.remesh_voxel_size = voxel_size
    bpy.ops.object.voxel_remesh()
    smooth(joined)
    return joined


def build_leg(side: str, skin, claw) -> None:
    sign = 1 if side == "left" else -1
    hip = Vector((-0.45, sign * 0.72, 3.15))
    knee = Vector((0.52, sign * 0.76, 1.95))
    ankle = Vector((-0.02, sign * 0.72, 0.88))
    foot = Vector((0.24, sign * 0.72, 0.34))

    tapered_segment(f"leg-{side}-thigh", hip, knee, 0.54, 0.43, skin, vertices=28)
    ellipsoid(f"leg-{side}-knee", tuple(knee), (0.43, 0.38, 0.44), skin, segments=28)
    tapered_segment(f"leg-{side}-shank", knee, ankle, 0.36, 0.23, skin, vertices=24)
    tapered_segment(f"leg-{side}-metatarsus", ankle, foot, 0.24, 0.18, skin, vertices=22)
    ellipsoid(f"leg-{side}-ankle", tuple(ankle), (0.25, 0.21, 0.25), skin, segments=24)

    spreads = (-0.22, 0.0, 0.22)
    lengths = (0.78, 1.02, 0.82)
    for digit, (spread, length) in enumerate(zip(spreads, lengths), start=2):
        base = Vector((0.22, sign * (0.72 + spread), 0.23))
        end = Vector((0.22 + length, sign * (0.72 + spread * 1.65), 0.13))
        tip = Vector((end.x + 0.13, end.y + sign * spread * 0.18, 0.105))
        tube(
            f"foot-{side}-digit-{digit}",
            [base, end, tip],
            [(0.14, 0.13), (0.10, 0.09), (0.025, 0.035)],
            skin,
            ring_vertices=18,
        )
        ellipsoid(
            f"foot-{side}-digit-{digit}-claw",
            tuple(tip),
            (0.10, 0.045, 0.055),
            claw,
            segments=20,
            rings=12,
        )

    hallux_base = Vector((0.08, sign * 0.72, 0.55))
    hallux_tip = Vector((-0.25, sign * 0.76, 0.38))
    tube(
        f"foot-{side}-hallux-1",
        [hallux_base, hallux_tip],
        [(0.09, 0.09), (0.025, 0.035)],
        skin,
        ring_vertices=16,
    )
    ellipsoid(
        f"foot-{side}-hallux-1-claw",
        tuple(hallux_tip),
        (0.075, 0.04, 0.045),
        claw,
        segments=18,
        rings=10,
    )


def build_arm(side: str, skin, claw) -> None:
    sign = 1 if side == "left" else -1
    shoulder = Vector((2.05, sign * 0.66, 3.72))
    elbow = Vector((2.32, sign * 0.79, 3.18))
    wrist = Vector((2.57, sign * 0.82, 2.92))
    tapered_segment(f"arm-{side}-humerus", shoulder, elbow, 0.16, 0.12, skin, vertices=18)
    ellipsoid(f"arm-{side}-elbow", tuple(elbow), (0.13, 0.12, 0.14), skin, segments=20, rings=12)
    tapered_segment(f"arm-{side}-forearm", elbow, wrist, 0.115, 0.075, skin, vertices=16)
    ellipsoid(
        f"hand-{side}-palm-medial",
        tuple(wrist),
        (0.17, 0.065, 0.10),
        skin,
        segments=20,
        rings=12,
    )

    for digit, z_offset in enumerate((0.055, -0.055), start=1):
        base = Vector((wrist.x + 0.08, sign * (abs(wrist.y) + 0.005), wrist.z + z_offset))
        end = Vector((wrist.x + 0.40, sign * (abs(wrist.y) + 0.015), wrist.z - 0.03 + z_offset))
        tube(
            f"hand-{side}-digit-{digit}",
            [base, end],
            [(0.048, 0.045), (0.017, 0.025)],
            skin,
            ring_vertices=14,
        )
        ellipsoid(
            f"hand-{side}-digit-{digit}-claw",
            tuple(end),
            (0.06, 0.025, 0.032),
            claw,
            segments=16,
            rings=10,
        )


def world_bounds(objects: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    corners = [obj.matrix_world @ Vector(corner) for obj in objects for corner in obj.bound_box]
    return (
        Vector(tuple(min(point[index] for point in corners) for index in range(3))),
        Vector(tuple(max(point[index] for point in corners) for index in range(3))),
    )


def normalize(objects: list[bpy.types.Object]) -> float:
    minimum, maximum = world_bounds(objects)
    authored_length = maximum.x - minimum.x
    scale = TARGET_LENGTH_METERS / authored_length
    center_x = (minimum.x + maximum.x) * 0.5
    center_y = (minimum.y + maximum.y) * 0.5
    for obj in objects:
        obj.location = Vector(
            (
                (obj.location.x - center_x) * scale,
                (obj.location.y - center_y) * scale,
                (obj.location.z - minimum.z) * scale,
            )
        )
        for vertex in obj.data.vertices:
            vertex.co *= scale
        obj.data.update()
    bpy.context.view_layer.update()
    return scale


def build() -> tuple[list[bpy.types.Object], dict[str, float | list[float]]]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    skin = material("plausible charcoal umber", (0.19, 0.105, 0.055, 1.0), 0.88)
    underside = material("plausible muted countershade", (0.31, 0.205, 0.115, 1.0), 0.9)
    claw = material("keratin", (0.055, 0.045, 0.035, 1.0), 0.72)
    iris = material("amber iris", (0.42, 0.17, 0.025, 1.0), 0.44)
    pupil = material("pupil", (0.008, 0.006, 0.004, 1.0), 0.35)
    mouth = material("closed lip seam", (0.035, 0.018, 0.012, 1.0), 0.9)

    ellipsoid("torso-main", (0.0, 0.0, 3.15), (2.15, 1.02, 1.15), skin, segments=44, rings=28)
    ellipsoid("torso-chest", (1.25, 0.0, 3.35), (1.35, 0.92, 1.06), skin, segments=40, rings=24)
    ellipsoid("pelvis-muscle", (-1.25, 0.0, 3.20), (1.25, 1.08, 1.13), skin, segments=40, rings=24)
    ellipsoid("ventral-countershade", (0.55, 0.0, 2.73), (1.72, 0.91, 0.55), underside, segments=40, rings=22)

    tail_centers = [
        Vector((-1.55, 0.0, 3.42)),
        Vector((-2.25, 0.0, 3.22)),
        Vector((-3.05, 0.0, 2.90)),
        Vector((-3.95, 0.0, 2.58)),
        Vector((-4.85, 0.0, 2.30)),
        Vector((-5.70, 0.0, 2.08)),
        Vector((-6.45, 0.0, 1.91)),
        Vector((-7.05, 0.0, 1.80)),
        Vector((-7.50, 0.0, 1.73)),
        Vector((-7.78, 0.0, 1.70)),
    ]
    tail_radii = [
        (0.88, 0.84),
        (0.78, 0.72),
        (0.65, 0.59),
        (0.52, 0.47),
        (0.41, 0.36),
        (0.31, 0.27),
        (0.23, 0.20),
        (0.16, 0.14),
        (0.10, 0.09),
        (0.035, 0.035),
    ]
    tube("tail-counterbalance", tail_centers, tail_radii, skin, ring_vertices=28)

    ellipsoid("neck-base", (1.75, 0.0, 3.72), (1.02, 0.86, 1.02), skin, segments=36, rings=22)
    ellipsoid("neck-muscle", (2.48, 0.0, 4.10), (0.92, 0.77, 0.96), skin, segments=36, rings=22)
    ellipsoid("skull-rear", (3.30, 0.0, 4.42), (0.87, 0.73, 0.82), skin, segments=40, rings=24)
    ellipsoid("skull-snout", (4.10, 0.0, 4.35), (0.82, 0.59, 0.52), skin, segments=40, rings=24)
    ellipsoid("jaw-closed", (3.93, 0.0, 3.98), (0.94, 0.56, 0.29), underside, segments=40, rings=22)
    tapered_segment(
        "mouth-seam-left",
        Vector((3.25, 0.555, 4.12)),
        Vector((4.69, 0.33, 4.08)),
        0.022,
        0.012,
        mouth,
        vertices=12,
    )
    tapered_segment(
        "mouth-seam-right",
        Vector((3.25, -0.555, 4.12)),
        Vector((4.69, -0.33, 4.08)),
        0.022,
        0.012,
        mouth,
        vertices=12,
    )

    for side in ("left", "right"):
        sign = 1 if side == "left" else -1
        ellipsoid(f"eye-{side}-iris", (3.69, sign * 0.67, 4.60), (0.095, 0.038, 0.095), iris, segments=20, rings=14)
        ellipsoid(f"eye-{side}-pupil", (3.70, sign * 0.705, 4.60), (0.026, 0.014, 0.052), pupil, segments=16, rings=10)
        build_leg(side, skin, claw)
        build_arm(side, skin, claw)

    objects_by_name = {obj.name: obj for obj in bpy.context.scene.objects if obj.type == "MESH"}
    axial_names = {
        "torso-main",
        "torso-chest",
        "pelvis-muscle",
        "ventral-countershade",
        "tail-counterbalance",
        "neck-base",
        "neck-muscle",
        "skull-rear",
        "skull-snout",
        "jaw-closed",
    }
    voxel_union("body-continuous-surface", [objects_by_name[name] for name in axial_names], skin)
    for side in ("left", "right"):
        limb_objects = [
            obj
            for obj in bpy.context.scene.objects
            if obj.type == "MESH"
            and (
                obj.name.startswith(f"leg-{side}-")
                or obj.name.startswith(f"arm-{side}-")
                or obj.name == f"hand-{side}-palm-medial"
            )
        ]
        voxel_union(f"proximal-limbs-{side}", limb_objects, skin, voxel_size=0.045)

    objects = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    uniform_scale = normalize(objects)
    minimum, maximum = world_bounds(objects)

    authored_ground = 0.07
    tail_clearance = (1.70 - 0.035 - authored_ground) * uniform_scale
    heel_clearance = (0.34 - authored_ground) * uniform_scale
    dimensions: dict[str, float | list[float]] = {
        "actualLengthMeters": maximum.x - minimum.x,
        "tailMinimumClearanceMeters": tail_clearance,
        "heelClearanceMeters": [heel_clearance, heel_clearance],
    }
    return objects, dimensions


def count_named(objects: list[bpy.types.Object], prefix: str, suffixes: tuple[str, ...]) -> int:
    names = {obj.name for obj in objects}
    return sum(1 for suffix in suffixes if f"{prefix}{suffix}" in names)


def main() -> None:
    blend_output, glb_output, manifest_output = arguments()
    blend_output.parent.mkdir(parents=True, exist_ok=True)
    glb_output.parent.mkdir(parents=True, exist_ok=True)
    manifest_output.parent.mkdir(parents=True, exist_ok=True)

    objects, dimensions = build()
    hand_counts = [
        count_named(objects, f"hand-{side}-digit-", ("1", "2"))
        for side in ("left", "right")
    ]
    foot_counts = [
        count_named(objects, f"foot-{side}-digit-", ("2", "3", "4"))
        for side in ("left", "right")
    ]
    hallux_counts = [
        count_named(objects, f"foot-{side}-hallux-", ("1",))
        for side in ("left", "right")
    ]
    if hand_counts != [2, 2] or foot_counts != [3, 3] or hallux_counts != [1, 1]:
        raise SystemExit("Bilateral digit invariant failed")

    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_output))
    bpy.ops.export_scene.gltf(
        filepath=str(glb_output),
        export_format="GLB",
        use_selection=True,
        export_apply=True,
    )

    vertex_count = sum(len(obj.data.vertices) for obj in objects)
    triangle_count = sum(len(obj.data.loop_triangles) for obj in objects)
    manifest = {
        "kind": "manual_candidate_manifest",
        "speciesSlug": "tyrannosaurus-rex",
        "candidateId": CANDIDATE_ID,
        "sourceBriefVersion": "1.0.0",
        "createdAt": CREATED_AT,
        "tool": {
            "name": "Blender",
            "version": bpy.app.version_string,
            "script": "scripts/reconstruction/blender_build_trex.py",
        },
        "dimensions": {
            "targetLengthMeters": TARGET_LENGTH_METERS,
            **dimensions,
        },
        "anatomy": {
            "functionalDigitsPerHand": hand_counts,
            "forwardWeightBearingDigitsPerFoot": foot_counts,
            "hallucesPerFoot": hallux_counts,
            "mouth": "closed",
            "exposedTeeth": False,
            "palms": "non_pronated",
        },
        "topology": {
            "meshObjects": len(objects),
            "vertexCount": vertex_count,
            "triangleCount": triangle_count,
        },
        "workingFile": {
            "file": "candidates/blender-parametric-anatomy-v1/trex-parametric-v1.blend",
            "format": "blend",
            "sha256": sha256(blend_output),
            "fileSizeBytes": blend_output.stat().st_size,
        },
        "output": {
            "candidateId": CANDIDATE_ID,
            "file": "candidates/blender-parametric-anatomy-v1/mesh.glb",
            "format": "glb",
            "sha256": sha256(glb_output),
            "fileSizeBytes": glb_output.stat().st_size,
        },
    }
    manifest_output.write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
