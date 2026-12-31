"""Export the atlas's illustrative adult Triceratops as a static GLB.

Run Blender in background mode with this script and pass the output path after --.
Dimensions are illustrative. The fossil scan stays a separate exhibit asset.

Adult horn and frill reference: Horner and Goodwin (2006), 10.1098/rspb.2006.3643.
Flank scale reference: Bell et al. (2022), 10.1038/s42003-022-03749-3.
"""

from __future__ import annotations

import math
import sys
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector, noise

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from blender_build_trex import ellipsoid, material, smooth, voxel_union


def surface(name, rgb, roughness=0.82):
    result = material(name, (*rgb, 1), roughness)
    result.use_nodes = True
    shader = result.node_tree.nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Roughness"].default_value = roughness
    return result


def loft(name, sections, skin, segments=24):
    stations = []
    for index, (start, end) in enumerate(zip(sections, sections[1:])):
        previous = sections[max(0, index - 1)]
        following = sections[min(index + 2, len(sections) - 1)]
        for step in range(4):
            t = step/4
            stations.append(tuple(
                0.5*(2*b + (c-a)*t + (2*a-5*b+4*c-d)*t*t + (-a+3*b-3*c+d)*t*t*t)
                for a, b, c, d in zip(previous, start, end, following)
            ))
    stations.append(sections[-1])

    centers = [Vector(station[:3]) for station in stations]
    lateral = Vector((0, 1, 0))
    vertices, faces = [], []
    for index, (center, station) in enumerate(zip(centers, stations)):
        tangent = (centers[min(index + 1, len(centers) - 1)] - centers[max(0, index - 1)]).normalized()
        side = (lateral - tangent*lateral.dot(tangent)).normalized()
        up = tangent.cross(side)
        for step in range(segments):
            angle = 2*math.pi*step/segments
            vertices.append(tuple(center + side*math.cos(angle)*max(0.003, station[3]) +
                                  up*math.sin(angle)*max(0.003, station[4])))
            if index < len(centers) - 1:
                ring = index*segments
                after = (step + 1) % segments
                faces.append((ring+step, ring+after, ring+segments+after, ring+segments+step))
    faces.append(tuple(reversed(range(segments))))
    faces.append(tuple(range(len(vertices)-segments, len(vertices))))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    mesh.materials.append(skin)
    smooth(obj)
    return obj


def leg(side, fore, skin, nails):
    y = side
    if fore:
        sections = [(-0.73, 0.29*y, 1.86, 0.27, 0.30),
                    (-0.80, 0.47*y, 1.48, 0.32, 0.33),
                    (-0.88, 0.54*y, 1.12, 0.27, 0.28),
                    (-0.65, 0.60*y, 0.74, 0.21, 0.20),
                    (-0.75, 0.60*y, 0.37, 0.15, 0.16),
                    (-0.84, 0.60*y, 0.10, 0.19, 0.18)]
        x, width, toes = -0.91, 0.60*y, 5
    else:
        sections = [(0.86, 0.27*y, 1.87, 0.28, 0.33),
                    (0.83, 0.50*y, 1.56, 0.39, 0.43),
                    (0.54, 0.66*y, 1.22, 0.33, 0.38),
                    (0.99, 0.68*y, 0.70, 0.22, 0.23),
                    (1.05, 0.68*y, 0.39, 0.16, 0.18),
                    (0.92, 0.68*y, 0.10, 0.21, 0.21)]
        x, width, toes = 0.87, 0.68*y, 4
    stride = 0.20 * side if fore else -0.17 * side
    sections = [(px + stride * (1 - pz/2), py, pz, a, b) for px, py, pz, a, b in sections]
    x += stride
    flesh = [loft("Leg", sections, skin)]
    for index in range(toes):
        spread = index - (toes - 1)/2
        toe_y = width + y*spread*0.086
        toe_x = x - 0.29 + abs(spread)*0.069
        flesh.append(ellipsoid("Toe", (toe_x + 0.105, toe_y, 0.099), (0.19, 0.057, 0.082), skin))
        if not fore or index < 3:
            ellipsoid("Hoof", (toe_x - 0.032, toe_y, 0.068), (0.082, 0.046, 0.038), nails)
    return flesh


