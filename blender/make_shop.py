"""Joinery, lights, checkout and stair flight for the C.A. Shop.

blender --background --python blender/make_shop.py -- public/models blender/shop.blend
Units are metres in Three.js axes. The display cabinet and counter face +z.
"""
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bpy
import common as c

args = sys.argv[sys.argv.index('--') + 1:]
out = Path(args[0])
c.reset()
oak = c.hex_material('Oak', '#b87c4b', .56)
edge = c.hex_material('Edge', '#704531', .55)
cream = c.hex_material('Enamel', '#f3e5c7', .4)
pine = c.hex_material('Pine', '#18433e', .5)
paint = c.hex_material('Accent', '#326657', .48)
gold = c.hex_material('Brass', '#e5b568', .34, metallic=.35)
ink = c.hex_material('Bronze', '#302e28', .45, metallic=.25)
shadow = c.hex_material('Recess', '#382c21', .85)
linen = c.hex_material('Linen', '#c5ac8b', .9)
light = c.hex_material('Lamp', '#fff1c7', .35, emission='#ffe9b0')
jade = c.hex_material('Runner', '#427167', .95)
glass = c.hex_material('Display', '#16342d', .2)

def block(size, pos, mat, bevel=.008):
    return c.cube(mat.name, size, pos, mat, bevel, segments=2)

def rod(a, b, r, mat):
    c.frustum(a, b, r, r, mat, 16)

def drawer(x, y, z, w, h):
    block((w, h, .05), (x, y, z), pine, .014)
    block((w-.08, h-.08, .025), (x, y, z+.027), paint)
    for s in (-1, 1):
        rod((x+s*.08,y,z+.03),(x+s*.08,y,z+.087),.016,gold)
    rod((x-.093,y,z+.087),(x+.093,y,z+.087),.015,gold)

# Cabinet. The three display shelves have ten inset pads each.
block((4.34, .58, .74), (0,.29,0), shadow)
block((4.41, .09, .8), (0,.075,0), edge)
block((4.38, .025, .77), (0,.135,0), gold)
for j in range(5):
    drawer((j-2)*.855,.35,.382,.837,.38)
block((4.3,1.57,.09),(0,1.33,-.29),linen)
for s in (-1,1):
    # The sides stop under the header: its ends are flush with them, so they must not overlap.
    block((.13,1.445,.68),(s*2.115,1.2575,.01),edge)
    block((.083,1.445,.06),(s*2.115,1.2575,.363),oak)
    block((.014,1.415,.018),(s*2.115,1.2575,.398),gold)
for y in (.65,1.10,1.55,2.0):
    block((4.22,.064,.66),(0,y-.04,.06),oak)
    if y < 2:
        block((4.22,.014,.025),(0,y-.04,.391),gold,.003)
    if y > .7:
        block((4.07,.015,.025),(0,y-.08,.295),light,.003)
    if y < 2:
        for j in range(10):
            block((.364,.016,.35),((j-4.5)*.407,y-.008,.105),cream,.006)
# A brass band wraps the joint between the case and its header.
block((4.4,.03,.745),(0,1.985,.0325),gold,.006)
block((4.36,.49,.66),(0,2.225,0),pine)
block((4.23,.397,.035),(0,2.224,.34),gold)
block((4.2,.369,.026),(0,2.224,.363),paint)
block((4.47,.08,.8),(0,2.5,0),oak,.018)
block((4.42,.025,.76),(0,2.448,0),gold)
c.export(out/'shop-bay.glb', 0)

# Both ends of each island are framed and have a brass kick plate.
block((1.01,.12,2.02),(0,.06,0),edge)
block((1.045,.04,2.055),(0,.14,0),gold)
block((1.09,.68,2.1),(0,.5,0),pine,.03)
for s in (-1,1):
    block((.98,.56,.035),(0,.5,s*1.05),oak)
    block((.93,.51,.04),(0,.5,s*1.07),paint)
    for i in range(25):
        block((.035,.58,.046),(s*.547,.5,(i-12)*.078),paint)
block((1.15,.035,2.17),(0,.84,0),gold)
block((1.21,.094,2.22),(0,.905,0),oak,.023)
block((1.11,.027,2.11),(0,.96,0),cream)
for i in (-1,0,1):
    y = .18 if not i else .075
    c.cylinder('Plinth',.31,y,(0,.97+y/2,.68*i),'y',pine,.008,48)
    c.cylinder('Rim',.312,.017,(0,.97+y,.68*i),'y',gold,.004,48)
    c.cylinder('Felt',.289,.013,(0,.983+y,.68*i),'y',linen,.003,48)
c.export(out/'shop-island.glb',6)

