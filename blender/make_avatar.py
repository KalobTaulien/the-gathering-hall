"""Builds the visitor avatar: a gender-neutral figure in a t-shirt, jeans and sneakers, with a face,
hair and hands, in a standing and a seated pose.

Run headless with Blender (or the `bpy` pip module):

    blender --background --python blender/make_avatar.py -- public/models/avatar.glb blender/avatar.blend

Conventions
- Points are written as (x, y, f): x to the side, y up, f forward. The avatar faces -z in Three.js
  (Blender +Y), the same way the camera looks at yaw 0, so the hall turns it by the guest's yaw.
- Origin on the floor under the body (standing), or under the middle of the seat (seated).
- The GLB has two root nodes, "Standing" and "Seated"; the hall shows one of them.
- Standing has joint nodes the hall turns to make people walk (src/walk.js): "ArmL" > "ForearmL"
  and "LegL" > "ShinL", and the same on the right. Each sits at its shoulder, elbow, hip or knee.
- The "Shirt" and "ShirtTrim" materials are tinted by the hall with each guest's t-shirt colour.
"""

import math
import sys
from contextlib import contextmanager
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bmesh  # noqa: E402
import bpy  # noqa: E402
import common as c  # noqa: E402
from mathutils import Matrix, Vector  # noqa: E402

argv = sys.argv[sys.argv.index('--') + 1 :] if '--' in sys.argv else []
glb_path = argv[0] if argv else 'avatar.glb'
blend_path = argv[1] if len(argv) > 1 else None

c.reset()

SHIRT = c.hex_material('Shirt', '#ffffff', 0.85)
TRIM = c.hex_material('ShirtTrim', '#c8c8c8', 0.85)
SKIN = c.hex_material('Skin', '#c99a78', 0.62)
LIP = c.hex_material('Lip', '#a8685c', 0.5)
HAIR = c.hex_material('Hair', '#3d2b20', 0.7)
EYE = c.hex_material('EyeWhite', '#eeeae2', 0.3)
IRIS = c.hex_material('Iris', '#3b2a1e', 0.15)
JEANS = c.hex_material('Jeans', '#3a4a5e', 0.9)
STITCH = c.hex_material('Stitch', '#5d6e84', 0.9)
BELT = c.hex_material('Belt', '#3a2b20', 0.55)
BRASS = c.hex_material('Brass', '#bbaa72', 0.35, metallic=0.6)
SHOE = c.hex_material('Shoe', '#d8d2c4', 0.75)
SOLE = c.hex_material('Sole', '#8d877b', 0.85)
LACE = c.hex_material('Lace', '#514c45', 0.8)

parts = []  # (joint name or None, object)
joints = {}  # joint name -> (pivot, parent joint name or None)
joint_stack = [None]


@contextmanager
def joint(name, pivot):
    """Parts made inside belong to a joint that turns about `pivot`, nested in any enclosing one."""
    joints[name] = (pivot, joint_stack[-1])
    joint_stack.append(name)
    yield
    joint_stack.pop()


def P(p):
    return Vector((p[0], p[2], p[1]))


def add(a, b):
    return tuple(a[i] + b[i] for i in range(3))


