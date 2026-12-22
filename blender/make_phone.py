"""Builds the mobile phone that sits on every room table and on the reception desk, and the small
dock that props it up.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_phone.py -- public/models blender/phone.blend

Writes phone.glb and phone-stand.glb into the given folder.

Conventions
- phone.glb: standing upright, origin at the middle of the phone, the screen facing +z. The body is
  0.0735 x 0.1555 x 0.0085 m. The "ScreenFace" material is a rounded quad with UVs for a canvas the
  hall paints (the idle screen on the table, or the iOS / Android buttons once it is picked up).
- phone-stand.glb: origin on the table, the dock facing +z. The phone leans back in it by
  TILT_DEG; its centre is at PHONE_CENTER (copied into src/world.js).
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
import bmesh  # noqa: E402
import common as c  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
out_dir = Path(argv[0] if argv else '.')
blend_path = argv[1] if len(argv) > 1 else None

c.reset()

W, H, T = 0.0735, 0.1555, 0.0085
TILT_DEG = 22  # how far the phone leans back from upright in its dock

FRAME = c.hex_material('PhoneFrame', '#3f4346', 0.32, metallic=0.85)
GLASS = c.hex_material('PhoneGlass', '#060707', 0.08)
LENS = c.hex_material('PhoneLens', '#10161c', 0.05)
BACK = c.hex_material('PhoneBack', '#2b2f33', 0.25, metallic=0.4)
SCREEN = c.hex_material('ScreenFace', '#253e38', 0.2)
WALNUT = c.hex_material('DarkWood', '#756048', 0.6)
BRASS = c.hex_material('Brass', '#bbaa72', 0.32, metallic=0.65)


def rounded_rect(w, h, r, per_corner=8):
    """Outline points (counter-clockwise) of a rounded rectangle centred on the origin."""
    pts = []
    for cx, cy, start in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(per_corner + 1):
            a = math.radians(start + 90 * k / per_corner)
            pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def to_object(name, bm, material):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def slab(name, w, h, r, z0, z1, material, bevel=0.0, center=(0, 0), per_corner=8):
    """A rounded-rectangle plate between two Three z values, with its own x, y centre."""
    bm = bmesh.new()
    pts = rounded_rect(w, h, r, per_corner)
    rings = [[bm.verts.new(c.T(center[0] + x, center[1] + y, z)) for x, y in pts] for z in (z0, z1)]
    bm.faces.new(rings[0])
    bm.faces.new(list(reversed(rings[1])))
    n = len(pts)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new([rings[0][i], rings[0][j], rings[1][j], rings[1][i]])
    obj = to_object(name, bm, material)
    return c.finish(obj, material, bevel=bevel, segments=2)


def flat(name, w, h, r, z, material, uv=False, center=(0, 0), per_corner=8):
    """A single rounded-rectangle face facing +z (optionally with 0..1 UVs for a painted screen)."""
    bm = bmesh.new()
    pts = rounded_rect(w, h, r, per_corner)
    face = bm.faces.new([bm.verts.new(c.T(center[0] + x, center[1] + y, z)) for x, y in pts])
    if face.normal.y > 0:
        face.normal_flip()
    if uv:
        layer = bm.loops.layers.uv.new('UVMap')
        for loop, (x, y) in zip(face.loops, pts):
            loop[layer].uv = ((x + w / 2) / w, (y + h / 2) / h)
    obj = to_object(name, bm, material)
    obj.data.materials.append(material)
    c.add_part(obj)
    return obj


# ====================================================================== PHONE ============
slab('Body', W, H, 0.0105, -T / 2, T / 2, FRAME, bevel=0.0022)
# Black glass front, a screen that fills it, and a pill for the camera.
flat('Glass', W - 0.0032, H - 0.0032, 0.0092, T / 2 + 0.00012, GLASS)
SW, SH = W - 0.0064, H - 0.0064
flat('ScreenFace', SW, SH, 0.0078, T / 2 + 0.0003, SCREEN, uv=True)
flat('Island', 0.019, 0.0055, 0.00275, T / 2 + 0.0006, GLASS, center=(0, H / 2 - 0.0105))
# Back: a raised camera plate with three lenses and a flash, and a dark glass panel.
slab('BackPanel', W - 0.0044, H - 0.0044, 0.0098, -T / 2 - 0.0003, -T / 2, BACK)
slab('CameraPlate', 0.034, 0.034, 0.008, -T / 2 - 0.0016, -T / 2 - 0.0003, FRAME, bevel=0.0006, center=(-W / 2 + 0.0225, H / 2 - 0.0225))
for dx, dy in ((-0.0075, 0.0075), (-0.0075, -0.0075), (0.0075, 0.0)):
    cx, cy = -W / 2 + 0.0225 + dx, H / 2 - 0.0225 + dy
    c.cylinder('LensRing', 0.0069, 0.0016, (cx, cy, -T / 2 - 0.0024), 'z', FRAME, vertices=24)
    c.cylinder('Lens', 0.0054, 0.0018, (cx, cy, -T / 2 - 0.0026), 'z', LENS, vertices=24)
c.cylinder('Flash', 0.0022, 0.0012, (-W / 2 + 0.0225 + 0.0105, H / 2 - 0.0225 + 0.0105, -T / 2 - 0.0022), 'z', BRASS, vertices=12)
# Side keys: a long power key on the right edge, two volume keys on the left.
c.cube('PowerKey', (0.0012, 0.016, 0.0046), (W / 2 + 0.0004, 0.014, 0), FRAME, bevel=0.0005, segments=1)
for y in (0.03, 0.006):
    c.cube('VolumeKey', (0.0012, 0.0115, 0.0046), (-W / 2 - 0.0004, y, 0), FRAME, bevel=0.0005, segments=1)
# USB-C port on the bottom edge.
c.cube('UsbPort', (0.0085, 0.0008, 0.0026), (0, -H / 2 - 0.0001, 0), GLASS)

c.export(out_dir / 'phone.glb', offset_x=0)

# ================================================================== PHONE DOCK ===========
# A walnut dock: a flat base with a brass-capped lip, and a plank behind that the phone leans on.
tilt = math.radians(TILT_DEG)
up = (0.0, math.cos(tilt), -math.sin(tilt))  # the phone's long axis once leant back
normal = (0.0, math.sin(tilt), math.cos(tilt))  # the way its screen faces
BASE_TOP = 0.012
bottom = (0.0, BASE_TOP + 0.0016, -0.004)  # middle of the phone's bottom edge
centre = tuple(bottom[i] + up[i] * H / 2 for i in range(3))
print(f'PHONE_CENTER = ({centre[0]:.4f}, {centre[1]:.4f}, {centre[2]:.4f}), tilt {TILT_DEG} deg')
c.cube('Base', (0.115, BASE_TOP, 0.105), (0, BASE_TOP / 2, -0.04), WALNUT, bevel=0.003)
c.cube('Lip', (0.095, 0.012, 0.009), (0, BASE_TOP + 0.006, 0.0055), WALNUT, bevel=0.002)
c.cube('LipCap', (0.095, 0.0025, 0.0095), (0, BASE_TOP + 0.0125, 0.0055), BRASS, bevel=0.0008, segments=1)
# The back plank lies parallel to the phone, just behind it.
plank_len = 0.12
plank_centre = tuple(bottom[i] + up[i] * (plank_len / 2 - 0.004) - normal[i] * (T / 2 + 0.0045) for i in range(3))
c.cube('BackPlank', (0.075, plank_len, 0.007), plank_centre, WALNUT, bevel=0.002, rotation=(-tilt, 0, 0))
c.cube('PlankCap', (0.075, 0.003, 0.0075), tuple(plank_centre[i] + up[i] * (plank_len / 2) for i in range(3)), BRASS, bevel=0.0008, segments=1, rotation=(-tilt, 0, 0))
# Two little rubber feet under the base.
for x in (-0.045, 0.045):
    for z in (-0.075, -0.005):
        c.cylinder('Foot', 0.006, 0.002, (x, 0.001, z), 'y', BRASS, vertices=10)

c.export(out_dir / 'phone-stand.glb', offset_x=0.3)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
