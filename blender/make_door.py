"""Builds the meeting-room door, its frame, and the wall sconce in Blender.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_door.py -- public/models blender/door.blend

This writes three files into the given folder: door.glb, door-frame.glb and wall-sconce.glb.

Conventions
- Units are metres. Dimensions below are written in Three.js axes (x across the wall's
  thickness, y up, z along the wall) and converted to Blender's Z-up axes by `T`.
- door.glb: the leaf only, with the hinge edge at the origin and the leaf running along +z for
  2.05 m. The hall parents it to a hinge group and rotates it. Symmetric front-to-back.
- door-frame.glb: jambs, header, casings and sill centred on the doorway, symmetric in x so it
  serves both sides of the atrium. It is 0.5 m deep to match the 0.38 m wall.
- wall-sconce.glb: origin on the wall face at the fixture's centre; it projects toward -x.
  The hall turns it around for the left-hand wall.
- Materials named "Glass" and "Lamp" are finished in Three.js (transparency and glow).
"""

import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
out_dir = Path(argv[0] if argv else '.')
blend_path = argv[1] if len(argv) > 1 else None
out_dir.mkdir(parents=True, exist_ok=True)

bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_material(name, hex_color, roughness, metallic=0.0, alpha=1.0, emission=None):
    h = hex_color.lstrip('#')
    rgb = [srgb_to_linear(int(h[i : i + 2], 16) / 255) for i in (0, 2, 4)]
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (*rgb, 1)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Alpha'].default_value = alpha
    if alpha < 1:
        mat.surface_render_method = 'BLENDED'
    if emission:
        eh = emission.lstrip('#')
        erg = [srgb_to_linear(int(eh[i : i + 2], 16) / 255) for i in (0, 2, 4)]
        bsdf.inputs['Emission Color'].default_value = (*erg, 1)
        bsdf.inputs['Emission Strength'].default_value = 0.8
    return mat


PAINT = hex_material('DoorPaint', '#415c4b', 0.55)
BRASS = hex_material('Brass', '#bbaa72', 0.38, metallic=0.4)
GLASS = hex_material('Glass', '#a3b5a3', 0.1, alpha=0.5)
TIMBER = hex_material('DarkWood', '#756048', 0.68)
LAMP = hex_material('Lamp', '#fff3cd', 0.35, emission='#ffdd8e')


def T(x, y, z):
    """Three.js (x, y-up, z) -> Blender (x, y, z-up)."""
    return Vector((x, -z, y))


parts = []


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


