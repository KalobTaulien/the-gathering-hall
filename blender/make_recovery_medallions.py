"""Builds the coloured recovery medallions sold in the shop, modelled from product photographs.

    blender --background --python blender/make_recovery_medallions.py -- public/ca-logo.png public/models/shop/recovery-medallions.glb blender/recovery-medallions.blend

Every one is the same gold coin with enamel in a different colour. The C.A. logo is on the front with
the year in Roman numerals at each quarter, and the Serenity Prayer on the back round the year.

Conventions
- Every medallion is a node in one GLB, and config/shop.json picks one with
  `recovery-medallions.glb#name`. The name is the colour. COLOURS below sets the year it shows, so a
  colour can be had in any year from 1 to 50.
- The coin itself, its units and its rim are in coins.py. The front faces +z.
- The enamel's colours are painted on the vertices, over one grey texture per side that darkens the
  enamel beside the lettering. So a new colour adds almost nothing to the file. Camouflage alone has
  textures of its own, for the pattern.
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
from coins import FIELD, RIM, U, blur, edge, field_material, logo, medallion, move, relief, ring  # noqa: E402
from outlines import Lettering, circle, first_font  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :]
logo_path = Path(argv[0]).resolve()
glb_path = Path(argv[1])
blend_path = argv[2] if len(argv) > 2 else None

MONOGRAM_RING = 239  # the ring round the C.A. monogram
WORDS_RING = 347  # the ring round "Hope, Faith, Courage"
PRAYER_RING = 350  # the ring round the prayer
YEAR_RING = 125  # the ring round the year

c.reset()
SUPPLEMENTAL = '/System/Library/Fonts/Supplemental/'
SANS = Lettering(first_font(SUPPLEMENTAL + 'Arial.ttf'), resolution=2, weight=0.015)
SLAB = Lettering(first_font(SUPPLEMENTAL + 'Rockwell.ttc'), resolution=2, weight=0.025)
SERIF = Lettering(first_font(SUPPLEMENTAL + 'SuperClarendon.ttc'), resolution=3, weight=0.03)
DIGITS = Lettering(first_font(SUPPLEMENTAL + 'Times New Roman Bold.ttf'), resolution=6)


# ====================================================================== THE DESIGNS =======
def roman(number):
    text = ''
    for value, letters in ((50, 'L'), (40, 'XL'), (10, 'X'), (9, 'IX'), (5, 'V'), (4, 'IV'), (1, 'I')):
        text += letters * (number // value)
        number %= value
    return text


def numerals(number):
    """The year at each quarter, standing outward. Long numbers are squeezed into the same room."""
    text = roman(number)
    line = SLAB.line(text, 85, y=403, stretch=0.92, spacing=0.05)
    xs = [x for loop in line for x, _ in loop]
    squeeze = min(1, 104 / (max(xs) - min(xs)))
    line = [[(x * squeeze, y) for x, y in loop] for loop in line]
    design = []
    for cs, sn in ((1, 0), (0, 1), (-1, 0), (0, -1)):
        design += [[(x * cs - y * sn, x * sn + y * cs) for x, y in loop] for loop in line]
    return design


def prayer():
    design = ring(PRAYER_RING) + ring(YEAR_RING)
    for word, start, end in (
        ('GIVING', 115, 66.5), ('BACK', 62.5, 25), ('WHAT', 20, -17.5), ('WAS', -22, -50), ('SO', -55, -73),
        ('FREELY', -77, -125.5), ('GIVEN', -130, -172.5), ('TO', -176.5, -194.5), ('US.', -198.5, -221),
    ):  # fmt: skip
        design += SANS.arc(word, 68, 404, start, end, stretch=0.9)
    for y, *phrases in (
        (298, ('GOD', 0, 107)),
        (226, ('GRANT ME THE', 1, 373)),
        (152, ('SERENITY TO ACCEPT THE', 1, 560)),
        (71, ('THINGS I', -227, 180), ('CANNOT', 236, 175)),
        (-4, ('CHANGE,', -245, 177), ('COURAGE', 240, 197)),
        (-80, ('TO CHANGE', -223, 211), ('THE THINGS', 225, 216)),
        (-161, ('I CAN, AND THE WISDOM', 4, 570)),
        (-228, ('TO KNOW THE', 3, 352)),
        (-295, ('DIFFERENCE', 3, 284)),
    ):
        for text, x, width in phrases:
            design += move(SANS.line(text, 38, width, y, spacing=0.05), x)
    return design


def year(number):
    return DIGITS.line(str(number), 115, stretch=0.98)


def logo_face():
    """The monogram is the logo's own. The words sit closer to it here than in the logo."""
    scale = MONOGRAM_RING / 316  # the logo's own ring
    inner = [loop for loop in logo(logo_path) if max(math.hypot(x, y) for x, y in loop) < 305]
    design = ring(MONOGRAM_RING) + ring(WORDS_RING) + [[(x * scale * 0.945 - 6.5, y * scale - 14) for x, y in loop] for loop in inner]
    design += SERIF.arc('HOPE', 62, 292, 176, 116.5, stretch=0.86)
    design += SERIF.arc('FAITH', 62, 292, 74, 4.5, stretch=0.86)
    design += SERIF.arc('COURAGE', 62, 292, 215.5, 324.5, stretch=0.86)
    mark = [circle(13, steps=24), circle(10.5, steps=24)] + SANS.line('R', 13)
    angle = math.radians(-26.5)
    return design + [[(x + 292 * math.cos(angle), y + 292 * math.sin(angle)) for x, y in loop] for loop in mark]


