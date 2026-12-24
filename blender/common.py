"""Helpers shared by the Blender model scripts (make_signs.py, make_reception.py).

Dimensions are written in Three.js axes (x, y-up, z) and converted to Blender's Z-up axes by `T`,
so the numbers in the scripts match the hall's world coordinates.
"""

import math
from pathlib import Path

import random  # noqa: F401  (callers pass a random.Random)

import bmesh
import bpy
from mathutils import Matrix, Vector

parts = []


def reset():
    """Start from an empty scene."""
    global parts
    bpy.ops.wm.read_factory_settings(use_empty=True)
    parts = []


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_material(name, hex_color, roughness, metallic=0.0, emission=None, alpha=1.0):
    h = hex_color.lstrip('#')
    rgb = [srgb_to_linear(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4)]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    if alpha < 1:
        bsdf.inputs['Alpha'].default_value = alpha
        mat.surface_render_method = 'BLENDED'
    if emission:
        eh = emission.lstrip('#')
        erg = [srgb_to_linear(int(eh[i : i + 2], 16) / 255) for i in (0, 2, 4)]
        bsdf.inputs['Emission Color'].default_value = (*erg, 1)
        bsdf.inputs['Emission Strength'].default_value = 0.8
    return mat


def T(x, y, z):
    """Three.js (x, y-up, z) -> Blender (x, y, z-up)."""
    return Vector((x, -z, y))


def finish(obj, material, bevel=0.0, segments=2, smooth_angle=35):
    obj.data.materials.append(material)
    if bevel:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    obj.select_set(False)
    parts.append(obj)
    return obj


