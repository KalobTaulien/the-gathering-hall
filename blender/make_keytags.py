"""Builds the C.A. keytags sold in the shop, modelled from product photographs.

    blender --background --python blender/make_keytags.py -- public/ca-logo.png public/models/shop blender/keytags.blend

A keytag is a white plastic teardrop with gold foil pressed into both faces, hung from a split ring
by a small jump ring. The lettering is really sunk into the plastic: each face is a thin plate with
the design cut out of it, and the foil lies underneath.

Conventions
- Dimensions are pixels in the front product photo, measured from the centre of the round part of the
  tag with y up, and scaled by `U` to a keytag 0.32 m tall (the size the shop displays things at).
- The front faces +z. The back carries the C.A. logo, traced from public/ca-logo.png.
- Rebuilding needs the lettering fonts below; the finished models do not.
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
from mathutils import Vector  # noqa: E402
from outlines import Lettering, area, circle, fill, trace_image  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :]
logo_path = Path(argv[0]).resolve()
out_dir = Path(argv[1])
blend_path = argv[2] if len(argv) > 2 else None

U = 0.32 / 1060
TAG_R = 282  # the round part
TIP = (0, 302)  # centre of the rounded tip, and of the hole through it
TIP_R = 58
HOLE_R = 27
BODY = 20  # half the thickness of the plastic, without the faces
FACE = 22.6  # half the thickness with them
DESIGN_Y = 6  # the printed circle sits a touch above the centre


def first_font(*paths):
    for path in paths:
        if Path(path).exists():
            return path
    raise SystemExit(f'None of these fonts are installed: {paths}')


c.reset()
SERIF = Lettering(
    first_font(
        '/Applications/Microsoft Word.app/Contents/Resources/DFonts/Bookman Old Style Bold.ttf',
        '/Library/Fonts/Bookman Old Style Bold.ttf',
        '/System/Library/Fonts/Supplemental/Georgia Bold.ttf',
    ),
    weight=0.028,
)
SANS = Lettering(first_font('/System/Library/Fonts/Supplemental/Arial Narrow Bold.ttf'), weight=0.02)


def teardrop(inset=0.0):
    """Two circles joined by their outer tangents."""
    big, small = TAG_R - inset, TIP_R - inset
    lean = math.asin((big - small) / TIP[1])  # how far above horizontal the tangents touch
    points = []
    for radius, cy, start, end, steps in (
        (small, TIP[1], lean, math.pi - lean, 20),
        (big, 0, math.pi - lean, math.tau + lean, 110),
    ):
        for k in range(steps + 1):
            a = start + (end - start) * k / steps
            points.append((radius * math.cos(a), cy + radius * math.sin(a)))
    return points


def shift(loops, dy):
    return [[(x, y + dy) for x, y in loop] for loop in loops]


def band(outer, inner):
    return [circle(outer), circle(inner)]


def sweep(name, centres, axes, material, sides=12, closed=False):
    """A wire through `centres`. `axes` gives each cross-section's two half-axes as vectors."""
    bm = bmesh.new()
    loops = []
    for p, (a, b) in zip(centres, axes):
        loops.append(
            [
                bm.verts.new(c.T(*((p + a * math.cos(math.tau * k / sides) + b * math.sin(math.tau * k / sides)) * U)))
                for k in range(sides)
            ]
        )
    pairs = list(zip(loops, loops[1:] + loops[:1])) if closed else list(zip(loops, loops[1:]))
    for lo, hi in pairs:
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new((lo[k], lo[j], hi[j], hi[k]))
    if not closed:
        bm.faces.new(loops[0])
        bm.faces.new(loops[-1])
    obj = c.bmesh_object(name, bm, [material])
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(50))
    c.add_part(obj)


