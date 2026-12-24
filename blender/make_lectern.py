"""C.A. speaker lectern, facing +Z. The hall adds its existing relief logo to the front."""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import common as c

out, blend = sys.argv[sys.argv.index('--')+1:]
c.reset()
oak = c.hex_material('Walnut', '#975330', .52)
edge = c.hex_material('Edge', '#532d22', .55)
panel = c.hex_material('Panel', '#123e39', .42)
gold = c.hex_material('Gold', '#e2b769', .28, metallic=.53)
ink = c.hex_material('Graphite', '#242933', .37)
paper = c.hex_material('Paper', '#fff2cc', .65)

def block(size, xyz, mat, bevel=.008):
    c.cube(mat.name, size, xyz, mat, bevel, segments=3)

block((1.39,.11,.7),(0,.055,0),edge,.023)
block((1.34,.035,.665),(0,.125,0),gold)
block((1.31,.923,.56),(0,.60,0),oak,.015)
block((1.03,.888,.026),(0,.60,.284),gold)
block((.982,.847,.022),(0,.60,.299),panel)
for side in [-1,1]:
    for i in range(4):
        block((.024,.872,.035),(side*(.537+i*.032),.60,.289),edge,.006)
block((1.398,.044,.65),(0,1.075,0),gold)
block((1.5,.082,.736),(0,1.13,0),edge,.016)
block((1.49,.025,.72),(0,1.18,0),oak)
block((1.42,.059,.055),(0,1.219,.327),gold,.01)
block((.48,.01,.326),(0,1.198,-.073),paper,.003)
c.cylinder('MicBase',.08,.03,(.43,1.208,.053),'y',ink,.006,32)
c.frustum((.43,1.217,.053),(.43,1.458,.053),.013,.013,ink,16)
c.frustum((.43,1.453,.053),(.208,1.545,-.165),.012,.012,ink,16)
c.frustum((.27,1.52,-.104),(.213,1.544,-.16),.027,.031,gold,24)
c.sphere('Microphone',.053,(.19,1.55,-.176),ink)
c.export(out)
bpy.ops.wm.save_as_mainfile(filepath=blend, compress=True)
