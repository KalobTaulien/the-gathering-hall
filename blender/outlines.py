"""Flat outlines for the Blender model scripts: traced from an image, set from a font, or drawn.

An outline is a closed list of (x, y) points. `fill` turns a set of them into a solid plate, where
an outline inside another is a hole, one inside that is solid again, and so on.
"""

import math
from pathlib import Path

import bmesh
import bpy
import common as c
import numpy as np


# ====================================================================== TRACING =========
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


def trace_image(path, level, tolerance=0.4):
    """Outlines of the dark ink in an image, in pixels, and the ink's colour (linear RGB).
    `tolerance` is how many pixels the simplified outlines may stray from the traced ones."""
    image = bpy.data.images.load(str(path))
    w, h = image.size
    pixels = np.array(image.pixels[:], dtype=np.float32).reshape(h, w, 4)  # row 0 is the bottom
    rgb, alpha = pixels[..., :3], pixels[..., 3]
    ink = alpha * (1.0 - rgb.mean(axis=2))
    ink = ink / ink.max()
    color = [c.srgb_to_linear(v) for v in np.median(rgb[ink > 0.7], axis=0)]  # pixels are sRGB
    field = np.zeros((h + 2, w + 2), dtype=np.float32)
    field[1:-1, 1:-1] = ink
    loops = [simplify(loop, tolerance) for loop in trace(field, level)]
    return [loop for loop in loops if len(loop) >= 3 and abs(area(loop)) > 4], color


# ====================================================================== LETTERING =======
def embolden(loop, amount):
    """Move a glyph outline outward. Fonts wind their holes the other way round, so those shrink."""
    if not amount:
        return loop
    loop = [p for p, q in zip(loop, loop[1:] + loop[:1]) if math.dist(p, q) > 1e-5]
    moved = []
    for a, b, d in zip(loop[-1:] + loop[:-1], loop, loop[1:] + loop[:1]):
        u, v = math.dist(a, b), math.dist(b, d)
        # Fonts keep the ink on the right of the outline, so outward is to its left.
        n1 = (-(b[1] - a[1]) / u, (b[0] - a[0]) / u)
        n2 = (-(d[1] - b[1]) / v, (d[0] - b[0]) / v)
        k = amount / max(1 + n1[0] * n2[0] + n1[1] * n2[1], 0.6)  # a mitre, limited at sharp corners
        moved.append((b[0] + (n1[0] + n2[0]) * k, b[1] + (n1[1] + n2[1]) * k))
    # In tight inside corners short edges come out reversed and would leave slivers. Collapse them.
    kept, i = [], 0
    while i < len(moved):
        j = (i + 1) % len(moved)
        before = (loop[j][0] - loop[i][0], loop[j][1] - loop[i][1])
        after = (moved[j][0] - moved[i][0], moved[j][1] - moved[i][1])
        if j and before[0] * after[0] + before[1] * after[1] <= 0:
            loop[j] = ((loop[i][0] + loop[j][0]) / 2, (loop[i][1] + loop[j][1]) / 2)
            moved[j] = ((moved[i][0] + moved[j][0]) / 2, (moved[i][1] + moved[j][1]) / 2)
        else:
            kept.append(moved[i])
        i += 1
    return kept


def first_font(*paths):
    for path in paths:
        if Path(path).exists():
            return path
    raise SystemExit(f'None of these fonts are installed: {paths}')


