"""Builds the atrium's pitched glass roof and the coffered ceiling of the meeting rooms.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_roof.py -- public/models blender/roof.blend

Writes atrium-truss.glb, atrium-roof.glb and room-ceiling.glb into the given folder.

Conventions
- atrium-truss.glb is one king-post timber truss at z = 0, which the hall repeats every 3 m from
  z = -20 to 22. atrium-roof.glb is in world coordinates. The trusses stand on the wall plates at x = +-5.9 and carry a ridge beam, purlins and a glazed roof that
  rises to RIDGE_Y. The hall's pendant lights hang from the purlins at x = +-3.8; the script
  prints the height of their underside (PENDANT_Y), which src/world.js uses for the cord length.
  A plaster gable with a round window closes the roof over each end wall.
- room-ceiling.glb is centred on the middle of the circle of chairs (room centre x = 11.4 for a
  right-hand room) at floor level, and is turned by pi for the left-hand rooms. Its beams hang
  below the flat ceiling (underside 5.325 m), and its drum pendant replaces the old fixture.
- Materials named "Glass" become soft transparent glass in the hall and "Lamp" glows.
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

WOOD = c.hex_material('Wood', '#b28d61', 0.6)
DARK_WOOD = c.hex_material('DarkWood', '#756048', 0.68)
IRON = c.hex_material('Iron', '#3b403d', 0.45, metallic=0.6)
GLASS = c.hex_material('Glass', '#d1e6e4', 0.05, alpha=0.18)
PLASTER = c.hex_material('Plaster', '#e7e4d9', 0.85)
SKY = c.hex_material('SkyGlass', '#cfe2e2', 0.1)
BRASS = c.hex_material('Brass', '#bbaa72', 0.32, metallic=0.65)
TRIM = c.hex_material('Trim', '#efeadb', 0.5)
SHADE = c.hex_material('Shade', '#efe6cf', 0.9)
LAMP = c.hex_material('Lamp', '#fff3cd', 0.35, emission='#ffdd8e')


def beam(name, p0, p1, thickness, width, material, bevel=0.012):
    """A square timber between two points in a vertical x-y plane (Three axes, same z).
    `thickness` is measured in that plane, `width` along z."""
    (x0, y0, z), (x1, y1, _) = p0, p1
    dx, dy = x1 - x0, y1 - y0
    length = math.hypot(dx, dy)
    angle = math.atan2(dy, dx)
    # A Three rotation about +z by `angle` is a Blender rotation about +Y by -angle.
    return c.cube(name, (length, thickness, width), ((x0 + x1) / 2, (y0 + y1) / 2, z), material, bevel=bevel, segments=1, rotation=(0, -angle, 0))


# ================================================================ ATRIUM ROOF ==============
EAVE_X, PLATE_TOP, RIDGE_Y = 5.9, 5.7, 7.5
TIE_Y = PLATE_TOP + 0.13  # centre of the tie beam resting on the wall plates
RAFTER_FOOT = (EAVE_X, TIE_Y + 0.1)
RIDGE = (0.0, RIDGE_Y)
Z0, Z1 = -20.0, 22.0


def rafter_y(x):
    """Height of the rafters' centre line above x."""
    t = (EAVE_X - abs(x)) / EAVE_X
    return RAFTER_FOOT[1] + t * (RIDGE[1] - RAFTER_FOOT[1])


