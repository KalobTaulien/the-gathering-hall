"""Builds the realistic potted fig tree that stands opposite Misc items in the C.A. Shop.

    blender --background --python blender/make_shop_tree.py -- public/models/shop-tree.glb blender/shop-tree.blend

The other shop trees and the meeting rooms still use room-tree.glb (make_room.py).

How it stays light enough for a browser
- The branches are grown toward the crown (space colonisation), then skinned with tubes that lose
  sides as they get thinner.
- Leaves are not modelled one by one on the tree. Four leafy sprigs are modelled, rendered once into
  a small atlas (colour, cut-out and normals), and the crown is made of about two thousand folded
  cards that carry them.
- The cards are shaded as if they were the clump of foliage they belong to, and vertex colours
  darken the inside of the crown, so it reads as a solid volume without any extra lights.
- Each material is one mesh, so the tree is five draw calls.

Conventions
- Units are metres, Z-up; the exporter converts to Y-up. The origin is on the floor at the pot's
  centre, and the pot has the same footprint as room-tree.glb (see `fixtures` in shared/shop.js).
- "Accent" is the band round the pot, tinted by the hall like the other trees' bands. The hall
  smooths the cut-out edges of "Foliage" (see `addModel` in src/world.js).
- The script empties the open file instead of resetting Blender, so it also runs inside an open
  Blender. Everything random is seeded: the same script gives the same tree.
"""

import math
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
import numpy as np  # noqa: E402
from detail import Soup, empty_file, image, mix, normal_map, rgb, smoothstep, textured, tiling_noise, to_linear, to_srgb, unit  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
glb_path = Path(argv[0] if argv else 'shop-tree.glb').resolve()
blend_path = Path(argv[1]).resolve() if len(argv) > 1 else None

SOIL_Z = 0.62
UP = np.array([0.0, 0.0, 1.0])

# The clumps of foliage that make up the crown: centre and radius.
LOBES = np.array(
    [
        (0.74, 0.08, 2.42, 0.47),
        (0.36, 0.70, 2.36, 0.44),
        (-0.40, 0.66, 2.46, 0.47),
        (-0.80, -0.02, 2.36, 0.45),
        (-0.34, -0.70, 2.44, 0.48),
        (0.42, -0.66, 2.34, 0.44),
        (0.60, 0.42, 2.86, 0.43),
        (-0.24, 0.62, 2.98, 0.44),
        (-0.66, -0.20, 2.90, 0.46),
        (0.04, -0.64, 2.92, 0.45),
        (0.62, -0.26, 3.02, 0.41),
        (0.26, 0.24, 3.30, 0.42),
        (-0.34, 0.06, 3.34, 0.41),
        (0.12, -0.28, 3.38, 0.38),
        (0.02, 0.02, 3.60, 0.29),
    ]
)
SQUASH = 0.82  # the clumps are a little flatter than balls
CROWN = np.array([0.0, 0.0, 2.75])


# ========================================================================== TEXTURES =====
def bark_material():
    """Grey-brown bark: long plates between dark, wandering fissures."""
    rng = np.random.default_rng(5)
    size = (1024, 512)
    wide = np.abs(tiling_noise(rng, *size, 10, 1.8))
    fine = np.abs(tiling_noise(rng, *size, 23, 5))
    grain = tiling_noise(rng, *size, 60, 14)
    cloud = tiling_noise(rng, *size, 3, 4)
    broken = 0.75 + 0.25 * smoothstep(-0.5, 0.6, tiling_noise(rng, *size, 5, 7))
    height = 1 - 0.62 * broken * (1 - smoothstep(0, 0.4, wide)) - 0.26 * (1 - smoothstep(0, 0.34, fine)) + 0.07 * grain
    color = mix(rgb('#5a4a3d'), rgb('#8d7c6b'), smoothstep(0.25, 0.95, height))
    color = mix(color, rgb('#7d7c62'), 0.22 * smoothstep(0.1, 0.9, cloud))  # a trace of green
    color *= (1 + 0.07 * grain + 0.06 * cloud)[..., None]
    return textured('Bark', image('Bark', color), image('BarkNormal', normal_map(height, 3.2), True), 0.92)


