"""Builds the hall's floors and the trim that dresses its walls.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_architecture.py -- public/models blender/architecture.blend

Writes atrium-floor.glb, room-floor.glb, wall-hall.glb, wall-room.glb and wall-cornice.glb.

Conventions
- atrium-floor.glb is in world coordinates: the stone-tile floor of the whole atrium (x -6..6,
  z -20..22) with its brass inlay and the rings around the two trees and the entrance. Its top
  face is at y = 0.
- room-floor.glb is centred on the middle of a room (origin on the floor) and is symmetric, so the
  hall uses it as is on both sides. Its top face is at y = 0.025.
- wall-*.glb are one 1 m "bay" of wall trim: they run along x, are centred on x = 0, and sit on the
  wall face at z = 0, standing out toward +z. The hall instances and stretches them to fit each
  stretch of wall. wall-hall has the atrium's panelled dado, wall-room has a lower dado in the
  "Accent" paint that each meeting recolours, and wall-cornice is only the crown moulding.
- The floors carry UVs that point each tile or plank at a random window of one shared grain image,
  which the hall paints on a canvas (the materials named Tile* and Plank* take it as their map).
"""

import math
import random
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
rng = random.Random(41)

# --------------------------------------------------------------------------- materials
TILES = [
    c.hex_material('TileCream', '#e4dece', 0.5),
    c.hex_material('TileSand', '#dbd3bf', 0.5),
    c.hex_material('TileStone', '#d1cab8', 0.5),
    c.hex_material('TileWarm', '#e8dfc9', 0.5),
]
TILE_WEIGHTS = [0.34, 0.28, 0.2, 0.18]
TILE_BORDER = c.hex_material('TileBorder', '#b9ae96', 0.55)
BRASS = c.hex_material('Brass', '#bbaa72', 0.32, metallic=0.65)
PLANKS = [
    c.hex_material('PlankHoney', '#c19c6b', 0.55),
    c.hex_material('PlankOak', '#b28d61', 0.55),
    c.hex_material('PlankPale', '#cdac7d', 0.55),
    c.hex_material('PlankAmber', '#a98558', 0.55),
]
PLANK_BORDER = c.hex_material('PlankWalnut', '#7a6044', 0.5)
SAGE = c.hex_material('Sage', '#9fb09a', 0.72)
ACCENT = c.hex_material('Accent', '#a2a88a', 0.78)
TRIM = c.hex_material('Trim', '#efeadb', 0.5)


# --------------------------------------------------------------------------- mesh helpers
def new_mesh(material):
    return {'bm': bmesh.new(), 'material': material}


def add_box(mesh, x0, x1, y0, y1, z0, z1, uv=None):
    """The top face of a slab between two Three.js corners (the sides and underside are never seen:
    the gaps between tiles are only a hair wide and show the dark floor below). `uv` is the
    (u0, v0, du, dv) window of the grain image that the face shows."""
    bm = mesh['bm']
    layer = bm.loops.layers.uv.verify()
    face = bm.faces.new([bm.verts.new(c.T(x, y1, z)) for x, z in ((x0, z0), (x0, z1), (x1, z1), (x1, z0))])
    if uv:
        u0, v0, du, dv = uv
        for loop, pair in zip(face.loops, ((u0, v0), (u0, v0 + dv), (u0 + du, v0 + dv), (u0 + du, v0))):
            loop[layer].uv = pair


def finish_mesh(name, mesh):
    # The faces already point up, so skip the normal recalculation that `bmesh_object` does (it
    # guesses from closed shells, and these are single faces).
    bm = mesh['bm']
    data = bpy.data.meshes.new(name)
    bm.to_mesh(data)
    bm.free()
    data.materials.append(mesh['material'])
    obj = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(obj)
    c.add_part(obj)
    return obj


def weighted(options, weights):
    pick = rng.random() * sum(weights)
    for option, weight in zip(options, weights):
        pick -= weight
        if pick <= 0:
            return option
    return options[-1]


