"""Builds the C.A. medallions sold in the shop, modelled from product photographs.

    blender --background --python blender/make_medallions.py -- public/ca-logo.png public/models/shop/medallions.glb blender/medallions.blend

A medallion is a coin with a rounded rim and raised lettering on both faces. The aged look comes from
a texture made here for each face: the metal darkens where polish does not reach, close around the
lettering and along the rim. The green coin has enamel between its rings.

Conventions
- Every medallion is a node in one GLB, and config/shop.json picks one with `medallions.glb#name`.
  They share the meshes they have in common.
- A coin has a radius of 500 units, y up, measured from the photographs after undoing their
  perspective. `U` scales it to 0.32 m across (the size the shop displays things at).
- The side that tells the medallions apart faces +z. The other side carries the C.A. logo, traced
  from public/ca-logo.png, whose proportions match the coin's.
- Rebuilding needs the lettering fonts below; the finished models do not.
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
import numpy as np  # noqa: E402
from outlines import Lettering, area, circle, fill, first_font, rasterize, trace_image  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :]
logo_path = Path(argv[0]).resolve()
glb_path = Path(argv[1])
blend_path = argv[2] if len(argv) > 2 else None

U = 0.16 / 500
FIELD = 31  # height of the flat field above the middle of the coin
RELIEF = 38  # height of the lettering
RIM = 470  # where the field meets the rim
CENTRE = 199  # the ring round the year
LOGO_RING = 316  # the ring round the C.A. monogram and the triple spiral

c.reset()
SUPPLEMENTAL = '/System/Library/Fonts/Supplemental/'
REGULAR = Lettering(first_font(SUPPLEMENTAL + 'Arial.ttf'), resolution=2, weight=0.015)
NARROW = Lettering(first_font(SUPPLEMENTAL + 'Arial Narrow.ttf'), resolution=2, weight=0.01)
BOLD = Lettering(first_font(SUPPLEMENTAL + 'Arial Bold.ttf'), resolution=2, weight=0.02)
DIGITS = Lettering(first_font(SUPPLEMENTAL + 'Arial Bold.ttf'), resolution=8)
ROUNDED = Lettering(first_font(SUPPLEMENTAL + 'Arial Bold.ttf'), resolution=2)


def bend(cx, cy, rx, ry, start, end, steps=5):
    """Points along a quarter of an ellipse, for the corners of the drawn letters."""
    angles = [math.radians(start + (end - start) * k / steps) for k in range(steps + 1)]
    return [(cx + rx * math.cos(a), cy + ry * math.sin(a)) for a in angles]


# "Eternally Grateful" is set in a face whose E, F, G and L are rounded. Capitals are 1 unit high.
ROUNDED.drawn = {
    'E': [
        [(0.86, 0), *bend(0.48, 0.42, 0.4, 0.42, 270, 180), *bend(0.48, 0.58, 0.4, 0.42, 180, 90), (0.86, 1), (0.86, 0.79)]
        + [*bend(0.5, 0.62, 0.19, 0.17, 90, 175, 3), (0.8, 0.605), (0.8, 0.395), *bend(0.5, 0.38, 0.19, 0.17, 185, 270, 3), (0.86, 0.21)]
    ],
    'F': [
        [(0.08, 0), *bend(0.46, 0.6, 0.38, 0.4, 180, 90), (0.84, 1), (0.84, 0.79), *bend(0.48, 0.62, 0.16, 0.17, 90, 175, 3)]
        + [(0.76, 0.605), (0.76, 0.395), (0.32, 0.395), (0.32, 0)]
    ],
    'L': [
        [(0.08, 1), *bend(0.44, 0.38, 0.36, 0.38, 180, 270), (0.78, 0), (0.78, 0.21), *bend(0.48, 0.38, 0.16, 0.17, 270, 180, 3), (0.32, 1)]
    ],
    'G': [
        [(0.96, 1), *bend(0.52, 0.56, 0.44, 0.44, 90, 180), *bend(0.52, 0.44, 0.44, 0.44, 180, 270), (0.98, 0), (0.98, 0.56), (0.55, 0.56)]
        + [(0.55, 0.37), (0.75, 0.37), (0.75, 0.21), *bend(0.52, 0.44, 0.2, 0.23, 270, 180, 4), *bend(0.52, 0.56, 0.2, 0.23, 180, 90, 4), (0.96, 0.79)]
    ],
}


# ====================================================================== THE DESIGNS =======
def ring(radius, half=4.5):
    return [circle(radius + half, steps=80), circle(radius - half, steps=80)]


def prayer():
    """The Serenity Prayer, read across the ring in the middle."""
    design = ring(CENTRE)
    for y, *phrases in (
        (412, ('GOD', -4, 143)),
        (335, ('GRANT ME', 0, 347)),
        (252, ('THE SERENITY TO', -3, 531)),
        (168, ('ACCEPT', -286, 218), ('THINGS', 274, 222)),
        (72, ('I CANNOT', -327, 236), ('CHANGE,', 326, 236)),
        (-20, ('COURAGE', -335, 233), ('TO', 316, 68)),
        (-112, ('CHANGE', -320, 226), ('THINGS', 322, 214)),
        (-202, ('I CAN, AND', -252, 276), ('WISDOM', 264, 242)),
        (-280, ('TO KNOW THE', 0, 450)),
        (-360, ('DIFFERENCE', 2, 391)),
    ):
        for text, x, width in phrases:
            design += move(REGULAR.line(text, 46, width, y, spacing=0.05), x)
    return design


def year(number):
    design = BOLD.arc('COCAINE', 38, 158, 143, 37, stretch=0.9)
    design += BOLD.arc('ANONYMOUS', 38, 158, 197, 343, stretch=0.9)
    return design + DIGITS.line(str(number), 176, y=2, stretch=0.98)


def principles():
    design = []
    for y, *phrases in (
        (320, ('HONESTY', 0, 290)),
        (215, ('HOPE', -117, 165), ('FAITH', 109, 170)),
        (110, ('COURAGE', -194, 297), ('INTEGRITY', 175, 330)),
        (5, ('WILLINGNESS', -177, 418), ('HUMILITY', 234, 292)),
        (-98, ('LOVE', -244, 148), ('FORGIVENESS', 100, 423)),
        (-200, ('DISCIPLINE', -216, 343), ('AWARENESS', 196, 371)),
        (-302, ('SERVICE', -5, 255)),
    ):
        for text, x, width in phrases:
            design += move(NARROW.line(text, 62, width, y, spacing=0.05), x)
    return design


def grateful():
    design = ring(LOGO_RING) + [triskele()]
    design += ROUNDED.arc('ETERNALLY', 84, 392, 147.5, 31.5, stretch=0.95)
    design += ROUNDED.arc('GRATEFUL', 84, 390, 214.5, 330, stretch=0.95)
    return design


def triskele():
    """The triple spiral. One arm, traced from the product artwork, is repeated at every third of a
    turn: in along its outer edge, round the tip and back out along its inner edge."""
    outer = [(49, -63), (66, -112), (67, -152), (50, -210), (19, -246), (-25, -265), (-75, -267), (-121, -248)]
    outer += [(-155, -210), (-173, -163), (-164, -113), (-125, -80), (-77, -66), (-23, -78), (-3, -103), (4, -143)]
    outer += [(-3, -177), (-23, -200), (-57, -208), (-93, -197), (-112, -170), (-115, -145), (-103, -134), (-83, -129), (-60, -132)]
    inner = [(-49, -143), (-57, -149), (-78, -148), (-94, -155), (-95, -168), (-83, -180), (-57, -186), (-32, -179)]
    inner += [(-17, -160), (-15, -146), (-21, -122), (-36, -102), (-60, -90), (-87, -88), (-120, -98), (-141, -124)]
    inner += [(-150, -156), (-143, -190), (-127, -215), (-95, -234), (-60, -237), (-18, -226), (18, -192), (39, -150), (33, -95), (0, -49)]
    knots = []
    for turn in (0, -120, -240):
        cs, sn = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        knots += [(x * cs - y * sn, x * sn + y * cs) for x, y in outer + inner]
    # A smooth curve through the knots (centripetal Catmull-Rom).
    points = []
    for i in range(len(knots)):
        p = [np.array(knots[(i + j) % len(knots)]) for j in (-1, 0, 1, 2)]
        t = [0.0]
        for a, b in zip(p, p[1:]):
            t.append(t[-1] + math.sqrt(math.dist(a, b)))
        steps = max(2, round(math.dist(p[1], p[2]) / 13))
        for k in range(steps):
            s = t[1] + (t[2] - t[1]) * k / steps
            a = [(t[j + 1] - s) / (t[j + 1] - t[j]) * p[j] + (s - t[j]) / (t[j + 1] - t[j]) * p[j + 1] for j in range(3)]
            b = [(t[j + 2] - s) / (t[j + 2] - t[j]) * a[j] + (s - t[j]) / (t[j + 2] - t[j]) * a[j + 1] for j in range(2)]
            q = (t[2] - s) / (t[2] - t[1]) * b[0] + (s - t[1]) / (t[2] - t[1]) * b[1]
            points.append((float(q[0]), float(q[1])))
    return points


def logo():
    """The C.A. logo without its outermost ring, whose place the rim takes."""
    loops, _ = trace_image(logo_path, 0.45, tolerance=0.7)
    loops.sort(key=lambda loop: -abs(area(loop)))
    xs, ys = [x for x, _ in loops[0]], [y for _, y in loops[0]]
    cx, cy, k = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, 1000 / (max(xs) - min(xs))
    return [[((x - cx) * k, (y - cy) * k) for x, y in loop] for loop in loops[2:]]


def move(loops, dx):
    return [[(x + dx, y) for x, y in loop] for loop in loops]


# ====================================================================== THE METAL =========
BRONZE = np.array([0xA0, 0x97, 0x72]) / 255
GOLD = np.array([0xC0, 0x9A, 0x55]) / 255
ENAMEL = np.array([0x0B, 0x4A, 0x2C]) / 255


def blur(image, sigma):
    """A Gaussian blur; `sigma` is in pixels, one per axis (rows, columns)."""
    for axis, s in enumerate(sigma):
        reach = math.ceil(3 * s)
        weights = np.exp(-0.5 * (np.arange(-reach, reach + 1) / s) ** 2)
        padded = np.pad(image, [(reach, reach) if a == axis else (0, 0) for a in (0, 1)], mode='edge')
        image = np.apply_along_axis(np.convolve, axis, padded, weights / weights.sum(), mode='valid')
    return image


def field_material(name, design, tint, size, extent, seed=1, rough=0.42, metallic=0.2):
    """Metal for the flat field under a design, covering the square `extent` units from the centre."""
    rng = np.random.default_rng(seed)
    unit = size / (2 * extent)
    x = ((np.arange(size) + 0.5) / size * 2 - 1) * extent
    x, y = np.meshgrid(x, x)
    raised = rasterize(design, size, extent).astype(float)
    near, wide = blur(raised, (5 * unit,) * 2), blur(raised, (15 * unit,) * 2)
    shade = 1.1 * near + 0.5 * wide
    if extent > CENTRE + 50:
        shade += 0.6 * np.exp(-(((RIM - np.hypot(x, y)) / 9) ** 2))
    # Fine grain, brushed slightly along one direction.
    grain = blur(rng.standard_normal((size, size)), (0.6, 7))
    colour = np.clip(1 - 0.92 * shade, 0.16, 1) * (1 + 0.045 * grain / grain.std())
    pixels = np.ones((size, size, 4), dtype=np.float32)
    pixels[..., :3] = np.clip(colour[..., None] * tint(x, y), 0, 1)
    image = bpy.data.images.new(name, size, size)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    material = c.hex_material(name, '#ffffff', rough, metallic=metallic)
    nodes = material.node_tree.nodes
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    material.node_tree.links.new(texture.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    return material


def enamel(x, y):
    """Dark green, with the soft sheen that the ridged metal below it gives in the photographs."""
    sheen = 0.5 + 0.5 * np.cos(2 * (np.arctan2(y, x) - math.radians(112)))
    return ENAMEL * (0.75 + 0.9 * sheen[..., None] ** 6)


# ====================================================================== THE PIECES ========
def field(name, inner, outer, material, extent, turned=False, steps=96):
    """The flat face between two radii. An `inner` radius of 0 gives a disc."""
    side = -1 if turned else 1
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new('UVMap')

    def loop_of(radius):
        return [(radius * math.cos(math.tau * k / steps), radius * math.sin(math.tau * k / steps)) for k in range(steps)]

    def face(points):
        # On the back, x runs the other way, which also keeps the face pointing outward.
        made = bm.faces.new([bm.verts.new(c.T(side * x * U, y * U, side * FIELD * U)) for x, y in points])
        for corner, (x, y) in zip(made.loops, points):
            corner[layer].uv = (x / extent / 2 + 0.5, y / extent / 2 + 0.5)

    rim = loop_of(outer)
    if inner:
        hole = loop_of(inner)
        for k in range(steps):
            j = (k + 1) % steps
            face([hole[k], rim[k], rim[j], hole[j]])
    else:
        face(rim)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    c.add_part(obj)


def relief(design, metal, turned=False, bevel=0.7):
    fill('Relief', design, FIELD - 1, RELIEF, metal, bevel=bevel, scale=U, turned=turned, open_back=True)


def edge(metal):
    """The rim, which stands a little above the lettering and is rounded over."""
    half = [(RIM - 3, FIELD - 1), (RIM + 3, FIELD + 7), (RIM + 9, 42), (RIM + 16, 43), (RIM + 23, 40), (498, 33), (500, 24)]
    profile = half + [(r, -z) for r, z in reversed(half)]
    steps = 112
    bm = bmesh.new()
    loops = [
        [bm.verts.new(c.T(r * math.cos(math.tau * k / steps) * U, r * math.sin(math.tau * k / steps) * U, z * U)) for r, z in profile]
        for k in range(steps)
    ]
    for a, b in zip(loops, loops[1:] + loops[:1]):
        for k in range(len(profile) - 1):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    obj = c.bmesh_object('Edge', bm, [metal])
    # The ring is open on the inside, so make sure it was not turned inside out.
    outermost = max(obj.data.polygons, key=lambda p: math.hypot(p.center.x, p.center.z))
    if outermost.normal.dot(outermost.center) < 0:
        obj.data.flip_normals()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(60))
    c.add_part(obj)


# The hall has little for metal to reflect, so fully metallic coins would look black on the shelf.
BRONZE_HIGH = c.hex_material('Bronze', '#d9d1ab', 0.36, metallic=0.2)
GOLD_HIGH = c.hex_material('Gold', '#e6c47e', 0.34, metallic=0.2)
LOGO = logo()


def bronze_field(name, design):
    return field_material(name, design, lambda x, y: BRONZE, 1024, RIM)


def plain_face(name, design, turned=False, bevel=0.7):
    field(name, 0, RIM, bronze_field(name, design), RIM, turned)
    relief(design, BRONZE_HIGH, turned, bevel)


def bronze_back():
    plain_face('LogoField', LOGO, turned=True, bevel=1.5)
    edge(BRONZE_HIGH)


def prayer_face():
    design = prayer()
    field('PrayerField', CENTRE, RIM, bronze_field('PrayerField', design), RIM)
    relief(design, BRONZE_HIGH)


def year_face(number):
    design = year(number)
    name = f'YearField{number}'
    # The ring belongs to the prayer, but it darkens the metal on this side of it too.
    material = field_material(name, design + ring(CENTRE), lambda x, y: BRONZE, 512, CENTRE + 5, seed=number + 1)
    field(name, 0, CENTRE, material, CENTRE + 5, steps=64)
    relief(design, BRONZE_HIGH)


def green_face(name, design, turned):
    gold = field_material(name + 'Gold', design, lambda x, y: GOLD, 768, LOGO_RING + 5)
    green = field_material(name + 'Enamel', design, enamel, 1024, RIM, rough=0.2, metallic=0.1)
    field(name + 'Gold', 0, LOGO_RING, gold, LOGO_RING + 5, turned)
    field(name + 'Enamel', LOGO_RING, RIM, green, RIM, turned)
    relief(design, GOLD_HIGH, turned, bevel=1.5)


def green_coin():
    green_face('Grateful', grateful(), False)
    green_face('GreenLogo', LOGO, True)
    edge(GOLD_HIGH)


# ====================================================================== THE MEDALLIONS ====
count = 0


def medallion(name, *meshes):
    global count
    root = bpy.data.objects.new(name, None)
    root.empty_display_size = 0.02
    root.location = c.T(count * 0.36, 0, 0)
    bpy.context.collection.objects.link(root)
    count += 1
    for mesh in meshes:
        obj = bpy.data.objects.new(f'{name}-{mesh.name}', mesh)
        obj.parent = root
        bpy.context.collection.objects.link(obj)


back = c.shared_mesh('bronze-back', bronze_back)
serenity = c.shared_mesh('serenity', prayer_face)
for number in range(1, 6):
    centre = c.shared_mesh(f'year-{number}', year_face, number)
    medallion(f'serenity-{number}-year' + 's' * (number > 1), back, serenity, centre)
medallion('principles', back, c.shared_mesh('principles-face', plain_face, 'PrinciplesField', principles()))
medallion('eternally-grateful', back, c.shared_mesh('grateful-face', plain_face, 'GratefulField', grateful(), False, 1.5))
medallion('eternally-grateful-green', c.shared_mesh('green', green_coin))

bpy.ops.export_scene.gltf(
    filepath=str(glb_path), export_format='GLB', export_apply=True, export_yup=True, export_image_format='JPEG', export_jpeg_quality=82
)
print('Exported', glb_path)
if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend_path).resolve()), compress=True)