def cube(name, size, center, material, bevel=0.0, segments=2, rotation=(0, 0, 0)):
    """A box sized and placed in Three.js axes. `rotation` is in Blender radians (x, y, z)."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=T(*center))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.rotation_euler = rotation
    return finish(obj, material, bevel, segments)


def cylinder(name, radius, depth, center, axis, material, bevel=0.0, vertices=24, radius2=None):
    """A cylinder (or cone, if radius2 is given) along a Three.js axis: 'x', 'y' or 'z'."""
    if radius2 is None:
        bpy.ops.mesh.primitive_cylinder_add(vertices=vertices, radius=radius, depth=depth, location=T(*center))
    else:
        bpy.ops.mesh.primitive_cone_add(
            vertices=vertices, radius1=radius, radius2=radius2, depth=depth, location=T(*center)
        )
    obj = bpy.context.active_object
    obj.name = name
    if axis == 'x':
        obj.rotation_euler = (0, math.pi / 2, 0)
    elif axis == 'z':
        obj.rotation_euler = (math.pi / 2, 0, 0)
    return finish(obj, material, bevel)


def sphere(name, radius, center, material, scale=(1, 1, 1), smooth_angle=80, segments=24, rings=14):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=T(*center))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (scale[0], scale[2], scale[1])
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, material, smooth_angle=smooth_angle)


def quad(name, bottom_left, bottom_right, top_right, top_left, material):
    """A single textured quad whose corners are Three.js points, given counter-clockwise as seen
    from the front. UVs run 0..1 with the image upright, so a canvas texture set on it in the hall
    reads correctly."""
    bm = bmesh.new()
    verts = [bm.verts.new(T(*p)) for p in (bottom_left, bottom_right, top_right, top_left)]
    face = bm.faces.new(verts)
    uv = bm.loops.layers.uv.new('UVMap')
    for loop, coords in zip(face.loops, ((0, 0), (1, 0), (1, 1), (0, 1))):
        loop[uv].uv = coords
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(material)
    parts.append(obj)
    return obj


def lathe(name, profile, material, steps=48, smooth_angle=40, bevel=0.0):
    """Revolve a (radius, height) profile around the vertical axis."""
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 0, 1), angle=math.tau, steps=steps, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return finish(obj, material, bevel=bevel, smooth_angle=smooth_angle)


def bmesh_object(name, bm, materials):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for material in materials:
        mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def frustum(p0, p1, r0, r1, material, sides=14):
    """A tapered round limb between two Three.js points (r0 at p0, r1 at p1)."""
    a, b = T(*p0), T(*p1)
    direction = b - a
    bpy.ops.mesh.primitive_cone_add(
        vertices=sides, radius1=r0, radius2=r1, depth=direction.length, end_fill_type='NGON', location=(a + b) / 2
    )
    obj = bpy.context.active_object
    obj.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth()
    parts.append(obj)
    return obj


def add_part(obj):
    """Register an object built elsewhere so `export` picks it up."""
    parts.append(obj)


shared = {}


def shared_mesh(name, build, *args):
    """The parts that `build` registers, joined into one mesh for several objects to use. The same
    name returns the same mesh."""
    global parts
    if name not in shared:
        build(*args)
        built, parts = parts, []
        bpy.ops.object.select_all(action='DESELECT')
        for obj in built:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = built[0]
        if len(built) > 1:
            bpy.ops.object.join()
        joined = bpy.context.active_object
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')  # the cursor sits at the world origin
        shared[name] = joined.data
        shared[name].name = name
        bpy.data.objects.remove(joined)
    return shared[name]


def export(path, offset_x=0.0):
    """Join the parts per material, export a GLB, then park the result beside the others so the
    saved .blend shows every model at once."""
    global parts
    by_material = {}
    for obj in parts:
        by_material.setdefault(obj.data.materials[0].name, []).append(obj)
    stem = Path(path).stem
    exported = []
    for material_name, objs in by_material.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        joined = bpy.context.active_object
        joined.name = f'{stem}-{material_name}'
        joined.data.name = joined.name
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')  # the cursor sits at the world origin
        exported.append(joined)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in exported:
        obj.select_set(True)
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(path), export_format='GLB', export_apply=True, export_yup=True, use_selection=True
    )
    print('Exported', path)
    for obj in exported:
        obj.location.x += offset_x
    parts = []


def potted_tree(rng, cx, cz, pot_mat, soil_mat, bark_mat, leaf_mats, height_scale=1.0, band_mat=None):
    """A potted tree standing at Three.js (cx, cz): a tapered pot with soil and pebbles, an S-curved
    trunk with branches, and a crown of lumpy faceted clusters (deeper greens below, lighter above).
    If `band_mat` is given, a band of that material rings the pot. Returns the crown object, which
    the caller registers with `add_part`; everything else is registered here."""

    def P(x, y, z):
        return (cx + x, y, cz + z)

    pot = lathe(
        'PotShell',
        [(0, 0), (0.48, 0), (0.58, 0.04), (0.73, 0.6), (0.78, 0.6), (0.78, 0.7), (0.66, 0.7), (0.66, 0.62), (0, 0.62)],
        pot_mat,
        bevel=0.008,
    )
    pot.location = T(cx, 0, cz)
    if band_mat:
        band = lathe(
            'PotBand', [(0.664, 0.3), (0.689, 0.3), (0.699, 0.42), (0.674, 0.42), (0.664, 0.3)], band_mat, steps=64, smooth_angle=60
        )
        band.location = T(cx, 0, cz)
    soil = lathe('Soil', [(0, 0.68), (0.2, 0.67), (0.66, 0.62), (0, 0.62)], soil_mat, steps=32, smooth_angle=60)
    soil.location = T(cx, 0, cz)
    for _ in range(6):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(0.25, 0.55)
        sphere('Pebble', rng.uniform(0.03, 0.05), P(math.cos(a) * r, 0.655, math.sin(a) * r), pot_mat, scale=(1.2, 0.6, 1))

    pts = [P(0, 0.58, 0), P(0.05 * rng.choice((-1, 1)), 1.2, 0.03), P(-0.04, 1.85, 0.05), P(0.02, 2.45 * height_scale, 0)]
    radii = [0.12, 0.1, 0.082, 0.06]
    for i in range(3):
        frustum(pts[i], pts[i + 1], radii[i], radii[i + 1], bark_mat, sides=12)
    frustum(P(0, 0.56, 0), P(0, 0.9, 0), 0.19, 0.12, bark_mat, sides=12)
    base_a = rng.uniform(0, math.tau)
    for k in range(4):
        a = base_a + k * math.tau / 4
        frustum(
            P(0, 1.95 + 0.1 * (k % 2), 0),
            P(math.cos(a) * 0.75, 2.7 * height_scale, math.sin(a) * 0.75),
            0.05,
            0.025,
            bark_mat,
            sides=8,
        )

    bm = bmesh.new()

    def blob(center, size):
        result = bmesh.ops.create_icosphere(
            bm, subdivisions=2, radius=size, matrix=Matrix.Translation(T(*center)) @ Matrix.Diagonal((1, 1, 0.82, 1))
        )
        for v in result['verts']:
            v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * size * 0.07
        t = min(max((center[1] - 2.0) / 1.7, 0), 1)
        weights = [3 * (1 - t) + 0.3, 2.5, 1.5 + 2 * t, 0.2 + 2.2 * t]
        shade = rng.choices(range(4), weights=weights)[0]
        for f in {f for v in result['verts'] for f in v.link_faces}:
            f.material_index = shade

    h = height_scale
    for height, spread, size, count in [(2.1, 0.95, 0.4, 9), (2.5, 0.8, 0.42, 8), (2.9, 0.58, 0.4, 6), (3.25, 0.32, 0.36, 4)]:
        phase = rng.uniform(0, math.tau)
        for i in range(count):
            a = phase + i * math.tau / count + rng.uniform(-0.15, 0.15)
            r = spread * rng.uniform(0.88, 1.08)
            blob((cx + math.cos(a) * r, height * h + rng.uniform(-0.08, 0.08), cz + math.sin(a) * r), size * rng.uniform(0.9, 1.1))
    for height in (2.45, 2.85):
        blob((cx + rng.uniform(-0.08, 0.08), height * h, cz + rng.uniform(-0.08, 0.08)), 0.58)
    blob((cx + 0.02, 3.55 * h, cz - 0.02), 0.34)
    return bmesh_object('Crown', bm, leaf_mats)