slope = math.atan2(RIDGE[1] - RAFTER_FOOT[1], EAVE_X)
RAFTER_T = 0.24
z = 0.0  # one truss, at z = 0; the hall repeats it every 3 m
beam('TieBeam', (-EAVE_X, TIE_Y, z), (EAVE_X, TIE_Y, z), 0.24, 0.2, WOOD)
for side in (-1, 1):
    beam('Rafter', (side * EAVE_X, RAFTER_FOOT[1], z), (0, RIDGE[1], z), RAFTER_T, 0.2, WOOD)
    # Struts from the foot of the king post up to the middle of each rafter.
    mid_x = side * EAVE_X * 0.5
    beam('Strut', (side * 0.08, TIE_Y + 0.2, z), (mid_x, rafter_y(mid_x) - 0.08, z), 0.14, 0.16, DARK_WOOD)
    # A curved knee brace from the wall into the tie beam, made of three short pieces.
    pts = [(side * (EAVE_X - 0.06 - 0.9 * (1 - math.cos(t))), TIE_Y - 0.9 * (1 - math.sin(t)), z) for t in (0, math.pi / 6, math.pi / 3, math.pi / 2)]
    for a, b in zip(pts, pts[1:]):
        beam('KneeBrace', a, b, 0.12, 0.16, DARK_WOOD, bevel=0.01)
    # Iron strap where the rafter meets the tie beam.
    c.cube('FootStrap', (0.42, 0.3, 0.012), (side * (EAVE_X - 0.25), TIE_Y + 0.06, z + 0.106), IRON)
    c.cube('FootStrap', (0.42, 0.3, 0.012), (side * (EAVE_X - 0.25), TIE_Y + 0.06, z - 0.106), IRON)
c.cube('KingPost', (0.18, RIDGE_Y - TIE_Y - 0.1, 0.18), (0, (RIDGE_Y + TIE_Y) / 2 - 0.05, z), DARK_WOOD, bevel=0.012, segments=1)
# A turned pendant drop at the foot of the king post, and iron plates at the joints.
c.cylinder('KingPostDrop', 0.07, 0.16, (0, TIE_Y - 0.2, z), 'y', DARK_WOOD, vertices=16, radius2=0.03)
for dz in (-0.1, 0.1):
    c.cube('ApexPlate', (0.5, 0.32, 0.012), (0, RIDGE_Y - 0.18, z + dz * 1.06), IRON)
    c.cube('PostPlate', (0.36, 0.3, 0.012), (0, TIE_Y + 0.08, z + dz * 1.06), IRON)

c.export(out_dir / 'atrium-truss.glb', offset_x=0)

# Ridge beam and purlins run the length of the hall, just under the glazing.
LENGTH = Z1 - Z0 + 0.4
c.cube('RidgeBeam', (0.22, 0.32, LENGTH), (0, RIDGE_Y + 0.02, (Z0 + Z1) / 2), WOOD, bevel=0.012)
PURLIN_XS = (1.9, 3.8)
for side in (-1, 1):
    for px in PURLIN_XS:
        x = side * px
        c.cube('Purlin', (0.16, 0.2, LENGTH), (x, rafter_y(x) + 0.02, (Z0 + Z1) / 2), WOOD, bevel=0.01, rotation=(0, side * slope, 0))
PENDANT_Y = rafter_y(3.8) + 0.02 - 0.1
print(f'Pendant lights hang from y = {PENDANT_Y:.3f}')

# Glazing: one sloping pane per side resting on the rafters, with iron glazing bars on top.
GLASS_OFFSET = RAFTER_T / 2 + 0.03
for side in (-1, 1):
    nx, ny = side * math.sin(slope), math.cos(slope)  # outward normal of this roof slope
    foot = (side * (EAVE_X + 0.15) + nx * GLASS_OFFSET, RAFTER_FOOT[1] - 0.15 * math.tan(slope) + ny * GLASS_OFFSET)
    top = (nx * GLASS_OFFSET, RIDGE[1] + ny * GLASS_OFFSET)
    mid_z = (Z0 + Z1) / 2
    beam('Glass', (foot[0], foot[1], mid_z), (top[0], top[1], mid_z), 0.02, LENGTH, GLASS, bevel=0)
    for k in range(29):  # bars every 1.5 m
        z = Z0 + 1.5 * k
        beam('GlazingBar', (foot[0] + nx * 0.03, foot[1] + ny * 0.03, z), (top[0] + nx * 0.03, top[1] + ny * 0.03, z), 0.04, 0.05, IRON, bevel=0)
    # Flashing along the eave.
    c.cube('Eave', (0.3, 0.06, LENGTH), (foot[0], foot[1] - 0.02, mid_z), IRON, bevel=0.01, rotation=(0, side * slope, 0))