def hardware(metal):
    """The jump ring through the hole, and the split ring hanging from it."""
    # The jump ring stands across the tag, turned a little as it falls in the photographs.
    centre, radius, wire, yaw = Vector((0, 360, 0)), 70, 10.5, math.radians(-17)
    across = Vector((math.sin(yaw), 0, math.cos(yaw)))
    normal = Vector((math.cos(yaw), 0, -math.sin(yaw)))
    centres, axes = [], []
    for k in range(48):
        a = math.tau * k / 48
        out = across * math.cos(a) + Vector((0, 1, 0)) * math.sin(a)
        centres.append(centre + out * radius)
        axes.append((out * wire, normal * wire))
    sweep('JumpRing', centres, axes, metal, closed=True)

    # The split ring is two turns of flattened wire lying side by side. The wire steps from one turn
    # to the other where its ends are, at the lower left.
    centre, radius, pitch, split = Vector((0, 594, 0)), 186, 9.6, 237
    centres, axes = [], []
    for k in range(177):
        degrees = 13 + k * 4
        t = min(max((degrees - 360) / 12, 0), 1)
        z = pitch * (t * t * (3 - 2 * t) - 0.5)
        a = math.radians(split + degrees)
        out = Vector((math.cos(a), math.sin(a), 0))
        centres.append(centre + out * radius + Vector((0, 0, z)))
        axes.append((out * 8, Vector((0, 0, 4.7))))
    sweep('SplitRing', centres, axes, metal)


# ====================================================================== THE TWO FACES ===
def front_design(title):
    design = band(242, 236.5) + band(231.5, 226) + band(165, 159.5) + band(154.5, 149)
    design += SERIF.arc("WE’RE HERE AND", 37, 196, 174, 0, stretch=1.02)
    design += SERIF.arc("WE’RE FREE", 37, 196, 199, 320, stretch=0.98)
    design += SERIF.arc('TM', 14, 205, 323, 332.5)
    design += SANS.line(title, 54, 270)
    return design


def back_design():
    """The C.A. logo, scaled so its outer ring matches the one on the front."""
    loops, _ = trace_image(logo_path, 0.45, tolerance=0.7)
    outer = max(loops, key=lambda loop: abs(area(loop)))
    xs, ys = [x for x, _ in outer], [y for _, y in outer]
    cx, cy = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2
    k = 484 / (max(xs) - min(xs))
    return [[((x - cx) * k, (y - cy) * k) for x, y in loop] for loop in loops]


def face(design, turned, plastic, foil, marks=()):
    # The plate is slightly smaller than the body, which leaves the moulded edge round the rim.
    outline = [teardrop(12), circle(HOLE_R + 2, TIP, 40), *marks]
    fill('Face', outline + shift(design, DESIGN_Y), BODY - 1, FACE, plastic, bevel=0.45, scale=U, turned=turned, rounding=0, open_back=True)
    foil_disc = shift([circle(246, steps=64)], DESIGN_Y)
    fill('Foil', foil_disc, BODY - 1, BODY + 0.5, foil, scale=U, turned=turned, open_back=True)


def keytag(filename, title, offset_x):
    plastic = c.hex_material('Plastic', '#f3f2ec', 0.38)
    foil = c.hex_material('GoldFoil', '#b8923e', 0.3, metallic=0.55)
    metal = c.hex_material('Nickel', '#b9b7b0', 0.24, metallic=0.6)
    fill('Body', [teardrop(), circle(HOLE_R, TIP, 40)], -BODY, BODY, plastic, bevel=9, scale=U, rounding=3, smooth_angle=50)
    # Two faint marks beside the hole, left by the mould.
    marks = [circle(12, (side * 48, TIP[1] - 2), 28) for side in (-1, 1)]
    face(front_design(title), False, plastic, foil, marks)
    face(back_design(), True, plastic, foil)
    hardware(metal)
    c.export(out_dir / filename, offset_x)


keytag('newcomer-keytag.glb', 'NEWCOMER', 0)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend_path).resolve()), compress=True)
