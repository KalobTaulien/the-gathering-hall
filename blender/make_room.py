"""Builds the furnishings of each meeting room: the round woven rug, the low central table with its
centrepiece, the potted tree in the corner and the wall-mounted TV of the Zoom rooms.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_room.py -- public/models blender/room.blend

Writes room-rug.glb, room-table.glb, room-tree.glb and room-tv.glb into the given folder.

Conventions
- room-rug.glb: origin on the floor at the middle of the circle of chairs. The rug is 4.05 m in
  radius.
- room-table.glb: same origin. The table stays inside the 0.95 m walking-collision circle in
  shared/layout.js.
- room-tree.glb: origin on the floor at the pot's centre.
- room-tv.glb: origin on the wall face at floor level; the TV faces +z. Its "ScreenFace" quad
  (5.6 x 3.15 m, centred 2.75 m up) is painted by the hall. The soundbar sits on the room's ledge.
- Materials named "Accent" are tinted per meeting in the hall: the rug's border and medallion, the
  band round the tree pot, and the flowers and top book on the table all take the room's colour.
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

c.export(out_dir / 'room-rug.glb', offset_x=0)

# ======================================================================= ROOM TABLE =====
# A round walnut-banded oak table on a turned pedestal with four splayed feet, carrying a stoneware
# vase of flowers, a candle on a brass tray and a small stack of books. It has its own random
# stream so the tree below keeps its shape.
trng = random.Random(7)
BRASS = c.hex_material('Brass', '#bbaa72', 0.32, metallic=0.65)
CERAMIC = c.hex_material('Ceramic', '#e9e2d0', 0.4)
LAMP = c.hex_material('Lamp', '#fff3cd', 0.35, emission='#ffdd8e')
COVER = c.hex_material('BookCover', '#2f4660', 0.6)
# Few materials keep the draw calls down (each one is a draw call in every room): the candle and
# page edges share the vase's ceramic, the glazed band and leaves share the leaf greens, the
# flower hearts share the brass, and the second book is the room's colour.
GLAZE, CANDLE, PAGES, GOLD, COVER2 = LEAVES[1], CERAMIC, CERAMIC, BRASS, ACCENT
TOP_Y = 0.5

# The top: oak field with a rounded walnut edge band and a fine brass inlay ring.
c.lathe('TableTop', [(0, TOP_Y - 0.045), (0.72, TOP_Y - 0.045), (0.72, TOP_Y), (0, TOP_Y)], WOOD, steps=72, smooth_angle=30)
c.lathe(
    'TableEdge',
    [(0.715, TOP_Y - 0.05), (0.79, TOP_Y - 0.055), (0.815, TOP_Y - 0.035), (0.82, TOP_Y - 0.018), (0.81, TOP_Y - 0.003), (0.79, TOP_Y), (0.715, TOP_Y), (0.715, TOP_Y - 0.05)],
    DARK_WOOD,
    steps=72,
    smooth_angle=50,
)
c.lathe('InlayRing', [(0.6, TOP_Y), (0.615, TOP_Y), (0.615, TOP_Y + 0.002), (0.6, TOP_Y + 0.002), (0.6, TOP_Y)], BRASS, steps=72)
c.lathe('InlayRosette', [(0.13, TOP_Y), (0.145, TOP_Y), (0.145, TOP_Y + 0.002), (0.13, TOP_Y + 0.002), (0.13, TOP_Y)], BRASS, steps=48)
# An apron ring under the top.
c.lathe('Apron', [(0.6, TOP_Y - 0.13), (0.66, TOP_Y - 0.13), (0.66, TOP_Y - 0.045), (0.6, TOP_Y - 0.045), (0.6, TOP_Y - 0.13)], DARK_WOOD, steps=64)
# A turned pedestal: collar, swelling column with beads, and a plinth.
c.lathe(
    'Pedestal',
    [
        (0, 0.06), (0.16, 0.06), (0.17, 0.085), (0.12, 0.11), (0.1, 0.14), (0.125, 0.17), (0.1, 0.2),
        (0.085, 0.26), (0.095, 0.3), (0.085, 0.34), (0.075, 0.38), (0.1, 0.395), (0.075, 0.41),
        (0.09, 0.43), (0.21, 0.445), (0.22, TOP_Y - 0.045), (0, TOP_Y - 0.045),
    ],
    DARK_WOOD,
    steps=40,
    smooth_angle=55,
)
c.cylinder('BeadRing', 0.1, 0.012, (0, 0.395, 0), 'y', BRASS, vertices=32)
# Four splayed feet with brass caps.
for i in range(4):
    a = i * math.tau / 4 + math.pi / 4
    dx, dz = math.cos(a), math.sin(a)
    c.frustum((dx * 0.1, 0.09, dz * 0.1), (dx * 0.42, 0.04, dz * 0.42), 0.05, 0.03, DARK_WOOD, sides=12)
    c.frustum((dx * 0.42, 0.04, dz * 0.42), (dx * 0.5, 0.025, dz * 0.5), 0.03, 0.026, DARK_WOOD, sides=12)
    c.cylinder('FootCap', 0.03, 0.025, (dx * 0.5, 0.0125, dz * 0.5), 'y', BRASS, vertices=16)

# Stoneware vase: a turned body with a glazed band and a narrow neck.
vase = [(0, TOP_Y), (0.075, TOP_Y), (0.11, TOP_Y + 0.06), (0.125, TOP_Y + 0.13), (0.105, TOP_Y + 0.21), (0.055, TOP_Y + 0.27), (0.045, TOP_Y + 0.3), (0.06, TOP_Y + 0.325), (0.048, TOP_Y + 0.33), (0.036, TOP_Y + 0.3), (0, TOP_Y + 0.29)]
c.lathe('Vase', vase, CERAMIC, steps=40, smooth_angle=70)
c.lathe('VaseBand', [(0.121, TOP_Y + 0.11), (0.129, TOP_Y + 0.12), (0.128, TOP_Y + 0.15), (0.12, TOP_Y + 0.16), (0.121, TOP_Y + 0.11)], GLAZE, steps=40, smooth_angle=70)
NECK = (0, TOP_Y + 0.31, 0)


def blossom(center, facing, size):
    """A flower of six petals around a gold heart, cupped toward `facing` (a horizontal angle)."""
    cx, cy, cz = center
    for k in range(6):
        a = k * math.tau / 6 + facing
        reach = size * 0.9
        petal = c.sphere('Petal', size, (cx + math.cos(a) * reach, cy + 0.01, cz + math.sin(a) * reach), ACCENT, scale=(1.0, 0.18, 0.55), segments=10, rings=6)
        petal.rotation_euler = (0, -0.45, -a)
    c.sphere('FlowerHeart', size * 0.45, (cx, cy + 0.02, cz), GOLD, segments=10, rings=6)


# Stems fanning out of the neck, each with a flower; leaves on the lower stems.
for i in range(9):
    a = i * math.tau / 9 + trng.uniform(-0.2, 0.2)
    lean = trng.uniform(0.11, 0.24)
    tip = (math.cos(a) * lean, TOP_Y + trng.uniform(0.6, 0.78), math.sin(a) * lean)
    c.frustum(NECK, tip, 0.006, 0.004, LEAVES[0], sides=5)
    blossom(tip, a, trng.uniform(0.032, 0.045))
    mid = tuple(NECK[j] + (tip[j] - NECK[j]) * 0.45 for j in range(3))
    leaf = c.sphere('Leaf', 0.05, (mid[0] + math.cos(a + 0.6) * 0.03, mid[1], mid[2] + math.sin(a + 0.6) * 0.03), LEAVES[i % 2], scale=(1.6, 0.12, 0.6), segments=10, rings=6)
    leaf.rotation_euler = (0, -0.6, -(a + 0.6))

# A candle on a small brass tray.
TX, TZ = 0.36, 0.22
c.cylinder('Tray', 0.12, 0.012, (TX, TOP_Y + 0.006, TZ), 'y', BRASS, bevel=0.004, vertices=40)
c.lathe('TrayLip', [(0.115, TOP_Y), (0.125, TOP_Y), (0.125, TOP_Y + 0.025), (0.115, TOP_Y + 0.025), (0.115, TOP_Y)], BRASS, steps=40).location = c.T(TX, 0, TZ)
c.cylinder('Candle', 0.045, 0.13, (TX, TOP_Y + 0.077, TZ), 'y', CANDLE, vertices=24)
c.cylinder('Wick', 0.003, 0.02, (TX, TOP_Y + 0.152, TZ), 'y', DARK_WOOD, vertices=6)
c.sphere('Flame', 0.014, (TX, TOP_Y + 0.172, TZ), LAMP, scale=(1, 2.1, 1), segments=10, rings=8)

# Two books, the upper one turned a little, with a ribbon marker in the room's colour.
BX, BZ = -0.36, 0.2
for k, (cover, h, turn) in enumerate(((COVER, 0.035, 0.25), (COVER2, 0.03, -0.12))):
    y = TOP_Y + 0.0375 * k
    c.cube('Book', (0.24, h, 0.17), (BX, y + h / 2, BZ), cover, bevel=0.004, rotation=(0, 0, turn))
    c.cube('BookPages', (0.225, h * 0.78, 0.172), (BX + 0.01, y + h / 2, BZ), PAGES, rotation=(0, 0, turn))
c.cube('Ribbon', (0.012, 0.004, 0.09), (BX + 0.04, TOP_Y + 0.07, BZ + 0.11), BRASS, rotation=(0.5, 0, -0.12))
# Coasters.
for dx, dz in ((0.12, -0.42), (-0.3, -0.32)):
    c.cylinder('Coaster', 0.06, 0.008, (dx, TOP_Y + 0.004, dz), 'y', DARK_WOOD, bevel=0.002, vertices=24)

c.export(out_dir / 'room-table.glb', offset_x=5)

# ======================================================================== ROOM TREE =====
crown = c.potted_tree(rng, 0, 0, POT, SOIL, BARK, LEAVES, height_scale=1.0, band_mat=ACCENT)
c.add_part(crown)
c.export(out_dir / 'room-tree.glb', offset_x=11)

# ========================================================================== ROOM TV =====
# A large, slim wall-mounted TV for the Zoom rooms, with a soundbar on the ledge below it.
BODY = c.hex_material('TVBody', '#1e2120', 0.35, metallic=0.3)
BEZEL = c.hex_material('Bezel', '#0b0c0c', 0.18)
ALU = c.hex_material('Aluminium', '#a3a5a1', 0.3, metallic=0.75)
MOUNT = c.hex_material('Mount', '#3a3d3b', 0.5, metallic=0.5)
SPEAKER = c.hex_material('SpeakerCloth', '#2b2d2c', 0.95)
LED = c.hex_material('Led', '#9fd8a4', 0.4, emission='#9fd8a4')
SCREEN = c.hex_material('ScreenFace', '#253e38', 0.2)
SW, SH, CY = 5.6, 3.15, 2.75
# The bracket on the wall and two arms reaching the back of the set.
c.cube('MountPlate', (1.4, 0.7, 0.02), (0, CY, 0.01), MOUNT, bevel=0.004)
for x in (-0.45, 0.45):
    c.cube('MountArm', (0.07, 0.9, 0.06), (x, CY, 0.05), MOUNT, bevel=0.006)
# The body, slightly smaller than the front, so the edges read as a thin bevelled slab.
c.cube('Body', (SW + 0.08, SH + 0.08, 0.05), (0, CY, 0.105), BODY, bevel=0.02, segments=3)
c.cube('Bezel', (SW + 0.12, SH + 0.12, 0.022), (0, CY, 0.139), BEZEL, bevel=0.008, segments=2)
# A brushed aluminium chin with the power light.
c.cube('Chin', (SW + 0.12, 0.05, 0.03), (0, CY - SH / 2 - 0.085, 0.137), ALU, bevel=0.008)
c.sphere('PowerLight', 0.007, (SW / 2 - 0.15, CY - SH / 2 - 0.085, 0.153), LED, segments=8, rings=6)
c.quad('ScreenFace', (-SW / 2, CY - SH / 2, 0.1505), (SW / 2, CY - SH / 2, 0.1505), (SW / 2, CY + SH / 2, 0.1505), (-SW / 2, CY + SH / 2, 0.1505), SCREEN)
# Soundbar resting on the ledge (its top is 0.575 m up), with a cloth grille and metal caps.
SB_Y = 0.575 + 0.065
c.cube('Soundbar', (3.0, 0.13, 0.1), (0, SB_Y, 0.065), BODY, bevel=0.03, segments=3)
c.cube('Grille', (2.85, 0.095, 0.01), (0, SB_Y, 0.113), SPEAKER, bevel=0.003)
for x in (-1.5, 1.5):
    c.cylinder('SoundbarCap', 0.06, 0.012, (x, SB_Y, 0.065), 'x', ALU, vertices=24)
c.export(out_dir / 'room-tv.glb', offset_x=16)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
