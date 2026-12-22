"""Builds the meeting-room chair in Blender and exports it as a glTF binary.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_chair.py -- public/models/chair.glb blender/chair.blend

Conventions
- Units are metres. Blender is Z-up; the glTF exporter converts to Y-up.
- The seat faces Blender +Y, which becomes -Z in Three.js (the chair's "front").
- The cushions use a neutral white "Fabric" material. The hall tints it per meeting room.
"""

import math
import sys

import bpy

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
glb_path = argv[0] if len(argv) > 0 else 'chair.glb'
blend_path = argv[1] if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)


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


FABRIC = hex_material('Fabric', '#ffffff', 0.9)
WOOD = hex_material('Wood', '#b28d61', 0.62)
DARK_WOOD = hex_material('DarkWood', '#756048', 0.7)

parts = []


def finish(obj, material, bevel=0.0, bevel_segments=3, subsurf=0):
    obj.data.materials.append(material)
    if bevel:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = bevel_segments
        mod.limit_method = 'ANGLE'
    if subsurf:
        mod = obj.modifiers.new('Subsurf', 'SUBSURF')
        mod.levels = subsurf
        mod.render_levels = subsurf
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)
    parts.append(obj)
    return obj


def cube(name, size, location, rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location, rotation=rotation)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(scale=True)
    return obj


def tapered_leg(name, bottom_xy, top_xy, z0, z1, r0, r1):
    """A round leg that narrows toward the floor, optionally splayed slightly."""
    dx, dy, dz = top_xy[0] - bottom_xy[0], top_xy[1] - bottom_xy[1], z1 - z0
    length = math.sqrt(dx * dx + dy * dy + dz * dz)
    mid = ((bottom_xy[0] + top_xy[0]) / 2, (bottom_xy[1] + top_xy[1]) / 2, (z0 + z1) / 2)
    bpy.ops.mesh.primitive_cone_add(
        vertices=20, radius1=r1, radius2=r0, depth=length, end_fill_type='NGON', location=mid
    )
    obj = bpy.context.active_object
    obj.name = name
    # Tilt the cone's axis from vertical toward the leg direction.
    tilt_x = math.atan2(-dy, math.hypot(dx, dz)) if dy else 0
    tilt_y = math.atan2(dx, dz) if dx else 0
    obj.rotation_euler = (tilt_x, tilt_y, 0)
    return obj


SEAT_TOP = 0.615
HALF_W, HALF_D = 0.3, 0.27

# Legs: four tapered legs, the rear pair continuing up into raked back posts.
for sx in (-1, 1):
    front = tapered_leg('FrontLeg', (sx * 0.265, 0.255), (sx * 0.25, 0.235), 0.0, 0.5, 0.019, 0.026)
    finish(front, DARK_WOOD, bevel=0.003, bevel_segments=2)
    rear = tapered_leg('RearLeg', (sx * 0.265, -0.275), (sx * 0.25, -0.235), 0.0, 0.5, 0.019, 0.026)
    finish(rear, DARK_WOOD, bevel=0.003, bevel_segments=2)
    rake = math.radians(9)
    post = cube(
        'BackPost',
        (0.045, 0.045, 0.72),
        (sx * 0.25, -0.235 - math.sin(rake) * 0.36, 0.5 + math.cos(rake) * 0.36),
        (rake, 0, 0),  # +X rotation tips the top toward -Y, i.e. back
    )
    finish(post, WOOD, bevel=0.012, bevel_segments=3)

# Seat frame and the rails that tie the legs together.
finish(cube('SeatFrame', (0.55, 0.52, 0.07), (0, 0, 0.465)), WOOD, bevel=0.014)
for sx in (-1, 1):
    finish(cube('SideStretcher', (0.03, 0.5, 0.03), (sx * 0.262, 0, 0.2)), DARK_WOOD, bevel=0.006)
finish(cube('RearStretcher', (0.5, 0.03, 0.03), (0, -0.265, 0.2)), DARK_WOOD, bevel=0.006)

# Soft seat cushion.
finish(cube('SeatCushion', (0.57, 0.52, 0.12), (0, 0.005, SEAT_TOP - 0.06)), FABRIC, bevel=0.035, bevel_segments=5, subsurf=1)

# Back: two rails and a raked cushion between the posts.
rake = math.radians(9)
finish(cube('TopRail', (0.5, 0.045, 0.075), (0, -0.235 - math.sin(rake) * 0.67, 0.5 + math.cos(rake) * 0.67), (rake, 0, 0)), WOOD, bevel=0.012)
finish(cube('LowRail', (0.5, 0.04, 0.05), (0, -0.235 - math.sin(rake) * 0.2, 0.5 + math.cos(rake) * 0.2), (rake, 0, 0)), WOOD, bevel=0.01)
finish(
    cube('BackCushion', (0.5, 0.085, 0.4), (0, -0.235 - math.sin(rake) * 0.44 + 0.055, 0.5 + math.cos(rake) * 0.44), (rake, 0, 0)),
    FABRIC,
    bevel=0.03,
    bevel_segments=5,
    subsurf=1,
)

# Armrests with a front support each.
for sx in (-1, 1):
    finish(cube('Armrest', (0.06, 0.5, 0.032), (sx * 0.335, -0.01, 0.745)), WOOD, bevel=0.012)
    finish(cube('ArmSupport', (0.04, 0.04, 0.26), (sx * 0.335, 0.22, 0.62)), WOOD, bevel=0.01)
    finish(cube('ArmRear', (0.04, 0.04, 0.26), (sx * 0.335, -0.23, 0.62)), WOOD, bevel=0.01)

# Join into one mesh per material so the exported model is only three draw calls.
bpy.ops.object.select_all(action='DESELECT')
for obj in parts:
    obj.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
chair = bpy.context.active_object
chair.name = 'Chair'
bpy.ops.object.origin_set(type='ORIGIN_CURSOR')  # cursor is at the world origin (floor level)

# Split by material back into separate meshes for easy tinting in Three.js.
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.separate(type='MATERIAL')
bpy.ops.object.mode_set(mode='OBJECT')
for obj in bpy.context.scene.objects:
    if obj.type == 'MESH':
        obj.name = obj.data.materials[0].name
        obj.data.name = obj.name

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
bpy.ops.export_scene.gltf(filepath=glb_path, export_format='GLB', export_apply=True, export_yup=True)
print('Exported', glb_path)
