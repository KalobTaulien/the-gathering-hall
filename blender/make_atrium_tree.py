"""Builds an atrium tree, its stone planter and the circular reading bench in Blender.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_atrium_tree.py -- public/models/atrium-tree.glb blender/atrium-tree.blend

Conventions
- Units are metres, origin at the centre of the planter on the floor. Blender is Z-up; the
  glTF exporter converts to Y-up.
- The footprint matches shared/atrium.js: the planter is 1.35 m in radius and the bench seats
  sit on a 1.7 m radius, so people can still sit at the four reservable places.
- The export has three named nodes: "Planter", "Tree" and "Bench". The hall rotates "Tree"
  slightly per instance so the two atrium trees do not look identical.
"""

import math
import random
import sys

import bpy  # noqa: I001  (must be imported before bmesh)
import bmesh
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
glb_path = argv[0] if len(argv) > 0 else 'atrium-tree.glb'
blend_path = argv[1] if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
rng = random.Random(7)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_material(name, hex_color, roughness):
    h = hex_color.lstrip('#')
    rgb = [srgb_to_linear(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4)]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = 0
    return mat


STONE = hex_material('Stone', '#d3cbb8', 0.85)
SOIL = hex_material('Soil', '#655d43', 0.98)
BARK = hex_material('Bark', '#6b5a45', 0.95)
LEAVES = [
    hex_material('LeafDeep', '#435f3e', 0.85),
    hex_material('LeafMid', '#516b41', 0.85),
    hex_material('LeafLight', '#6f8450', 0.85),
    hex_material('LeafOlive', '#83905e', 0.85),
]
BLOSSOM = hex_material('Blossom', '#efe6c9', 0.7)
WOOD = hex_material('Wood', '#b28d61', 0.62)
DARK_WOOD = hex_material('DarkWood', '#756048', 0.7)


def new_object(name, bm, materials):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for material in materials:
        mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def apply_modifiers(obj, bevel=0.0, segments=2, smooth_angle=None):
    if bevel:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = segments
        mod.limit_method = 'ANGLE'
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    if smooth_angle is not None:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    obj.select_set(False)


def join(objects, name):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    joined.data.name = name
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')  # the cursor sits at the world origin
    joined.select_set(False)
    return joined


# ---------------------------------------------------------------- Planter (lathe) ----
def lathe(name, profile, material, steps=64):
    bm = bmesh.new()
    verts = [bm.verts.new((r, 0, z)) for r, z in profile]
    edges = [bm.edges.new((verts[i], verts[i + 1])) for i in range(len(verts) - 1)]
    bmesh.ops.spin(
        bm,
        geom=verts + edges,
        cent=(0, 0, 0),
        axis=(0, 0, 1),
        angle=math.tau,
        steps=steps,
        use_merge=True,
    )
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_object(name, bm, [material])


planter_stone = lathe(
    'PlanterStone',
    [(0, 0), (1.35, 0), (1.35, 0.63), (1.41, 0.63), (1.41, 0.7), (1.22, 0.7), (1.22, 0.58), (0, 0.58)],
    STONE,
)
apply_modifiers(planter_stone, bevel=0.012, segments=2, smooth_angle=35)

# Soil, slightly mounded toward the trunk.
planter_soil = lathe('Soil', [(0, 0.69), (0.3, 0.675), (1.2, 0.6), (1.22, 0.58), (0, 0.58)], SOIL, steps=48)
apply_modifiers(planter_soil, smooth_angle=60)

