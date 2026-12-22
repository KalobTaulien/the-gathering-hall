"""Builds the atrium reception: the welcome desk with its accessories, and the two potted trees
that flank it.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_reception.py -- public/models/reception.glb blender/reception.blend

Conventions
- Origin on the floor at the centre of the desk. The hall places it at (0, 0, -18).
- The desk front faces +z (toward the atrium). Its footprint stays inside the walking-collision
  box in shared/layout.js (x within +/-2.5 m, z within +/-0.9 m of the desk centre).
- The potted trees stand at x = +/-4.1, z = -0.3 relative to the desk, as the old plants did.
- The brass plaque on the desk front is a quad with the material "WelcomeFace", which the hall
  replaces with a canvas texture ("WELCOME / You belong here").
- The material named "Lamp" gets its glow in Three.js, like the wall sconces.
"""

import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
import bmesh  # noqa: E402
import common as c  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
glb_path = argv[0] if argv else 'reception.glb'
blend_path = argv[1] if len(argv) > 1 else None

c.reset()
rng = random.Random(11)

WOOD = c.hex_material('Wood', '#b28d61', 0.6)
DARK_WOOD = c.hex_material('DarkWood', '#756048', 0.68)
STONE = c.hex_material('Stone', '#d3cbb8', 0.45)
BRASS = c.hex_material('Brass', '#bbaa72', 0.36, metallic=0.4)
LEATHER = c.hex_material('Leather', '#415c4b', 0.6)
PAPER = c.hex_material('Paper', '#f5efdd', 0.9)
SHADE = c.hex_material('Lamp', '#fff3cd', 0.35, emission='#ffdd8e')
PLAQUE = c.hex_material('WelcomeFace', '#b28d61', 0.8)
POT = c.hex_material('Pot', '#d3cbb8', 0.85)
SOIL = c.hex_material('Soil', '#655d43', 0.98)
BARK = c.hex_material('Bark', '#6b5a45', 0.95)
LEAVES = [
    c.hex_material('LeafDeep', '#435f3e', 0.85),
    c.hex_material('LeafMid', '#516b41', 0.85),
    c.hex_material('LeafLight', '#6f8450', 0.85),
    c.hex_material('LeafOlive', '#83905e', 0.85),
]

# ===================================================================== DESK ============
# 4.8 m wide, 1.5 m deep body; 5.0 x 1.7 m stone top whose upper face sits at y = 1.18.
c.cube('Plinth', (4.62, 0.1, 1.34), (0, 0.05, 0), DARK_WOOD, bevel=0.008)
c.cube('Body', (4.8, 0.98, 1.5), (0, 0.59, 0), WOOD, bevel=0.012)
c.cube('Top', (5.0, 0.1, 1.7), (0, 1.13, 0), STONE, bevel=0.018, segments=3)
c.cube('TopLip', (4.9, 0.025, 1.6), (0, 1.073, 0), DARK_WOOD, bevel=0.004, segments=1)

# Slatted front: vertical timber fins either side of a smooth central panel for the plaque.
front = 0.75
fin_xs = [x * 0.15 for x in range(-15, 16) if abs(x * 0.15) > 1.2]
for x in fin_xs:
    c.cube('Fin', (0.035, 0.86, 0.035), (x, 0.55, front + 0.0125), DARK_WOOD, bevel=0.006, segments=1)
# Fins down the ends too, so the desk reads as slatted from the side.
for side in (-1, 1):
    for z in [dz * 0.15 for dz in range(-4, 5)]:
        c.cube('EndFin', (0.035, 0.86, 0.035), (side * (2.4 + 0.0125), 0.55, z), DARK_WOOD, bevel=0.006, segments=1)
# Brass-framed plaque, with a rail above and below it.
pw, ph, py = 2.0, 0.65, 0.62
c.cube('PlaqueFrameT', (pw + 0.12, 0.03, 0.035), (0, py + ph / 2 + 0.015, front + 0.0175), BRASS, bevel=0.005, segments=1)
c.cube('PlaqueFrameB', (pw + 0.12, 0.03, 0.035), (0, py - ph / 2 - 0.015, front + 0.0175), BRASS, bevel=0.005, segments=1)
for side in (-1, 1):
    c.cube('PlaqueFrameS', (0.03, ph + 0.06, 0.035), (side * (pw / 2 + 0.045), py, front + 0.0175), BRASS, bevel=0.005, segments=1)
c.cube('PlaqueBacking', (pw, ph, 0.012), (0, py, front + 0.006), DARK_WOOD)
z_face = front + 0.016
c.quad('Plaque', (-pw / 2, py - ph / 2, z_face), (pw / 2, py - ph / 2, z_face), (pw / 2, py + ph / 2, z_face), (-pw / 2, py + ph / 2, z_face), PLAQUE)