def soil_material():
    rng = np.random.default_rng(6)
    size = (256, 256)
    crumbs = tiling_noise(rng, *size, 26, 26)
    grit = tiling_noise(rng, *size, 60, 60)
    height = 0.6 * crumbs + 0.4 * grit
    color = mix(rgb('#2f241a'), rgb('#6d5840'), smoothstep(-0.9, 1.1, height))
    return textured('Soil', image('Soil', color), image('SoilNormal', normal_map(height, 1.4), True), 0.98)


# ======================================================================== LEAF ATLAS =====
CELL = 0.36  # metres of sprig in one quarter of the atlas
ATLAS = 1024


def leaf_picture():
    """One leaf flat on: u runs across it, v from stalk to tip. Pale midrib and side veins."""
    v, u = np.mgrid[0:256, 0:256] / 255
    side = np.abs(u * 2 - 1)
    midrib = 1 - smoothstep(0.02, 0.085, side)
    veins = np.abs(((v * 9 - side * 1.5) % 1) - 0.5) * 2
    veins = smoothstep(0.86, 1, veins) * (1 - smoothstep(0.55, 0.95, side))
    color = mix(np.full((256, 256, 3), 0.9), np.array([1.0, 1.0, 0.95]), smoothstep(0.1, 1, side))
    color = mix(color, np.array([1.5, 1.38, 1.3]), np.maximum(0.85 * midrib, 0.3 * veins))
    return image('LeafVeins', color / 1.5, True)


def add_leaf(bm, layers, rng, base, direction, length, tone):
    """A folded, curling leaf with a pointed tip."""
    uv, tint = layers
    rows, half = 16, 3
    side = unit(np.cross(direction, UP))
    lift = np.cross(side, direction)
    roll = rng.normal(0, 0.45)
    side, lift = side * math.cos(roll) + lift * math.sin(roll), lift * math.cos(roll) - side * math.sin(roll)
    fold, curl, sway = rng.uniform(0.25, 0.6), rng.uniform(0.05, 0.3), rng.normal(0, 0.09)
    grid = []
    for i in range(rows + 1):
        t = i / rows
        width = 0.74 * t**0.62 * (1 - t) ** 1.12 * length * (0.94 + 0.1 * tone[3])
        spine = base + direction * (t * length) - lift * (curl * t * t * length) + side * (sway * t * t * length)
        row = []
        for j in range(-half, half + 1):
            s = j / half
            wave = 0.05 * math.sin(t * 13 + j) * abs(s)
            p = spine + side * (s * width) + lift * ((fold + wave) * abs(s) * width)
            row.append((bm.verts.new(p), (s * 0.5 + 0.5, t)))
        grid.append(row)
    for a, b in zip(grid, grid[1:]):
        for j in range(half * 2):
            corners = (a[j], a[j + 1], b[j + 1], b[j])
            face = bm.faces.new([vert for vert, _ in corners])
            face.smooth = True
            for loop, (_, coords) in zip(face.loops, corners):
                loop[uv].uv = coords
                loop[tint] = (*tone[:3], 1)


def add_stem(bm, layers, points, r0, r1):
    uv, tint = layers
    rings = []
    for i, p in enumerate(points):
        r = r0 + (r1 - r0) * i / (len(points) - 1)
        rings.append([bm.verts.new(p + r * np.array([math.cos(a), 0, math.sin(a)])) for a in np.linspace(0, math.tau, 7)[:-1]])
    color = to_linear(rgb('#6f6a42'))
    for lo, hi in zip(rings, rings[1:]):
        for k in range(6):
            face = bm.faces.new((lo[k], lo[(k + 1) % 6], hi[(k + 1) % 6], hi[k]))
            face.smooth = True
            for loop in face.loops:
                loop[uv].uv = (0.8, 0.5)
                loop[tint] = (*color, 1)


