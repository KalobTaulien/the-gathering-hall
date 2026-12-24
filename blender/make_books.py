"""Builds the C.A. books sold in the shop, from their covers in the store.

    blender --background --python blender/make_books.py -- blender/book-covers public/models/shop/books.glb blender/books.blend

Simple models: a block of pages in a cover that carries the store's own picture.

Conventions
- Every book is a node in one GLB, and config/shop.json picks one with `books.glb#name`.
- Dimensions are in inches, from the middle of the book with y up. Each book is scaled to 0.32 m tall
  (the size the shop displays things at). The front faces +z, so the spine is at -x.
- The store shows only one back cover and no spines. The others are left plain, in the cover's colour.
  The bars on Hope, Faith & Courage run off its edges, so they are carried on round it.
"""

import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
import numpy as np  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :]
covers = Path(argv[0]).resolve()
glb_path = Path(argv[1])
blend_path = argv[2] if len(argv) > 2 else None
WHOLE = (0, 1)  # a cover picture's full width
EDGE = (0.002, 0.004)  # a sliver of it, beside the spine

c.reset()


def textured(name, image, roughness, metallic=0.0):
    material = c.hex_material(name, '#ffffff', roughness, metallic=metallic)
    nodes = material.node_tree.nodes
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    material.node_tree.links.new(texture.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    return material


def page_edges(name, colour, roughness, metallic=0.0):
    """The edges of many pages: fine lines side by side."""
    shade = 0.93 + 0.07 * np.random.default_rng(7).uniform(-1, 1, 128)
    pixels = np.ones((4, 128, 4), dtype=np.float32)
    pixels[..., :3] = np.clip(shade[None, :, None] * [int(colour[i : i + 2], 16) / 255 for i in (1, 3, 5)], 0, 1)
    image = bpy.data.images.new(name, 128, 4, alpha=False)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    return textured(name, image, roughness, metallic)


PAGES = page_edges('Pages', '#f4eddc', 0.9)
SILVER_PAGES = page_edges('SilverPages', '#c9ccd2', 0.35, metallic=0.3)


def book(name, width, height, thickness, colour, back=None, wrapped=False, hard=False):
    """`colour` is the plain part of the cover. `back` is a picture for the back, and `wrapped`
    carries the front picture's edge round the spine and back instead."""
    board, overhang = (0.09, 0.11) if hard else (0.025, 0.02)
    roughness = 0.55 if hard else 0.42
    front = textured(name, bpy.data.images.load(str(covers / f'{name}.jpg')), roughness)
    plain = c.hex_material(f'{name}-plain', colour, roughness)
    if back:
        behind = textured(back, bpy.data.images.load(str(covers / f'{back}.jpg')), roughness)
    materials = [front, plain, SILVER_PAGES if hard else PAGES] + ([behind] if back else [])
    FRONT, PLAIN, EDGES, BACK = range(4)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    scale = 0.32 / height
    x0, x1, y0, y1, z = -width / 2, width / 2, -height / 2, height / 2, thickness / 2

    def face(points, material=PLAIN, corners=None):
        made = bm.faces.new([bm.verts.new(c.T(*(value * scale for value in point))) for point in points])
        made.material_index = material
        for loop, corner in zip(made.loops, corners or [(0, 0)] * len(points)):
            loop[uv].uv = corner

    def upright(left, right, material, across=WHOLE):
        """A face from bottom to top between two (x, z) points, given from left to right as seen."""
        (xa, za), (xb, zb) = left, right
        corners = [(across[0], 0), (across[1], 0), (across[1], 1), (across[0], 1)]
        face([(xa, y0, za), (xb, y0, zb), (xb, y1, zb), (xa, y1, za)], material, corners)

    around = (FRONT, EDGE) if wrapped else (PLAIN,)
    upright((x0, z), (x1, z), FRONT)
    upright((x1, -z), (x0, -z), *((BACK,) if back else around))
    # The spine is flat on a paperback and rounded on the hardback.
    bulge = 0.14 if hard else 0
    angles = [math.pi * k / 8 for k in range(9)] if hard else [0, math.pi]
    spine = [(x0 - bulge * math.sin(a), -z * math.cos(a)) for a in angles]
    for a, b in zip(spine, spine[1:]):
        upright(a, b, *around)
    # The boards: their outer edges, the ends you see from above and below, and their inner faces.
    for outer, inner in ((z, z - board), (-(z - board), -z)):
        upright((x1, outer), (x1, inner), *around)
        for y, order in ((y1, 1), (y0, -1)):
            face([(x0, y, outer), (x1, y, outer), (x1, y, inner), (x0, y, inner)][::order])
    upright((x1, z - board), (x0, z - board), PLAIN)
    upright((x0, -z + board), (x1, -z + board), PLAIN)
    for y, order in ((y1, 1), (y0, -1)):
        face(([(x, y, d) for x, d in spine] + [(x0 + board, y, z), (x0 + board, y, -z)])[::-order])
    # The pages, held a little inside the cover.
    px, py, pz = x1 - overhang, y1 - overhang, z - board
    lines = [(0, 0), (1, 0), (1, 1), (0, 1)]
    face([(px, -py, pz), (px, -py, -pz), (px, py, -pz), (px, py, pz)], EDGES, lines)
    for y, order in ((py, 1), (-py, -1)):
        face([(px, y, pz), (px, y, -pz), (x0, y, -pz), (x0, y, pz)][::order], EDGES, lines[::order])

    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    for material in materials:
        mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    obj.location = c.T(len(books) * 0.3, 0, 0)
    bpy.context.collection.objects.link(obj)
    if hard:
        # Join the strips of the spine so that it shades as a curve.
        for selected in books:
            selected.select_set(False)
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=1e-6)
        bpy.ops.object.mode_set(mode='OBJECT')
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(40))
    books.append(obj)


books = []
book('hope-faith-courage-1', 5.54, 8.5, 0.8, '#0b5b4e', wrapped=True)
book('hope-faith-courage-2', 5.6, 8.5, 0.8, '#0a5c50', wrapped=True)
book('a-quiet-peace', 5.29, 8.5, 0.9, '#5e7090')
book('a-quiet-peace-limited', 5.6, 8.5, 1.05, '#2c444c', hard=True)
book('twelve-step-companion-guide', 8.5, 11, 0.55, '#015c4d', back='twelve-step-companion-guide-back')
book('recalling-the-early-days', 5.68, 8.5, 0.55, '#035851')

bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format='GLB', export_apply=True, export_yup=True)
print('Exported', glb_path)
if blend_path:
    bpy.ops.file.pack_all()
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend_path).resolve()), compress=True)
