"""Builds the seating nook opposite Misc items in the C.A. Shop: a channel-tufted velvet banquette
in front of a slatted walnut wall, with a halo-lit sign, globe sconces and a cabinet at each end.

    blender --background --python blender/make_shop_nook.py -- public/models/shop-nook.glb blender/shop-nook.blend

How it is lit
- The hall has one sun and one sky light, and neither knows about lamps or corners. So the soft
  shadows between the cushions, and the warm light of the sconces and the sign, are baked here with
  Cycles into images on a second UV map ("Light"): occlusion and emission. They cost no lights.
- "Lamp" marks the glowing parts (globes and lettering). The hall finishes that material.

Conventions
- Units are metres in Three.js axes: x along the wall, y up, z out of the wall. The origin is on the
  floor at the wall's face, in the middle. The nook faces +z.
- The slatted wall fills the space between two of the shop's timber posts (2.44 m either side) and
  stands in front of the post in the middle, up to the underside of the window sill.
- The places to sit are SHOP_BENCH in shared/shop.js, and the seat's depth suits the hall's figures.
- Everything random is seeded, and the script empties the open file instead of resetting Blender, so
  it also runs inside an open Blender.
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
import numpy as np  # noqa: E402
from detail import Soup, empty_file, image, mix, normal_map, rgb, smoothstep, textured, tiling_noise, to_linear, to_srgb, unit  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
glb_path = Path(argv[0] if argv else 'shop-nook.glb').resolve()
blend_path = Path(argv[1]).resolve() if len(argv) > 1 else None

HALF = 2.34  # half the width between the posts
FACE = 0.235  # the slats stand on this plane, clear of the middle post (0.18 m deep)
TOP = 2.82  # just under the window sill
SEAT_TOP = 0.595
SCONCES = [(side * 1.98, 1.74) for side in (-1, 1)]
SIGN = (0, 1.94, 2.5, 0.62)  # centre x, y, width, height
SAMPLES = {'Shade': 128, 'Glow': 512}

empty_file()


# ======================================================================== MATERIALS =====
def walnut_images():
    """Straight-grained walnut: long streaks of many widths. The grain runs along v; one tile is
    0.6 x 1.8 m."""
    rng = np.random.default_rng(3)
    size = (1024, 512)
    bands = tiling_noise(rng, *size, 9, 1)
    streaks = tiling_noise(rng, *size, 34, 1.4)
    fibres = tiling_noise(rng, *size, 110, 3)
    pores = smoothstep(0.7, 1.5, tiling_noise(rng, *size, 130, 14))
    tone = 0.5 + 0.17 * bands + 0.14 * streaks + 0.07 * fibres
    color = mix(rgb('#56351f'), rgb('#a0704a'), smoothstep(0, 1, tone))
    color *= (1 - 0.28 * pores)[..., None]
    return image('Walnut', color), image('WalnutNormal', normal_map(0.25 * tone - 0.5 * pores, 0.8), True)


def velvet_images():
    """Short pile, brushed in soft patches. Greyscale: each fabric tints it. One tile is 0.4 m."""
    rng = np.random.default_rng(4)
    size = (512, 512)
    nap = tiling_noise(rng, *size, 5, 4)
    pile = tiling_noise(rng, *size, 120, 120)
    tone = 0.9 + 0.035 * nap + 0.045 * pile
    return image('Velvet', np.repeat(tone[..., None], 3, 2)), image('VelvetNormal', normal_map(0.5 * pile + 0.35 * nap, 0.45), True)


def knit_images():
    """Columns of knitted V stitches. One tile is 0.24 m: 16 columns by 20 rows."""
    v, u = np.mgrid[0:512, 0:512] / 512
    column = (u * 16) % 1 - 0.5
    row = (v * 20 - np.abs(column) * 1.5) % 1 - 0.5
    strand = np.clip(1 - (row / 0.46) ** 2, 0, 1) ** 0.5 * np.clip(1 - ((np.abs(column) - 0.25) / 0.27) ** 2, 0, 1) ** 0.5
    fuzz = tiling_noise(np.random.default_rng(8), 512, 512, 110, 110)
    tone = 0.66 + 0.32 * strand + 0.03 * fuzz
    return image('Knit', np.repeat(tone[..., None], 3, 2)), image('KnitNormal', normal_map(strand * 2.4 + fuzz * 0.1, 0.9), True)


def marble_image():
    rng = np.random.default_rng(9)
    warp = tiling_noise(rng, 512, 512, 4, 4)
    vein = np.abs(tiling_noise(rng, 512, 512, 3, 3) + 0.25 * warp)
    fine = np.abs(tiling_noise(rng, 512, 512, 7, 7) + 0.3 * warp)
    color = mix(rgb('#f1ece1'), rgb('#dcd3c3'), smoothstep(-0.4, 1, warp))
    color = mix(color, rgb('#a48d6d'), 0.75 * (1 - smoothstep(0, 0.05, vein)))
    return image('Marble', mix(color, rgb('#b9ab97'), 0.45 * (1 - smoothstep(0, 0.04, fine))))


walnut, velvet, knit = walnut_images(), velvet_images(), knit_images()
SLATS = textured('Slats', *walnut, roughness=0.5, strength=0.5)
WALNUT = textured('Walnut', *walnut, roughness=0.45, strength=0.5)
EMERALD = textured('Emerald', *velvet, roughness=0.72, strength=0.7, tint='#2c6f63')
RUST = textured('Rust', *velvet, roughness=0.78, strength=0.7, tint='#c0643e')
OCHRE = textured('Ochre', *velvet, roughness=0.78, strength=0.7, tint='#d9a650')
WOOL = textured('Wool', *knit, roughness=0.95, strength=1.0, tint='#f6ead2')
for cloth, sheen in ((EMERALD, '#9fe0c8'), (RUST, '#ffc09a'), (OCHRE, '#ffe3a6')):  # velvet catches light at its edges
    shader = next(n for n in cloth.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Sheen Weight'].default_value = 0.6
    shader.inputs['Sheen Roughness'].default_value = 0.4
    shader.inputs['Sheen Tint'].default_value = (*to_linear(rgb(sheen)), 1)
STONE = textured('Marble', marble_image(), roughness=0.3)
ENAMEL = c.hex_material('Enamel', '#21453f', 0.3)
BRASS = c.hex_material('Brass', '#dcab5e', 0.3, metallic=0.4)
LEAF = c.hex_material('Leaf', '#8fa584', 0.7)
LAMP = c.hex_material('Lamp', '#fff1c7', 0.35, emission='#ffe9b0')
# The metres covered by one tile of each textured material.
TILE = {'Slats': (0.6, 1.8), 'Walnut': (0.6, 1.8), 'Wool': (0.24, 0.24), 'Marble': (0.7, 0.7)}


# ========================================================================== SHAPES =====
def blender_axes(points):
    """Three.js (x, y-up, z) -> Blender (x, y, z-up), for an array of points."""
    points = np.asarray(points, float)
    return np.stack([points[..., 0], -points[..., 2], points[..., 1]], -1)


def tidy(obj, smooth=None):
    """Make the normals face outwards and register the object."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Blender can choose the inside of a thin shape, so check: a closed part has a positive volume,
    # and an open one faces the room.
    if any(edge.is_boundary for edge in bm.edges):
        inside_out = sum(face.normal.y * face.calc_area() for face in bm.faces) > 0
    else:
        inside_out = bm.calc_volume(signed=True) < 0
    if inside_out:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    if smooth is not None:
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))
        obj.select_set(False)
    c.add_part(obj)
    return obj


