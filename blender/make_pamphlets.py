"""Builds the C.A. pamphlets sold in the shop, from the covers pictured in the store.

    blender --background --python blender/make_pamphlets.py -- public/ca-logo.png public/models/shop/pamphlets.glb blender/pamphlets.blend

The store's pictures come in many sizes, and most show only the title. Every pamphlet here is the same
letter-size sheet folded in three, with one layout for all: the title from its own picture, over the
logo and address that the printed covers share.

Conventions
- Every pamphlet is a node in one GLB, and config/shop.json picks one with `pamphlets.glb#name`.
- Print is measured in 1/200 inch, x from the left edge of the cover and y up from its bottom.
  `U` scales it to a pamphlet 0.32 m tall (the size the shop displays things at).
- The print is black on white textures, which each pamphlet's paper colour multiplies. The lower part
  of the cover is one texture that they all share.
- The store does not show the backs, so those are left blank.
- Rebuilding needs the lettering fonts below; the finished models do not.
"""

import math
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
import numpy as np  # noqa: E402
from outlines import Lettering, area, covered, first_font, trace_image  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :]
logo_path = Path(argv[0]).resolve()
glb_path = Path(argv[1])
blend_path = argv[2] if len(argv) > 2 else None

WIDTH, HEIGHT = 11 / 3 * 200, 8.5 * 200  # a third of a letter-size sheet
U = 0.32 / HEIGHT
SEAM = HEIGHT - 620  # the title's texture is above this height, and the shared one below it
LEFT, RIGHT = 80, 685  # the title's margins
MIDDLE = 400  # the logo and address are centred a little to the right, as printed

c.reset()
SUPPLEMENTAL = '/System/Library/Fonts/Supplemental/'
BLACK = Lettering(first_font(SUPPLEMENTAL + 'Arial Black.ttf'), resolution=6)
BOLD = Lettering(first_font(SUPPLEMENTAL + 'Arial Bold.ttf'), resolution=6)
REGULAR = Lettering(first_font(SUPPLEMENTAL + 'Arial.ttf'), resolution=6)


# ====================================================================== THE PRINT =========
def typeset(text, height):
    """A line of the title starting at (0, 0), and its width. Marks: *italic*, ^raised^, and _small_,
    which leaves a line's capital standing taller than the rest."""
    loops, pen = [], 0.0
    for part in re.findall(r'\*[^*]+\*|\^[^^]+\^|_[^_]+_|[^*^_]+', text):
        mark = part[0] if part[0] in '*^_' else ''
        size = height * {'^': 0.6, '_': 0.8}.get(mark, 1)
        lift = height * 1.02 - size if mark == '^' else 0
        lean = 0.21 if mark == '*' else 0
        for char in part.strip(mark or None) if mark else part:
            loops += [[(pen + (x + y * lean) * size, y * size + lift) for x, y in loop] for loop in BLACK.glyph(char)]
            pen += BLACK.advance(char) * size
    return loops, max((x for loop in loops for x, _ in loop), default=0)


def place(loops, x, y):
    return [[(px + x, py + y) for px, py in loop] for loop in loops]


def title(lines, tagline=()):
    """The title in the largest size that fits, and any smaller lines under it, each given as
    (text, size compared to the title's, indent)."""
    widest = max([typeset(line, 1)[1] for line in lines] + [typeset(text, size)[1] for text, size, _ in tagline])
    leading = 1.68
    rows = 1 + leading * (len(lines) - 1) + sum(leading * size * 1.12 for _, size, _ in tagline)
    height = min(94, (RIGHT - LEFT) / widest, 440 / rows)
    loops, y = [], HEIGHT - 140 - height
    for line in lines:
        loops += place(typeset(line, height)[0], LEFT, y)
        y -= leading * height
    for index, (text, size, indent) in enumerate(tagline):
        if not index and indent:
            y -= 20
        loops += place(typeset(text, height * size)[0], LEFT + indent, y)
        y -= leading * height * size
    rule = [(0, HEIGHT - 50), (WIDTH - 36, HEIGHT - 50), (WIDTH - 36, HEIGHT - 52.5), (0, HEIGHT - 52.5)]
    return loops + [rule]


def shared_print():
    """The logo and the office's address."""
    loops, _ = trace_image(logo_path, 0.45, tolerance=0.4)
    outer = max(loops, key=lambda loop: abs(area(loop)))
    xs, ys = [x for x, _ in outer], [y for _, y in outer]
    cx, cy, k = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, 484 / (max(xs) - min(xs))
    design = [[((x - cx) * k + MIDDLE, (y - cy) * k + HEIGHT - 880) for x, y in loop] for loop in loops]
    for font, text, height, width, x, y in (
        (BLACK, 'Cocaine Anonymous', 28, 434, 0, 1389),
        (BLACK, 'World Service Office, Inc.', 28, 546, 0, 1431),
        (REGULAR, '11460 N. Cave Creek Rd, Ste 12', 25, 488, 0, 1471),
        (REGULAR, 'Phoenix AZ 85020', 25, 275, 0, 1507),
        (BOLD, '(310) 559-5833', 25, 229, -115, 1547),
        (REGULAR, 'www.ca.org', 25, 173, 143, 1547),
    ):
        design += place(font.line(text, height, width), MIDDLE + x, HEIGHT - y)
    return design