# ====================================================================== THE ENAMEL ========
def rgb(colour):
    return np.array([int(colour[i : i + 2], 16) for i in (1, 3, 5)]) / 255


def blend(stops, at):
    """The colour at one point along a list of (position, colour) stops."""
    where = [position for position, _ in stops]
    return np.array([np.interp(at, where, channel) for channel in zip(*(rgb(colour) for _, colour in stops))])


# The bands of enamel: for each, its radii, how many rings of vertices it needs and its texture.
FRONT_OUTER, FRONT_INNER = (WORDS_RING, RIM, 1), (0, WORDS_RING, 1)
BACK_OUTER, BACK_INNER, BACK_CENTRE = (PRAYER_RING, RIM, 1), (YEAR_RING, PRAYER_RING, 6), (0, YEAR_RING, 5)


def band(name, radii, colour, material, turned=False, steps=96):
    """A flat ring of enamel. `colour(radius, degrees)` gives its colour at each vertex."""
    inner, outer, rings = radii
    side = -1 if turned else 1
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    paint = bm.loops.layers.float_color.new('Color')

    def face(points):
        corners = [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for r, a in points]
        # On the back, x runs the other way, which also keeps the face pointing outward.
        made = bm.faces.new([bm.verts.new(c.T(side * x * U, y * U, side * FIELD * U)) for x, y in corners])
        for corner, (x, y), (r, a) in zip(made.loops, corners, points):
            corner[uv].uv = (x / RIM / 2 + 0.5, y / RIM / 2 + 0.5)
            corner[paint] = (*(c.srgb_to_linear(v) for v in colour(r, a % 360)), 1)

    for i in range(rings):
        r0, r1 = (inner + (outer - inner) * j / rings for j in (i, i + 1))
        for k in range(steps):
            a0, a1 = 360 * k / steps, 360 * (k + 1) / steps
            face([(r0, a0), (r1, a0), (r1, a1)] + ([(r0, a1)] if r0 else []))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    c.add_part(obj)


