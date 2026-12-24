"""Helpers for the shop's textured models (make_shop_tree.py, make_shop_nook.py): painting tiling
textures with numpy, materials that survive the glTF export, and building meshes with UVs."""

import bpy
import common as c
import numpy as np


def empty_file():
    """Empty the open file. Unlike common.reset this leaves Blender itself alone, so a script can
    also run inside an open Blender."""
    for blocks in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(blocks):
            blocks.remove(block)
    for image in list(bpy.data.images):
        if image.type not in ('RENDER_RESULT', 'COMPOSITING'):
            bpy.data.images.remove(image)
    c.parts = []


def unit(v):
    return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)


def smoothstep(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def rgb(hex_color):
    return np.array([int(hex_color[i : i + 2], 16) / 255 for i in (1, 3, 5)])


def to_linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4)


def to_srgb(v):
    v = np.clip(v, 0, 1)
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * v ** (1 / 2.4) - 0.055)


def mix(a, b, t):
    return a + (b - a) * t[..., None]


# Images are numpy arrays with the bottom row first, as Blender stores them.
def tiling_noise(rng, height, width, across, up):
    """Smooth noise, about -1..1, that repeats at the edges, with `across` by `up` features."""
    fy = np.fft.fftfreq(height, 1 / height)[:, None]
    fx = np.fft.fftfreq(width, 1 / width)[None, :]
    ring = np.exp(-2.2 * (np.sqrt((fx / across) ** 2 + (fy / up) ** 2) - 1) ** 2)
    ring[0, 0] = 0
    noise = np.fft.ifft2(np.fft.fft2(rng.standard_normal((height, width))) * ring).real
    return noise / (2.2 * noise.std())


def normal_map(height, strength):
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    return unit(np.dstack([-dx, -dy, np.ones_like(height)])) * 0.5 + 0.5


def image(name, pixels, data=False):
    height, width = pixels.shape[:2]
    if pixels.shape[2] == 3:
        pixels = np.dstack([pixels, np.ones((height, width))])
    img = bpy.data.images.new(name, width, height, alpha=True, is_data=data)
    img.alpha_mode = 'CHANNEL_PACKED'  # keep the colour under the cut-out
    img.pixels.foreach_set(np.clip(pixels, 0, 1).astype(np.float32).ravel())
    img.pack()
    return img


def textured(name, color, normals=None, roughness=0.9, strength=1.0, metallic=0.0, tint=None, cutoff=None, vertex_colors=False):
    """A Principled material in the layout that the glTF exporter understands. `tint` is a hex colour
    that multiplies the image, so that several materials can share one."""
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    tree = mat.node_tree
    bsdf = next(n for n in tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    tex = tree.nodes.new('ShaderNodeTexImage')
    tex.image = color
    out = tex.outputs['Color']
    if vertex_colors or tint:
        blend = tree.nodes.new('ShaderNodeMix')
        blend.data_type, blend.blend_type = 'RGBA', 'MULTIPLY'
        blend.inputs[0].default_value = 1
        sockets = [s for s in blend.inputs if s.type == 'RGBA']
        tree.links.new(out, sockets[0])
        if vertex_colors:
            attribute = tree.nodes.new('ShaderNodeVertexColor')
            attribute.layer_name = 'Shade'
            tree.links.new(attribute.outputs['Color'], sockets[1])
        else:
            sockets[1].default_value = (*to_linear(rgb(tint)), 1)
        out = next(s for s in blend.outputs if s.type == 'RGBA')
    tree.links.new(out, bsdf.inputs['Base Color'])
    if normals:
        bump = tree.nodes.new('ShaderNodeTexImage')
        bump.image = normals
        node = tree.nodes.new('ShaderNodeNormalMap')
        node.inputs['Strength'].default_value = strength
        tree.links.new(bump.outputs['Color'], node.inputs['Color'])
        tree.links.new(node.outputs['Normal'], bsdf.inputs['Normal'])
    if cutoff is not None:
        # 1 - (alpha < cutoff) is exported as an alpha mask.
        less = tree.nodes.new('ShaderNodeMath')
        less.operation = 'LESS_THAN'
        less.inputs[1].default_value = cutoff
        flip = tree.nodes.new('ShaderNodeMath')
        flip.operation = 'SUBTRACT'
        flip.inputs[0].default_value = 1
        tree.links.new(tex.outputs['Alpha'], less.inputs[0])
        tree.links.new(less.outputs[0], flip.inputs[1])
        tree.links.new(flip.outputs[0], bsdf.inputs['Alpha'])
    mat.use_backface_culling = cutoff is None
    return mat


class Soup:
    """Collects vertices, faces and per-corner UVs for one mesh."""

    def __init__(self):
        self.verts, self.faces, self.uvs = [], [], []

    def grid(self, rows, coords, closed=False):
        """Quads between rows of points. `coords` gives the UV of each point, with one more column
        than there are points when the rows close into rings."""
        start, width = len(self.verts), len(rows[0])
        for row in rows:
            self.verts.extend(row)
        for i in range(len(rows) - 1):
            for k in range(width if closed else width - 1):
                j = (k + 1) % width
                a, b = start + i * width, start + (i + 1) * width
                self.faces.append((a + k, a + j, b + j, b + k))
                self.uvs.extend((coords[i][k], coords[i][k + 1], coords[i + 1][k + 1], coords[i + 1][k]))

    def build(self, name, material):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata([tuple(map(float, v)) for v in self.verts], [], self.faces)
        mesh.uv_layers.new(name='UVMap').data.foreach_set('uv', np.array(self.uvs, np.float32).ravel())
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
        mesh.materials.append(material)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        return obj