def loft(name, rows, material, coords=None, closed=True, caps=True, smooth=None):
    """Skin a list of cross-sections, given in Three.js axes. UVs are in tiles, measured along the
    surface."""
    rows = np.asarray(rows, float)
    if coords is None:
        size = TILE.get(material.name, (0.4, 0.4))
        ring = np.concatenate([rows, rows[:, :1]], 1) if closed else rows
        across = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(ring, axis=1), axis=2).mean(0))])
        along = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(rows, axis=0), axis=2).mean(1))])
        shift = np.abs(rows[0, 0]).sum() * 1.7  # so that repeated parts do not repeat the pattern
        coords = [[(u / size[0] + shift, v / size[1] + shift * 0.6) for u in across] for v in along]
    soup = Soup()
    soup.grid(list(blender_axes(rows)), coords, closed)
    if closed and caps:
        width = rows.shape[1]
        for start, row in ((0, coords[0]), ((len(rows) - 1) * width, coords[-1])):
            soup.faces.append(tuple(range(start, start + width)))
            soup.uvs.extend(row[:width])
    return tidy(soup.build(name, material), smooth)


def pipe(name, points, radius, material, sides=6, closed=False):
    """A round cord or rod along a line of points."""
    points = np.asarray(points, float)
    if closed:
        tangents = unit(np.roll(points, -1, 0) - np.roll(points, 1, 0))
    else:
        tangents = unit(np.gradient(points, axis=0))
    side = unit(np.cross(tangents[0], [0.31, 0.9, 0.17]))
    radii = np.broadcast_to(radius, len(points))
    rows = []
    for p, t, r in zip(points, tangents, radii):
        side = unit(side - t * np.dot(side, t))
        a = np.arange(sides) / sides * math.tau
        rows.append(p + r * (np.outer(np.cos(a), side) + np.outer(np.sin(a), np.cross(t, side))))
    if closed:
        rows.append(rows[0])
    return loft(name, rows, material, caps=not closed)