def painted(material):
    """Multiply a material's texture by the colours on the vertices."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    base = nodes['Principled BSDF'].inputs['Base Color']
    texture = base.links[0].from_socket
    paint = nodes.new('ShaderNodeVertexColor')
    paint.layer_name = 'Color'
    mix = nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    a, b = (socket for socket in mix.inputs if socket.type == 'RGBA')
    links.new(texture, a)
    links.new(paint.outputs['Color'], b)
    links.new(next(socket for socket in mix.outputs if socket.type == 'RGBA'), base)
    return material


def camouflage(x, y):
    """Blobs in greens and tans, a little wider than they are high."""
    rng = np.random.default_rng(12)
    colours = [rgb(colour) for colour in ('#d5dcc4', '#aeb081', '#83855a', '#666a42')]
    pattern = np.broadcast_to(colours[0], (*x.shape, 3)).copy()
    for colour, share in zip(colours[1:], (0.46, 0.27, 0.1)):
        noise = blur(rng.standard_normal(x.shape), (34, 62))
        noise += 0.35 * blur(rng.standard_normal(x.shape), (13, 20)) * (noise.std() * 46)
        edge_at = np.quantile(noise, 1 - share)
        inside = np.clip((noise - edge_at) / (noise.std() * 0.05) + 0.5, 0, 1)[..., None]
        pattern = pattern * (1 - inside) + colour * inside
    return pattern


def grey(x, y):
    return np.full(3, 0.95)


ENAMEL = {'rough': 0.24, 'metallic': 0.05, 'depth': 0.55, 'grain': (0.8, 0.8)}
FRONT_DESIGN, BACK_DESIGN = logo_face(), prayer()
FRONT = painted(field_material('EnamelFront', FRONT_DESIGN, grey, 1024, RIM, seed=1, **ENAMEL))
BACK = painted(field_material('EnamelBack', BACK_DESIGN, grey, 1024, RIM, seed=2, **ENAMEL))
CAMOUFLAGE_FRONT = field_material('CamouflageFront', FRONT_DESIGN + numerals(12), camouflage, 1024, RIM, seed=3, **ENAMEL)
CAMOUFLAGE_BACK = field_material('CamouflageBack', BACK_DESIGN, camouflage, 1024, RIM, seed=4, **ENAMEL)
GOLD = c.hex_material('Gold', '#e6c47e', 0.34, metallic=0.2)

# Every colour: the year it shows, then its enamel. `outer` is the band outside the words: one
# colour, or stops by angle (degrees anticlockwise from the right) for the ones with a sheen.
# `inner` is the front's middle. On the back, `edge` is the outer band, and `glow` and `centre` run
# outward from the ring round the year and from the middle of the year. They follow `inner` when left out.
COLOURS = {
    'emerald': {
        'year': 2,
        'outer': [(0, '#2a4a4c'), (15, '#28484a'), (45, '#47686c'), (72, '#64868a'), (90, '#9ab6b2'), (108, '#d2ecd8')]
        + [(119, '#5aa586'), (130, '#2f7c62'), (145, '#7d9da4'), (165, '#5d7a80'), (185, '#2a474a'), (210, '#2c4c4e')]
        + [(240, '#688a92'), (258, '#517f78'), (270, '#2f7f62'), (288, '#c4e4cc'), (302, '#8db4ae'), (325, '#4c6c70')]
        + [(345, '#1f3f42'), (360, '#2a4a4c')],
        'inner': '#173a3a',
        'edge': '#1c4a44',
        'glow': ['#5f9886', '#356a5c', '#1c4a44'],
        'centre': ['#86c0a8', '#3f7d6a', '#1a453e'],
    },
    'titanium': {
        'year': 1,
        'outer': [(0, '#6f8faa'), (25, '#94b6cc'), (45, '#7c9cb8'), (62, '#3f5268'), (78, '#5f7d98'), (95, '#94b2c8')]
        + [(108, '#dbeaec'), (122, '#9dbace'), (145, '#647f9a'), (170, '#46586c'), (195, '#1f2a3a'), (215, '#263548')]
        + [(240, '#40566f'), (265, '#6f8ca6'), (288, '#dbe9e9'), (302, '#94b0c4'), (322, '#54697f'), (337, '#2f4056')]
        + [(348, '#4a6480'), (360, '#6f8faa')],
        'inner': '#3c5269',
        'edge': '#45607c',
        'glow': ['#7f9dbc', '#577490', '#3d5874'],
        'centre': ['#9ab6d0', '#5a7a9a', '#324a66'],
    },
    'amethyst': {
        'year': 8,
        'outer': [(0, '#7330c0'), (48, '#7630c2'), (62, '#7a56d4'), (76, '#9680e0'), (90, '#ece8f8'), (99, '#e2daf6')]
        + [(110, '#a898ea'), (122, '#7a5cd6'), (134, '#7630c2'), (228, '#7028b8'), (241, '#7a58d2'), (253, '#b0a2ea')]
        + [(266, '#ece8f8'), (276, '#cabdf0'), (290, '#8a68d4'), (303, '#742cba'), (360, '#7330c0')],
        'inner': '#6a22a8',
        'edge': '#6c28ae',
        'glow': ['#8c7cdc', '#7c55c8', '#6626aa'],
        'centre': ['#8478dc', '#6440bc', '#54209a'],
    },
    'black': {'year': 2, 'outer': '#28303c', 'inner': '#2a323e'},
    'ocean-breeze': {
        'year': 13,
        'outer': [(0, '#4c70b4'), (30, '#6284c6'), (60, '#4c70b4'), (80, '#7898ca'), (95, '#bccada'), (106, '#eae9e0')]
        + [(118, '#a0bcd8'), (134, '#5c8ac4'), (165, '#3c70ac'), (205, '#2c6296'), (240, '#3470b0'), (256, '#5c84bc')]
        + [(272, '#90a8cc'), (287, '#e8e7de'), (300, '#a8bed4'), (316, '#6890c6'), (338, '#365ca2'), (360, '#4c70b4')],
        'inner': '#2f69ae',
        'edge': '#3f78b8',
        'glow': ['#a2bcd6', '#6c98c8', '#3f78b8'],
        'centre': ['#a8c4de', '#5488c2', '#336cb0'],
    },
    'camouflage': {'year': 12, 'outer': None, 'inner': '#222834'},
    'crimson': {
        'year': 3,
        'outer': [(0, '#de282c'), (74, '#e2302e'), (86, '#e4644e'), (97, '#e6b2a0'), (108, '#efe4de'), (118, '#e8947e')]
        + [(130, '#de342e'), (180, '#d8262a'), (258, '#da2a2a'), (270, '#dc5c46'), (280, '#e4a28c'), (290, '#eee2dc')]
        + [(301, '#e6a090'), (313, '#e0382e'), (360, '#de282c')],
        'inner': '#ac1f36',
        'edge': '#d82432',
        'glow': ['#e09486', '#d85a54', '#d42a34'],
        'centre': ['#ecaea0', '#d84c4a', '#cc1f2c'],
    },
    'pink': {'year': 8, 'outer': '#dc6a9c', 'inner': '#d86496'},
    'orange': {'year': 20, 'outer': '#23232b', 'inner': '#e8501f', 'edge': '#23232b'},
    'violet': {'year': 4, 'outer': '#7845b4', 'inner': '#7440b0'},
    'red': {'year': 10, 'outer': '#86202e', 'inner': '#821d2a'},
    'green': {'year': 14, 'outer': '#1c9f5e', 'inner': '#1a9a5a'},
    'blue': {'year': 10, 'outer': '#0675d8', 'inner': '#0670d0'},
}


def enamel(year, outer, inner, edge=None, glow=None, centre=None):
    """All the enamel of one coin, front and back."""

    def outward(colours, radii):
        stops = [(radii[0] + (radii[1] - radii[0]) * i / (len(colours) - 1), colour) for i, colour in enumerate(colours)]
        return lambda radius, degrees: blend(stops, radius)

    if outer is None:
        band('Outer', FRONT_OUTER, lambda radius, degrees: (1, 1, 1), CAMOUFLAGE_FRONT)
        band('Edge', BACK_OUTER, lambda radius, degrees: (1, 1, 1), CAMOUFLAGE_BACK, turned=True)
    else:
        stops = [(0, outer), (360, outer)] if isinstance(outer, str) else outer
        band('Outer', FRONT_OUTER, lambda radius, degrees: blend(stops, degrees), FRONT)
        band('Edge', BACK_OUTER, outward([edge or inner] * 2, BACK_OUTER), BACK, turned=True)
    band('Inner', FRONT_INNER, outward([inner] * 2, FRONT_INNER), FRONT)
    band('Glow', BACK_INNER, outward(glow or [inner] * 2, BACK_INNER), BACK, turned=True)
    band('Centre', BACK_CENTRE, outward(centre or [inner] * 2, BACK_CENTRE), BACK, turned=True)


# ====================================================================== THE MEDALLIONS ====
def coin():
    relief(FRONT_DESIGN, GOLD)
    relief(BACK_DESIGN, GOLD, turned=True)
    edge(GOLD)


def years(number):
    relief(numerals(number), GOLD)
    relief(year(number), GOLD, turned=True)


gold = c.shared_mesh('gold', coin)
for name, colour in COLOURS.items():
    number = colour['year']
    medallion(name, gold, c.shared_mesh(f'years-{number}', years, number), c.shared_mesh(f'enamel-{name}', lambda: enamel(**colour)))

bpy.ops.export_scene.gltf(
    filepath=str(glb_path), export_format='GLB', export_apply=True, export_yup=True, export_image_format='JPEG', export_jpeg_quality=82
)
print('Exported', glb_path)
if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend_path).resolve()), compress=True)