class Lettering:
    """Glyph outlines from a font file, scaled so that capitals are 1 unit high."""

    def __init__(self, path, resolution=3, weight=0.0):
        self.font = bpy.data.fonts.load(str(path))
        self.resolution = resolution
        self.weight = weight  # thickens every stroke by this much on each side
        self.drawn = {}  # outlines to use instead of the font's own, by character
        self.unit = 1.0
        self.unit = max(y for loop in self._convert('H') for _, y in loop)
        self.pair = self._width('HH')

    def _convert(self, text):
        data = bpy.data.curves.new('Glyph', type='FONT')
        data.body, data.font, data.resolution_u = text, self.font, self.resolution
        obj = bpy.data.objects.new('Glyph', data)
        bpy.context.collection.objects.link(obj)
        curve = obj.to_curve(bpy.context.evaluated_depsgraph_get())
        loops = [self._sample(spline) for spline in curve.splines]
        obj.to_curve_clear()
        bpy.data.objects.remove(obj)
        return loops

    def _sample(self, spline):
        if spline.type != 'BEZIER':
            return [(p.co.x / self.unit, p.co.y / self.unit) for p in spline.points]
        points = []
        knots = list(spline.bezier_points)
        for a, b in zip(knots, knots[1:] + knots[:1]):
            straight = (a.handle_right - a.co).cross(b.co - a.co).length < 1e-7
            straight = straight and (b.handle_left - b.co).cross(b.co - a.co).length < 1e-7
            steps = 1 if straight else self.resolution
            for i in range(steps):
                t = i / steps
                p = (
                    a.co * (1 - t) ** 3
                    + a.handle_right * 3 * t * (1 - t) ** 2
                    + b.handle_left * 3 * t * t * (1 - t)
                    + b.co * t**3
                )
                points.append((p.x / self.unit, p.y / self.unit))
        return points

    def glyph(self, char):
        if char in self.drawn:
            return self.drawn[char]
        # A serif W has gaps between its crossed strokes that would close up at full weight.
        weight = self.weight * (0.25 if char == 'W' else 1)
        return [embolden(loop, weight) for loop in self._convert(char)]

    def _width(self, text):
        xs = [x for loop in self._convert(text) for x, _ in loop]
        return max(xs) - min(xs)

    def advance(self, char):
        """How far the pen moves for a character, side bearings included."""
        return self._width(f'H{char}H') - self.pair

    def line(self, text, height, width=None, y=0.0, stretch=1.0, spacing=0.0):
        """A centred line of text, its middle at (0, y). It is squeezed or widened to `width`, or
        by the factor `stretch` when there is no width. `spacing` is extra room between letters, as
        a share of their height."""
        pen, loops = 0.0, []
        for char in text:
            loops += [[(pen + x, y) for x, y in loop] for loop in self.glyph(char)]
            pen += self.advance(char) + spacing
        left = min(x for loop in loops for x, _ in loop)
        right = max(x for loop in loops for x, _ in loop)
        scale = width / (right - left) if width else height * stretch
        return [[((x - (left + right) / 2) * scale, (ly - 0.5) * height + y) for x, ly in loop] for loop in loops]

    def arc(self, text, height, radius, start, end, stretch=1.0):
        """Text round a circle, from angle `start` to `end` (degrees, anticlockwise from the right).
        `radius` runs through the middle of the capitals. Going clockwise (start > end) the letters
        stand outward, otherwise they stand inward, as along the bottom of a badge. The spare room
        is shared out between the letters."""
        clockwise = start > end
        advances = [self.advance(char) * height * stretch for char in text]
        total = math.radians(abs(end - start)) * radius
        gap = (total - sum(advances)) / (len(text) - 1)
        loops, pen = [], 0.0
        for char, advance in zip(text, advances):
            middle = pen + advance / 2
            angle = math.radians(start) + (-1 if clockwise else 1) * middle / radius
            turn = angle - math.pi / 2 if clockwise else angle + math.pi / 2
            cs, sn = math.cos(turn), math.sin(turn)
            for loop in self.glyph(char):
                placed = []
                for x, y in loop:
                    lx, ly = x * height * stretch - advance / 2, (y - 0.5) * height
                    placed.append((radius * math.cos(angle) + lx * cs - ly * sn, radius * math.sin(angle) + lx * sn + ly * cs))
                loops.append(placed)
            pen += advance + gap
        return loops


# ====================================================================== SHAPES ==========
def circle(radius, center=(0, 0), steps=96):
    return [
        (center[0] + radius * math.cos(math.tau * k / steps), center[1] + radius * math.sin(math.tau * k / steps))
        for k in range(steps)
    ]


def rasterize(loops, size, extent):
    """Which pixels the shape covers, as a size x size array with row 0 at the bottom, for the
    square reaching `extent` from the origin."""
    return covered(loops, (size, size), (0, 0), (extent, extent))


