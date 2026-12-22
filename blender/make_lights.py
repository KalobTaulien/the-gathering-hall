"""Builds the pendant lights that hang in the atrium.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_lights.py -- public/models/hall-pendant.glb blender/lights.blend

Conventions
- hall-pendant.glb: origin at the point it hangs from (the underside of a roof purlin), hanging
  straight down. It is 2.3 m tall: a brass canopy, a cord with collars, a turned finial, a deep
  dome shade in the hall's green with a cream lining and a brass rim, a hanging brass halo ring,
  and a glowing globe. Materials named "Lamp" glow in the hall.
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy  # noqa: E402
import common as c  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
out_path = Path(argv[0] if argv else 'hall-pendant.glb')
blend_path = argv[1] if len(argv) > 1 else None

c.reset()

BRASS = c.hex_material('Brass', '#bbaa72', 0.3, metallic=0.7)
GREEN = c.hex_material('ShadeGreen', '#415c4b', 0.5)
LINING = c.hex_material('ShadeLining', '#f3ecd6', 0.7)
LAMP = c.hex_material('Lamp', '#fff3cd', 0.35, emission='#ffdd8e')
CORD = c.hex_material('Cord', '#2b2f2c', 0.6)


def shell(name, outer, thickness, material, steps=64):
    """A thin closed shell from an outer (radius, height) path, going down and out; the inner
    surface is the same path pulled in by `thickness` along the radius."""
    inner = [(max(r - thickness, 0.004), y + (thickness if i == len(outer) - 1 else 0)) for i, (r, y) in enumerate(outer)]
    profile = outer + list(reversed(inner)) + [outer[0]]
    return c.lathe(name, profile, material, steps=steps, smooth_angle=50)


# Ceiling canopy: a shallow stepped brass disc with a small boss.
c.lathe('Canopy', [(0, 0.0), (0.11, 0.0), (0.11, -0.012), (0.075, -0.03), (0.04, -0.05), (0.0, -0.05)], BRASS, steps=40)
# Cord and collars.
c.cylinder('CordLine', 0.008, 1.5, (0, -0.8, 0), 'y', CORD, vertices=8)
for y in (-0.3, -0.9, -1.45):
    c.lathe('CordCollar', [(0.0, y - 0.03), (0.022, y - 0.03), (0.026, y), (0.022, y + 0.03), (0.0, y + 0.03)], BRASS, steps=16)
# A turned finial where the cord meets the shade: bead, cone, bead.
c.lathe(
    'Finial',
    [(0.0, -1.5), (0.045, -1.5), (0.06, -1.53), (0.045, -1.57), (0.03, -1.6), (0.06, -1.64), (0.09, -1.7), (0.0, -1.7)],
    BRASS,
    steps=24,
    smooth_angle=60,
)

# The dome shade: a bell dome with a vertical rim, a cream lining and a brass rim band.
SHADE_TOP, DOME_R, DOME_H = -1.68, 0.56, 0.5
SHADE_BOTTOM = SHADE_TOP - DOME_H
curve = []
for k in range(0, 13):
    theta = k / 12 * math.pi / 2
    curve.append((0.09 + (DOME_R - 0.09) * math.sin(theta), SHADE_TOP - DOME_H * (1 - math.cos(theta))))
shell('ShadeOuter', curve, 0.012, GREEN, steps=72)
lining = [(max(r - 0.012, 0.01), y - 0.018) for r, y in curve[1:]]
shell('ShadeLining', lining, 0.004, LINING, steps=72)
# Brass rim band and a decorative band round the dome's shoulder.
c.lathe('RimBand', [(DOME_R - 0.014, SHADE_BOTTOM - 0.012), (DOME_R + 0.016, SHADE_BOTTOM - 0.012), (DOME_R + 0.016, SHADE_BOTTOM + 0.035), (DOME_R - 0.014, SHADE_BOTTOM + 0.035), (DOME_R - 0.014, SHADE_BOTTOM - 0.012)], BRASS, steps=72, smooth_angle=60)
shoulder = curve[7]
c.lathe('ShoulderBand', [(shoulder[0] - 0.004, shoulder[1] - 0.012), (shoulder[0] + 0.02, shoulder[1] - 0.012), (shoulder[0] + 0.02, shoulder[1] + 0.012), (shoulder[0] - 0.004, shoulder[1] + 0.012), (shoulder[0] - 0.004, shoulder[1] - 0.012)], BRASS, steps=72, smooth_angle=60)
# The glowing globe hangs just below the rim, held by a brass cup inside the dome.
c.lathe('LampCup', [(0.0, -1.98), (0.06, -1.98), (0.1, -2.02), (0.12, -2.08), (0.0, -2.08)], BRASS, steps=32, smooth_angle=60)
c.sphere('Globe', 0.17, (0, SHADE_BOTTOM - 0.03, 0), LAMP, segments=32, rings=18)

c.export(out_path)

if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=blend_path, compress=True)