# Fluted service counter. The drawer, tablet of ivory keys, handle and
# two-sided price window belong to the vintage brass cash register.
block((4.18,.14,.98),(0,.07,0),edge)
block((4.29,.04,1.02),(0,.15,0),gold)
block((4.32,.85,1.06),(0,.585,0),pine,.035)
for i in range(55):
    block((.045,.78,.036),((i-27)*.076,.585,.539),paint,.012)
block((4.4,.055,1.11),(0,1.01,0),gold)
block((4.5,.095,1.2),(0,1.08,0),cream,.024)
block((2.07,.46,.042),(0,.59,.58),gold,.02)
block((2.02,.412,.046),(0,.59,.59),pine,.016)
x = -.96
block((.70,.135,.52),(x,1.196,0),edge,.015)
block((.655,.097,.536),(x,1.203,0),gold)
block((.57,.056,.542),(x,1.203,0),ink)
for z in (-.29,.29):
    rod((x-.075,1.2,z),(x+.075,1.2,z),.012,gold)
block((.61,.23,.405),(x,1.36,.014),gold,.04)
block((.56,.28,.205),(x,1.46,.098),gold,.038)
block((.524,.135,.03),(x,1.464,.2),ink)
for i in range(13):
    block((.015,.102,.015),(x+(i-6)*.036,1.465,.22),gold,.004)
for i in range(8):
    for j in range(3):
        k=x+(i-3.5)*.063
        z=-.035-j*.067
        c.cylinder('Key',.023,.031,(k,1.485,z),'y',ink,.003,12)
        c.cylinder('Keycap',.018,.006,(k,1.503,z),'y',cream,.002,12)
for s in (-1,1):
    rod((x+s*.17,1.57,.09),(x+s*.17,1.68,.09),.02,gold)
block((.51,.167,.105),(x,1.715,.09),gold,.026)
block((.45,.113,.114),(x,1.715,.09),glass,.01)
for i in range(4):
    block((.052,.073,.119),(x+(i-1.5)*.078,1.715,.09),cream,.004)
    block((.033,.052,.122),(x+(i-1.5)*.078,1.715,.09),ink,.002)
rod((x-.29,1.36,.025),(x-.38,1.36,.025),.019,gold)
rod((x-.38,1.36,.025),(x-.38,1.455,-.06),.017,gold)
rod((x-.38,1.455,-.06),(x-.48,1.455,-.06),.021,edge)
# Bell on the other end of the counter.
c.cylinder('BellFoot',.124,.052,(1.20,1.15,.16),'y',ink,.01,32)
c.sphere('Bell',.11,(1.2,1.175,.16),gold,scale=(1,.8,1))
c.cylinder('Button',.025,.05,(1.2,1.272,.16),'y',gold,.006)
c.export(out/'shop-counter.glb',11)

# Brass pendant fixed at y=0.
c.cylinder('Canopy',.16,.09,(0,-.045,0),'y',gold,.013)
rod((0,0,0),(0,-.97,0),.019,ink)
c.cylinder('Fitter',.076,.16,(0,-.96,0),'y',gold,.012)
c.sphere('Globe',.238,(0,-1.235,0),light,segments=32,rings=20)
c.cylinder('Shade',.405,.18,(0,-1.08,0),'y',pine,.008,48,radius2=.105)
c.cylinder('Binding',.411,.03,(0,-1.17,0),'y',gold,.006,48)
c.export(out/'shop-pendant.glb',15)

# One 3.6 m flight. A second copy, turned around, leads down to the locked landing.
for i in range(20):
    y,z = .18*(i+1),.3*(i+.5)
    block((2.98,.29,.3),(0,y-.155,z),edge)
    block((2.98,.057,.338),(0,y-.029,z-.015),oak)
    block((1.65,.012,.31),(0,y+.006,z),jade,.002)
    block((1.65,.181,.016),(0,y-.09,z-.172),jade,.002)
    for s in (-1,1):
        block((.034,.008,.31),(s*.765,y+.014,z),gold,.002)
        block((.034,.181,.01),(s*.765,y-.09,z-.183),gold,.002)
        x=s*1.372
        rod((x,y,z),(x,y+.91,z),.023,gold)
        if i in (0,19):
            block((.123,1.08,.123),(x,y+.46,z),pine)
            c.sphere('Finial',.085,(x,y+1.023,z),gold)
for x in (-1.372,1.372):
    rod((x,1.0,0),(x,4.6,6),.053,edge)
    rod((x,.41,0),(x,4.01,6),.021,gold)
c.export(out/'stair-flight.glb',20)
if len(args)>1:
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(args[1]).resolve()))