def make_frill(skin):
    samples = 96
    rings = 22
    vertices = []
    faces = []
    for direction in (-1, 1):
        for ring in range(1, rings + 1):
            radius = ring/rings
            for index in range(samples):
                angle = 2*math.pi*index/samples
                rise = math.sin(angle)
                adult_margin = 0.014*math.cos(16*angle) - 0.042*max(0, rise)**24
                edge = 1 + adult_margin*radius**7
                y = 1.02*math.cos(angle)*radius*edge*(0.98 + 0.17*rise)
                z = 2.04 + (0.88 if rise > 0 else 0.61)*rise*radius*edge
                ridge = 0.028*math.cos(5*angle)*radius*(1-radius)
                x = -1.77 + 0.69*(z - 2.04) - 0.17*radius**2 + direction*(0.07*(1 - 0.69*radius) + ridge)
                vertices.append((x, y, z))
    for side in range(2):
        offset = side*rings*samples
        for ring in range(rings - 1):
            for index in range(samples):
                a = offset + ring*samples + index
                b = offset + ring*samples + (index + 1) % samples
                face = (a, b, b+samples, a+samples)
                faces.append(face if side else face[::-1])
        center = len(vertices)
        vertices.append((-1.77 + (0.07 if side else -0.07), 0, 2.04))
        for index in range(samples):
            face = (center, offset+index, offset+(index+1) % samples)
            faces.append(face[::-1] if side else face)
    rim = (rings - 1)*samples
    rear = rings*samples
    for index in range(samples):
        a = rim + index
        b = rim + (index + 1) % samples
        faces.append((a, b, b+rear, a+rear))
    mesh = bpy.data.meshes.new("Frill")
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    frill = bpy.data.objects.new("Frill", mesh)
    bpy.context.collection.objects.link(frill)
    frill.data.materials.append(skin)
    bpy.context.view_layer.objects.active = frill
    bpy.ops.object.select_all(action="DESELECT")
    frill.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    smooth(frill)
    return frill


def apply_vertex_colors(obj, skin, color_at):
    mesh = obj.data
    colors = mesh.color_attributes.new(name="Surface color", type="BYTE_COLOR", domain="POINT")
    for vertex in mesh.vertices:
        colors.data[vertex.index].color = (*color_at(obj.matrix_world @ vertex.co), 1)
    mesh.update()
    mesh.color_attributes.active_color = colors
    tint = skin.node_tree.nodes.get("Surface tint") or skin.node_tree.nodes.new("ShaderNodeVertexColor")
    tint.name = "Surface tint"
    tint.layer_name = colors.name
    skin.node_tree.links.new(tint.outputs["Color"], skin.node_tree.nodes.get("Principled BSDF").inputs["Base Color"])


def clamp(value):
    return max(0, min(1, value))


def hide_color(position):
    x, _, z = position
    broad = noise.noise_vector(position*1.6)[0]
    grain = noise.noise_vector(position*30)[0]
    belly = clamp((1.27 - z + 0.16*broad)*1.55) * clamp((z-0.26)*1.8)
    bars = 0.5 + 0.5*math.sin(9.4*x + 3*z + 1.4*broad)
    dorsal = clamp((z-1.08)*1.55) * (0.68 + 0.32*bars**4)
    pattern = 0.93 + 0.28*broad + 0.096*grain
    base = (0.123 + 0.095*belly - 0.049*dorsal,
            0.132 + 0.072*belly - 0.051*dorsal,
            0.092 + 0.046*belly - 0.040*dorsal)
    return tuple(channel*pattern for channel in base)


def frill_color(position):
    _, y, z = position
    broad = noise.noise_vector(position*4)[0]
    fine = noise.noise_vector(position*28)[1]
    radius = math.hypot(y/1.04, (z-2.04)/(0.88 if z >= 2.04 else 0.61))
    margin = clamp((radius-0.78 + 0.08*broad)*4.2)
    warm = clamp((z-1.78)*1.55) * (1 - 0.65*margin)
    tint = 0.95 + 0.24*broad + 0.10*fine
    return tuple(channel*tint for channel in (0.108 + 0.050*warm + 0.058*margin,
                                              0.113 - 0.027*warm + 0.036*margin,
                                              0.071 - 0.012*warm + 0.019*margin))


def horn_color(position, base_x, length):
    x, y, z = position
    light = clamp((base_x-x)/length)
    irregularity = noise.noise_vector(Vector((x*4, y*29, z*29)))[1]
    rings = 0.5 + 0.5*math.sin(65*x + 3*irregularity)
    tint = 0.88 + 0.13*rings + 0.17*irregularity
    return tuple(channel*tint for channel in (0.105 + 0.24*light,
                                              0.078 + 0.211*light,
                                              0.045 + 0.172*light))