def smooth_line(points, count):
    """A Catmull-Rom curve through the points, evenly spaced."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    f = np.linspace(0, 1, 12, endpoint=False)[:, None]
    fine = [
        0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f**2 + (3 * b - a - 3 * d + e) * f**3)
        for a, b, d, e in zip(p, p[1:], p[2:], p[3:])
    ]
    fine = np.vstack([*fine, p[-2:-1]])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(fine, axis=0), axis=1))])
    return np.stack([np.interp(np.linspace(0, s[-1], count), s, fine[:, k]) for k in range(p.shape[1])], 1)


def rounded_rectangle(width, height, radius, steps=8):
    """Corner points of a rounded rectangle, anticlockwise from the right."""
    points = []
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for a in np.linspace(k, k + 1, steps + 1) * math.pi / 2:
            points.append((sx * (width / 2 - radius) + radius * math.cos(a), sy * (height / 2 - radius) + radius * math.sin(a)))
    return np.array(points)


def soft_box(name, size, centre, radius, material, crown=0.0, seed=0, cells=(6, 2, 5)):
    """An upholstered block: rounded edges, a domed top and slightly uneven stuffing."""
    half = np.array(size) / 2
    axes = []
    for h, n in zip(half, cells):
        edge = np.array([0, 0.3, 1]) * radius
        axes.append(np.concatenate([-h + edge, np.linspace(-h + radius, h - radius, n + 1)[1:-1], (h - edge)[::-1]]))
    soup = Soup()
    phase = np.random.default_rng(seed).uniform(0, 6, 4)
    for axis in range(3):
        i, j = [k for k in range(3) if k != axis]
        for sign in (-1, 1):
            grid = np.zeros((len(axes[i]), len(axes[j]), 3))
            grid[..., i], grid[..., j] = np.meshgrid(axes[i], axes[j], indexing='ij')
            grid[..., axis] = sign * half[axis]
            coords = np.stack([grid[..., i], grid[..., j]], -1) / 0.4 + seed * 0.37
            core = np.clip(grid, -half + radius, half - radius)
            grid = core + radius * unit(grid - core)
            u, w = grid[..., 0] / half[0], grid[..., 2] / half[2]
            dome = np.clip(1 - u**2, 0, 1) * np.clip(1 - w**2, 0, 1)
            ripple = 0.004 * np.sin(u * 5 + phase[0]) * np.sin(w * 4 + phase[1]) + 0.003 * np.sin(u * 9 + w * 7 + phase[2])
            top = np.clip(grid[..., 1] / half[1], 0, 1)
            grid[..., 1] += top * (crown * dome**0.6 + ripple * np.minimum(dome * 4, 1))
            grid[..., 2] += 0.012 * np.clip(1 - u**2, 0, 1) * np.clip(w, 0, 1) ** 4  # the front swells
            soup.grid(list(blender_axes(grid + np.array(centre))), coords.tolist())
    return tidy(soup.build(name, material))


def slab(name, size, centre, material, bevel=0.006, grain='x', segments=2):
    obj = c.cube(name, size, centre, material, bevel, segments)
    obj['grain'] = grain
    return obj


def turned(name, profile, centre, material, steps=32, smooth=40):
    obj = c.lathe(name, profile, material, steps=steps, smooth_angle=smooth)
    obj.location = c.T(*centre)
    return obj


def project_uvs(obj):
    """UVs in tiles for a hard-edged part, with v along its grain."""
    size = TILE.get(obj.data.materials[0].name, (0.4, 0.4))
    grain = {'x': 0, 'y': 2, 'z': 1}[obj.get('grain', 'x')]  # Blender's axis for each Three.js one
    layer = obj.data.uv_layers.active or obj.data.uv_layers.new(name='UVMap')
    layer.name = 'UVMap'
    shift = sum(obj.matrix_world.translation) * 1.3
    for face in obj.data.polygons:
        axis = max(range(3), key=lambda k: abs(face.normal[k]))
        others = [k for k in range(3) if k != axis]
        v = grain if grain in others else others[1]
        u = next(k for k in others if k != v)
        for loop in face.loop_indices:
            p = obj.data.vertices[obj.data.loops[loop].vertex_index].co
            layer.data[loop].uv = (p[u] / size[0] + shift, p[v] / size[1] + shift * 0.7)


# =================================================================== THE SLATTED WALL =====
def build_wall():
    pitch, radius, bottom = 0.052, 0.0215, 0.5
    count = int(2 * (HALF - 0.05) / pitch)
    soup = Soup()
    rng = np.random.default_rng(2)
    angles = np.linspace(math.pi, 0, 7)
    for k in range(count):
        x = (k - (count - 1) / 2) * pitch
        profile = [(x - pitch / 2, FACE), *((x + radius * math.cos(a), FACE + 0.8 * radius * math.sin(a)) for a in angles), (x + pitch / 2, FACE)]
        u0, v0 = rng.uniform(0, 1, 2)
        rows = [[(px, y, pz) for px, pz in profile] for y in (bottom, TOP - 0.04)]
        coords = [[(u0 + i * 0.011, v0 + y / 1.8) for i in range(len(profile))] for y in (bottom, TOP - 0.04)]
        soup.grid(list(blender_axes(rows)), coords)
    tidy(soup.build('SlatWall', SLATS), smooth=50)
    for side in (-1, 1):
        slab('WallEnd', (0.05, TOP, 0.085), (side * (HALF - 0.025), TOP / 2, FACE - 0.0025), WALNUT, 0.008, 'y')
    # A cornice hides the strip light that washes down the slats.
    slab('Cornice', (HALF * 2, 0.05, 0.13), (0, TOP - 0.025, FACE + 0.02), WALNUT, 0.008)
    slab('Valance', (HALF * 2, 0.11, 0.022), (0, TOP - 0.055, FACE + 0.085), WALNUT, 0.006)
    slab('ValanceTrim', (HALF * 2 - 0.004, 0.009, 0.026), (0, TOP - 0.112, FACE + 0.085), BRASS, 0.002)


def build_sign():
    """An enamel plate floating in front of the slats, with a brass rim and glowing letters."""
    x, y, width, height = SIGN
    back, front = FACE + 0.06, FACE + 0.092
    outline = rounded_rectangle(width, height, height / 2, 14)
    rows = []
    for inset, z in ((0.006, back), (0, back + 0.006), (0, front - 0.006), (0.006, front)):
        shape = rounded_rectangle(width - 2 * inset, height - 2 * inset, height / 2 - inset, 14)
        rows.append([(x + px, y + py, z) for px, py in shape])
    loft('SignPlate', rows, ENAMEL, smooth=40)
    pipe('SignRim', [(x + px, y + py, front - 0.004) for px, py in outline], 0.013, BRASS, 8, closed=True)
    inner = rounded_rectangle(width - 0.11, height - 0.11, height / 2 - 0.055, 14)
    pipe('SignLine', [(x + px, y + py, front) for px, py in inner], 0.0035, BRASS, 5, closed=True)
    for px in (-0.8, 0.8):
        c.cylinder('Standoff', 0.02, back - FACE + 0.01, (x + px, y, (back + FACE) / 2), 'z', BRASS, vertices=12)

    curve = bpy.data.curves.new('Lettering', 'FONT')
    curve.body = 'One day at a time'
    curve.font = bpy.data.fonts.load('/System/Library/Fonts/Supplemental/Georgia Italic.ttf')
    curve.align_x, curve.align_y = 'CENTER', 'CENTER'
    curve.size, curve.resolution_u, curve.space_character = 0.29, 2, 1.03
    curve.extrude = 0.009
    text = bpy.data.objects.new('Lettering', curve)
    bpy.context.collection.objects.link(text)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(text.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    middle = (Vector(text.bound_box[0]) + Vector(text.bound_box[6])) / 2
    bpy.data.objects.remove(text)
    letters = bpy.data.objects.new('Lettering', mesh)
    mesh.transform(Matrix.Translation(c.T(x, y - 0.012, front + 0.016)) @ Euler((math.pi / 2, 0, 0)).to_matrix().to_4x4() @ Matrix.Translation(-Vector((middle.x, middle.y, 0))))
    mesh.materials.clear()
    mesh.materials.append(LAMP)
    bpy.context.collection.objects.link(letters)
    tidy(letters, smooth=35)


def build_sconces():
    for x, y in SCONCES:
        out = FACE + 0.02
        c.cylinder('Plate', 0.062, 0.02, (x, y - 0.08, out + 0.006), 'z', BRASS, bevel=0.004, vertices=28)
        arm = smooth_line([(x, y - 0.08, out), (x, y - 0.085, out + 0.09), (x, y - 0.07, out + 0.135), (x, y - 0.02, out + 0.145)], 12)
        pipe('Arm', arm, 0.0085, BRASS, 8)
        turned('Cup', [(0, -0.012), (0.018, -0.012), (0.05, 0.012), (0.054, 0.024), (0.046, 0.024), (0, 0.004)], (x, y - 0.03, out + 0.145), BRASS, 28)
        c.sphere('Globe', 0.082, (x, y + 0.062, out + 0.145), LAMP, segments=20, rings=12)


# ===================================================================== THE BANQUETTE =====
ARM_X, BACK_Z, ARM_Z, CORNER = 1.66, 0.365, 0.9, 0.32


def bench_line(count):
    """Points along the U of the arms and the back, with the direction toward the seat."""
    straight, bend, back = ARM_Z - BACK_Z - CORNER, CORNER * math.pi / 2, 2 * (ARM_X - CORNER)
    total = 2 * straight + 2 * bend + back
    points, inward = [], []
    for s in np.linspace(0, total, count):
        mirror = 1 if s <= total / 2 else -1
        s = min(s, total - s)
        if s < straight:
            p, n = (-ARM_X, ARM_Z - s), (1, 0)
        elif s < straight + bend:
            a = (s - straight) / CORNER
            n = (math.cos(a), math.sin(a))
            p = (-ARM_X + CORNER - CORNER * n[0], BACK_Z + CORNER - CORNER * n[1])
        else:
            p, n = (-ARM_X + CORNER + s - straight - bend, BACK_Z), (0, 1)
        points.append((p[0] * mirror, p[1]))
        inward.append((n[0] * mirror, n[1]))
    return np.array(points), np.array(inward), total


def back_height(points):
    """Low arms that sweep up into the back."""
    return 0.84 + 0.42 * smoothstep(0.78, 0.36, points[:, 1])


def build_banquette():
    # Upholstered channels, each a soft upright roll.
    count = 31
    middles, inward, total = bench_line(count * 2 + 1)
    middles, inward = middles[1::2], inward[1::2]
    heights = back_height(middles)
    width = total / count
    a = np.arange(12) / 12 * math.tau
    across = np.sign(np.cos(a)) * np.abs(np.cos(a)) ** 0.8 * width * 0.515
    outward = np.where(np.sin(a) > 0, 0.085, 0.05) * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** 0.75
    for p, n, top in zip(middles, inward, heights):
        rows = []
        for t in (0, 0.3, 0.6, 0.86, 0.93, 0.97, 0.99, 1):
            y = 0.36 + (top - 0.36) * t
            shrink = math.sqrt(max(1 - max((t - 0.86) / 0.145, 0) ** 2, 0.02))
            rake = 0.045 * n[1] * (0.75 - y)  # the back leans away from the seat
            side = np.array([-n[1], n[0]])
            flat = p + np.outer(across * shrink, side) + np.outer(outward * shrink + rake, n)
            rows.append(np.stack([flat[:, 0], np.full(12, y), flat[:, 1]], 1))
        loft('Channel', rows, EMERALD)

    # A thin walnut shell wraps the outside, finished with a brass bead.
    points, inward, _ = bench_line(61)
    outside = points - inward * 0.074
    tops = back_height(points) - 0.045
    rows = [
        [(o[0], 0.1, o[1]), (o[0], h, o[1]), (o[0] + n[0] * 0.02, h, o[1] + n[1] * 0.02), (o[0] + n[0] * 0.02, 0.1, o[1] + n[1] * 0.02)]
        for o, n, h in zip(outside, inward, tops)
    ]
    loft('Shell', rows, WALNUT, smooth=40)
    pipe('ShellBead', [(o[0] + n[0] * 0.01, h + 0.002, o[1] + n[1] * 0.01) for o, n, h in zip(outside, inward, tops)], 0.007, BRASS)

    # The base: a shadowed toe-kick, a walnut rail with a brass inlay, and the upholstered deck.
    slab('ToeKick', (3.3, 0.1, 0.62), (0, 0.05, 0.59), WALNUT, 0.004)
    slab('Rail', (3.49, 0.2, 0.72), (0, 0.2, 0.615), WALNUT, 0.02, segments=3)
    slab('RailInlay', (3.44, 0.012, 0.01), (0, 0.262, 0.973), BRASS, 0.002)
    soft_box('Deck', (3.36, 0.14, 0.66), (0, 0.355, 0.65), 0.03, EMERALD, cells=(3, 1, 2))
    for side in (-1, 1):
        soft_box('ArmFoot', (0.142, 0.17, 0.16), (side * (ARM_X - 0.012), 0.37, 0.9), 0.045, EMERALD, seed=2, cells=(2, 2, 2))

    # Three seat cushions with corded edges.
    wide, deep = 1.052, 0.6
    for k in (-1, 0, 1):
        centre = (k * wide, 0.485, 0.715)
        soft_box('SeatCushion', (wide - 0.008, 0.175, deep), centre, 0.045, EMERALD, 0.028, seed=k + 5)
        for y in (0.422, 0.554):
            cord = rounded_rectangle(wide - 0.012, deep - 0.004, 0.05, 3)
            swell = 0.012 * np.clip(1 - (cord[:, 0] / (wide / 2)) ** 2, 0, 1) * np.clip(cord[:, 1] / (deep / 2), 0, 1) ** 4
            pipe('Cord', [(centre[0] + px, y, centre[2] + pz + s) for (px, pz), s in zip(cord, swell)], 0.0055, EMERALD, 4, closed=True)


# ================================================================= PILLOWS AND THROW =====
class Surface:
    """The upholstery built so far, for resting other things on it."""

    def __init__(self, names):
        verts, faces = [], []
        for obj in c.parts:
            if obj.name.split('.')[0] in names:
                start = len(verts)
                verts += [obj.matrix_world @ v.co for v in obj.data.vertices]
                faces += [[start + i for i in face.vertices] for face in obj.data.polygons]
        self.tree = BVHTree.FromPolygons(verts, faces)

    def clearance(self, point):
        """Signed distance from the surface in Three.js axes, and the way out."""
        point = Vector(c.T(*point))
        near, normal, _, distance = self.tree.find_nearest(point)
        # Inside, the nearest face is straight ahead. A point outside can also be behind the plane
        # of its nearest face, past an edge, but never squarely.
        inside = (near - point).dot(normal) > 0.98 * distance
        return -distance if inside else distance, np.array([normal.x, normal.z, -normal.y])


UPHOLSTERY = ['Channel', 'Deck', 'SeatCushion', 'Cord', 'ArmFoot']


def pillow(width, height, puff, material, x, tilt, seed, cells=16, cord=None):
    """A feather cushion: full in the middle, drawn in along its seams, with creases running from
    the corners and a dent in the top. It leans on whatever is already on the seat."""
    rng = np.random.default_rng(seed)
    phase = rng.uniform(0, 6, 6)
    axis = np.sin(np.linspace(-1, 1, cells + 1) * math.pi / 2)
    u, v = np.meshgrid(axis, axis, indexing='ij')
    chop = np.exp(-((u - 0.06) ** 2) / 0.09) * smoothstep(-0.2, 1, v)
    px = width / 2 * u * (1 - 0.05 * (1 - v**2))
    py = height / 2 * (v * (1 - 0.05 * (1 - u**2)) - 0.045 * chop * np.clip(v, 0, 1))
    full = ((1 - u**2) * (1 - v**2)) ** 0.45 * (1 - 0.24 * chop) * (1 - 0.12 * v)
    ring = 1 - np.maximum(np.abs(u), np.abs(v))  # 0 at the seam
    creases = np.zeros_like(u)
    for k, (cu, cv) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))):
        du, dv = u - cu, v - cv
        reach = np.hypot(du, dv)
        creases += np.sin(np.arctan2(np.abs(dv), np.abs(du)) * 9 + phase[k]) * np.exp(-((reach - 0.5) ** 2) / 0.1)
    puckers = np.sin(u * 13 + phase[4]) * np.exp(-((1 - np.abs(v)) ** 2) / 0.02) + np.sin(v * 13 + phase[5]) * np.exp(-((1 - np.abs(u)) ** 2) / 0.02)
    relief = (0.007 * creases + 0.005 * puckers) * smoothstep(0, 0.12, ring)
    lean, turn, roll = (math.radians(d) for d in tilt)
    pose = np.array(Matrix.Rotation(turn, 3, 'Y') @ Matrix.Rotation(-lean, 3, 'X') @ Matrix.Rotation(roll, 3, 'Z'))
    sheets = [np.stack([px, py, layer * (puff * full + relief)], -1) @ pose.T for layer in (1, -1)]
    # Drop it on the seat, then slide it back until it presses 1.5 cm into what is behind it.
    surface = Surface([*UPHOLSTERY, 'Pillow', 'Throw'])
    centre = np.array([x, SEAT_TOP + 0.012 - min(sheet[..., 1].min() for sheet in sheets), 1.4])
    behind = sheets[1].reshape(-1, 3)
    behind = behind[behind[:, 1] > behind[:, 1].min() + 0.06]
    for _ in range(250):
        if min(surface.clearance(p + centre)[0] for p in behind) < -0.015:
            break
        centre[2] -= 0.004
    if not 0.5 < centre[2] < 1:
        raise RuntimeError(f'A pillow is not on the seat: {centre.round(3)}')
    size = TILE.get(material.name, (0.4, 0.4))
    coords = np.stack([u * width / 2 / size[0] + seed * 0.31, v * height / 2 / size[1] + seed * 0.17], -1)
    soup = Soup()
    for sheet in sheets:
        soup.grid(list(blender_axes(sheet + centre)), coords.tolist())
    tidy(soup.build('Pillow', material)).name = 'Pillow'
    if cord:
        seam = sheets[0] + centre
        line = np.concatenate([seam[:-1, 0], seam[-1, :-1], seam[:0:-1, -1], seam[0, :0:-1]])
        pipe('PillowCord', line, 0.005, cord, 4, closed=True)


def build_pillows():
    pillow(0.52, 0.52, 0.085, WOOL, -1.36, (17, 26, 3), 1)
    pillow(0.43, 0.43, 0.075, RUST, -1.2, (24, 10, -5), 2, cord=RUST)
    pillow(0.5, 0.5, 0.085, RUST, 1.37, (15, -24, -3), 4, cord=RUST)
    pillow(0.48, 0.29, 0.065, OCHRE, 1.25, (17, -20, 2), 3, cord=OCHRE)


def build_throw():
    """A knitted throw over the back and the seat, with a fringe hanging off the front."""
    line = smooth_line(
        [(1.13, 0.27), (1.245, 0.29), (1.29, 0.35), (1.25, 0.425), (1.12, 0.462), (0.9, 0.474), (0.72, 0.487), (0.635, 0.53), (0.628, 0.61), (0.634, 0.73), (0.628, 0.86), (0.622, 0.97), (0.565, 1.046), (0.45, 1.056), (0.335, 1.045)],
        58,
    )
    tangent = unit(np.gradient(line, axis=0))
    normal = np.stack([tangent[:, 1], -tangent[:, 0]], 1) * -1
    cells, half, thick = 16, 0.25, 0.0055
    u = np.linspace(-1, 1, cells + 1)
    surface = Surface(UPHOLSTERY)
    rows = []
    for i, (p, n) in enumerate(zip(line, normal)):
        s = i / (len(line) - 1)
        gather = 0.9 + 0.1 * math.cos(s * 5) - 0.05 * math.sin(s * 11)
        x = 0.98 + 0.035 * math.sin(s * 4 + 0.6) + u * half * gather
        fold = 0.011 * (1 + np.sin(u * 7.5 + 1.3 * math.sin(s * 6))) * (0.4 + 0.6 * math.sin(s * math.pi) ** 2) + 0.005 * (1 + np.sin(u * 17 + s * 9))
        middle = np.stack([x, p[0] + n[0] * fold, p[1] + n[1] * fold], 1)
        for point in middle:
            for _ in range(3):
                gap, out = surface.clearance(point)
                if gap < 0.02:
                    point += out * (0.02 - gap)
        sheet = [middle + np.array([0, n[0], n[1]]) * t for t in (thick, -thick)]
        rows.append(np.vstack([sheet[0], sheet[1][::-1]]))
    across = np.concatenate([u, u[::-1], u[:1]]) * half / 0.24
    length = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(line, axis=0), axis=1))]) / 0.24
    loft('Throw', rows, WOOL, [[(a, b) for a in across] for b in length])
    rng = np.random.default_rng(6)
    end = rows[-1][: cells + 1]
    for k in range(25):
        f = k / 24 * cells
        root = np.array([np.interp(f, range(cells + 1), end[:, axis]) for axis in range(3)])
        drop = rng.uniform(0.07, 0.085)
        sway = rng.normal(0, 0.006, 2)
        strand = [root + (0, 0.004, 0), root + (sway[0] * 0.4, -drop * 0.5, 0.004), root + (sway[0], -drop, sway[1])]
        pipe('Fringe', strand, np.array([0.004, 0.005, 0.002]), WOOL, 3)


# ====================================================================== THE CABINETS =====
def build_cabinets():
    width, height, back, front = 0.545, 0.585, FACE, 0.8
    for side in (-1, 1):
        x = side * (HALF - 0.03 - width / 2)
        depth = front - back
        middle = (front + back) / 2
        slab('CabinetFoot', (width - 0.06, 0.08, depth - 0.06), (x, 0.04, middle - 0.03), WALNUT, 0.004)
        slab('Cabinet', (width, height - 0.08, depth), (x, 0.08 + (height - 0.08) / 2, middle), WALNUT, 0.008, 'y')
        slab('CabinetTop', (width + 0.02, 0.028, depth + 0.02), (x, height + 0.014, middle + 0.01), STONE, 0.009, segments=3)
        # A reeded door in a frame, with a brass pull.
        pitch, reeds = 0.031, 15
        for k in range(reeds):
            cx = x + (k - (reeds - 1) / 2) * pitch
            half = [(cx + 0.0145 * math.cos(a), front + 0.013 * math.sin(a)) for a in np.linspace(math.pi, 0, 6)]
            rows = [[(px, y, pz) for px, pz in half] for y in (0.125, height - 0.045)]
            loft('Reed', rows, WALNUT, closed=False, smooth=60)
        slab('Pull', (0.012, 0.13, 0.014), (x - side * (width / 2 - 0.022), 0.36, front + 0.02), BRASS, 0.004, 'y')


def build_vase(x, z, y):
    """A stoneware vase of eucalyptus."""
    profile = [(0, 0), (0.05, 0), (0.078, 0.05), (0.088, 0.11), (0.074, 0.175), (0.042, 0.222), (0.036, 0.25), (0.043, 0.268), (0.035, 0.268), (0.028, 0.245), (0, 0.24)]
    turned('Vase', [(r, h) for r, h in smooth_line(profile[1:8], 22).tolist()] + [(0.035, 0.268), (0.028, 0.24), (0, 0.235)], (x, y, z), STONE, 28, 60)
    rng = np.random.default_rng(12)
    for k in range(7):
        a = k / 7 * math.tau + rng.uniform(-0.3, 0.3)
        reach, tall = rng.uniform(0.09, 0.2), rng.uniform(0.3, 0.5)
        # The wall is close behind, so the stems lean out into the room.
        out = np.array([math.cos(a) * reach, 0, abs(math.sin(a)) * reach * 0.9 - 0.02])
        start = np.array([x, y + 0.24, z])
        stem = smooth_line([start, start + out * 0.3 + (0, tall * 0.45, 0), start + out * 0.75 + (0, tall * 0.8, 0), start + out * 1.25 + (0, tall, 0)], 9)
        pipe('Stem', stem, np.linspace(0.003, 0.0012, 9), LEAF, 4)
        along = unit(np.gradient(stem, axis=0))
        soup = Soup()
        for i in range(2, 9):
            for turn in (0, math.pi):
                spin = i * 1.4 + turn + rng.uniform(-0.3, 0.3)
                side = unit(np.cross(along[i], [0.2, 0.1, 1]))
                other = np.cross(along[i], side)
                out_dir = unit(side * math.cos(spin) + other * math.sin(spin) + along[i] * 0.5)
                wide = unit(np.cross(out_dir, along[i]))
                up = np.cross(wide, out_dir)
                size = rng.uniform(0.024, 0.034) * (1.1 - 0.05 * i)
                rows = [
                    [stem[i] + out_dir * size * (0.15 + 1.75 * t) + wide * s * size * w + up * size * 0.25 * abs(s) for s in (-1, 0, 1)]
                    for t, w in ((0, 0.12), (0.3, 0.78), (0.65, 0.8), (1, 0.15))
                ]
                soup.grid(list(blender_axes(rows)), [[(0, 0)] * 3] * 4)
        c.add_part(soup.build('Leaves', LEAF))


def build_books(x, z, y):
    """Three cloth-bound books and a cup of tea on top."""
    for k, (w, h, d, material, turn) in enumerate(((0.27, 0.042, 0.2, EMERALD, 5), (0.245, 0.034, 0.18, RUST, -7), (0.215, 0.03, 0.155, OCHRE, 12))):
        spin = (0, 0, math.radians(turn))
        for part, size, lift, inset in (('Pages', (w - 0.012, h - 0.008, d - 0.012), h / 2, 0), ('Cover', (w, 0.004, d), 0.002, 0), ('Cover', (w, 0.004, d), h - 0.002, 0)):
            obj = slab(part, size, (x, y + lift, z), STONE if part == 'Pages' else material, 0.0015, segments=1)
            obj.rotation_euler = spin
        spine = slab('Spine', (0.005, h, d), (0, 0, 0), material, 0.0015, segments=1)
        spine.matrix_world = Matrix.Translation(c.T(x, y + h / 2, z)) @ Euler(spin).to_matrix().to_4x4() @ Matrix.Translation((-w / 2, 0, 0))
        y += h
    turned('Saucer', [(0, 0.003), (0.03, 0), (0.062, 0.009), (0.063, 0.012), (0.03, 0.005), (0, 0.006)], (x, y, z), STONE, 28)
    turned('Cup', [(0, 0.006), (0.022, 0.006), (0.036, 0.03), (0.04, 0.06), (0.037, 0.06), (0.033, 0.032), (0.018, 0.012), (0, 0.011)], (x, y, z), STONE, 28)
    handle = [(x + 0.036 + 0.022 * math.sin(t), y + 0.036 + 0.017 * math.cos(t), z) for t in np.linspace(0.1, math.pi - 0.1, 9)]
    pipe('Handle', handle, 0.0035, STONE, 6)


# ============================================================================ LIGHT ======
def seen_faces(obj, blockers):
    """The faces of a mesh that a visitor could see, standing in the shop or sitting on the bench."""
    verts, faces = [], []
    for other in blockers:
        start = len(verts)
        verts += [v.co.copy() for v in other.data.vertices]
        faces += [[start + i for i in face.vertices] for face in other.data.polygons]
    tree = BVHTree.FromPolygons(verts, faces)
    eyes = [(x, y, z) for x in (0, -3.2, 3.2, -1.6, 1.6) for y in (1.7, 1.2, 2.1) for z in (2.2, 1.35, 3.8)]
    eyes = [Vector(c.T(*eye)) for eye in eyes + [(x, 1.25, 0.75) for x in (-0.72, 0, 0.72)]]
    seen = []
    for face in obj.data.polygons:
        corners = [obj.data.vertices[i].co for i in face.vertices]
        points = [face.center] + [corner.lerp(face.center, 0.1) for corner in corners]
        points = [point + face.normal * 0.0008 for point in points]
        facing = [eye for eye in eyes if (eye - face.center).dot(face.normal) > 0]
        seen.append(any(tree.ray_cast(point, eye - point, (eye - point).length)[0] is None for eye in facing for point in points))
    return seen


def unwrap(wall, seat, lamp):
    """The "Light" UVs. The slatted wall is one flat projection in an image of its own. Everything
    else shares an image, in which faces that nobody can see get no room."""
    for obj in (wall, seat):
        obj.data.uv_layers.active = obj.data.uv_layers.new(name='Light')
    points = np.array([v.co for v in wall.data.vertices])
    low, span = points.min(0), np.ptp(points, axis=0)
    for loop in wall.data.loops:
        p = (points[loop.vertex_index] - low) / span
        wall.data.uv_layers['Light'].data[loop.index].uv = (0.002 + 0.996 * p[0], 0.002 + 0.996 * p[2])

    seen = seen_faces(seat, (wall, seat, lamp))
    bpy.ops.object.select_all(action='DESELECT')
    seat.select_set(True)
    bpy.context.view_layer.objects.active = seat
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    seat.data.polygons.foreach_set('select', seen)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(margin_method='FRACTION', margin=0.0025, rotate=True, shape_method='CONCAVE')
    bpy.ops.object.mode_set(mode='OBJECT')
    layer = seat.data.uv_layers['Light'].data
    for face, visible in zip(seat.data.polygons, seen):
        for loop in face.loop_indices:
            u, v = layer[loop].uv
            layer[loop].uv = (0.004 + 0.994 * u, 0.004 + 0.994 * v) if visible else (0.001, 0.001)
    print(f'{sum(seen)} of {len(seen)} faces can be seen')


def bleed(pixels, covered, steps=10):
    """Spread the baked colours a little past the edges of each island, so that no seams show."""
    pixels, covered = pixels * covered[..., None], covered.astype(float)
    for _ in range(steps):
        total, weight = np.zeros_like(pixels), np.zeros_like(covered)
        for shift, axis in ((1, 0), (-1, 0), (1, 1), (-1, 1)):
            total += np.roll(pixels, shift, axis)
            weight += np.roll(covered, shift, axis)
        fill = (covered == 0) & (weight > 0)
        pixels[fill] = total[fill] / weight[fill][:, None]
        covered[fill] = 1
    pixels[covered == 0] = pixels[covered > 0].mean(0)
    return pixels


def glow_material(name, strength):
    mat = c.hex_material(name, '#000000', 1, emission='#ffcf8c')
    next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Emission Strength'].default_value = strength
    return mat


def bake(wall, seat, lamp):
    """Bake occlusion and lamplight into the "Light" UVs, and plug both into the materials."""
    scene = bpy.context.scene
    engine, world = scene.render.engine, scene.world
    scene.render.engine = 'CYCLES'
    dark = bpy.data.worlds.new('Dark')
    dark.use_nodes = True
    next(n for n in dark.node_tree.nodes if n.type == 'BACKGROUND').inputs['Strength'].default_value = 0
    dark.light_settings.distance = 0.7
    scene.world = dark

    # Stand-ins for the shop's floor and wall, and the strip lights that nobody sees.
    matte = c.hex_material('Room', '#b08a66', 1)
    helpers = [c.cube('Floor', (7, 0.02, 4), (0, -0.01, 2), matte), c.cube('Wall', (7, 4.4, 0.02), (0, 2.2, -0.01), matte)]
    sign_x, sign_y, width, height = SIGN
    ring = rounded_rectangle(width - 0.09, height - 0.09, height / 2 - 0.045, 14)
    helpers.append(pipe('Halo', [(sign_x + px, sign_y + py, FACE + 0.055) for px, py in ring], 0.006, glow_material('HaloLight', 26), 6, closed=True))
    helpers.append(c.cube('Wash', (HALF * 2 - 0.12, 0.012, 0.02), (0, TOP - 0.056, FACE + 0.052), glow_material('WashLight', 20)))
    # The globes light the wall; the lettering is much dimmer.
    lamp.data.materials.clear()
    for strength in (13, 3.5):
        lamp.data.materials.append(glow_material('LampLight', strength))
    for face in lamp.data.polygons:
        face.material_index = int(abs(face.center.x) < width / 2)

    group_tree = bpy.data.node_groups.get('glTF Material Output') or bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
    if not group_tree.interface.items_tree:  # the glTF exporter reads occlusion from a group with this name
        group_tree.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
    for name, obj, size in (('Wall', wall, (1536, 768)), ('Seat', seat, (2048, 2048))):
        pictures = {}
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        obj.data.uv_layers.active = obj.data.uv_layers['Light']
        for kind, samples in SAMPLES.items():
            scene.cycles.samples = samples
            target = bpy.data.images.new('BakeTarget', *size, alpha=True, float_buffer=True, is_data=True)
            for material in obj.data.materials:
                node = material.node_tree.nodes.new('ShaderNodeTexImage')
                node.name, node.image = 'BakeTarget', target
                material.node_tree.nodes.active = node
            options = {'type': 'AO'} if kind == 'Shade' else {'type': 'DIFFUSE', 'pass_filter': {'DIRECT', 'INDIRECT', 'COLOR'}}
            bpy.ops.object.bake(**options, margin=0, uv_layer='Light', use_clear=True)
            for material in obj.data.materials:
                material.node_tree.nodes.remove(material.node_tree.nodes['BakeTarget'])
            pixels = np.empty(size[0] * size[1] * 4, np.float32)
            target.pixels.foreach_get(pixels)
            bpy.data.images.remove(target)
            pixels = pixels.reshape(size[1], size[0], 4).astype(float)
            pictures[kind] = bleed(pixels[..., :3], pixels[..., 3] > 0)
        shade = image(f'{name}Shade', np.repeat(pictures['Shade'].mean(2, keepdims=True), 3, 2) ** 1.15, True)
        glow = image(f'{name}Glow', to_srgb(np.clip(pictures['Glow'], 0, 1)))
        for material in obj.data.materials:
            nodes, links = material.node_tree.nodes, material.node_tree.links
            bsdf = next(n for n in nodes if n.type == 'BSDF_PRINCIPLED')
            occlusion = nodes.new('ShaderNodeGroup')
            occlusion.node_tree = group_tree
            uv = nodes.new('ShaderNodeUVMap')
            uv.uv_map = 'Light'
            for picture, socket in ((shade, occlusion.inputs['Occlusion']), (glow, bsdf.inputs['Emission Color'])):
                tex = nodes.new('ShaderNodeTexImage')
                tex.image = picture
                links.new(uv.outputs[0], tex.inputs[0])
                links.new(tex.outputs['Color'], socket)
            bsdf.inputs['Emission Strength'].default_value = 1

    for helper in helpers:
        bpy.data.objects.remove(helper)
    c.parts = []
    lamp.data.materials.clear()
    lamp.data.materials.append(LAMP)
    for face in lamp.data.polygons:
        face.material_index = 0
    scene.render.engine, scene.world = engine, world
    bpy.data.worlds.remove(dark)


# ============================================================================ BUILD ======
build_wall()
build_sign()
build_sconces()
build_banquette()
build_throw()
build_pillows()
build_cabinets()
CABINET_X, CABINET_TOP = HALF - 0.03 - 0.2725, 0.613
build_vase(-CABINET_X - 0.03, 0.47, CABINET_TOP)
build_books(CABINET_X, 0.53, CABINET_TOP)

for obj in c.parts:
    if obj.data.uv_layers.get('UVMap') is None or 'grain' in obj:
        project_uvs(obj)
    for layer in list(obj.data.uv_layers)[1:]:
        obj.data.uv_layers.remove(layer)
    obj.data.uv_layers[0].name = 'UVMap'


def join(name, objects):
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if len(objects) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = joined.data.name = name
    return joined


sorted_parts = {'Slats': [], 'Lamp': [], 'Seat': []}
for obj in c.parts:
    sorted_parts.get(obj.data.materials[0].name, sorted_parts['Seat']).append(obj)
slats, lamp, seat = (join(f'shop-nook-{name}', parts) for name, parts in sorted_parts.items())
c.parts = []
unwrap(slats, seat, lamp)
bake(slats, seat, lamp)

# One mesh per material.
bpy.ops.object.select_all(action='DESELECT')
seat.select_set(True)
bpy.context.view_layer.objects.active = seat
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.separate(type='MATERIAL')
bpy.ops.object.mode_set(mode='OBJECT')
nook = [slats, lamp, *bpy.context.selected_objects]
for obj in nook:
    obj.name = obj.data.name = f'shop-nook-{obj.active_material.name}'
    obj.data.uv_layers.active = obj.data.uv_layers['UVMap']

bpy.ops.object.select_all(action='DESELECT')
for obj in nook:
    obj.select_set(True)
glb_path.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(glb_path),
    export_format='GLB',
    export_yup=True,
    use_selection=True,
    export_image_format='WEBP',
    export_image_quality=76,
)
total = 0
for obj in nook:
    obj.data.calc_loop_triangles()
    total += len(obj.data.loop_triangles)
    print(f'{obj.name}: {len(obj.data.loop_triangles)} triangles')
print(f'Exported {glb_path} ({total} triangles, {glb_path.stat().st_size / 1024:.0f} KB)')
if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
