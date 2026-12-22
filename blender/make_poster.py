"""Builds the hanging wall poster used for the Twelve Steps and Twelve Traditions.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_poster.py -- public/models/poster.glb blender/poster.blend

Conventions
- Origin on the wall, at the middle of the poster; the poster projects toward +z and faces +z, with
  the text running along +x. The hall turns it to face into the room.
- The paper is a quad with the material "PosterFace" (2.4 x 3.8 m, UVs 0..1, image upright). The
  hall replaces that material with a canvas texture holding the text.
- It hangs like a scroll: a timber rod at the top and a heavier one at the bottom, brass finials,
  and a cord to a brass hook on the wall.
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
import common as c  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
glb_path = argv[0] if argv else 'poster.glb'
blend_path = argv[1] if len(argv) > 1 else None

c.reset()
TIMBER = c.hex_material('DarkWood', '#756048', 0.66)
BRASS = c.hex_material('Brass', '#bbaa72', 0.38, metallic=0.4)
CORD = c.hex_material('Cord', '#d8cfae', 0.95)
FACE = c.hex_material('PosterFace', '#f4eedb', 0.9)
EDGE = c.hex_material('PaperEdge', '#e6dec3', 0.9)

W, H = 2.4, 3.8
REACH = 0.1  # how far the rods extend past the paper on each side

# The paper: a thin slab for its edge, with the textured face just in front of it.
c.cube('PaperEdge', (W, H, 0.004), (0, 0, 0.012), EDGE)
c.quad('Face', (-W / 2, -H / 2, 0.015), (W / 2, -H / 2, 0.015), (W / 2, H / 2, 0.015), (-W / 2, H / 2, 0.015), FACE)

# Top rod (slim) and bottom rod (heavier, so the poster hangs flat), both running along x.
top_y, bottom_y = H / 2 + 0.03, -H / 2 - 0.035
c.cylinder('TopRod', 0.022, W + 2 * REACH, (0, top_y, 0.02), 'x', TIMBER, vertices=20)
c.cylinder('BottomRod', 0.032, W + 2 * REACH, (0, bottom_y, 0.026), 'x', TIMBER, vertices=20)
for side in (-1, 1):
    c.sphere('TopFinial', 0.034, (side * (W / 2 + REACH + 0.012), top_y, 0.02), BRASS)
    c.sphere('BottomFinial', 0.046, (side * (W / 2 + REACH + 0.018), bottom_y, 0.026), BRASS)

# A cord from each end of the top rod up to one brass hook on the wall.
hook_y = H / 2 + 0.42
c.sphere('Hook', 0.028, (0, hook_y, 0.04), BRASS)
c.cylinder('HookPin', 0.012, 0.05, (0, hook_y, 0.015), 'z', BRASS, vertices=12)
for side in (-1, 1):
    c.frustum((side * (W / 2 - 0.05), top_y, 0.025), (0, hook_y, 0.04), 0.006, 0.006, CORD, sides=6)

c.export(glb_path)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