def cube(name, size, center, material, bevel=0.0, segments=2):
    """A box sized and placed in Three.js axes."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=T(*center))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (size[0], size[2], size[1])
    bpy.ops.object.transform_apply(scale=True)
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
    # Blender cylinders point along Z (= Three.js y). Turn to the requested axis.
    if axis == 'x':
        obj.rotation_euler = (0, math.pi / 2, 0)
    elif axis == 'z':
        obj.rotation_euler = (math.pi / 2, 0, 0)
    return finish(obj, material, bevel)


def sphere(name, radius, center, material, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, radius=radius, location=T(*center))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = (scale[0], scale[2], scale[1])
    bpy.ops.object.transform_apply(scale=True)
    return finish(obj, material, smooth_angle=80)


def export(filename, offset_x):
    """Join the parts per material, export them, then park the result beside the others."""
    global parts
    bpy.ops.object.select_all(action='DESELECT')
    by_material = {}
    for obj in parts:
        by_material.setdefault(obj.data.materials[0].name, []).append(obj)
    exported = []
    for material_name, objs in by_material.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        joined = bpy.context.active_object
        joined.name = f'{Path(filename).stem}-{material_name}'
        joined.data.name = joined.name
        bpy.ops.object.origin_set(type='ORIGIN_CURSOR')  # cursor is at the world origin
        exported.append(joined)
    bpy.ops.object.select_all(action='DESELECT')
    for obj in exported:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=str(out_dir / filename),
        export_format='GLB',
        export_apply=True,
        export_yup=True,
        use_selection=True,
    )
    print('Exported', out_dir / filename)
    for obj in exported:
        obj.location.x += offset_x  # lay the finished models out side by side in the .blend
    parts = []


# =================================================================== DOOR LEAF ==========
# Hinge edge at z = 0, free edge at z = W. 2.05 m wide, 2.94 m tall, 0.13 m thick.
W, H, TH = 2.05, 2.94, 0.13
STILE, BOTTOM_RAIL, LOCK_LO, LOCK_HI, GLASS_HI = 0.24, 0.22, 0.95, 1.2, 2.5
inner_w = W - 2 * STILE
mid_z = W / 2

# Backing board behind the lower panels and the top rail.
cube('CoreLow', (0.07, LOCK_LO, W), (0, LOCK_LO / 2, mid_z), PAINT)
cube('CoreTop', (0.07, H - GLASS_HI, W), (0, (GLASS_HI + H) / 2, mid_z), PAINT)
# Stiles and rails.
for z in (STILE / 2, W - STILE / 2):
    cube('Stile', (TH, H, STILE), (0, H / 2, z), PAINT, bevel=0.012)
cube('BottomRail', (TH, BOTTOM_RAIL, inner_w), (0, BOTTOM_RAIL / 2, mid_z), PAINT, bevel=0.012)
cube('LockRail', (TH, LOCK_HI - LOCK_LO, inner_w), (0, (LOCK_LO + LOCK_HI) / 2, mid_z), PAINT, bevel=0.012)
cube('TopRail', (TH, 0.08, inner_w), (0, H - 0.04, mid_z), PAINT, bevel=0.012)
cube('GlassRail', (TH, 0.06, inner_w), (0, GLASS_HI + 0.03, mid_z), PAINT, bevel=0.012)
# Two raised panels below the lock rail, divided by a muntin.
panel_w = (inner_w - 0.1) / 2
for dz in (-1, 1):
    cube(
        'LowerPanel',
        (0.1, LOCK_LO - BOTTOM_RAIL - 0.1, panel_w - 0.1),
        (0, (BOTTOM_RAIL + LOCK_LO) / 2, mid_z + dz * (panel_w / 2 + 0.05)),
        PAINT,
        bevel=0.022,
        segments=2,
    )
cube('Muntin', (TH, LOCK_LO - BOTTOM_RAIL, 0.1), (0, (BOTTOM_RAIL + LOCK_LO) / 2, mid_z), PAINT, bevel=0.01)
# Glazed upper half: a single pane with a slim timber grid.
cube('Pane', (0.012, GLASS_HI - LOCK_HI, inner_w), (0, (LOCK_HI + GLASS_HI) / 2, mid_z), GLASS)
bar = 0.032
for dz in (-1, 1):
    cube('GlazingBar', (0.05, GLASS_HI - LOCK_HI, bar), (0, (LOCK_HI + GLASS_HI) / 2, mid_z + dz * inner_w / 6), PAINT)
for dy in (-1, 1):
    cube(
        'GlazingBar',
        (0.05, bar, inner_w),
        (0, (LOCK_HI + GLASS_HI) / 2 + dy * (GLASS_HI - LOCK_HI) / 6, mid_z),
        PAINT,
    )
# Brass: kick plates, lever handles on both faces, and three hinge knuckles.
for side in (-1, 1):
    cube('KickPlate', (0.008, 0.15, inner_w - 0.1), (side * (TH / 2 + 0.004), 0.12, mid_z), BRASS, bevel=0.002, segments=1)
    cube('HandleRose', (0.01, 0.1, 0.045), (side * (TH / 2 + 0.005), 1.08, W - 0.13), BRASS, bevel=0.012, segments=2)
    cylinder('HandleStem', 0.011, 0.07, (side * (TH / 2 + 0.04), 1.08, W - 0.13), 'x', BRASS, vertices=12)
    cylinder('HandleLever', 0.011, 0.15, (side * (TH / 2 + 0.075), 1.08, W - 0.205), 'z', BRASS, vertices=12)
for y in (0.35, 1.5, 2.6):
    cylinder('Hinge', 0.02, 0.11, (0, y, 0.0), 'y', BRASS, vertices=14)

export('door.glb', 4)

# ================================================================== DOOR FRAME ==========
# Centred on the doorway: opening 2.12 m wide, 3.02 m high; 0.5 m deep to wrap the 0.38 m wall.
for z in (-1.14, 1.14):
    cube('Jamb', (0.5, 3.1, 0.16), (0, 1.55, z), TIMBER, bevel=0.01)
cube('Header', (0.5, 0.16, 2.45), (0, 3.1, 0), TIMBER, bevel=0.01)
for side in (-1, 1):
    x = side * 0.235
    # Casings on each face of the wall, with a small cornice over the header.
    for z in (-1.28, 1.28):
        cube('Casing', (0.07, 3.1, 0.12), (x, 1.55, z), TIMBER, bevel=0.012)
    cube('CasingHead', (0.07, 0.12, 2.68), (x, 3.16, 0), TIMBER, bevel=0.012)
    cube('Cornice', (0.12, 0.05, 2.9), (side * 0.255, 3.25, 0), TIMBER, bevel=0.01)
# A shallow sill at the floor.
cube('Sill', (0.5, 0.03, 2.12), (0, 0.015, 0), TIMBER, bevel=0.005, segments=1)
cube('SillStrip', (0.04, 0.012, 2.0), (0, 0.032, 0), BRASS, bevel=0.003, segments=1)

export('door-frame.glb', 8)

# ================================================================== WALL SCONCE =========
# Origin on the wall face; everything projects toward -x. Dimensions in metres.
cylinder('BackPlate', 0.085, 0.018, (-0.009, 0, 0), 'x', BRASS, bevel=0.004, vertices=32)
cylinder('BackBoss', 0.04, 0.03, (-0.033, 0, 0), 'x', BRASS, vertices=20)
cylinder('Arm', 0.016, 0.17, (-0.12, -0.02, 0), 'x', BRASS, vertices=14)
cylinder('Cup', 0.085, 0.07, (-0.225, 0.0, 0), 'y', BRASS, vertices=28, radius2=0.04)
sphere('Globe', 0.115, (-0.225, 0.115, 0), LAMP)
cylinder('Collar', 0.08, 0.03, (-0.225, 0.045, 0), 'y', BRASS, vertices=28)

export('wall-sconce.glb', 12)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