c.cube('RidgeCap', (0.36, 0.08, LENGTH), (0, RIDGE_Y + GLASS_OFFSET + 0.06, (Z0 + Z1) / 2), IRON, bevel=0.02)

# A gable over each end wall: a plaster triangle from the wall top (6 m) to the roof, with a round
# window framed in brass. `end` is +1 for the entrance end (z = 22) and -1 for the reception end.
WALL_TOP, GABLE_T = 6.0, 0.3
OCULUS_Y = (WALL_TOP + RIDGE_Y) / 2 + 0.05
for end, gable_z in ((-1, -20.2), (1, 22.15)):
    bm = bmesh.new()
    outline = [(-6.05, WALL_TOP), (6.05, WALL_TOP), (6.05, rafter_y(6.05) + GLASS_OFFSET), (0, RIDGE_Y + GLASS_OFFSET + 0.05), (-6.05, rafter_y(6.05) + GLASS_OFFSET)]
    front = [bm.verts.new(c.T(x, y, gable_z + GABLE_T / 2)) for x, y in outline]
    back = [bm.verts.new(c.T(x, y, gable_z - GABLE_T / 2)) for x, y in outline]
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    for i in range(len(outline)):
        j = (i + 1) % len(outline)
        bm.faces.new([front[i], back[i], back[j], front[j]])
    c.add_part(c.bmesh_object('Gable', bm, [PLASTER]))
    # The window sits on the hall-facing side of the gable: +z face for the reception end, -z face
    # for the entrance end.
    face_z = gable_z - end * (GABLE_T / 2)
    inward = -end
    c.cylinder('OculusGlass', 0.48, 0.02, (0, OCULUS_Y, face_z + inward * 0.01), 'z', SKY, vertices=48)
    ring = c.lathe('OculusFrame', [(0.46, -0.04), (0.6, -0.04), (0.6, 0.04), (0.46, 0.04), (0.46, -0.04)], BRASS, steps=64, smooth_angle=60, bevel=0.01)
    ring.rotation_euler = (math.radians(90), 0, 0)
    ring.location = c.T(0, OCULUS_Y, face_z + inward * 0.03)
    for k in range(4):  # glazing bars across the window
        a = k * math.pi / 4
        c.cube('OculusBar', (0.94, 0.03, 0.03), (0, OCULUS_Y, face_z + inward * 0.03), BRASS, rotation=(0, -a, 0))

c.export(out_dir / 'atrium-roof.glb', offset_x=0)

# ================================================================ ROOM CEILING =============
# Coordinates relative to the chair-circle centre of a right-hand room: its walls are at
# x = -5.21 (entrance) and 5.45 (far wall), and z = +-4.95.
CEIL = 5.325
WX0, WX1, WZ = -5.21, 5.45, 4.95
DEPTH = 0.22
RING_R = 2.05
mid = (WX0 + WX1) / 2


def clipped(a, b, fixed, along_x):
    """Beam spans along one axis that skip the central ring."""
    spans = []
    if abs(fixed) >= RING_R:
        return [(a, b)]
    gap = math.sqrt(RING_R**2 - fixed**2)
    if a < -gap:
        spans.append((a, -gap))
    if b > gap:
        spans.append((gap, b))
    return spans


xs = [WX0 + (WX1 - WX0) * k / 4 for k in range(1, 4)]
zs = [-WZ + 2 * WZ * k / 4 for k in range(1, 4)]
for x in xs:
    for a, b in clipped(-WZ, WZ, x, False):
        c.cube('BeamZ', (0.24, DEPTH, b - a), (x, CEIL - DEPTH / 2, (a + b) / 2), TRIM, bevel=0.015)
for z in zs:
    for a, b in clipped(WX0, WX1, z, True):
        c.cube('BeamX', (b - a, DEPTH, 0.24), ((a + b) / 2, CEIL - DEPTH / 2, z), TRIM, bevel=0.015)
# Perimeter beams just inside the walls, above the cornice.
for z in (-WZ + 0.2, WZ - 0.2):
    c.cube('Perimeter', (WX1 - WX0, 0.12, 0.4), (mid, CEIL - 0.06, z), TRIM, bevel=0.01)
