"""Builds the furnishings at the heart of each meeting room: the round woven rug with the low
central table, and the potted tree in the corner.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_room.py -- public/models blender/room.blend

Writes room-rug.glb and room-tree.glb into the given folder.

Conventions
- room-rug.glb: origin on the floor at the middle of the circle of chairs. The rug is 4.05 m in
  radius and the table stays inside the 0.95 m walking-collision circle in shared/layout.js.
- room-tree.glb: origin on the floor at the pot's centre.
- Materials named "Accent" are tinted per meeting in the hall: the rug's border and medallion, the
  band round the tree pot, and the sprig on the table all take the room's colour.
"""

import math
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
import common as c  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
out_dir = Path(argv[0] if argv else '.')
blend_path = argv[1] if len(argv) > 1 else None

c.reset()
rng = random.Random(23)

ACCENT = c.hex_material('Accent', '#a2a88a', 0.85)
FIELD = c.hex_material('RugField', '#ddd6bf', 0.97)
SAGE = c.hex_material('RugSage', '#a2a88a', 0.97)
STRIPE = c.hex_material('RugStripe', '#c3b49b', 0.97)
FRINGE = c.hex_material('RugFringe', '#efe8d0', 0.97)
WOOD = c.hex_material('Wood', '#b28d61', 0.6)
DARK_WOOD = c.hex_material('DarkWood', '#756048', 0.68)
STONE = c.hex_material('Stone', '#d3cbb8', 0.7)
POT = c.hex_material('Pot', '#d3cbb8', 0.85)
SOIL = c.hex_material('Soil', '#655d43', 0.98)
BARK = c.hex_material('Bark', '#6b5a45', 0.95)
LEAVES = [
    c.hex_material('LeafDeep', '#435f3e', 0.85),
    c.hex_material('LeafMid', '#516b41', 0.85),
    c.hex_material('LeafLight', '#6f8450', 0.85),
    c.hex_material('LeafOlive', '#83905e', 0.85),
]

# ===================================================================== RUG + TABLE =====
BASE, TOP = 0.03, 0.05  # the rug sits just above the floor's top face (y = 0.025)


def band(name, r0, r1, material, height=TOP):
    """A flat ring of rug between two radii."""
    c.lathe(name, [(r0, BASE), (r1, BASE), (r1, height), (r0, height), (r0, BASE)], material, steps=72, smooth_angle=60)


c.lathe('Medallion', [(0, BASE), (1.25, BASE), (1.25, TOP + 0.002), (0, TOP + 0.002)], ACCENT, steps=64, smooth_angle=60)
band('MedallionRing', 1.25, 1.4, STRIPE)
band('FieldInner', 1.4, 3.0, FIELD)
band('SageRing', 3.0, 3.22, SAGE)
band('StripeInner', 3.22, 3.3, STRIPE)
band('AccentBand', 3.3, 3.8, ACCENT, TOP + 0.002)
band('StripeOuter', 3.8, 3.88, STRIPE)
band('OuterBorder', 3.88, 4.05, FIELD)

# A ring of woven "petals" in the field: flattened leaf shapes lying flat between the bands.
for ring_radius, count, size, shade in [(2.55, 16, 0.2, SAGE), (1.85, 12, 0.15, STRIPE)]:
    for i in range(count):
        a = i * math.tau / count
        petal = c.sphere(
            'Petal',
            size,
            (math.cos(a) * ring_radius, TOP + 0.002, math.sin(a) * ring_radius),
            shade,
            scale=(1.9, 0.08, 0.8),
            segments=10,
            rings=6,
        )
        petal.rotation_euler = (0, 0, -a)  # turn about the vertical axis so the long side is radial

# Fringe: short tassels all round the edge.
for i in range(120):
    a = i * math.tau / 120
    c.cube(
        'Tassel',
        (0.17, 0.012, 0.02),
        (math.cos(a) * 4.12, 0.037, math.sin(a) * 4.12),
        FRINGE,
        rotation=(0, 0, -a),
    )

# Low round table: a wood top on a tapered dark pedestal, with a stone vase and a sprig.
c.cylinder('TableTop', 0.8, 0.07, (0, 0.485, 0), 'y', WOOD, bevel=0.016, vertices=64)
c.cylinder('TableApron', 0.74, 0.04, (0, 0.43, 0), 'y', DARK_WOOD, vertices=48)
c.cylinder('Pedestal', 0.43, 0.4, (0, 0.23, 0), 'y', DARK_WOOD, vertices=32, radius2=0.3)
c.cylinder('PedestalFoot', 0.45, 0.04, (0, 0.045, 0), 'y', DARK_WOOD, bevel=0.01, vertices=32)
c.cylinder('Vase', 0.13, 0.26, (0, 0.65, 0), 'y', STONE, vertices=24, radius2=0.085)
c.cylinder('VaseRim', 0.095, 0.02, (0, 0.79, 0), 'y', STONE, vertices=24)
for i in range(7):
    a = i * math.tau / 7 + 0.3
    c.frustum(
        (0, 0.79, 0),
        (math.cos(a) * 0.14, 1.0 + 0.07 * (i % 3), math.sin(a) * 0.14),
        0.008,
        0.004,
        BARK,
        sides=6,
    )
    c.sphere('SprigLeaf', 0.055, (math.cos(a) * 0.15, 1.0 + 0.07 * (i % 3), math.sin(a) * 0.15), ACCENT, scale=(1, 1.35, 1), segments=12, rings=8)
c.sphere('SprigCenter', 0.08, (0, 1.02, 0), ACCENT, scale=(1, 1.1, 1))
# Two coasters beside the vase.
for dx in (-0.4, 0.38):
    c.cylinder('Coaster', 0.07, 0.01, (dx, 0.525, 0.3), 'y', DARK_WOOD, vertices=24)

c.export(out_dir / 'room-rug.glb', offset_x=0)

# ======================================================================== ROOM TREE =====
crown = c.potted_tree(rng, 0, 0, POT, SOIL, BARK, LEAVES, height_scale=1.0, band_mat=ACCENT)
c.add_part(crown)
c.export(out_dir / 'room-tree.glb', offset_x=11)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
