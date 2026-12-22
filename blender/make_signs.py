"""Builds the framed sign above each meeting-room door and the small room-number plaque beside it.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_signs.py -- public/models blender/signs.blend

Writes door-sign.glb, room-plaque.glb and reading-sign.glb into the given folder.

Conventions
- Origin at the centre of the sign on the wall face; the sign projects toward -x and its face looks
  toward -x, with the text running along +z. The hall turns it around for the left-hand wall.
- The face is a quad with the material "SignFace". The hall replaces that material with a canvas
  texture holding the room's name (the UVs run 0..1 with the image upright).
- Face sizes match the old flat panels: 4.7 x 0.96 m for the door sign, 1.1 x 0.66 m for the plaque.
- reading-sign.glb is the little "Sit. Read. Breathe." garden sign that stands in the soil of the
  atrium planters: origin where the stakes meet the soil, facing +z, with a 1.1 x 0.36 m face
  tilted back a few degrees. Its face is also a "SignFace" quad.
"""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
import common as c  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
out_dir = Path(argv[0] if argv else '.')
blend_path = argv[1] if len(argv) > 1 else None

c.reset()
TIMBER = c.hex_material('DarkWood', '#756048', 0.66)
BRASS = c.hex_material('Brass', '#bbaa72', 0.38, metallic=0.4)
BACKING = c.hex_material('SignBacking', '#334e40', 0.8)
FACE = c.hex_material('SignFace', '#334e40', 0.9)


def build_sign(face_w, face_h, border, depth, cornice):
    outer_w, outer_h = face_w + 2 * border, face_h + 2 * border
    # Backing board against the wall, then the moulded timber frame around the face.
    c.cube('Backing', (0.03, outer_h - 0.02, outer_w - 0.02), (-0.015, 0, 0), BACKING)
    c.cube('FrameTop', (depth, border, outer_w), (-depth / 2, face_h / 2 + border / 2, 0), TIMBER, bevel=0.012)
    c.cube('FrameBottom', (depth, border, outer_w), (-depth / 2, -face_h / 2 - border / 2, 0), TIMBER, bevel=0.012)
    for side in (-1, 1):
        c.cube('FrameSide', (depth, face_h, border), (-depth / 2, 0, side * (face_w / 2 + border / 2)), TIMBER, bevel=0.012)
    # A slim brass liner just inside the frame.
    liner = 0.012
    c.cube('LinerTop', (0.03, liner, face_w), (-0.045, face_h / 2 - liner / 2, 0), BRASS, bevel=0.002, segments=1)
    c.cube('LinerBottom', (0.03, liner, face_w), (-0.045, -face_h / 2 + liner / 2, 0), BRASS, bevel=0.002, segments=1)
    for side in (-1, 1):
        c.cube('LinerSide', (0.03, face_h, liner), (-0.045, 0, side * (face_w / 2 - liner / 2)), BRASS, bevel=0.002, segments=1)
    # The face the hall paints the text onto (the liner covers its outer 1.2 cm).
    x = -0.05
    c.quad(
        'Face',
        (x, -face_h / 2, -face_w / 2),
        (x, -face_h / 2, face_w / 2),
        (x, face_h / 2, face_w / 2),
        (x, face_h / 2, -face_w / 2),
        FACE,
    )
    # Brass studs at the corners of the frame.
    for sy in (-1, 1):
        for sz in (-1, 1):
            c.cylinder(
                'Stud',
                0.016,
                0.012,
                (-depth - 0.002, sy * (face_h / 2 + border / 2), sz * (face_w / 2 + border / 2)),
                'x',
                BRASS,
                bevel=0.003,
                vertices=16,
            )
    if cornice:
        c.cube(
            'Cornice',
            (depth + 0.03, 0.035, outer_w + 0.12),
            (-(depth + 0.03) / 2, outer_h / 2 + 0.0175, 0),
            TIMBER,
            bevel=0.01,
        )


build_sign(face_w=4.7, face_h=0.96, border=0.1, depth=0.075, cornice=True)
c.export(out_dir / 'door-sign.glb', offset_x=4)

build_sign(face_w=1.1, face_h=0.66, border=0.06, depth=0.06, cornice=False)
c.export(out_dir / 'room-plaque.glb', offset_x=12)

# ---------------------------------------------------------------- Garden reading sign ----
import math  # noqa: E402

TILT = -math.radians(8)  # a rotation about x that leans the top of the board away from the viewer
PIVOT_Y, PIVOT_Z = 0.55, 0.04


def tilt(x, y, z):
    """Rotate a Three.js point about the board's centre line (the x axis through the pivot)."""
    dy, dz = y - PIVOT_Y, z - PIVOT_Z
    return (x, PIVOT_Y + dy * math.cos(TILT) - dz * math.sin(TILT), PIVOT_Z + dy * math.sin(TILT) + dz * math.cos(TILT))


def tilted_cube(name, size, center, material, bevel=0.0, segments=2):
    return c.cube(name, size, tilt(*center), material, bevel=bevel, segments=segments, rotation=(TILT, 0, 0))


FW, FH, BORDER = 1.1, 0.36, 0.04
# Two pointed stakes that push into the soil.
for sx in (-1, 1):
    c.cube('Stake', (0.055, 0.95, 0.03), (sx * 0.43, 0.275, 0.0), TIMBER, bevel=0.006, segments=1)
    c.cube('StakeTip', (0.04, 0.1, 0.022), (sx * 0.43, -0.25, 0.0), TIMBER, bevel=0.004, segments=1, rotation=(0, 0, 0))
# The board: backing, frame, face and brass studs, all tilted together.
tilted_cube('Backing', (FW + 2 * BORDER - 0.02, FH + 2 * BORDER - 0.02, 0.025), (0, PIVOT_Y, 0.03), BACKING)
tilted_cube('FrameTop', (FW + 2 * BORDER, BORDER, 0.04), (0, PIVOT_Y + FH / 2 + BORDER / 2, 0.04), TIMBER, bevel=0.01)
tilted_cube('FrameBottom', (FW + 2 * BORDER, BORDER, 0.04), (0, PIVOT_Y - FH / 2 - BORDER / 2, 0.04), TIMBER, bevel=0.01)
for sx in (-1, 1):
    tilted_cube('FrameSide', (BORDER, FH, 0.04), (sx * (FW / 2 + BORDER / 2), PIVOT_Y, 0.04), TIMBER, bevel=0.01)
    for sy in (-1, 1):
        px, py, pz = tilt(sx * (FW / 2 + BORDER / 2), PIVOT_Y + sy * (FH / 2 + BORDER / 2), 0.064)
        c.sphere('Stud', 0.011, (px, py, pz), BRASS, segments=10, rings=6)
fz = 0.052
corners = [(-FW / 2, PIVOT_Y - FH / 2), (FW / 2, PIVOT_Y - FH / 2), (FW / 2, PIVOT_Y + FH / 2), (-FW / 2, PIVOT_Y + FH / 2)]
c.quad('Face', *[tilt(x, y, fz) for x, y in corners], FACE)
c.export(out_dir / 'reading-sign.glb', offset_x=16)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
