"""Builds the large 3D C.A. logo that hangs on the reception wall, traced from public/ca-logo.png.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_logo.py -- public/ca-logo.png public/models/ca-logo.glb blender/logo.blend

How it works: the logo image is read pixel by pixel, the green ink is outlined with marching
squares in outlines.py (so the outlines follow the anti-aliased edges smoothly, not the pixel steps), the outlines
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
import common as c  # noqa: E402
from outlines import area, trace_image  # noqa: E402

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

# ------------------------------------------------------------------ trace the image
loops, ink_color = trace_image(image_path, THRESHOLD)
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