def ring(name, r0, r1, height, material, cx, cz, steps=96):
    obj = c.lathe(name, [(r0, 0.0), (r1, 0.0), (r1, height), (r0, height), (r0, 0.0)], material, steps=steps, smooth_angle=60)
    obj.location = c.T(cx, 0, cz)
    return obj


# ================================================================ ATRIUM FLOOR ============
# 0.75 m limestone tiles in four tones with a darker border course along each wall. The two
# brass lines, the rings round the trees and the rosette at the entrance sit on top of the tiles.
TILE, GAP = 0.75, 0.012
X0, X1, Z0, Z1 = -6.0, 6.0, -20.0, 22.0
columns = round((X1 - X0) / TILE)
rows = round((Z1 - Z0) / TILE)
tiles = {m.name: new_mesh(m) for m in TILES}
border = new_mesh(TILE_BORDER)
for i in range(columns):
    for j in range(rows):
        x0 = X0 + i * TILE + GAP / 2
        z0 = Z0 + j * TILE + GAP / 2
        edge = i in (0, columns - 1)
        mesh = border if edge else tiles[weighted(TILES, TILE_WEIGHTS).name]
        # Each tile shows its own window of the stone grain image.
        window = 0.25
        uv = (rng.random() * (1 - window), rng.random() * (1 - window), window, window)
        add_box(mesh, x0, x0 + TILE - GAP, -0.03, 0.0, z0, z0 + TILE - GAP, uv)
for name, mesh in tiles.items():
    finish_mesh(f'floor-{name}', mesh)
finish_mesh('floor-border', border)

# Brass lines between the field and the border courses.
brass = new_mesh(BRASS)
for side in (-1, 1):
    x = side * (columns / 2 - 1) * TILE
    add_box(brass, x - 0.018, x + 0.018, 0.0, 0.004, Z0, Z1)
finish_mesh('floor-brass-lines', brass)

# A stone band between two brass rings around each tree, and an entrance rosette.
for cx, cz, inner, outer in ((0, 5.7, 2.3, 2.95), (0, -7.0, 2.3, 2.95), (0, 19.0, 0.7, 1.45)):
    ring('RingBrassInner', inner, inner + 0.06, 0.006, BRASS, cx, cz)
    ring('RingStone', inner + 0.06, outer, 0.004, TILE_BORDER, cx, cz)
    ring('RingBrassOuter', outer, outer + 0.05, 0.006, BRASS, cx, cz)

c.export(out_dir / 'atrium-floor.glb', offset_x=0)

# ================================================================== ROOM FLOOR ============
# Oak boards laid along the room (x), 0.2 m wide with staggered joints, inside a walnut border.
W, L = 10.8, 9.8
BORDER = 0.16
PLANK_W, PLANK_GAP = 0.2, 0.006
TOP, BOTTOM = 0.025, 0.0
planks = {m.name: new_mesh(m) for m in PLANKS}
walnut = new_mesh(PLANK_BORDER)
# The border is a frame of four strips.
add_box(walnut, -W / 2, W / 2, BOTTOM, TOP, -L / 2, -L / 2 + BORDER, (0.05, 0.05, 0.5, 0.05))
add_box(walnut, -W / 2, W / 2, BOTTOM, TOP, L / 2 - BORDER, L / 2, (0.05, 0.15, 0.5, 0.05))
add_box(walnut, -W / 2, -W / 2 + BORDER, BOTTOM, TOP, -L / 2 + BORDER, L / 2 - BORDER, (0.05, 0.25, 0.04, 0.05))
add_box(walnut, W / 2 - BORDER, W / 2, BOTTOM, TOP, -L / 2 + BORDER, L / 2 - BORDER, (0.05, 0.35, 0.04, 0.05))
inner_x0, inner_x1 = -W / 2 + BORDER, W / 2 - BORDER
inner_z0, inner_z1 = -L / 2 + BORDER, L / 2 - BORDER
row_count = int((inner_z1 - inner_z0) / PLANK_W)
row_w = (inner_z1 - inner_z0) / row_count
GRAIN_LENGTH = 4.0  # metres of board the grain image covers across its width
for row in range(row_count):
    z0 = inner_z0 + row * row_w
    x = inner_x0 - rng.random() * 2.2  # stagger the joints; the first board is trimmed to the border
    while x < inner_x1 - 0.001:
        length = rng.uniform(1.5, 2.9)
        a, b = max(x, inner_x0), min(x + length, inner_x1)
        x += length
        if b - a < 0.2:
            continue
        du = (b - a) / GRAIN_LENGTH
        dv = (row_w - PLANK_GAP) / GRAIN_LENGTH
        uv = (rng.random() * (1 - du), rng.random() * (1 - dv), du, dv)
        mesh = planks[rng.choice(PLANKS).name]
        add_box(mesh, a + PLANK_GAP / 2, b - PLANK_GAP / 2, BOTTOM, TOP, z0 + PLANK_GAP / 2, z0 + row_w - PLANK_GAP / 2, uv)