for x in (WX0 + 0.2, WX1 - 0.2):
    c.cube('Perimeter', (0.4, 0.12, 2 * WZ), (x, CEIL - 0.06, 0), TRIM, bevel=0.01)
# A moulded frame inside every coffer outside the ring.
edges_x = [WX0 + 0.4] + xs + [WX1 - 0.4]
edges_z = [-WZ + 0.4] + zs + [WZ - 0.4]
for i in range(4):
    for j in range(4):
        x0, x1 = edges_x[i] + 0.12 + 0.12, edges_x[i + 1] - 0.24
        z0, z1 = edges_z[j] + 0.24, edges_z[j + 1] - 0.24
        if math.hypot((x0 + x1) / 2, (z0 + z1) / 2) < RING_R + 0.3:
            continue
        for (cx, cz, sx, sz) in (
            ((x0 + x1) / 2, z0, x1 - x0, 0.04),
            ((x0 + x1) / 2, z1, x1 - x0, 0.04),
            (x0, (z0 + z1) / 2, 0.04, z1 - z0),
            (x1, (z0 + z1) / 2, 0.04, z1 - z0),
        ):
            c.cube('CofferMoulding', (sx, 0.035, sz), (cx, CEIL - 0.0175, cz), TRIM, bevel=0.008)
# The central ring beam, a stepped inner moulding and a ceiling rose over the table.
c.lathe('RingBeam', [(RING_R - 0.12, CEIL), (RING_R + 0.12, CEIL), (RING_R + 0.12, CEIL - DEPTH), (RING_R - 0.12, CEIL - DEPTH), (RING_R - 0.12, CEIL)], TRIM, steps=96, smooth_angle=40, bevel=0.012)
c.lathe('RingStep', [(RING_R - 0.3, CEIL), (RING_R - 0.12, CEIL), (RING_R - 0.12, CEIL - 0.08), (RING_R - 0.3, CEIL - 0.04), (RING_R - 0.3, CEIL)], TRIM, steps=96, smooth_angle=40)
rose = [(0, CEIL), (0.62, CEIL), (0.6, CEIL - 0.03), (0.52, CEIL - 0.045), (0.45, CEIL - 0.04), (0.4, CEIL - 0.07), (0.3, CEIL - 0.08), (0.2, CEIL - 0.06), (0.12, CEIL - 0.1), (0, CEIL - 0.11)]
c.lathe('CeilingRose', rose, TRIM, steps=64, smooth_angle=50)
# Drum pendant: brass rod and canopy, a linen drum shade and a glowing diffuser underneath.
c.cylinder('Canopy', 0.09, 0.04, (0, CEIL - 0.13, 0), 'y', BRASS, vertices=24)
c.cylinder('Rod', 0.012, 0.5, (0, CEIL - 0.39, 0), 'y', BRASS, vertices=10)
SHADE_Y = CEIL - 0.85
c.lathe('DrumShade', [(0.74, SHADE_Y - 0.2), (0.75, SHADE_Y - 0.2), (0.75, SHADE_Y + 0.2), (0.74, SHADE_Y + 0.2), (0.74, SHADE_Y - 0.2)], SHADE, steps=64, smooth_angle=60)
for y in (SHADE_Y - 0.2, SHADE_Y + 0.2):
    c.lathe('ShadeBand', [(0.745, y - 0.012), (0.765, y - 0.012), (0.765, y + 0.012), (0.745, y + 0.012), (0.745, y - 0.012)], BRASS, steps=64)
c.cylinder('Diffuser', 0.73, 0.012, (0, SHADE_Y - 0.15, 0), 'y', LAMP, vertices=64)
for k in range(3):  # spokes from the rod to the top band
    a = k * math.tau / 3
    c.frustum((0, SHADE_Y + 0.12, 0), (math.cos(a) * 0.74, SHADE_Y + 0.19, math.sin(a) * 0.74), 0.008, 0.008, BRASS, sides=6)
c.cylinder('Hub', 0.03, 0.08, (0, SHADE_Y + 0.14, 0), 'y', BRASS, vertices=12)

c.export(out_dir / 'room-ceiling.glb', offset_x=16)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