def scale_normal_texture():
    """Build a seamless tangent-space normal tile from irregular polygonal scales."""
    size, cells = 768, 13
    rows, columns = np.mgrid[0:size, 0:size].astype(np.float32) * (cells/size)
    row, column = rows.astype(np.int32), columns.astype(np.int32)
    random = np.random.default_rng(1127)
    centers = random.uniform(0.17, 0.83, (cells, cells, 2)).astype(np.float32)
    first = np.full((size, size), np.inf, dtype=np.float32)
    second = first.copy()
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            offset = centers[(row+dy) % cells, (column+dx) % cells]
            distance = (row+dy+offset[:, :, 0]-rows)**2 + (column+dx+offset[:, :, 1]-columns)**2
            second = np.minimum(second, np.maximum(first, distance))
            first = np.minimum(first, distance)
    edge = np.clip((np.sqrt(second)-np.sqrt(first))*6, 0, 1)
    height = edge*edge*(3-2*edge)*0.58 - 0.13*np.sqrt(first)
    height += 0.05*np.sin(columns*math.tau*4 + np.sin(rows*math.tau)*0.9)
    height += 0.027*np.sin((rows*5 + columns*3)*math.tau)
    height += 0.012*random.random((size, size), dtype=np.float32)
    u = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1))*2.5
    v = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0))*2.5
    normal_length = np.sqrt(u*u + v*v + 1)
    rgba = np.stack((0.5-u/(2*normal_length), 0.5-v/(2*normal_length),
                     0.5+1/(2*normal_length), np.ones_like(u)), axis=-1).astype(np.float32)
    image = bpy.data.images.new("Polygonal hide detail", width=size, height=size, alpha=False)
    image.colorspace_settings.name = "Non-Color"
    image.pixels.foreach_set(rgba.ravel())
    image.update()
    image.pack()
    return image


def add_skin_detail(obj, skin, tile, repeats):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(74), island_margin=0.002)
    bpy.ops.object.mode_set(mode="OBJECT")
    uvs = obj.data.uv_layers.active.uv
    coordinates = np.empty(len(uvs)*2, dtype=np.float32)
    uvs.foreach_get("vector", coordinates)
    uvs.foreach_set("vector", coordinates*repeats)

    nodes = skin.node_tree.nodes
    image = nodes.new("ShaderNodeTexImage")
    image.image = tile
    normal = nodes.new("ShaderNodeNormalMap")
    normal.inputs["Strength"].default_value = 0.72
    skin.node_tree.links.new(image.outputs["Color"], normal.inputs["Color"])
    skin.node_tree.links.new(normal.outputs["Normal"], nodes.get("Principled BSDF").inputs["Normal"])


def sculpt_skin(obj):
    mesh = obj.data
    normals = [vertex.normal.copy() for vertex in mesh.vertices]
    for vertex, normal in zip(mesh.vertices, normals):
        x, y, z = vertex.co
        feature = 0
        if -0.68 < x < 1.08 and abs(y) > 0.62 and 1.21 < z < 1.98:
            cell_x = math.floor(x/0.19)
            cell_z = math.floor(z/0.16)
            variation = noise.noise_vector(Vector((cell_x, cell_z, 1 if y > 0 else -1)))
            offset_x = x/0.19 - cell_x - (0.5 + 0.18*variation.x)
            offset_z = z/0.16 - cell_z - (0.5 + 0.17*variation.y)
            contour = max(abs(offset_x), abs(offset_z), abs(offset_x+offset_z)*0.66)
            boundary = clamp((x+0.68)*5) * clamp((1.08-x)*5) * clamp((z-1.21)*8) * clamp((1.98-z)*8)
            feature = clamp(1 - contour*(2.25 + variation.z))*boundary*clamp(0.6+variation.x)

        fold = 0
        if -1.64 < x < -0.96:
            mask = clamp(1 - abs(x+1.30)*3) * clamp(1.7-z) * clamp(abs(y)*3)
            fold = mask*(0.5 + 0.5*math.sin(51*x + 12*z))**5
        vertex.co += normal*(0.014*feature + 0.025*fold)
    mesh.update()