def build_sprig(bm, layers, rng, corner, leaves, young):
    """A sprig lying in its quarter of the atlas, growing up from the middle of the lower edge."""
    origin = np.array([corner[0] + CELL / 2, corner[1], 0.0])
    lean, bend = rng.normal(0, 0.02), rng.choice((-1, 1)) * rng.uniform(0.02, 0.045)

    def stem(t):
        return origin + np.array([lean * t + bend * math.sin(t * 2.4), t * CELL * 0.72, 0.018 * math.sin(t * 3)])

    add_stem(bm, layers, [stem(t) for t in np.linspace(0, 1, 9)], 0.0026, 0.001)
    dark, mid, light = (to_linear(rgb(h)) for h in ('#4c6a35', '#6a8a48', '#9db561'))
    for i in range(leaves):
        t = 0.1 + 0.9 * i / (leaves - 1)
        turn = (1 if i % 2 else -1) * (1.12 - 0.72 * t**2.2) + rng.normal(0, 0.2)
        if i == leaves - 1:
            turn = rng.normal(0, 0.15)
        direction = unit(np.array([math.sin(turn), math.cos(turn), rng.uniform(-0.25, 0.4)]))
        length = CELL * (0.4 - 0.12 * t) * rng.uniform(0.8, 1.12)
        fresh = np.clip((t - 1 + young) / max(young, 1e-3), 0, 1) * rng.uniform(0.5, 1)
        tone = mix(mix(dark, mid, np.array(rng.uniform(0.1, 1))), light, np.array(fresh * 0.8))
        # Later leaves sit higher, so that they overlap the ones below them.
        base = stem(t) + np.array([0, 0, 0.012 * (i % 3) + 0.02 * t])
        add_leaf(bm, layers, rng, base, direction, length, (*tone, rng.uniform(-1, 1)))


def render_linear(scene, path):
    scene.render.filepath = str(path)
    bpy.ops.render.render(scene=scene.name, write_still=True)
    loaded = bpy.data.images.load(str(path))
    pixels = np.empty(ATLAS * ATLAS * 4, np.float32)
    loaded.pixels.foreach_get(pixels)
    bpy.data.images.remove(loaded)
    return pixels.reshape(ATLAS, ATLAS, 4).astype(float)


def spread_color(premultiplied):
    """Straight colour, continued outside the leaves so that no edge picks up a dark fringe."""
    levels = [premultiplied]
    while levels[-1].shape[0] > 1:
        p = levels[-1]
        levels.append((p[0::2, 0::2] + p[1::2, 0::2] + p[0::2, 1::2] + p[1::2, 1::2]) / 4)
    filled = levels[-1]
    for level in reversed(levels[:-1]):
        filled = level + (1 - np.clip(level[..., 3:], 0, 1)) * np.repeat(np.repeat(filled, 2, 0), 2, 1)
    return filled[..., :3] / np.maximum(filled[..., 3:], 1e-6)