# Low ground cover, pebbles and a few pale blossoms on the soil.
cover = bmesh.new()
for i in range(15):
    a = rng.uniform(0, math.tau)
    r = rng.uniform(0.45, 1.08)
    size = rng.uniform(0.15, 0.26)
    # Keep a clear patch of soil at the front (Three.js +z, Blender -y) for the reading sign.
    if math.hypot(math.cos(a) * r, math.sin(a) * r + 0.95) < 0.62:
        r = 0.42
    center = Vector((math.cos(a) * r, math.sin(a) * r, 0.62))
    result = bmesh.ops.create_icosphere(
        cover, subdivisions=2, radius=size, matrix=Matrix.Translation(center) @ Matrix.Diagonal((1, 1, 0.7, 1))
    )
    verts = result['verts']
    for v in verts:
        v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * size * 0.12
    index = rng.choice([0, 1, 2])
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = 2 + index  # leaf materials start at slot 2 below
    if rng.random() < 0.55:
        for _ in range(rng.randint(1, 3)):
            b = center + Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), 0)) * size * 0.5
            b.z = center.z + size * 0.62
            blossom = bmesh.ops.create_icosphere(cover, subdivisions=1, radius=0.035, matrix=Matrix.Translation(b))
            for f in {f for v in blossom['verts'] for f in v.link_faces}:
                f.material_index = 5
for i in range(9):
    a = rng.uniform(0, math.tau)
    r = rng.uniform(0.55, 1.12)
    size = rng.uniform(0.05, 0.09)
    if math.hypot(math.cos(a) * r, math.sin(a) * r + 0.95) < 0.5:
        r = 0.45
    center = Vector((math.cos(a) * r, math.sin(a) * r, 0.63))
    result = bmesh.ops.create_icosphere(
        cover, subdivisions=1, radius=size, matrix=Matrix.Translation(center) @ Matrix.Diagonal((1.2, 1, 0.65, 1))
    )
    for f in {f for v in result['verts'] for f in v.link_faces}:
        f.material_index = 0
ground_cover = new_object('Cover', cover, [STONE, SOIL, LEAVES[0], LEAVES[1], LEAVES[2], BLOSSOM])
bpy.context.view_layer.objects.active = ground_cover

planter = join([planter_stone, planter_soil, ground_cover], 'Planter')


# ---------------------------------------------------------------------- Tree --------
def frustum(p0, p1, r0, r1, sides=14):
    p0, p1 = Vector(p0), Vector(p1)
    direction = p1 - p0
    bpy.ops.mesh.primitive_cone_add(
        vertices=sides, radius1=r0, radius2=r1, depth=direction.length, end_fill_type='NGON', location=(p0 + p1) / 2
    )
    obj = bpy.context.active_object
    obj.rotation_euler = direction.to_track_quat('Z', 'Y').to_euler()
    obj.data.materials.append(BARK)
    bpy.ops.object.shade_smooth()
    return obj


trunk = []
points = [(0, 0, 0.55), (0.04, 0.02, 1.2), (-0.03, 0.05, 1.9), (0.02, 0.0, 2.6)]
radii = [0.2, 0.165, 0.135, 0.1]
for i in range(3):
    trunk.append(frustum(points[i], points[i + 1], radii[i], radii[i + 1]))
trunk.append(frustum((0, 0, 0.5), (0, 0, 0.95), 0.36, 0.2))  # root flare
for k in range(5):
    a = k * math.tau / 5 + 0.4
    start = (-0.02, 0.04, 1.95 + 0.12 * (k % 3))
    end = (math.cos(a) * 0.95, math.sin(a) * 0.95, 3.05 + 0.1 * (k % 2))
    trunk.append(frustum(start, end, 0.075, 0.035, 10))

canopy_bm = bmesh.new()


def blob(center, size, squash=0.82):
    result = bmesh.ops.create_icosphere(
        canopy_bm,
        subdivisions=2,
        radius=size,
        matrix=Matrix.Translation(center) @ Matrix.Diagonal((1, 1, squash, 1)),
    )
    verts = result['verts']
    for v in verts:
        v.co += Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * size * 0.07
    # Deeper greens underneath, lighter greens catching the sun toward the top and outside.
    t = min(max((center.z - 2.2) / 2.2, 0), 1)
    weights = [3 * (1 - t) + 0.3, 2.5, 1.5 + 2 * t, 0.2 + 2.2 * t]
    shade = rng.choices(range(4), weights=weights)[0]
    for f in {f for v in verts for f in v.link_faces}:
        f.material_index = shade