def build(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    skin = surface("Mottled hide", (0.13, 0.14, 0.09), 0.89)
    frill_skin = surface("Frill skin", (0.15, 0.10, 0.08), 0.86)
    horn = surface("Weathered horn sheath", (0.25, 0.18, 0.12), 0.71)
    beak = surface("Beak and hooves", (0.081, 0.059, 0.041), 0.72)
    iris = surface("Iris", (0.144, 0.071, 0.018), 0.38)
    dark = surface("Eye and nostril", (0.015, 0.009, 0.006), 0.43)
    mouth = surface("Mouth crease", (0.036, 0.024, 0.014), 0.9)

    trunk = loft("Torso and tail", [
        (-1.89, 0, 1.69, 0.33, 0.35), (-1.57, 0, 1.66, 0.40, 0.48),
        (-1.18, 0, 1.67, 0.53, 0.58), (-0.75, 0, 1.57, 0.67, 0.70),
        (-0.23, 0, 1.48, 0.76, 0.79), (0.32, 0, 1.48, 0.79, 0.78),
        (0.86, 0, 1.60, 0.68, 0.68), (1.34, 0, 1.66, 0.46, 0.48),
        (1.70, 0.015, 1.66, 0.29, 0.31), (2.07, 0.055, 1.62, 0.21, 0.22),
        (2.46, 0.115, 1.49, 0.145, 0.151), (2.84, 0.18, 1.35, 0.091, 0.100),
        (3.20, 0.23, 1.27, 0.051, 0.061), (3.52, 0.22, 1.26, 0.021, 0.027),
        (3.73, 0.18, 1.28, 0.004, 0.005),
    ], skin, 48)
    head = loft("Head", [
        (-2.95, 0, 1.36, 0.10, 0.10), (-2.73, 0, 1.45, 0.18, 0.18),
        (-2.53, 0, 1.55, 0.23, 0.27), (-2.30, 0, 1.63, 0.31, 0.34),
        (-2.06, 0, 1.64, 0.44, 0.39), (-1.83, 0, 1.71, 0.49, 0.43),
        (-1.53, 0, 1.70, 0.32, 0.34),
    ], skin, 40)
    flesh = [trunk, head]
    for side in (-1, 1):
        flesh.extend(leg(side, True, skin, beak))
        flesh.extend(leg(side, False, skin, beak))
        flesh.append(ellipsoid("Brow", (-2.15, 0.286*side, 1.965), (0.34, 0.128, 0.171), skin))
        flesh.append(ellipsoid("Cheek", (-2.03, 0.35*side, 1.56), (0.27, 0.105, 0.171), skin))
        brow = loft("Brow horn", [
            (-2.10, 0.295*side, 1.985, 0.142, 0.161),
            (-2.18, 0.35*side, 2.20, 0.133, 0.144),
            (-2.39, 0.40*side, 2.36, 0.108, 0.115),
            (-2.63, 0.45*side, 2.43, 0.074, 0.077),
            (-2.91, 0.48*side, 2.43, 0.039, 0.039),
            (-3.16, 0.50*side, 2.38, 0.004, 0.004),
        ], horn)
        apply_vertex_colors(brow, horn, lambda position: horn_color(position, -2.10, 1.10))
        ellipsoid("Eye socket", (-2.24, 0.369*side, 1.846), (0.064, 0.023, 0.040), dark)
        ellipsoid("Eye", (-2.25, 0.388*side, 1.847), (0.026, 0.008, 0.025), iris)
        ellipsoid("Pupil", (-2.257, 0.395*side, 1.848), (0.013, 0.004, 0.016), dark)
        ellipsoid("Nostril", (-2.700, 0.181*side, 1.543), (0.049, 0.010, 0.027), dark)
        loft("Mouth seam", [(-2.969, 0.103*side, 1.327, 0.008, 0.009),
                             (-2.77, 0.166*side, 1.338, 0.014, 0.012),
                             (-2.59, 0.194*side, 1.388, 0.014, 0.011),
                             (-2.37, 0.267*side, 1.437, 0.010, 0.009),
                             (-2.24, 0.303*side, 1.467, 0.004, 0.004)], mouth, 12)
    nose = loft("Nasal horn", [(-2.65, 0, 1.64, 0.145, 0.13), (-2.67, 0, 1.77, 0.107, 0.095),
                              (-2.72, 0, 1.91, 0.051, 0.061), (-2.80, 0, 1.98, 0.004, 0.005)], horn)
    apply_vertex_colors(nose, horn, lambda position: horn_color(position, -2.61, 0.25))
    loft("Hooked beak", [(-3.11, 0, 1.28, 0.012, 0.022), (-3.05, 0, 1.38, 0.068, 0.080),
                         (-2.95, 0, 1.42, 0.116, 0.103), (-2.83, 0, 1.41, 0.148, 0.111),
                         (-2.72, 0, 1.38, 0.142, 0.076)], beak)

    body = voxel_union("Triceratops hide", flesh, skin, voxel_size=0.020)
    soften = body.modifiers.new("Smooth body joins", "SMOOTH")
    soften.factor = 1.0
    soften.iterations = 5
    bpy.ops.object.modifier_apply(modifier=soften.name)
    sculpt_skin(body)
    frill = make_frill(frill_skin)
    apply_vertex_colors(body, skin, hide_color)
    apply_vertex_colors(frill, frill_skin, frill_color)
    tile = scale_normal_texture()
    add_skin_detail(body, skin, tile, repeats=8)
    add_skin_detail(frill, frill_skin, tile, repeats=4)

    path.parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=str(path), export_format="GLB", export_draco_mesh_compression_enable=True)


if __name__ == "__main__":
    build(Path(sys.argv[sys.argv.index("--") + 1]).resolve())
