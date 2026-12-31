"""Render six neutral orthographic audit views of a GLB with Blender.

Usage:
  blender --background --python scripts/reconstruction/render_audit.py -- INPUT.glb OUTPUT_DIR [--shape-only]
"""

from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def arguments() -> tuple[Path, Path, bool]:
    if "--" not in sys.argv:
        raise SystemExit("Expected INPUT.glb and OUTPUT_DIR after --")
    values = sys.argv[sys.argv.index("--") + 1 :]
    if len(values) < 2 or values[2:] not in ([], ["--shape-only"]):
        raise SystemExit("Expected INPUT.glb OUTPUT_DIR [--shape-only]")
    return Path(values[0]).resolve(), Path(values[1]).resolve(), bool(values[2:])


def look_at(camera: bpy.types.Object, target: Vector, up: Vector) -> None:
    direction = target - camera.location
    camera.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    camera.data.lens = 50


def scene_bounds(objects: list[bpy.types.Object]) -> tuple[Vector, Vector]:
    corners = [obj.matrix_world @ Vector(corner) for obj in objects for corner in obj.bound_box]
    return (
        Vector(tuple(min(point[index] for point in corners) for index in range(3))),
        Vector(tuple(max(point[index] for point in corners) for index in range(3))),
    )


def display_path(path: Path) -> str:
    try:
        return str(path.relative_to(Path.cwd()))
    except ValueError:
        return str(path)


def main() -> None:
    source, output_dir, shape_only = arguments()
    if not source.is_file():
        raise SystemExit(f"Missing GLB: {source}")
    output_dir.mkdir(parents=True, exist_ok=True)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(source))
    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH"]
    if not meshes:
        raise SystemExit("GLB contains no mesh objects")

    minimum, maximum = scene_bounds(meshes)
    center = (minimum + maximum) * 0.5
    extents = maximum - minimum
    radius = max(extents) * 0.75

    world = bpy.context.scene.world or bpy.data.worlds.new("Audit World")
    bpy.context.scene.world = world
    world.color = (0.025, 0.028, 0.032)

    material = bpy.data.materials.new("Neutral Audit Material")
    material.diffuse_color = (0.20, 0.105, 0.045, 1.0)
    material.roughness = 0.88
    for obj in meshes:
        obj.data.materials.clear()
        obj.data.materials.append(material)

    camera_data = bpy.data.cameras.new("Audit Camera")
    camera_data.type = "ORTHO"
    camera_data.ortho_scale = max(extents) * 1.22
    camera = bpy.data.objects.new("Audit Camera", camera_data)
    bpy.context.collection.objects.link(camera)
    bpy.context.scene.camera = camera

    key_data = bpy.data.lights.new("Key", type="AREA")
    key_data.energy = 700
    key_data.shape = "DISK"
    key_data.size = max(extents) * 1.5
    key = bpy.data.objects.new("Key", key_data)
    key.location = center + Vector((radius, -radius, radius))
    bpy.context.collection.objects.link(key)

    fill_data = bpy.data.lights.new("Fill", type="AREA")
    fill_data.energy = 280
    fill_data.size = max(extents) * 1.2
    fill = bpy.data.objects.new("Fill", fill_data)
    fill.location = center + Vector((-radius, radius, radius * 0.5))
    bpy.context.collection.objects.link(fill)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 768
    scene.render.resolution_y = 768
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.look = "AgX - Medium High Contrast"
    if shape_only:
        # Studio lights are independent of GLB units and ignore source textures.
        scene.render.engine = "BLENDER_WORKBENCH"
        shading = scene.display.shading
        shading.light = "STUDIO"
        shading.color_type = "SINGLE"
        shading.single_color = (0.68, 0.68, 0.68)
        shading.background_type = "VIEWPORT"
        shading.background_color = (0.035, 0.035, 0.035)

    views = {
        "x-positive": (Vector((1, 0, 0)), Vector((0, 0, 1))),
        "x-negative": (Vector((-1, 0, 0)), Vector((0, 0, 1))),
        "y-positive": (Vector((0, 1, 0)), Vector((0, 0, 1))),
        "y-negative": (Vector((0, -1, 0)), Vector((0, 0, 1))),
        "z-positive": (Vector((0, 0, 1)), Vector((0, 1, 0))),
        "z-negative": (Vector((0, 0, -1)), Vector((0, 1, 0))),
    }

    for name, (direction, up) in views.items():
        camera.location = center + direction * max(radius * 4, 1)
        look_at(camera, center, up)
        scene.render.filepath = str(output_dir / f"{name}.png")
        bpy.ops.render.render(write_still=True)

    manifest = {
        "source": display_path(source),
        "meshObjects": len(meshes),
        "bounds": {"minimum": list(minimum), "maximum": list(maximum)},
        "extents": list(extents),
        "views": [f"{name}.png" for name in views],
    }
    if shape_only:
        manifest.update(profile="shape-only-studio-v1", blender=bpy.app.version_string)
    (output_dir / "audit-manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")


if __name__ == "__main__":
    main()