# (height, radius from the trunk, blob size, count)
for height, spread, size, count in [
    (2.45, 1.4, 0.52, 14),
    (2.85, 1.25, 0.56, 13),
    (3.25, 1.0, 0.56, 11),
    (3.65, 0.72, 0.5, 8),
    (4.0, 0.42, 0.45, 5),
]:
    phase = rng.uniform(0, math.tau)
    for i in range(count):
        a = phase + i * math.tau / count + rng.uniform(-0.15, 0.15)
        r = spread * rng.uniform(0.88, 1.08)
        blob(Vector((math.cos(a) * r, math.sin(a) * r, height + rng.uniform(-0.1, 0.1))), size * rng.uniform(0.9, 1.12))
# Fill the middle of the crown so there are no see-through gaps.
for height in (2.9, 3.4, 3.85):
    blob(Vector((rng.uniform(-0.1, 0.1), rng.uniform(-0.1, 0.1), height)), 0.78)
blob(Vector((0.03, -0.03, 4.3)), 0.42)

canopy = new_object('Canopy', canopy_bm, [BARK, *LEAVES])
# Slot 0 is bark (unused by the canopy); shift leaf face indices up by one.
for poly in canopy.data.polygons:
    poly.material_index += 1
tree = join(trunk + [canopy], 'Tree')


# --------------------------------------------------------------------- Bench ---------
def annular_slat(bm, r0, r1, a0, a1, z0, z1, steps):
    """A curved plank: the ring sector between radii r0..r1 and angles a0..a1."""
    rings = []
    for i in range(steps + 1):
        a = a0 + (a1 - a0) * i / steps
        c, s = math.cos(a), math.sin(a)
        rings.append(
            [
                bm.verts.new((c * r0, s * r0, z0)),
                bm.verts.new((c * r1, s * r1, z0)),
                bm.verts.new((c * r1, s * r1, z1)),
                bm.verts.new((c * r0, s * r0, z1)),
            ]
        )
    for i in range(steps):
        a, b = rings[i], rings[i + 1]
        for j in range(4):
            k = (j + 1) % 4
            bm.faces.new((a[j], b[j], b[k], a[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])


bench_bm = bmesh.new()
bench_top = 0.545
thickness = 0.05
bands = [(1.42, 1.59), (1.615, 1.785), (1.81, 1.98)]
segments = 36
for row, (r0, r1) in enumerate(bands):
    offset = math.radians(5 if row % 2 else 0)
    for i in range(segments):
        a0 = offset + i * math.tau / segments + math.radians(0.7)
        a1 = offset + (i + 1) * math.tau / segments - math.radians(0.7)
        annular_slat(bench_bm, r0, r1, a0, a1, bench_top - thickness, bench_top, 2)
bench_wood = new_object('BenchSeat', bench_bm, [WOOD])
apply_modifiers(bench_wood, bevel=0.005, segments=1, smooth_angle=40)

# Two ring beams under the seat, and the legs that carry them.
beam_bm = bmesh.new()
for radius in (1.53, 1.87):
    for i in range(36):
        a0 = i * math.tau / 36
        a1 = (i + 1) * math.tau / 36
        annular_slat(beam_bm, radius - 0.03, radius + 0.03, a0, a1, 0.43, bench_top - thickness, 1)
beams = new_object('BenchBeams', beam_bm, [DARK_WOOD])
apply_modifiers(beams, bevel=0.004, segments=1, smooth_angle=40)
leg_objects = [beams]
leg_bm = bmesh.new()
for radius in (1.53, 1.87):
    for i in range(12):
        a = math.radians(15) + i * math.tau / 12
        bmesh.ops.create_cube(
            leg_bm,
            size=1,
            matrix=Matrix.Translation((math.cos(a) * radius, math.sin(a) * radius, 0.215))
            @ Matrix.Rotation(a, 4, 'Z')
            @ Matrix.Diagonal((0.05, 0.07, 0.43, 1)),
        )
legs = new_object('BenchLegs', leg_bm, [DARK_WOOD])
apply_modifiers(legs, bevel=0.006, segments=1, smooth_angle=40)

# Combine into one mesh (slot 0 wood, slot 1 dark wood).
bench = join([bench_wood, beams, legs], 'Bench')

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', export_apply=True, export_yup=True)
print('Exported', glb_path)