top = 1.18  # the stone top's upper face

# Brass desk bell.
c.cylinder('BellBase', 0.065, 0.015, (0.9, top + 0.0075, 0.15), 'y', BRASS, bevel=0.003)
c.sphere('BellDome', 0.055, (0.9, top + 0.015, 0.15), BRASS, scale=(1, 0.75, 1))
c.sphere('BellKnob', 0.012, (0.9, top + 0.067, 0.15), BRASS)

# Guest book: a leather cover with two page blocks, and a pen.
c.cube('BookCover', (0.5, 0.02, 0.34), (-0.7, top + 0.01, 0.12), LEATHER, bevel=0.006, segments=2)
for side in (-1, 1):
    c.cube('Pages', (0.22, 0.03, 0.3), (-0.7 + side * 0.115, top + 0.035, 0.12), PAPER, bevel=0.003, segments=1, rotation=(0, -side * math.radians(4), 0))
c.cylinder('Pen', 0.007, 0.15, (-0.25, top + 0.007, 0.2), 'x', BRASS, vertices=10)

# Table lamp: brass base and stem under a warm glowing shade.
c.cylinder('LampBase', 0.085, 0.025, (-1.9, top + 0.0125, -0.3), 'y', BRASS, bevel=0.004)
c.cylinder('LampStem', 0.014, 0.3, (-1.9, top + 0.175, -0.3), 'y', BRASS, vertices=12)
c.cylinder('LampShade', 0.15, 0.2, (-1.9, top + 0.4, -0.3), 'y', SHADE, vertices=28, radius2=0.1)

# A little succulent in a stone cup.
c.cylinder('CupPot', 0.075, 0.1, (1.9, top + 0.05, -0.3), 'y', POT, vertices=20, radius2=0.06)
for i in range(7):
    a = i * math.tau / 7
    c.sphere('Leaf', 0.05, (1.9 + math.cos(a) * 0.05, top + 0.13, -0.3 + math.sin(a) * 0.05), LEAVES[1 + i % 2], scale=(0.8, 1.5, 0.8))


# ===================================================================== TREES ===========
def potted_tree(cx, cz, height_scale=1.0):
    def P(x, y, z):
        return (cx + x, y, cz + z)

    # Tapered stone pot with a rolled rim, soil and a few pebbles.
    pot = c.lathe(
        'PotShell',
        [(0, 0), (0.48, 0), (0.58, 0.04), (0.73, 0.6), (0.78, 0.6), (0.78, 0.7), (0.66, 0.7), (0.66, 0.62), (0, 0.62)],
        POT,
        bevel=0.008,
    )
    pot.location = c.T(cx, 0, cz)
    soil = c.lathe('Soil', [(0, 0.68), (0.2, 0.67), (0.66, 0.62), (0, 0.62)], SOIL, steps=32, smooth_angle=60)
    soil.location = c.T(cx, 0, cz)
    for _ in range(6):
        a = rng.uniform(0, math.tau)
        r = rng.uniform(0.25, 0.55)
        c.sphere('Pebble', rng.uniform(0.03, 0.05), P(math.cos(a) * r, 0.655, math.sin(a) * r), POT, scale=(1.2, 0.6, 1))

    # Trunk: a gentle S-curve from the soil to the crown, plus a few branches.
    pts = [P(0, 0.58, 0), P(0.05 * rng.choice((-1, 1)), 1.2, 0.03), P(-0.04, 1.85, 0.05), P(0.02, 2.45 * height_scale, 0)]
    radii = [0.12, 0.1, 0.082, 0.06]
    for i in range(3):
        c.frustum(pts[i], pts[i + 1], radii[i], radii[i + 1], BARK, sides=12)
    c.frustum(P(0, 0.56, 0), P(0, 0.9, 0), 0.19, 0.12, BARK, sides=12)
    base_a = rng.uniform(0, math.tau)
    for k in range(4):
        a = base_a + k * math.tau / 4
        c.frustum(P(0, 1.95 + 0.1 * (k % 2), 0), P(math.cos(a) * 0.75, 2.7 * height_scale, math.sin(a) * 0.75), 0.05, 0.025, BARK, sides=8)

    # Crown: lumpy faceted clusters, deeper greens underneath and lighter toward the top.
    bm = bmesh.new()

    def blob(center, size):
        result = bmesh.ops.create_icosphere(
            bm, subdivisions=2, radius=size, matrix=Matrix.Translation(c.T(*center)) @ Matrix.Diagonal((1, 1, 0.82, 1))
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
    crown = c.bmesh_object('Crown', bm, LEAVES)
    return crown


crowns = [potted_tree(-4.1, -0.3), potted_tree(4.1, -0.3, 0.94)]
for crown in crowns:
    c.add_part(crown)

c.export(glb_path)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
