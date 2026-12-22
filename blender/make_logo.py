"""Builds the large 3D C.A. logo that hangs on the reception wall, traced from public/ca-logo.png.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_logo.py -- public/ca-logo.png public/models/ca-logo.glb blender/logo.blend

How it works: the logo image is read pixel by pixel, the green ink is outlined with marching
squares (so the outlines follow the anti-aliased edges smoothly, not the pixel steps), the outlines
are simplified and turned into a filled 2D curve that Blender extrudes, and the result is set in
relief on a cream disc with a brass rim.

Conventions
- Origin on the wall face at floor level; the logo faces +z, its centre `CENTER_Y` up.
- Materials: "LogoInk" (the logo's green, sampled from the image), "LogoField" and "Brass".
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
import numpy as np  # noqa: E402
import common as c  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
image_path = Path(argv[0] if argv else 'public/ca-logo.png').resolve()
out_path = Path(argv[1] if len(argv) > 1 else 'ca-logo.glb')
blend_path = argv[2] if len(argv) > 2 else None

DIAMETER = 3.7  # metres across the logo's outer ring
CENTER_Y = 3.55
FIELD_DEPTH = 0.06  # the cream disc stands this far off the wall
INK_DEPTH = 0.045  # the green stands this far off the disc
THRESHOLD = 0.45

c.reset()

# ------------------------------------------------------------------ read the image
image = bpy.data.images.load(str(image_path))
w, h = image.size
pixels = np.array(image.pixels[:], dtype=np.float32).reshape(h, w, 4)  # row 0 is the bottom
rgb, alpha = pixels[..., :3], pixels[..., 3]
ink = alpha * (1.0 - rgb.mean(axis=2))
ink = ink / ink.max()
solid = ink > 0.7
ink_color = [c.srgb_to_linear(v) for v in np.median(rgb[solid], axis=0)]  # pixels are sRGB
field = np.zeros((h + 2, w + 2), dtype=np.float32)
field[1:-1, 1:-1] = ink


# ------------------------------------------------------------------ marching squares
def trace(values, level):
    """Closed outlines of the region where `values` > `level`, as lists of (x, y) pixel points."""
    rows, cols = values.shape
    inside = values > level
    # Corner bits: 1 = bottom-left, 2 = bottom-right, 4 = top-right, 8 = top-left.
    bl, br = inside[:-1, :-1], inside[:-1, 1:]
    tr, tl = inside[1:, 1:], inside[1:, :-1]
    cases = bl * 1 + br * 2 + tr * 4 + tl * 8

    def point(edge):
        kind, i, j = edge
        if kind == 'h':  # between (i, j) and (i, j + 1)
            a, b = values[i, j], values[i, j + 1]
            t = (level - a) / (b - a)
            return (j + t, i)
        a, b = values[i, j], values[i + 1, j]  # 'v': between (i, j) and (i + 1, j)
        t = (level - a) / (b - a)
        return (j, i + t)

    # Edges of cell (i, j): bottom, right, top, left.
    def edges(i, j):
        return ('h', i, j), ('v', i, j + 1), ('h', i + 1, j), ('v', i, j)

    # Segments per case, as pairs of edge indices (bottom 0, right 1, top 2, left 3). Each crossing
    # point is shared by exactly two segments (one from each cell beside it), so walking the
    # neighbours closes every outline; direction does not matter for Blender's fill.
    table = {
        1: [(3, 0)], 2: [(0, 1)], 3: [(3, 1)], 4: [(1, 2)], 6: [(0, 2)], 7: [(3, 2)],
        8: [(2, 3)], 9: [(2, 0)], 11: [(2, 1)], 12: [(1, 3)], 13: [(1, 0)], 14: [(0, 3)],
    }
    neighbours = {}
    for i, j in zip(*np.nonzero((cases > 0) & (cases < 15))):
        case = int(cases[i, j])
        e = edges(i, j)
        if case in (5, 10):
            joined = values[i : i + 2, j : j + 2].mean() > level  # ink joins across the middle
            if (case == 5) == joined:
                segments = [(3, 2), (1, 0)]
            else:
                segments = [(3, 0), (1, 2)]
        else:
            segments = table[case]
        for a, b in segments:
            neighbours.setdefault(e[a], []).append(e[b])
            neighbours.setdefault(e[b], []).append(e[a])
    loops, seen = [], set()
    for start in neighbours:
        if start in seen:
            continue
        loop, previous, edge = [], None, start
        while edge not in seen:
            seen.add(edge)
            loop.append(edge)
            options = neighbours[edge]
            nxt = options[0] if options[0] != previous else options[-1]
            previous, edge = edge, nxt
        loops.append([point(e) for e in loop])
    return loops


def simplify(points, tolerance):
    """Douglas-Peucker on a closed loop."""

    def rdp(pts):
        if len(pts) < 3:
            return pts
        a, b = np.array(pts[0]), np.array(pts[-1])
        ab = b - a
        length = np.hypot(*ab) or 1e-9
        arr = np.array(pts[1:-1])
        dist = np.abs(ab[0] * (arr[:, 1] - a[1]) - ab[1] * (arr[:, 0] - a[0])) / length
        k = int(dist.argmax())
        if dist[k] > tolerance:
            return rdp(pts[: k + 2])[:-1] + rdp(pts[k + 1 :])
        return [pts[0], pts[-1]]

    half = len(points) // 2
    return rdp(points[: half + 1])[:-1] + rdp(points[half:] + [points[0]])[:-1]


def area(points):
    x = np.array([p[0] for p in points])
    y = np.array([p[1] for p in points])
    return 0.5 * float(np.dot(x, np.roll(y, -1)) - np.dot(y, np.roll(x, -1)))


loops = [simplify(loop, 0.4) for loop in trace(field, THRESHOLD)]
loops = [loop for loop in loops if len(loop) >= 3 and abs(area(loop)) > 4]
# Scale: the outer ring is the loop with the largest area.
outer = max(loops, key=lambda loop: abs(area(loop)))
xs = [p[0] for p in outer]
ys = [p[1] for p in outer]
cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
scale = DIAMETER / (max(xs) - min(xs))
print(f'Traced {len(loops)} outlines; ring {max(xs) - min(xs):.0f}px across')

# ------------------------------------------------------------------ the green relief
curve = bpy.data.curves.new('LogoInk', type='CURVE')
curve.dimensions = '2D'
curve.fill_mode = 'BOTH'
curve.extrude = INK_DEPTH / 2
curve.bevel_depth = 0.004
curve.bevel_resolution = 1
for loop in loops:
    spline = curve.splines.new('POLY')
    spline.points.add(len(loop) - 1)
    for point, (x, y) in zip(spline.points, loop):
        point.co = ((x - cx) * scale, (y - cy) * scale, 0, 1)
    spline.use_cyclic_u = True
ink_obj = bpy.data.objects.new('LogoInk', curve)
bpy.context.collection.objects.link(ink_obj)
bpy.ops.object.select_all(action='DESELECT')
ink_obj.select_set(True)
bpy.context.view_layer.objects.active = ink_obj
bpy.ops.object.convert(target='MESH')
ink_obj = bpy.context.active_object
# The curve lies in Blender's XY plane; stand it up so it faces Three's +z (Blender -Y).
ink_obj.rotation_euler = (math.radians(90), 0, 0)
ink_obj.location = c.T(0, CENTER_Y, FIELD_DEPTH + INK_DEPTH / 2)
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
INK = c.hex_material('LogoInk', '#005a4b', 0.45)
INK.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*ink_color, 1)
ink_obj.data.materials.clear()
ink_obj.data.materials.append(INK)
bpy.ops.object.shade_smooth_by_angle(angle=math.radians(30))
c.add_part(ink_obj)

# ------------------------------------------------------------------ disc, rim and fixings
FIELD = c.hex_material('LogoField', '#f4f0e4', 0.55)
BRASS = c.hex_material('Brass', '#bbaa72', 0.32, metallic=0.65)
R = DIAMETER / 2 + 0.1
c.cylinder('Field', R, FIELD_DEPTH, (0, CENTER_Y, FIELD_DEPTH / 2), 'z', FIELD, bevel=0.01, vertices=128)
rim = c.lathe(
    'Rim',
    [(R - 0.01, -0.035), (R + 0.035, -0.035), (R + 0.05, 0.0), (R + 0.035, 0.035), (R - 0.01, 0.035), (R - 0.01, -0.035)],
    BRASS,
    steps=128,
    smooth_angle=60,
)
rim.rotation_euler = (math.radians(90), 0, 0)
rim.location = c.T(0, CENTER_Y, FIELD_DEPTH / 2)
# Four brass stand-off caps round the rim.
for k in range(4):
    a = math.pi / 4 + k * math.pi / 2
    c.cylinder('Standoff', 0.045, 0.03, (math.cos(a) * (R - 0.09), CENTER_Y + math.sin(a) * (R - 0.09), FIELD_DEPTH + 0.015), 'z', BRASS, bevel=0.006, vertices=24)

c.export(out_path)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
