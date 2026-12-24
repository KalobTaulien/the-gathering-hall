"""The parts every medallion script shares: the coin, its raised designs and its metal.

A coin has a radius of 500 units, y up. `U` scales it to 0.32 m across (the size the shop displays
things at). A design is a list of outlines, as in outlines.py.
"""

import math

import bmesh
import bpy
import common as c
import numpy as np
from outlines import area, circle, fill, rasterize, trace_image

U = 0.16 / 500
FIELD = 31  # height of the flat field above the middle of the coin
RELIEF = 38  # height of the lettering
RIM = 470  # where the field meets the rim


# ====================================================================== DESIGNS =========
def ring(radius, half=4.5):
    return [circle(radius + half, steps=80), circle(radius - half, steps=80)]


def logo(path):
    """The C.A. logo without its outermost ring, whose place the rim takes."""
    loops, _ = trace_image(path, 0.45, tolerance=0.7)
    loops.sort(key=lambda loop: -abs(area(loop)))
    xs, ys = [x for x, _ in loops[0]], [y for _, y in loops[0]]
    cx, cy, k = (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, 1000 / (max(xs) - min(xs))
    return [[((x - cx) * k, (y - cy) * k) for x, y in loop] for loop in loops[2:]]


def move(loops, dx):
    return [[(x + dx, y) for x, y in loop] for loop in loops]


# ====================================================================== METAL ===========
def blur(image, sigma):
    """A Gaussian blur; `sigma` is in pixels, one per axis (rows, columns)."""
    for axis, s in enumerate(sigma):
        reach = math.ceil(3 * s)
        weights = np.exp(-0.5 * (np.arange(-reach, reach + 1) / s) ** 2)
        padded = np.pad(image, [(reach, reach) if a == axis else (0, 0) for a in (0, 1)], mode='edge')
        image = np.apply_along_axis(np.convolve, axis, padded, weights / weights.sum(), mode='valid')
    return image


def field_material(name, design, tint, size, extent, seed=1, rough=0.42, metallic=0.2, depth=0.92, grain=(0.6, 7), rim_shade=True):
    """The flat field under a design, covering the square `extent` units from the centre. `depth` is how
    much it darkens beside the lettering. `grain` is how far its fine grain is drawn out, up and across."""
    rng = np.random.default_rng(seed)
    unit = size / (2 * extent)
    x = ((np.arange(size) + 0.5) / size * 2 - 1) * extent
    x, y = np.meshgrid(x, x)
    raised = rasterize(design, size, extent).astype(float)
    near, wide = blur(raised, (5 * unit,) * 2), blur(raised, (15 * unit,) * 2)
    shade = 1.1 * near + 0.5 * wide
    if rim_shade:
        shade += 0.6 * np.exp(-(((RIM - np.hypot(x, y)) / 9) ** 2))
    grain = blur(rng.standard_normal((size, size)), grain)
    colour = np.clip(1 - depth * shade, 0.16, 1) * (1 + 0.045 * grain / grain.std())
    pixels = np.ones((size, size, 4), dtype=np.float32)
    pixels[..., :3] = np.clip(colour[..., None] * tint(x, y), 0, 1)
    image = bpy.data.images.new(name, size, size)
    image.pixels.foreach_set(pixels.ravel())
    image.pack()
    material = c.hex_material(name, '#ffffff', rough, metallic=metallic)
    nodes = material.node_tree.nodes
    texture = nodes.new('ShaderNodeTexImage')
    texture.image = image
    material.node_tree.links.new(texture.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    return material


# ====================================================================== THE COIN ========
def field(name, inner, outer, material, extent, turned=False, steps=96):
    """The flat face between two radii. An `inner` radius of 0 gives a disc."""
    side = -1 if turned else 1
    bm = bmesh.new()
    layer = bm.loops.layers.uv.new('UVMap')

    def loop_of(radius):
        return [(radius * math.cos(math.tau * k / steps), radius * math.sin(math.tau * k / steps)) for k in range(steps)]

    def face(points):
        # On the back, x runs the other way, which also keeps the face pointing outward.
        made = bm.faces.new([bm.verts.new(c.T(side * x * U, y * U, side * FIELD * U)) for x, y in points])
        for corner, (x, y) in zip(made.loops, points):
            corner[layer].uv = (x / extent / 2 + 0.5, y / extent / 2 + 0.5)

    rim = loop_of(outer)
    if inner:
        hole = loop_of(inner)
        for k in range(steps):
            j = (k + 1) % steps
            face([hole[k], rim[k], rim[j], hole[j]])
    else:
        face(rim)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    c.add_part(obj)


def relief(design, metal, turned=False, bevel=0.7):
    fill('Relief', design, FIELD - 1, RELIEF, metal, bevel=bevel, scale=U, turned=turned, open_back=True)


def edge(metal):
    """The rim, which stands a little above the lettering and is rounded over."""
    half = [(RIM - 3, FIELD - 1), (RIM + 3, FIELD + 7), (RIM + 9, 42), (RIM + 16, 43), (RIM + 23, 40), (498, 33), (500, 24)]
    profile = half + [(r, -z) for r, z in reversed(half)]
    steps = 112
    bm = bmesh.new()
    loops = [
        [bm.verts.new(c.T(r * math.cos(math.tau * k / steps) * U, r * math.sin(math.tau * k / steps) * U, z * U)) for r, z in profile]
        for k in range(steps)
    ]
    for a, b in zip(loops, loops[1:] + loops[:1]):
        for k in range(len(profile) - 1):
            bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    obj = c.bmesh_object('Edge', bm, [metal])
    # The ring is open on the inside, so make sure it was not turned inside out.
    outermost = max(obj.data.polygons, key=lambda p: math.hypot(p.center.x, p.center.z))
    if outermost.normal.dot(outermost.center) < 0:
        obj.data.flip_normals()
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(60))
    c.add_part(obj)


# ====================================================================== THE FINISHED COINS
count = 0


def medallion(name, *meshes):
    global count
    root = bpy.data.objects.new(name, None)
    root.empty_display_size = 0.02
    root.location = c.T(count * 0.36, 0, 0)
    bpy.context.collection.objects.link(root)
    count += 1
    for mesh in meshes:
        obj = bpy.data.objects.new(f'{name}-{mesh.name}', mesh)
        obj.parent = root
        bpy.context.collection.objects.link(obj)