def printed(name, design, width, bottom, top):
    """A texture of black print on white, for the part of the cover between two heights."""
    size = (width, round(width * (top - bottom) / WIDTH))
    fine = 4
    ink = covered(design, (size[0] * fine, size[1] * fine), (WIDTH / 2, (top + bottom) / 2), (WIDTH / 2, (top - bottom) / 2))
    ink = ink.reshape(size[1], fine, size[0], fine).mean(axis=(1, 3))
    pixels = np.ones((size[1], size[0], 4), dtype=np.float32)
    pixels[..., :3] = (1 - 0.93 * ink)[..., None]
    image = bpy.data.images.new(name, *size, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    return image


def paper(name, image, colour):
    """Paper of one colour with print on it."""
    material = c.hex_material(name, colour, 0.8)
    nodes, links = material.node_tree.nodes, material.node_tree.links
    base = nodes['Principled BSDF'].inputs['Base Color']
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    mix = nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    a, b = (socket for socket in mix.inputs if socket.type == 'RGBA')
    b.default_value = base.default_value
    links.new(texture.outputs['Color'], a)
    links.new(next(socket for socket in mix.outputs if socket.type == 'RGBA'), base)
    return material


# ====================================================================== THE SHEET =========
def folded():
    """The sheet's middle line seen from above, as (x, z) with x from the cover's left edge: along the
    cover from its open edge to the fold, across the back, and along the panel tucked in between."""
    gap = 20  # from the cover to the back at the fold. Paper is thinner, but would look like card.
    points = [(WIDTH * (1 - t), gap / 2 + 24 * (1 - t) ** 2) for t in (k / 10 for k in range(11))]
    points += [(-gap / 2 * math.sin(a), gap / 2 * math.cos(a)) for a in (math.pi * k / 8 for k in range(1, 9))]
    turn = gap / 4
    points += [(WIDTH - turn, -gap / 2)]
    points += [(WIDTH - turn + turn * math.sin(a), -gap / 2 + turn - turn * math.cos(a)) for a in (math.pi * k / 6 for k in range(1, 7))]
    return points + [(14, 0)]


def sheet(name, title_paper, shared_paper, thickness=4):
    """The folded sheet. The front of the cover carries the print, and everything else is blank."""
    path = folded()
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    levels = (0, SEAM, HEIGHT)
    sides = []
    for i, (x, z) in enumerate(path):
        before, after = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
        dx, dz = after[0] - before[0], after[1] - before[1]
        length = math.hypot(dx, dz)
        nx, nz = dz / length * thickness / 2, -dx / length * thickness / 2
        sides.append(
            [[bm.verts.new(c.T((x + s * nx - WIDTH / 2) * U, (y - HEIGHT / 2) * U, (z + s * nz) * U)) for y in levels] for s in (1, -1)]
        )

    def face(verts, corners=None, material=1):
        made = bm.faces.new(verts)
        made.material_index = material
        for loop, corner in zip(made.loops, corners or [(0.01, 0.01)] * len(verts)):  # that corner is blank
            loop[uv].uv = corner

    for i, (a, b) in enumerate(zip(sides, sides[1:])):
        cover = i < 10
        u0, u1 = path[i][0] / WIDTH, path[i + 1][0] / WIDTH
        for low in (0, 1):
            corners = [(u1, 0), (u0, 0), (u0, 1), (u1, 1)] if cover else None
            face([b[0][low], a[0][low], a[0][low + 1], b[0][low + 1]], corners, 0 if cover and low else 1)
            face([a[1][low], b[1][low], b[1][low + 1], a[1][low + 1]])
        face([a[0][0], b[0][0], b[1][0], a[1][0]])
        face([b[0][2], a[0][2], a[1][2], b[1][2]])
    for (front, back), flip in ((sides[0], 1), (sides[-1], -1)):
        for low in (0, 1):
            face([front[low], back[low], back[low + 1], front[low + 1]][::flip])
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(title_paper)
    mesh.materials.append(shared_paper)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    return obj


# ====================================================================== THE PAMPHLETS ====
# The paper colours and line breaks are those of each pamphlet's first picture in the store.
PAMPHLETS = {
    'to-the-newcomer': ('#bcd6ef', ['To the', 'Newcomer']),
    'the-first-30-days': ('#ffff00', ['The First', '30 Days']),
    'tools-of-recovery': ('#ff9900', ['Tools of', 'Recovery']),
    'choosing-your-sponsor': ('#f4b083', ['Choosing', 'Your', 'Sponsor']),
    'tips-for-staying-clean-and-sober': ('#00b1f1', ['Tips for', 'Staying', 'Clean &', 'Sober']),
    'self-test': ('#ffffcd', ['Cocaine', 'Anonymous', 'Self-Test']),
    'a-higher-power': ('#ff339a', ['A Higher', 'Power']),
    'and-all-other-mind-altering-substances': ('#ffcc01', ['… And All', 'Other Mind-', 'Altering', 'Substances']),
    'what-is-ca': ('#bfbfbf', ['What is', 'C.A.?']),
    'crack': ('#ffffff', ['Crack']),
    'the-home-group': ('#c5e0b3', ['The', 'Home', 'Group']),
    'a-guide-to-the-12-steps': ('#ff9900', ['A Guide', 'to the', '12 Steps']),
    'unity': ('#feccff', ['Unity']),
    'the-7th-tradition': ('#c5e0b3', ['The 7^th^', 'Tradition', '(Where Does', 'the Money Go?)']),
    'a-new-high-from-h-and-i': ('#feccff', ['A New High', 'From H&I']),
    'reaching-out-to-the-deaf': ('#ff99cb', ['Reaching Out', 'to the Deaf', 'and Hard of', 'Hearing']),
    'being-of-service': ('#fff2cd', ['Being of', 'Service']),
    'yes-you-can-start-a-meeting': ('#ffcc01', ['Yes, *You*', 'Can Start a', 'C.A. Meeting']),
    'ca-is-also-for-the-lgbtq-addict': (
        '#ff339a',
        ['C.A. is Also for', 'the Gay, Lesbian,', 'Bisexual or', 'Transgender', 'Addict'],
    ),
    'having-fun-in-recovery': ('#ffff00', ['Having', 'Fun in', 'Recovery']),
    'dos-and-donts-for-12th-step-calls': ('#ffffff', ['Do’s & Don’ts', 'for 12^th^-Step', 'Calls for', 'Addicts']),
    'anonymity': ('#bcd6ef', ['Anonymity']),
    'too-young-to-recover': ('#017f01', ['Too Young', 'to Recover?']),
    '12-principles': ('#bfbfbf', ['12', 'Principles']),
    'how': ('#ff99cb', ['H_onesty_', 'O_pen-Mindedness &_', 'W_illingness_']),
    'a-message-to-professionals': (
        '#ffffcd',
        ['A Message to', 'Professionals'],
        [('We’re Here and', 0.56, 140), ('We’re Free^™^', 0.56, 140)],
    ),
    'ca-lifeline': ('#f4b083', ['C.A.', 'Lifeline']),
    'being-a-gsr': ('#00b1f1', ['Being', 'a GSR']),
    'our-common-welfare': ('#017f01', ['Our', 'Common', 'Welfare']),
    'who-is-a-ca-member': ('#ffffcd', ['Who is', 'a C.A.', 'Member?']),
    'ca-online': (
        '#67fe33',
        ['Cocaine', 'Anonymous', 'Online'],
        [('*Unlimited Seating*', 0.72, 0), ('*24/7/365*', 0.72, 0)],
    ),
    'the-power-of-pi': ('#ffffff', ['The', 'Power', 'of PI']),
}

# The hall's warm light makes pale and bright colours look faded. These papers look like the picture's
# colour once they are in the hall, as measured there. The rest look right as they are, or already
# are as bright as the light allows.
IN_THE_HALL = {
    '#bcd6ef': '#99d9ff',
    '#ff9900': '#ff7d02',
    '#f4b083': '#ff9771',
    '#00b1f1': '#029fff',
    '#ff339a': '#ff0792',
    '#ffcc01': '#ffc202',
    '#bfbfbf': '#a9b1be',
    '#c5e0b3': '#a2f4a0',
    '#feccff': '#ffc2ff',
    '#ff99cb': '#ff7bd3',
    '#017f01': '#037403',
    '#67fe33': '#02ff02',
    '#ffffcd': '#fffeac',
    '#fff2cd': '#ffe9ac',
}

shared = printed('PamphletPrint', shared_print(), 1024, 0, SEAM)
shared_papers = {}
for index, (name, (colour, *text)) in enumerate(PAMPHLETS.items()):
    colour = IN_THE_HALL.get(colour, colour)
    if colour not in shared_papers:
        shared_papers[colour] = paper(f'Paper-{colour[1:]}', shared, colour)
    image = printed(f'Title-{name}', title(*text), 512, SEAM, HEIGHT)
    obj = sheet(name, paper(f'Title-{name}', image, colour), shared_papers[colour])
    # They stand in rows of eleven, as on the shelf.
    obj.location = c.T(index % 11 * 0.2, index // 11 * -0.38, 0)

bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format='GLB', export_apply=True, export_yup=True)
print('Exported', glb_path)
if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend_path).resolve()), compress=True)