def mix(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def make(name, bm, material, subdivide=0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(material)
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    if subdivide:
        mod = obj.modifiers.new('Subsurf', 'SUBSURF')
        mod.levels = mod.render_levels = subdivide
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    parts.append((joint_stack[-1], obj))
    return obj


def tube(name, rings, material, sides=16, cap=0.45, square=2.0):
    """A smooth limb through `rings` of (point, half_width, half_depth). Each cross-section is square
    to the path; half_width runs sideways (x) where the path allows. `cap` rounds the two ends
    (0 leaves them flat) and `square` above 2 flattens the cross-section into a rounded box."""
    pts = [P(r[0]) for r in rings]
    radii = [(r[1], r[2]) for r in rings]
    tangents = []
    for i in range(len(pts)):
        d = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
        tangents.append(d.normalized())
    if cap:
        for end, sign, at in ((0, -1, 0), (-1, 1, len(pts) + 1)):
            a, b = radii[end]
            base, t = pts[end], tangents[end]
            r = min(a, b) * cap
            extra = [(base + t * sign * r * 0.6, (a * 0.82, b * 0.82)), (base + t * sign * r, (a * 0.45, b * 0.45))]
            for p, radius in extra:
                index = 0 if end == 0 else len(pts)
                pts.insert(index, p)
                radii.insert(index, radius)
                tangents.insert(index, t)
    bm = bmesh.new()
    loops = []
    side = None
    for p, (a, b), t in zip(pts, radii, tangents):
        if side is None:
            guess = Vector((1, 0, 0)) if abs(t.x) < 0.9 else Vector((0, 1, 0))
        else:
            guess = side
        side = (guess - t * guess.dot(t)).normalized()
        other = t.cross(side)
        loop = []
        for k in range(sides):
            angle = math.tau * k / sides
            cs, sn = math.cos(angle), math.sin(angle)
            u = math.copysign(abs(cs) ** (2 / square), cs)
            v = math.copysign(abs(sn) ** (2 / square), sn)
            loop.append(bm.verts.new(p + side * u * a + other * v * b))
        loops.append(loop)
    for lo, hi in zip(loops, loops[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new((lo[k], lo[j], hi[j], hi[k]))
    bm.faces.new(loops[0])
    bm.faces.new(loops[-1])
    return make(name, bm, material)


def line(name, points, radius, material, sides=6):
    return tube(name, [(p, radius, radius) for p in points], material, sides=sides, cap=1)


def hoop(name, center, a, b, radius, material, segments=40, sides=6, dip=0.0):
    """A ring lying flat around `center` (half-width a, half-depth b). `dip` lowers its front."""
    bm = bmesh.new()
    loops = []
    for i in range(segments):
        t = math.tau * i / segments
        out = Vector((math.cos(t), math.sin(t), 0))
        p = P(center) + Vector((math.cos(t) * a, math.sin(t) * b, -dip * max(math.sin(t), 0) ** 2))
        loops.append(
            [
                bm.verts.new(p + out * math.cos(math.tau * k / sides) * radius + Vector((0, 0, math.sin(math.tau * k / sides) * radius)))
                for k in range(sides)
            ]
        )
    for i, lo in enumerate(loops):
        hi = loops[(i + 1) % segments]
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new((lo[k], lo[j], hi[j], hi[k]))
    return make(name, bm, material)


def ball(name, center, size, material, segments=20, rings=12):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segments, v_segments=rings, radius=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * size[0], v.co.y * size[2], v.co.z * size[1])) + P(center)
    return make(name, bm, material)


# ====================================================================== HEAD ============
HEAD = (0.108, 0.128, 0.112)  # half width, half height, half depth


def head_point(hc, u, v, lift=1.0):
    """A point on the head's surface. u: angle round from the front; v: -1 (chin) to 1 (crown)."""
    ring = math.sqrt(max(1 - v * v, 0))
    low = max(-v - 0.15, 0) / 0.85  # how far down into the jaw
    x = math.sin(u) * ring * HEAD[0] * (1 - 0.3 * low**1.6)
    f = math.cos(u) * ring * HEAD[2]
    f *= 1 - 0.12 * low if f > 0 else 1 - 0.45 * low  # the chin stays forward, the nape tucks in
    return (hc[0] + x * lift, hc[1] + v * HEAD[1] * lift, hc[2] + f * lift)


def face_f(hc, x, y):
    """How far forward the face's surface is at (x, y)."""
    v = (y - hc[1]) / HEAD[1]
    ring = math.sqrt(max(1 - v * v, 1e-6))
    low = max(-v - 0.15, 0) / 0.85
    s = min(abs((x - hc[0]) / (ring * HEAD[0] * (1 - 0.3 * low**1.6))), 1)
    return hc[2] + math.sqrt(1 - s * s) * ring * HEAD[2] * (1 - 0.12 * low)


def hairline(u):
    """The lowest v that hair grows to, going round the head from the front (u = 0)."""
    u = abs(math.atan2(math.sin(u), math.cos(u)))
    keys = [(0, 0.6), (0.55, 0.55), (0.9, 0.34), (1.2, -0.05), (1.5, -0.3), (2.2, -0.68), (math.pi, -0.74)]
    for (u0, v0), (u1, v1) in zip(keys, keys[1:]):
        if u <= u1:
            return v0 + (v1 - v0) * (u - u0) / (u1 - u0)
    return keys[-1][1]


def shell(name, hc, material, v_low, lift, columns=56, rows=26):
    bm = bmesh.new()
    grid = []
    for i in range(columns):
        u = math.tau * i / columns
        low = v_low(u)
        grid.append(
            [
                bm.verts.new(P(head_point(hc, u, low + (0.999 - low) * j / rows, lift(u, j / rows))))
                for j in range(rows + 1)
            ]
        )
    for i in range(columns):
        k = (i + 1) % columns
        for j in range(rows):
            bm.faces.new((grid[i][j], grid[k][j], grid[k][j + 1], grid[i][j + 1]))
    bm.faces.new([grid[i][rows] for i in range(columns)])
    return make(name, bm, material)


def head(hc):
    shell('Skull', hc, SKIN, lambda u: -0.999, lambda u, t: 1.0, rows=36)

    # Hair: a tousled crop with a little length at the nape, thin at the hairline.
    def lift(u, t):
        grow = min(t * 3.5, 1)
        v = hairline(u) + (0.999 - hairline(u)) * t
        flare = 0.3 * max(0.1 - v, 0) * grow  # the ends swing out instead of hugging the jaw
        strands = 0.018 * math.sin(u * 17 + t * 9) + 0.012 * math.sin(u * 29 - t * 15)
        return 1.012 + flare + grow * (0.11 + strands + 0.035 * math.sin(math.pi * t))

    shell('Hair', hc, HAIR, hairline, lift, columns=64, rows=32)

    # A side-swept fringe: locks running from the parting across the forehead.
    for k in range(5):
        start = head_point(hc, -0.55 + 0.04 * k, 0.86 - 0.035 * k, 1.075)
        middle = head_point(hc, 0.05 + 0.14 * k, 0.76 - 0.04 * k, 1.13)
        end = head_point(hc, 0.55 + 0.16 * k, 0.55 - 0.05 * k, 1.07)
        tube(
            'Fringe',
            [(start, 0.012, 0.008), (mix(start, middle, 0.5), 0.017, 0.01), (middle, 0.018, 0.01),
             (mix(middle, end, 0.6), 0.012, 0.007), (end, 0.003, 0.003)],
            HAIR,
            sides=10,
        )

    ey = hc[1] + 0.008
    for side in (-1, 1):
        ex = hc[0] + side * 0.038
        front = face_f(hc, ex, ey)
        ball('EyeWhite', (ex, ey, front - 0.006), (0.0165, 0.0102, 0.0082), EYE)
        ball('Iris', (ex, ey, front + 0.0006), (0.0082, 0.0086, 0.0028), IRIS, 16, 10)
        ball('Glint', (ex + 0.0022, ey + 0.0026, front + 0.0031), (0.0017, 0.0017, 0.001), EYE, 8, 6)
        lid = [(ex + dx, ey + dy, face_f(hc, ex + dx, ey + dy) + 0.0015) for dx, dy in ((-0.017, 0.001), (-0.008, 0.0095), (0.004, 0.0105), (0.017, 0.002))]
        line('Lid', lid, 0.0013, HAIR)
        brow = [(ex + side * dx, ey + dy, face_f(hc, ex + side * dx, ey + dy) + 0.001) for dx, dy in ((-0.019, 0.022), (-0.004, 0.028), (0.01, 0.028), (0.023, 0.022))]
        tube('Brow', [(p, r, r * 0.6) for p, r in zip(brow, (0.0032, 0.0036, 0.003, 0.0015))], HAIR, sides=8)
        # Ears: a rim around a shallow bowl.
        ear = (hc[0] + side * 0.102, hc[1] - 0.008, hc[2] - 0.008)
        ball('Ear', ear, (0.009, 0.027, 0.017), SKIN)
        rim = [(ear[0] + side * 0.008, ear[1] + math.sin(a) * 0.022, ear[2] + math.cos(a) * 0.013) for a in [math.radians(d) for d in range(-60, 241, 30)]]
        line('EarRim', rim, 0.0042, SKIN, 8)

    # Nose: a soft bridge down to a rounded tip.
    tip_y = hc[1] - 0.032
    tube(
        'Nose',
        [((hc[0], hc[1] + 0.012, face_f(hc, hc[0], hc[1] + 0.012) - 0.006), 0.006, 0.005),
         ((hc[0], hc[1] - 0.012, face_f(hc, hc[0], hc[1] - 0.012) + 0.001), 0.0075, 0.007),
         ((hc[0], tip_y, face_f(hc, hc[0], tip_y) + 0.006), 0.0115, 0.0095)],
        SKIN,
        sides=16,
        cap=0.9,
    )
    # A relaxed, friendly smile.
    my = hc[1] - 0.064
    for dy, radius, bend in ((0.002, 0.0028, 0.006), (-0.0045, 0.0034, 0.0035)):
        pts = []
        for i in range(9):
            t = i / 4 - 1
            x, y = hc[0] + t * 0.027, my + dy * (1 - t * t) + bend * t * t
            pts.append((x, y, face_f(hc, x, y) - 0.0004))
        sizes = [radius * (1 - 0.6 * abs(i / 4 - 1) ** 2) for i in range(9)]
        tube('Mouth', [(p, r, r) for p, r in zip(pts, sizes)], LIP, sides=8)


# ====================================================================== HANDS ===========
def hand(wrist, along, across, palm):
    """A hand with four fingers and a thumb. `along` points down the fingers, `across` from the
    little finger to the thumb side, `palm` out of the palm."""
    along, across, palm = (Vector(v).normalized() for v in (along, across, palm))

    def at(l, a, n=0.0):
        d = along * l + across * a + palm * n
        return (wrist[0] + d.x, wrist[1] + d.y, wrist[2] + d.z)

    # Palm: cross-sections wide across the knuckles and thin through the hand.
    bm = bmesh.new()
    sides = 16
    loops = []
    for l, w, t in ((-0.012, 0.023, 0.018), (0.02, 0.033, 0.017), (0.055, 0.038, 0.014), (0.078, 0.036, 0.011)):
        loop = []
        for k in range(sides):
            angle = math.tau * k / sides
            cs, sn = math.cos(angle), math.sin(angle)
            p = at(l, math.copysign(abs(cs) ** 0.7, cs) * w, math.copysign(abs(sn) ** 0.8, sn) * t)
            loop.append(bm.verts.new(P(p)))
        loops.append(loop)
    for lo, hi in zip(loops, loops[1:]):
        for k in range(sides):
            j = (k + 1) % sides
            bm.faces.new((lo[k], lo[j], hi[j], hi[k]))
    bm.faces.new(loops[0])
    bm.faces.new(loops[-1])
    make('Palm', bm, SKIN)
    for a, length in ((0.026, 0.062), (0.009, 0.07), (-0.009, 0.064), (-0.026, 0.05)):
        base = at(0.068, a)
        knuckle = at(0.068 + length * 0.55, a * 1.04, 0.005)
        end = at(0.068 + length, a * 1.08, 0.016)
        tube('Finger', [(base, 0.0095, 0.0095), (knuckle, 0.0085, 0.0085), (end, 0.0072, 0.0072)], SKIN, sides=10, cap=1)
    tube(
        'Thumb',
        [(at(0.012, 0.022), 0.015, 0.012), (at(0.045, 0.048, 0.008), 0.011, 0.01), (at(0.072, 0.052, 0.016), 0.008, 0.008)],
        SKIN,
        sides=10,
        cap=1,
    )


# ====================================================================== UPPER BODY ======
def upper_body(dy, df):
    """Hips upwards, minus the arms. Offsets are from the standing position."""

    def q(x, y, f=0.0):
        return (x, y + dy, f + df)

    # The t-shirt, relaxed and straight so it suits anyone.
    profile = [
        (0.925, 0.158, 0.108), (0.96, 0.156, 0.107), (1.04, 0.147, 0.1), (1.13, 0.152, 0.103), (1.23, 0.166, 0.112),
        (1.31, 0.176, 0.112), (1.37, 0.184, 0.104), (1.41, 0.17, 0.092), (1.44, 0.128, 0.079), (1.463, 0.072, 0.062),
    ]
    tube('Tee', [(q(0, y), a, b) for y, a, b in profile], SHIRT, sides=40, cap=0, square=2.35)
    hoop('Hem', q(0, 0.93), 0.1575, 0.1085, 0.0055, TRIM)
    hoop('Collar', q(0, 1.463, 0.004), 0.064, 0.058, 0.0085, TRIM, dip=0.012)

    tube('Neck', [(q(0, 1.41, -0.004), 0.053, 0.052), (q(0, 1.49, 0), 0.046, 0.047), (q(0, 1.55, 0.004), 0.047, 0.05)], SKIN, sides=20, cap=0)
    head(q(0, 1.592, 0.008))

    # Belt and buckle.
    tube('Waist', [(q(0, 0.895), 0.152, 0.104), (q(0, 0.945), 0.151, 0.103)], BELT, sides=40, cap=0, square=2.35)
    c_buckle = q(0, 0.918, 0.106)
    for x, y, w, h in ((0, 0.012, 0.022, 0.0028), (0, -0.012, 0.022, 0.0028), (-0.021, 0, 0.0028, 0.012), (0.021, 0, 0.0028, 0.012)):
        ball('Buckle', add(c_buckle, (x, y, 0)), (w, h, 0.004), BRASS, 12, 8)
    for x in (-0.11, -0.05, 0.05, 0.11):
        f = 0.104 * (1 - abs(x / 0.152) ** 2.35) ** (1 / 2.35)
        line('Loop', [q(x, 0.89, f + 0.002), q(x, 0.928, f + 0.002)], 0.005, JEANS)


def shoulder_sleeve(side, dy, df, elbow):
    """A short sleeve from the shoulder towards the elbow, then the arm down to the elbow."""
    shoulder = (side * 0.166, 1.366 + dy, df)
    cuff = mix(shoulder, elbow, 0.55)
    tube(
        'Sleeve',
        [((side * 0.118, 1.392 + dy, df), 0.038, 0.05), (shoulder, 0.05, 0.059),
         (mix(shoulder, cuff, 0.5), 0.05, 0.053), (cuff, 0.048, 0.05)],
        SHIRT,
        sides=20,
        cap=0.7,
    )
    end = mix(shoulder, elbow, 0.57)
    tube('Cuff', [(cuff, 0.0495, 0.0515), (end, 0.0495, 0.0515)], TRIM, sides=20, cap=0)


def arm(side, dy, df, elbow, wrist, along, across, palm):
    """A whole arm in one piece."""
    shoulder_sleeve(side, dy, df, elbow)
    upper, lower = arm_rings(side, dy, df, elbow, wrist)
    tube('Arm', upper + lower, SKIN, sides=16, cap=0.3)
    hand(wrist, along, across, palm)


def jointed_arm(side, elbow, wrist, along, across, palm):
    """The same arm split at the elbow, so it can swing and bend."""
    suffix = 'L' if side < 0 else 'R'
    upper, lower = arm_rings(side, 0, 0, elbow, wrist)
    with joint('Arm' + suffix, (side * 0.166, 1.366, 0)):
        shoulder_sleeve(side, 0, 0, elbow)
        tube('Arm', upper + lower[:1], SKIN, sides=16, cap=0.3)
        with joint('Forearm' + suffix, elbow):
            ball('Elbow', elbow, (0.0325, 0.0325, 0.0325), SKIN, 16, 10)
            tube('Arm', lower, SKIN, sides=16, cap=0.3)
            hand(wrist, along, across, palm)


def arm_rings(side, dy, df, elbow, wrist):
    """The bare arm's cross-sections: down to just above the elbow, and from the elbow on."""
    shoulder = (side * 0.162, 1.388 + dy, df)
    upper = [(mix(shoulder, elbow, 0.3), 0.042, 0.042), (mix(shoulder, elbow, 0.75), 0.036, 0.036)]
    lower = [(elbow, 0.033, 0.033), (mix(elbow, wrist, 0.3), 0.035, 0.033), (mix(elbow, wrist, 0.75), 0.026, 0.025), (wrist, 0.022, 0.018)]
    return upper, lower


# ====================================================================== LEGS ============
def shoe(x, f):
    """A sneaker with its heel behind (x, f) and its toe ahead, sole on the floor."""
    rings = [(-0.062, 0.05, 0.044, 0.064), (-0.03, 0.055, 0.05, 0.07), (0.02, 0.055, 0.046, 0.068), (0.07, 0.056, 0.034, 0.056), (0.12, 0.053, 0.027, 0.049), (0.15, 0.04, 0.02, 0.043)]
    tube('Upper', [((x, y, f + df), w, h) for df, w, h, y in rings], SHOE, sides=24, cap=0.7, square=2.4)
    sole = [(-0.068, 0.052), (-0.04, 0.06), (0.02, 0.057), (0.07, 0.062), (0.125, 0.058), (0.16, 0.04)]
    tube('Sole', [((x, 0.019, f + df), w, 0.017) for df, w in sole], SOLE, sides=24, cap=0.5, square=3.5)
    hoop('Opening', (x, 0.112, f - 0.012), 0.04, 0.046, 0.008, SHOE, segments=28)
    for k in range(4):
        df = 0.04 + 0.022 * k
        top = 0.114 - 0.0105 * k
        line('Lace', [(x - 0.024, top - 0.008, f + df), (x, top, f + df + 0.004), (x + 0.024, top - 0.008, f + df)], 0.0032, LACE)


def leg(side, hip, knee, ankle):
    """A whole leg and shoe in one piece."""
    upper, lower = leg_rings(hip, knee, ankle)
    tube('Leg', upper + lower, JEANS, sides=24, cap=0.6)
    foot(knee, ankle)


def jointed_leg(side, hip, knee, ankle):
    """The same leg split at the knee, so it can swing and bend."""
    suffix = 'L' if side < 0 else 'R'
    upper, lower = leg_rings(hip, knee, ankle)
    with joint('Leg' + suffix, hip):
        tube('Leg', upper + lower[:1], JEANS, sides=24, cap=0.6)
        with joint('Shin' + suffix, knee):
            # Fills the gap that opens at the front of a bent knee.
            ball('Knee', knee, (0.0555, 0.059, 0.0595), JEANS, 24, 14)
            tube('Leg', lower, JEANS, sides=24, cap=0.6)
            foot(knee, ankle)


def leg_rings(hip, knee, ankle):
    """The leg's cross-sections: down to just above the knee, and from the knee on."""
    upper = [(hip, 0.076, 0.082), (mix(hip, knee, 0.45), 0.068, 0.072), (mix(hip, knee, 0.88), 0.057, 0.06)]
    lower = [(knee, 0.056, 0.06), (mix(knee, ankle, 0.3), 0.056, 0.059), (mix(knee, ankle, 0.75), 0.047, 0.049), (ankle, 0.046, 0.048)]
    return upper, lower


def foot(knee, ankle):
    """The jeans' turn-up and the sneaker."""
    d = Vector(tuple(ankle[i] - knee[i] for i in range(3))).normalized()
    tube('TurnUp', [(add(ankle, tuple(-d * 0.028)), 0.05, 0.052), (ankle, 0.05, 0.052)], STITCH, sides=24, cap=0)
    shoe(ankle[0], ankle[2])


def pelvis(dy, df):
    rings = [(0.8, 0.095, 0.078), (0.84, 0.14, 0.1), (0.9, 0.149, 0.102)]
    tube('Seat', [((0, y + dy, df), a, b) for y, a, b in rings], JEANS, sides=40, cap=0.3, square=2.35)
    for side in (-1, 1):
        line('Pocket', [(side * x, y + dy, df + f) for x, y, f in ((0.055, 0.893, 0.098), (0.082, 0.862, 0.096), (0.135, 0.855, 0.063))], 0.0024, STITCH)
        back = [(0.03, 0.885), (0.035, 0.825), (0.068, 0.808), (0.1, 0.825), (0.105, 0.885), (0.03, 0.885)]
        line('BackPocket', [(side * x, y + dy, df - 0.102 * (1 - (x / 0.15) ** 2.35) ** (1 / 2.35)) for x, y in back], 0.0024, STITCH)
    line('Fly', [(0, 0.89 + dy, df + 0.103), (0, 0.835 + dy, df + 0.101)], 0.0024, STITCH)


# ====================================================================== POSES ===========
def standing():
    upper_body(0, 0)
    pelvis(0, 0)
    for side in (-1, 1):
        jointed_arm(side, (side * 0.228, 1.115, -0.008), (side * 0.248, 0.875, 0.012), (side * 0.03, -1, 0.06), (0, 0.05, 1), (-side, 0, 0))
        jointed_leg(side, (side * 0.078, 0.875, 0), (side * 0.088, 0.5, 0.008), (side * 0.095, 0.1, -0.008))


def seated():
    # Sits on a surface about 0.59 high, hips a little behind the origin, shins clear of the edge.
    dy, df = -0.21, -0.07
    upper_body(dy, df)
    pelvis(dy, df)
    for side in (-1, 1):
        arm(side, dy, df, (side * 0.228, 0.905, -0.055), (side * 0.15, 0.775, 0.13), (-side * 0.25, -0.12, 1), (-side, 0, -0.25), (0, -1, -0.12))
        leg(side, (side * 0.08, 0.665, -0.07), (side * 0.11, 0.66, 0.36), (side * 0.11, 0.1, 0.385))


def collect(pose):
    """Join the pose's parts per joint and material under an empty named after the pose."""
    root = bpy.data.objects.new(pose, None)
    bpy.context.collection.objects.link(root)

    # An empty at each joint's pivot. Parents are always listed before their children.
    nodes, pivots = {None: root}, {None: Vector()}
    for name, (pivot, parent) in joints.items():
        node = nodes[name] = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(node)
        pivots[name] = P(pivot)
        node.parent = nodes[parent]
        node.location = pivots[name] - pivots[parent]

    groups = {}
    for joint_name, obj in parts:
        groups.setdefault((joint_name, obj.data.materials[0].name), []).append(obj)
    for (joint_name, material_name), objs in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        bpy.ops.object.join()
        joined = bpy.context.active_object
        joined.name = joined.data.name = '-'.join(filter(None, (pose, joint_name, material_name)))
        joined.data.transform(Matrix.Translation(-pivots[joint_name]))
        joined.parent = nodes[joint_name]
    parts.clear()
    joints.clear()
    return root


standing()
collect('Standing')
seated()
seated_root = collect('Seated')

Path(glb_path).parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(glb_path), export_format='GLB', export_apply=True, export_yup=True, export_texcoords=False)
print('Exported', glb_path)
print('Triangles per pose', sum(len(p.vertices) - 2 for o in seated_root.children for p in o.data.polygons))

if blend_path:
    seated_root.location.x = 0.9  # side by side in the saved file
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(blend_path).resolve()), compress=True)