for name, mesh in planks.items():
    finish_mesh(f'planks-{name}', mesh)
finish_mesh('planks-border', walnut)

c.export(out_dir / 'room-floor.glb', offset_x=14)


# ================================================================= WALL TRIM BAYS =========
def bay(paint, dado, base, panel_y, panel_w=0.74):
    """One metre of panelled dado, from the floor to `dado`, with a skirting board of height `base`
    and a raised panel between `panel_y[0]` and `panel_y[1]`."""
    c.cube('Field', (1.004, dado, 0.02), (0, dado / 2, 0.01), paint)
    c.cube('Skirting', (1.004, base, 0.042), (0, base / 2, 0.021), TRIM, bevel=0.006)
    c.cube('SkirtingCap', (1.004, 0.026, 0.056), (0, base + 0.013, 0.028), TRIM, bevel=0.007)
    c.cube('RailCap', (1.004, 0.05, 0.07), (0, dado - 0.025, 0.035), TRIM, bevel=0.008)
    c.cube('RailBead', (1.004, 0.026, 0.088), (0, dado + 0.013, 0.044), TRIM, bevel=0.009)
    y0, y1 = panel_y
    h = y1 - y0
    cy = (y0 + y1) / 2
    # A moulded frame round a slightly raised panel.
    frame = 0.04
    c.cube('FrameTop', (panel_w + 2 * frame, frame, 0.04), (0, y1 + frame / 2, 0.02 + 0.02), TRIM, bevel=0.006)
    c.cube('FrameBottom', (panel_w + 2 * frame, frame, 0.04), (0, y0 - frame / 2, 0.04), TRIM, bevel=0.006)
    for side in (-1, 1):
        c.cube('FrameSide', (frame, h, 0.04), (side * (panel_w / 2 + frame / 2), cy, 0.04), TRIM, bevel=0.006)
    c.cube('Panel', (panel_w, h, 0.034), (0, cy, 0.027), paint, bevel=0.008, segments=2)


def cornice(top):
    """A stepped crown moulding whose upper edge is at height `top`."""
    c.cube('CorniceLower', (1.004, 0.03, 0.04), (0, top - 0.2, 0.02), TRIM, bevel=0.006)
    c.cube('CorniceCove', (1.004, 0.1, 0.1), (0, top - 0.13, 0.04), TRIM, rotation=(math.radians(45), 0, 0))
    c.cube('CorniceUpper', (1.004, 0.07, 0.11), (0, top - 0.035, 0.055), TRIM, bevel=0.01)


bay(SAGE, 1.08, 0.17, (0.3, 0.92))
cornice(5.38)
c.export(out_dir / 'wall-hall.glb', offset_x=-14)

bay(ACCENT, 0.68, 0.12, (0.2, 0.54), panel_w=0.7)
cornice(5.32)
c.export(out_dir / 'wall-room.glb', offset_x=-17)

cornice(5.32)
c.export(out_dir / 'wall-cornice.glb', offset_x=-20)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