def foliage_material():
    """Model four sprigs, photograph them from above with Cycles and make the card material."""
    home = bpy.context.scene
    scene = bpy.data.scenes.new('Atlas')
    rng = np.random.default_rng(12)
    bm = bmesh.new()
    layers = bm.loops.layers.uv.new('UVMap'), bm.loops.layers.float_color.new('Tone')
    for k, (leaves, young) in enumerate(((11, 0.25), (13, 0.0), (10, 0.55), (14, 0.15))):
        build_sprig(bm, layers, rng, (k % 2 * CELL, k // 2 * CELL), leaves, young)
    mesh = bpy.data.meshes.new('Sprigs')
    bm.to_mesh(mesh)
    bm.free()
    sprigs = bpy.data.objects.new('Sprigs', mesh)
    scene.collection.objects.link(sprigs)

    camera = bpy.data.objects.new('AtlasCamera', bpy.data.cameras.new('AtlasCamera'))
    camera.data.type = 'ORTHO'
    camera.data.ortho_scale = CELL * 2
    camera.location = (CELL, CELL, 1)
    scene.collection.objects.link(camera)
    scene.camera = camera

    # An even white sky: the leaves shade each other softly, and the hall's own sun does the rest.
    world = bpy.data.worlds.new('Atlas')
    world.use_nodes = True
    sky = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    sky.inputs['Color'].default_value = (1, 1, 1, 1)
    sky.inputs['Strength'].default_value = 1
    scene.world = world
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 96
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    scene.render.resolution_x = scene.render.resolution_y = ATLAS
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'OPEN_EXR'
    scene.render.image_settings.color_mode = 'RGBA'

    def flat_material(name, build):
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        nodes, links = mat.node_tree.nodes, mat.node_tree.links
        nodes.clear()
        output = nodes.new('ShaderNodeOutputMaterial')
        links.new(build(nodes, links), output.inputs['Surface'])
        return mat

    def leaf_color(nodes, links):
        tone, veins, both = nodes.new('ShaderNodeVertexColor'), nodes.new('ShaderNodeTexImage'), nodes.new('ShaderNodeVectorMath')
        tone.layer_name = 'Tone'
        veins.image = leaf_picture()
        both.operation = 'MULTIPLY'
        links.new(tone.outputs['Color'], both.inputs[0])
        links.new(veins.outputs['Color'], both.inputs[1])
        gain = nodes.new('ShaderNodeVectorMath')
        gain.operation = 'SCALE'
        gain.inputs['Scale'].default_value = 1.5
        links.new(both.outputs[0], gain.inputs[0])
        diffuse = nodes.new('ShaderNodeBsdfDiffuse')
        links.new(gain.outputs[0], diffuse.inputs['Color'])
        return diffuse.outputs[0]

    def facing(nodes, links):
        # The camera looks straight down, so world normals are the card's tangent-space normals.
        geometry, half = nodes.new('ShaderNodeNewGeometry'), nodes.new('ShaderNodeVectorMath')
        half.operation = 'MULTIPLY_ADD'
        half.inputs[1].default_value = half.inputs[2].default_value = (0.5, 0.5, 0.5)
        links.new(geometry.outputs['Normal'], half.inputs[0])
        glow = nodes.new('ShaderNodeEmission')
        links.new(half.outputs[0], glow.inputs['Color'])
        return glow.outputs[0]

    with tempfile.TemporaryDirectory() as folder:
        mesh.materials.append(flat_material('SprigColor', leaf_color))
        color = render_linear(scene, Path(folder) / 'color.exr')
        mesh.materials[0] = flat_material('SprigNormal', facing)
        scene.cycles.samples = 24
        normals = render_linear(scene, Path(folder) / 'normal.exr')

    alpha = np.clip(color[..., 3], 0, 1)
    straight = to_srgb(spread_color(color))
    facing_map = spread_color(normals) * 2 - 1
    facing_map[..., 2] = np.abs(facing_map[..., 2])
    facing_map = mix(np.broadcast_to(UP, facing_map.shape), unit(facing_map), smoothstep(0, 0.6, alpha))
    atlas = image('Leaves', np.dstack([straight, alpha]))
    atlas_normals = image('LeavesNormal', unit(facing_map) * 0.5 + 0.5, True)

    if bpy.context.window:
        bpy.context.window.scene = home
    bpy.data.scenes.remove(scene)
    bpy.data.worlds.remove(world)
    bpy.data.objects.remove(sprigs)
    bpy.data.objects.remove(camera)
    bpy.data.meshes.remove(mesh)
    for name in ('SprigColor', 'SprigNormal'):
        bpy.data.materials.remove(bpy.data.materials[name])
    bpy.data.images.remove(bpy.data.images['LeafVeins'])
    return textured('Foliage', atlas, atlas_normals, 0.84, 0.55, cutoff=0.42, vertex_colors=True)


# ========================================================================== SKELETON =====
def trunk_line():
    """The trunk's centre line, from below the soil to where the first limbs leave it."""
    key = np.array([(0, 0, 0.5), (0.03, 0.01, 0.85), (0.055, -0.035, 1.2), (-0.01, -0.05, 1.55), (-0.035, 0.0, 1.85)])
    t = np.linspace(0, 1, 21) * (len(key) - 1)
    padded = np.vstack([2 * key[0] - key[1], key, 2 * key[-1] - key[-2]])
    points = []
    for value in t:
        i = min(int(value), len(key) - 2)
        f = value - i
        p0, p1, p2, p3 = padded[i : i + 4]
        points.append(
            0.5 * (2 * p1 + (p2 - p0) * f + (2 * p0 - 5 * p1 + 4 * p2 - p3) * f**2 + (3 * p1 - p0 - 3 * p2 + p3) * f**3)
        )
    return points


def grow():
    """Space colonisation: branches reach for points scattered through the crown until each point
    has been reached. Returns the nodes, their parents and how many tips each one feeds."""
    rng = np.random.default_rng(21)
    step, reach, close = 0.085, 1.3, 0.17
    weights = LOBES[:, 3] ** 2
    pick = rng.choice(len(LOBES), 760, p=weights / weights.sum())
    targets = unit(rng.standard_normal((len(pick), 3))) * rng.uniform(0.25, 1, (len(pick), 1)) ** (1 / 3)
    targets = LOBES[pick, :3] + targets * LOBES[pick, 3:] * 0.86 * np.array([1, 1, SQUASH])

    nodes = trunk_line()
    parents = [i - 1 for i in range(len(nodes))]
    first = len(nodes) - 6  # limbs leave the upper part of the trunk
    distance = np.full(len(targets), np.inf)
    nearest = np.zeros(len(targets), int)

    def consider(index):
        d = np.linalg.norm(targets - nodes[index], axis=1)
        closer = d < distance
        distance[closer], nearest[closer] = d[closer], index

    for index in range(first, len(nodes)):
        consider(index)
    grown = {}
    for _ in range(70):
        waiting = (distance > close) & (distance < reach)
        if not waiting.any():
            break
        fresh = []
        for index in np.unique(nearest[waiting]):
            pull = unit(targets[waiting & (nearest == index)] - nodes[index]).sum(0)
            heading = unit(nodes[index] - nodes[parents[index]])
            heading = unit(unit(pull) + 0.35 * heading + 0.1 * UP + rng.normal(0, 0.12, 3))
            if any(np.dot(heading, other) > 0.9 for other in grown.get(index, ())):
                distance[waiting & (nearest == index)] = 0  # stuck between two points: give up on them
                continue
            grown.setdefault(index, []).append(heading)
            nodes.append(nodes[index] + heading * step)
            parents.append(int(index))
            fresh.append(len(nodes) - 1)
        for index in fresh:
            consider(index)
    nodes = np.array(nodes)
    parents = np.array(parents)

    children = [[] for _ in nodes]
    for index, parent in enumerate(parents):
        if parent >= 0:
            children[parent].append(index)
    # Ease the zigzags out of the limbs.
    for _ in range(5):
        eased = nodes.copy()
        for index in range(16, len(nodes)):
            if children[index]:
                eased[index] = 0.5 * nodes[index] + 0.25 * nodes[parents[index]] + 0.25 * nodes[children[index]].mean(0)
        nodes = eased
    tips = np.zeros(len(nodes))
    for index in range(len(nodes) - 1, -1, -1):
        tips[index] = max(sum(tips[k] for k in children[index]), 1)
    return nodes, parents, children, tips


def thickness(tips, total, tip=0.0042, trunk=0.088):
    return tip * tips ** (math.log(trunk / tip) / math.log(total))


# ============================================================================ MESHES =====
def tube(soup, points, radii, sides, shape=None):
    """Skin a line of points. `shape` can push the surface in and out for the trunk."""
    points = np.array(points)
    tangents = unit(np.gradient(points, axis=0))
    side = unit(np.cross(tangents[0], [0.3, 0.9, 0.1]))
    turns = max(1, round(math.tau * max(radii) / 0.33))
    rows, coords, along = [], [], 0.0
    angles = np.linspace(0, math.tau, sides + 1)
    for i, (p, r) in enumerate(zip(points, radii)):
        side = unit(side - tangents[i] * np.dot(side, tangents[i]))
        other = np.cross(tangents[i], side)
        if i:
            along += np.linalg.norm(p - points[i - 1])
        ring = angles[:-1]
        reach = r * (shape(ring, p[2]) if shape else np.ones(sides))
        rows.append(p + np.outer(np.cos(ring) * reach, side) + np.outer(np.sin(ring) * reach, other))
        coords.append([(a / math.tau * turns, along / 0.66) for a in angles])
    soup.grid(rows, coords, closed=True)


def trunk_shape(angles, z):
    """Roots spread at the soil; shallow flutes run up from them and fade out."""
    height = max(z - SOIL_Z, 0)
    flare = 0.75 * math.exp(-height / 0.075) + 0.24 * math.exp(-height / 0.35)
    roots = 0.55 * np.cos(5 * angles + 0.6 + height) + 0.45 * np.cos(3 * angles + 2.1 - height * 0.7)
    flutes = 0.05 * np.cos(4 * angles + 1.3 + z * 1.1) + 0.03 * np.cos(7 * angles + z * 2.3)
    return 1 + flare * (1 + 0.55 * roots) + flutes


def build_wood(nodes, parents, children, tips):
    soup = Soup()
    radii = thickness(tips, tips[0])
    radii[:21] = np.linspace(0.105, thickness(tips[20], tips[0]), 21)
    starts = [0]
    while starts:
        index = starts.pop()
        chain = [index]
        if parents[index] >= 0:
            chain.insert(0, parents[index])
        while children[chain[-1]]:
            ordered = sorted(children[chain[-1]], key=lambda k: -tips[k])
            chain.append(ordered[0])
            starts.extend(ordered[1:])
        r = radii[chain].copy()
        for _ in range(3):  # ease the steps where side limbs leave
            r[2:-1] = 0.25 * r[1:-2] + 0.5 * r[2:-1] + 0.25 * r[3:]
        if parents[index] >= 0:
            # The limb starts inside its parent and swells a little where it comes out.
            r[0], r[1] = min(r[1] * 1.1, r[0] * 0.6), min(r[1] * 1.15, r[0])
        r[-1] *= 0.5
        thick = r.max()
        if index == 0:
            # The trunk needs closer rings where the roots spread.
            fine = np.concatenate([np.linspace(0, 6, 19), np.arange(7, len(chain))])
            points = np.array([np.interp(fine, range(len(chain)), nodes[chain][:, k]) for k in range(3)]).T
            tube(soup, points, np.interp(fine, range(len(chain)), r), 20, trunk_shape)
            continue
        keep = list(range(len(chain)))
        if thick < 0.014 and len(chain) > 3:
            keep = sorted({0, len(chain) - 1, *range(0, len(chain), 2)})
        sides = 12 if thick > 0.035 else 8 if thick > 0.02 else 5 if thick > 0.01 else 3
        tube(soup, nodes[chain][keep], r[keep], sides)
    return soup.build('Wood', BARK), radii


def crown_facing(points):
    """The way each point faces: away from the clump it is in, and a little away from the crown's
    middle. Also returns how deep it is inside, from 0 at the surface of the crown."""
    offset = (points[:, None, :] - LOBES[None, :, :3]) / (LOBES[None, :, 3:] * np.array([1, 1, SQUASH]))
    far = np.linalg.norm(offset, axis=2)
    weight = np.exp(-3.5 * far**2) + 1e-9
    clump = (unit(offset) * weight[..., None] * np.minimum(far, 1)[..., None]).sum(1) / weight.sum(1)[:, None]
    whole = (points - CROWN) / np.array([1.2, 1.2, 1.0])
    depth = np.clip(1 - np.linalg.norm(whole, axis=1), 0, 1)
    pocket = np.clip(np.exp(-2.2 * far**2).sum(1) - 0.55, 0, 1.2) / 1.2
    return unit(unit(clump) * 0.75 + unit(whole) * 0.45), 0.6 * depth + 0.4 * pocket


def build_foliage(nodes, parents, children, tips):
    rng = np.random.default_rng(31)
    spots = []
    for index in range(21, len(nodes)):
        if tips[index] > 7:
            continue
        heading = unit(nodes[index] - nodes[parents[index]])
        here = 2 if children[index] else 3
        for k in range(here):
            back = (k + rng.uniform(0, 1)) / here if children[index] else 0.15 * k
            spots.append((nodes[index] + (nodes[parents[index]] - nodes[index]) * back, heading, not children[index] and k == 0))
    base = np.array([s[0] for s in spots])
    heading = np.array([s[1] for s in spots])
    tip = np.array([s[2] for s in spots])
    count = len(spots)
    outward, _ = crown_facing(base)

    # Sprigs leave the branch sideways, reach outward and hang a little.
    swing = unit(np.cross(heading, unit(rng.standard_normal((count, 3)))))
    grow_dir = unit(
        heading * np.where(tip, 1.0, 0.35)[:, None]
        + swing * np.where(tip, 0.2, 0.7)[:, None]
        + outward * 0.75
        - UP * rng.uniform(0.0, 0.5, (count, 1))
    )
    face_dir = outward * 0.75 + UP * 0.6 + rng.standard_normal((count, 3)) * 0.42
    face_dir = unit(face_dir - grow_dir * (face_dir * grow_dir).sum(1, keepdims=True))
    side_dir = np.cross(grow_dir, face_dir)
    length = rng.uniform(0.3, 0.42, count)
    cell = rng.integers(0, 4, count)
    mirror = rng.choice((-1, 1), count)
    fold = rng.uniform(0.05, 0.3, count)
    droop = rng.uniform(0.04, 0.2, count)

    ts, ss = (0, 0.5, 1), (-1, 0, 1)
    grid = np.zeros((count, 9, 3))
    coords = np.zeros((count, 9, 2))
    for i, t in enumerate(ts):
        for j, s in enumerate(ss):
            grid[:, i * 3 + j] = (
                base
                + grow_dir * (length * t)[:, None]
                + side_dir * (s * length / 2)[:, None]
                - face_dir * (abs(s) * fold * length / 2)[:, None]
                - UP * (droop * length * t * t * 1.5)[:, None]
            )
            inset = 0.004
            coords[:, i * 3 + j, 0] = (cell % 2) * 0.5 + 0.25 + s * mirror * (0.25 - inset)
            coords[:, i * 3 + j, 1] = (cell // 2) * 0.5 + inset + t * (0.5 - 2 * inset)

    # Nothing hangs in the eyes of someone standing beside the pot (the hall's eye height is 1.68 m).
    clear_of_heads = grid[:, :, 2].min(1) > 1.8
    grid, coords, face_dir = grid[clear_of_heads], coords[clear_of_heads], face_dir[clear_of_heads]
    count = len(grid)

    flat = grid.reshape(-1, 3)
    facing, depth = crown_facing(flat)
    normals = unit(facing * 0.8 + np.repeat(face_dir, 9, 0) * 0.45)

    # Darker inside the crown and underneath, fresher at the outside, and no two sprigs alike.
    light = 1.1 - 0.72 * smoothstep(0.1, 0.75, depth)
    light *= 0.86 + 0.14 * smoothstep(2.0, 3.0, flat[:, 2])
    light *= np.repeat(rng.uniform(0.84, 1.1, count), 9)
    warmth = np.repeat(rng.normal(0, 0.05, count), 9)
    shade = np.clip(np.stack([light * (1 + warmth), light, light * (1 - 1.4 * warmth)], 1), 0, 1)

    soup = Soup()
    for card in range(count):
        rows = [grid[card, i * 3 : i * 3 + 3] for i in range(3)]
        soup.grid(rows, [coords[card, i * 3 : i * 3 + 3] for i in range(3)])
    obj = soup.build('Foliage', FOLIAGE)
    layer = obj.data.color_attributes.new('Shade', 'FLOAT_COLOR', 'POINT')
    layer.data.foreach_set('color', np.hstack([shade, np.ones((len(shade), 1))]).astype(np.float32).ravel())
    obj.data.normals_split_custom_set_from_vertices(normals.tolist())
    return obj


def build_pot():
    """The same pot as room-tree.glb, with a rounder lip."""
    profile = [(0, 0), (0.48, 0), (0.58, 0.04), (0.73, 0.6), (0.78, 0.6), (0.78, 0.7), (0.66, 0.7), (0.66, 0.6), (0, 0.6)]
    c.lathe('PotShell', profile, POT, steps=64, bevel=0.012)
    band = [(0.664, 0.3), (0.689, 0.3), (0.699, 0.42), (0.674, 0.42), (0.664, 0.3)]
    c.lathe('PotBand', band, ACCENT, steps=64, smooth_angle=60)


def build_soil():
    """Mounded soil, with bark chippings and a few pebbles."""
    rng = np.random.default_rng(41)

    def ground(x, y):
        r = math.hypot(x, y)
        bumps = 0.012 * math.sin(x * 17 + 1) * math.cos(y * 14) + 0.008 * math.sin(x * 31 + y * 23)
        return SOIL_Z + 0.055 * math.exp(-((r / 0.33) ** 2)) + bumps * min(1, (0.68 - r) * 6)

    soup = Soup()
    rows, coords = [], []
    for r in np.linspace(0.665, 0.02, 9):
        ring = np.linspace(0, math.tau, 37)
        points = [(r * math.cos(a), r * math.sin(a)) for a in ring]
        rows.append([(x, y, ground(x, y)) for x, y in points[:-1]])
        coords.append([(x / 0.4, y / 0.4) for x, y in points])
    soup.grid(rows, coords, closed=True)
    soil = soup.build('SoilTop', SOIL)

    chips = Soup()
    for _ in range(110):
        a, r = rng.uniform(0, math.tau), math.sqrt(rng.uniform(0.05, 0.38))
        x, y = r * math.cos(a), r * math.sin(a)
        long, wide, thick = rng.uniform(0.022, 0.05), rng.uniform(0.01, 0.02), rng.uniform(0.004, 0.009)
        turn = Matrix.Rotation(rng.uniform(0, math.tau), 3, 'Z') @ Matrix.Rotation(rng.normal(0, 0.3), 3, 'X') @ Matrix.Rotation(rng.normal(0, 0.25), 3, 'Y')
        place = Vector((x, y, ground(x, y) + 0.004))
        corners = [(-long, -wide * 0.6), (long * 0.8, -wide), (long, wide * 0.7), (-long * 0.8, wide)]
        rows = [
            [place + turn @ Vector((px * k, py * k, pz)) for px, py in corners]
            for k, pz in ((1, -thick), (0.92, thick), (0.01, thick * 1.2))
        ]
        u, v = rng.uniform(0, 1, 2)
        coords = [[(u + k * 0.06, v + i * 0.05) for k in range(5)] for i in range(3)]
        chips.grid(rows, coords, closed=True)
    chips = chips.build('Chips', BARK)
    chips.data.shade_flat()

    pebbles, taken = bmesh.new(), []
    while len(taken) < 12:
        a, r = rng.uniform(0, math.tau), rng.uniform(0.3, 0.6)
        x, y, size = r * math.cos(a), r * math.sin(a), rng.uniform(0.018, 0.038)
        if any(math.hypot(x - px, y - py) < 1.5 * (size + other) for px, py, other in taken):
            continue
        taken.append((x, y, size))
        stone = bmesh.ops.create_icosphere(pebbles, subdivisions=2, radius=size)['verts']
        turn = Matrix.Rotation(rng.uniform(0, math.tau), 3, 'Z')
        stretch = Vector((rng.uniform(1, 1.4), 1, rng.uniform(0.5, 0.7)))
        lumps = rng.normal(0, 0.05 * size, (len(stone), 3))
        for vert, lump in zip(stone, lumps):
            vert.co = turn @ ((vert.co + Vector(lump)) * stretch) + Vector((x, y, ground(x, y) + size * 0.15))
    pebbles = c.bmesh_object('Pebbles', pebbles, [POT])
    pebbles.data.shade_smooth()
    return soil, chips, pebbles


# ============================================================================= BUILD =====
empty_file()
POT = c.hex_material('Pot', '#d3cbb8', 0.85)
ACCENT = c.hex_material('Accent', '#a2a88a', 0.85)
SOIL = soil_material()
BARK = bark_material()
FOLIAGE = foliage_material()

skeleton = grow()
wood, _ = build_wood(*skeleton)
foliage = build_foliage(*skeleton)
build_pot()
soil, chips, pebbles = build_soil()
for part in (soil, wood, chips, foliage, pebbles):
    c.add_part(part)

# One mesh per material.
exported = []
groups = [(m, [obj for obj in c.parts if obj.data.materials[0] == m]) for m in (POT, ACCENT, SOIL, BARK, FOLIAGE)]
for material, objects in groups:
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = joined.data.name = f'shop-tree-{material.name}'
    exported.append(joined)
c.parts = []

bpy.ops.object.select_all(action='DESELECT')
for obj in exported:
    obj.select_set(True)
glb_path.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(glb_path),
    export_format='GLB',
    export_yup=True,
    use_selection=True,
    export_image_format='WEBP',
    export_image_quality=88,
)
for obj in exported:
    obj.data.calc_loop_triangles()
    print(f'{obj.name}: {len(obj.data.loop_triangles)} triangles')
print(f'Exported {glb_path} ({glb_path.stat().st_size / 1024:.0f} KB)')
if blend_path:
    bpy.ops.wm.save_as_mainfile(filepath=str(blend_path), compress=True)