def covered(loops, size, centre, half):
    """Which pixels of a (width, height) image the shape covers, with row 0 at the bottom, for the
    box reaching `half` from `centre` along x and y."""
    inside = np.zeros((size[1], size[0]), dtype=bool)
    xs, ys = (((np.arange(n) + 0.5) / n * 2 - 1) * h + c for n, h, c in zip(size, half, centre))
    for loop in loops:
        for (x0, y0), (x1, y1) in zip(loop, loop[1:] + loop[:1]):
            rows = np.nonzero((ys > min(y0, y1)) & (ys <= max(y0, y1)))[0]
            if len(rows):
                crossings = x0 + (ys[rows] - y0) * (x1 - x0) / (y1 - y0)
                inside[rows] ^= xs[None, :] > crossings[:, None]
    return inside


def filled_area(loops, bevel):
    """The area `fill` should cover: every outline counts for or against, by how many surround it."""

    def inside(p, loop):
        hit = False
        for (x0, y0), (x1, y1) in zip(loop, loop[1:] + loop[:1]):
            if (y0 > p[1]) != (y1 > p[1]) and p[0] < (x1 - x0) * (p[1] - y0) / (y1 - y0) + x0:
                hit = not hit
        return hit

    total = 0.0
    for loop in loops:
        depth = sum(inside(loop[0], other) for other in loops if other is not loop)
        sign = -1 if depth % 2 else 1
        total += abs(area(loop)) * sign
        # The bevel takes a strip off every edge. The strips overlap at outward corners, and leave
        # a gap at inward ones.
        total -= bevel * sum(math.dist(p, q) for p, q in zip(loop, loop[1:] + loop[:1]))
        winding = math.copysign(sign, area(loop))
        for a, b, d in zip(loop[-1:] + loop[:-1], loop, loop[1:] + loop[:1]):
            u, v = (b[0] - a[0], b[1] - a[1]), (d[0] - b[0], d[1] - b[1])
            turn = math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])
            total += winding * bevel**2 * math.tan(turn / 2)
    return total


def fill(name, loops, back, front, material, bevel=0.0, scale=1.0, turned=False, rounding=1, smooth_angle=35, open_back=False):
    """A solid plate facing Three's +z, between depths `back` and `front`, and registers it as a
    part. `bevel` rounds its edges without growing the outline, and `turned` faces it backwards.
    `open_back` leaves out the rear surface, for plates laid on something else. Everything is multiplied by `scale`."""
    curve = bpy.data.curves.new(name, type='CURVE')
    curve.dimensions = '2D'
    curve.fill_mode = 'BOTH'
    curve.extrude = (front - back) / 2 * scale - bevel * scale
    curve.bevel_depth = bevel * scale
    curve.bevel_resolution = rounding
    curve.offset = -bevel * scale
    for loop in loops:
        spline = curve.splines.new('POLY')
        spline.points.add(len(loop) - 1)
        for point, (x, y) in zip(spline.points, loop):
            point.co = (x * scale, y * scale, 0, 1)
        spline.use_cyclic_u = True
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.active_object
    # Outlines that touch, or gaps too fine for the bevel, make the fill spill out of its shape.
    top = max(v.co.z for v in obj.data.vertices)
    flat = [f for f in obj.data.polygons if all(top - obj.data.vertices[v].co.z < 1e-6 for v in f.vertices)]
    got, wanted = sum(f.area for f in flat) / scale**2, filled_area(loops, bevel)
    if abs(got - wanted) > 0.003 * wanted:
        raise SystemExit(f'{name}: filled {got:.0f} of {wanted:.0f}, so some outlines collide')
    if open_back:
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        hidden = [f for f in bm.faces if all(v.co.z < 0 for v in f.verts)]
        bmesh.ops.delete(bm, geom=hidden, context='FACES')
        bm.to_mesh(obj.data)
        bm.free()
    # The curve lies in Blender's XY plane; stand it up so it faces Three's +z (Blender -Y).
    middle = (front + back) / 2 * scale
    obj.rotation_euler = (math.radians(90), 0, math.pi if turned else 0)
    obj.location = c.T(0, 0, -middle if turned else middle)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    c.add_part(obj)
    return obj
