"""Shared parts kit: builds every part in the KIT collection of the current scene (game chassis axes:
x right, y up, -z forward; Blender (x, -z, y)). Run, then `slowtrip_kit_export.run(lib)` (`lib`: slowtrip_lib's namespace) writes parts.glb.

Names: <family>_<part>[_<variant>]; the family is the page's tab. Two kinds of parts:
- anchored: real size, origin on the attach point the spec gives (hitch coupling point, winch fairlead,
  tow point ring, beacon base);
- fitted: drawn in the unit box [-0.5, 0.5]^3, the game scales it to a box it computes from the spec (seats,
  engine, gearbox...). Steering wheels: unit rim radius, scaled by the spec's.
Low poly: few segments, flat shading. Mechanical parts keep the game's materials (their color shows a state).
"""
import bpy, os, bmesh, math
from mathutils import Vector

# The repo, from the .blend's own folder (assets/blender/): works on any machine.
REPO = os.path.normpath(bpy.path.abspath('//../..'))
LIB = globals().get('LIB_PATH', os.path.join(REPO, 'tools/blender/slowtrip_lib.py'))
_ns = {}
exec(open(LIB).read(), _ns)
Builder = _ns['Builder']

# Keep in step with the game: src/game/trailer/hitch.ts COMBINED_HOOK_OFFSET.
COMBINED_HOOK_OFFSET = (0.0, 0.08, -0.12)


def G(x, y, z):
    return (x, -z, y)


def ring(c, u, v, r, n, ph=0.0):
    return [c + r * (math.cos(ph + 2 * math.pi * k / n) * u + math.sin(ph + 2 * math.pi * k / n) * v) for k in range(n)]


def loft(b, sections, key, caps=True, cap_key=None):
    """Sections: list of (center, axis, radius, sides); one ring each, joined in order."""
    rings = []
    for c, ax, r, n in sections:
        c = Vector(c); ax = Vector(ax).normalized()
        u = ax.orthogonal().normalized(); v = ax.cross(u)
        rings.append([b.v(G(*p)) for p in ring(c, u, v, r, n, math.pi / n)])
    n = len(rings[0])
    for A, B in zip(rings, rings[1:]):
        for k in range(n):
            b.face([A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], key)
    if caps:
        b.face(rings[0][::-1], cap_key or key)
        b.face(rings[-1], cap_key or key)


def cyl(b, a, c, r, n, key, r2=None, caps=True):
    ax = Vector(c) - Vector(a)
    loft(b, [(a, ax, r, n), (c, ax, r if r2 is None else r2, n)], key, caps)


def torus(b, c, R, r, n, m, key, plane='xy', arc=1.0):
    """Ring in a plane (xy: facing z; yz: facing x), n segments around, m sides; `arc` < 1 leaves it open."""
    c = Vector(c)
    closed = arc >= 1
    segs = n if closed else n + 1
    pts = []
    for i in range(segs):
        t = 2 * math.pi * arc * i / n
        if plane == 'xy':
            d = Vector((math.cos(t), math.sin(t), 0)); nz = Vector((0, 0, 1))
        else:
            d = Vector((0, math.cos(t), math.sin(t))); nz = Vector((1, 0, 0))
        cc = c + R * d
        pts.append([b.v(G(*(cc + r * (math.cos(2 * math.pi * j / m) * d + math.sin(2 * math.pi * j / m) * nz)))) for j in range(m)])
    for i in range(n):
        P = pts[i]; Q = pts[(i + 1) % segs]
        for j in range(m):
            b.face([P[j], P[(j + 1) % m], Q[(j + 1) % m], Q[j]], key)


def box(b, lo, hi, key):
    x0, y0, z0 = lo; x1, y1, z1 = hi
    V = [b.v(G(x, y, z)) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
    for f in ((0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)):
        b.face([V[i] for i in f], key)


def prism_x(b, poly, x0, x1, key):
    """Side profile (y, z) extruded across x: for brackets, pans and wedges."""
    A = [b.v(G(x0, y, z)) for y, z in poly]
    B = [b.v(G(x1, y, z)) for y, z in poly]
    n = len(poly)
    for k in range(n):
        b.face([A[k], B[k], B[(k + 1) % n], A[(k + 1) % n]], key)
    b.face(A, key); b.face(B[::-1], key)


def prism_z(b, poly, z0, z1, key):
    """Cross-section (x, y) extruded along z: rails, tanks."""
    A = [b.v(G(x, y, z0)) for x, y in poly]
    B = [b.v(G(x, y, z1)) for x, y in poly]
    n = len(poly)
    for k in range(n):
        b.face([A[k], A[(k + 1) % n], B[(k + 1) % n], B[k]], key)
    b.face(A[::-1], key); b.face(B, key)


def helix(b, radius, wire, coils, steps, sides, key):
    """Coil along y, unit height, centered: `steps` sections per coil, `sides` per section."""
    n = coils * steps
    rings = []
    for i in range(n + 1):
        t = i / n
        a = t * coils * 2 * math.pi
        c = Vector((math.cos(a) * radius, t - 0.5, math.sin(a) * radius))
        tangent = Vector((-math.sin(a) * radius * coils * 2 * math.pi, 1.0, math.cos(a) * radius * coils * 2 * math.pi)).normalized()
        u = Vector((math.cos(a), 0, math.sin(a)))
        v = tangent.cross(u).normalized()
        rings.append([b.v(G(*p)) for p in ring(c, u, v, wire, sides)])
    for A, B in zip(rings, rings[1:]):
        for k in range(sides):
            b.face([A[k], A[(k + 1) % sides], B[(k + 1) % sides], B[k]], key)
    b.face(rings[0][::-1], key); b.face(rings[-1], key)


def sphere(b, c, r, key, u=8, v=5):
    res = bmesh.ops.create_uvsphere(b.bm, u_segments=u, v_segments=v, radius=r)
    for vert in res['verts']:
        p = vert.co.copy()
        vert.co = Vector(G(c[0] + p.x, c[1] + p.z, c[2] + p.y))
    for f in {f for vert in res['verts'] for f in vert.link_faces}:
        b.faces.append((f, key))


def build():
    coll = bpy.data.collections.get('KIT')
    if not coll:
        coll = bpy.data.collections.new('KIT')
        bpy.context.scene.collection.children.link(coll)
    for o in list(coll.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    made = {}

    def fin(name, b):
        o = b.finish(name, coll='KIT')
        made[name] = sum(len(p.vertices) - 2 for p in o.data.polygons)

    # --- cockpit -------------------------------------------------------------------------------------
    # Modern three-spoke wheel: thick rim, airbag hub, wide lower spoke. Unit rim radius, facing +z.
    b = Builder()
    torus(b, (0, 0, 0), 1, 0.13, 10, 4, 'black')
    loft(b, [((0, 0, -0.1), (0, 0, 1), 0.36, 6), ((0, 0, 0.12), (0, 0, 1), 0.33, 6)], 'black', cap_key='trim')
    box(b, (0.3, -0.08, -0.04), (0.92, 0.08, 0.04), 'trim')
    box(b, (-0.92, -0.08, -0.04), (-0.3, 0.08, 0.04), 'trim')
    box(b, (-0.18, -0.92, -0.04), (0.18, -0.3, 0.04), 'trim')
    fin('cockpit_steer_modern3', b)
    # Truck wheel: two spokes dipping down, flat hub.
    b = Builder()
    torus(b, (0, 0, 0), 1, 0.1, 10, 4, 'black')
    loft(b, [((0, 0, -0.1), (0, 0, 1), 0.3, 6), ((0, 0, 0.08), (0, 0, 1), 0.3, 6)], 'black', cap_key='trim')
    for s in (1, -1):
        d = Vector((s * math.cos(math.radians(20)), -math.sin(math.radians(20)), 0))
        cyl(b, tuple(d * 0.28), tuple(d * 0.94), 0.07, 4, 'trim', caps=False)
    fin('cockpit_steer_truck2', b)
    # Seats, fitted: cushion, back (front face toward -z, the driver's back against it), base.
    b = Builder()
    box(b, (-0.5, -0.5, -0.5), (0.5, 0.15, 0.5), 'seat')
    box(b, (-0.5, 0.15, -0.3), (-0.36, 0.5, 0.5), 'seat')
    box(b, (0.36, 0.15, -0.3), (0.5, 0.5, 0.5), 'seat')
    fin('cockpit_seat_bucket_cushion', b)
    b = Builder()
    box(b, (-0.4, -0.5, -0.1), (0.4, 0.62, 0.5), 'seat')
    box(b, (-0.5, -0.4, -0.5), (-0.4, 0.5, 0.5), 'seat')
    box(b, (0.4, -0.4, -0.5), (0.5, 0.5, 0.5), 'seat')
    box(b, (-0.22, 0.66, 0.0), (0.22, 1.0, 0.5), 'seat')
    fin('cockpit_seat_bucket_back', b)
    b = Builder()
    box(b, (-0.5, 0.35, -0.5), (0.5, 0.5, 0.5), 'trim')
    box(b, (-0.3, -0.5, -0.35), (0.3, 0.35, 0.35), 'trim')
    fin('cockpit_seat_bucket_base', b)
    b = Builder()
    prism_x(b, [(-0.5, -0.5), (0.3, -0.5), (0.5, -0.38), (0.5, 0.5), (-0.5, 0.5)], -0.5, 0.5, 'seat')
    fin('cockpit_seat_bench_cushion', b)
    b = Builder()
    prism_x(b, [(-0.5, -0.1), (0.5, -0.3), (0.5, 0.5), (-0.5, 0.5)], -0.5, 0.5, 'seat')
    fin('cockpit_seat_bench_back', b)
    b = Builder()
    box(b, (-0.5, -0.5, -0.5), (0.5, 0.5, 0.5), 'trim')
    fin('cockpit_seat_bench_base', b)

    # --- hitch: origin on the coupling point, the vehicle toward -z -------------------------------------
    def ball_parts(b):
        sphere(b, (0, 0, 0), 0.045, 'chrome')
        cyl(b, (0, -0.075, 0), (0, -0.03, 0), 0.022, 6, 'chrome', r2=0.02)
        box(b, (-0.045, -0.118, -0.05), (0.045, -0.073, 0.05), 'black')

    def hook_parts(b, t):
        tx, ty, tz = t
        box(b, (tx - 0.045, ty - 0.08, tz - 0.05), (tx + 0.045, ty - 0.03, tz + 0.07), 'black')
        torus(b, (tx, ty, tz), 0.05, 0.016, 6, 4, 'black', plane='yz', arc=0.5)
        box(b, (tx - 0.05, ty - 0.105, tz - 0.11), (tx + 0.05, ty + 0.065, tz - 0.05), 'black')
        box(b, (tx - 0.1, ty - 0.14, tz - 0.14), (tx + 0.1, ty + 0.1, tz - 0.11), 'black')

    b = Builder(); ball_parts(b); box(b, (-0.03, -0.13, -0.3), (0.03, -0.07, -0.05), 'black'); fin('hitch_ball', b)
    b = Builder(); hook_parts(b, (0, 0, 0)); fin('hitch_hook', b)
    b = Builder(); ball_parts(b); hook_parts(b, COMBINED_HOOK_OFFSET)
    box(b, (-0.045, -0.105, COMBINED_HOOK_OFFSET[2] / 2 - 0.05), (0.045, -0.015, COMBINED_HOOK_OFFSET[2] / 2 + 0.05), 'black')
    fin('hitch_combined', b)
    b = Builder()
    # Plate 2 mm over the bed floor (the spec puts the ball's center 7 cm above it): never coplanar with it.
    sphere(b, (0, 0, 0), 0.04, 'chrome')
    cyl(b, (0, -0.06, 0), (0, -0.03, 0), 0.03, 6, 'chrome', r2=0.025)
    box(b, (-0.15, -0.068, -0.15), (0.15, -0.06, 0.15), 'black')
    fin('hitch_gooseneck', b)

    # --- recovery -----------------------------------------------------------------------------------
    # Front winch: origin on the fairlead (the spec's mount), drum inboard (+z); a rear one is turned round.
    b = Builder()
    box(b, (-0.11, -0.05, -0.012), (0.11, 0.05, 0.0), 'chrome')
    cyl(b, (-0.17, 0, 0.11), (0.17, 0, 0.11), 0.09, 8, 'trim')
    cyl(b, (-0.25, 0, 0.11), (-0.17, 0, 0.11), 0.115, 8, 'black')
    cyl(b, (0.17, 0, 0.11), (0.25, 0, 0.11), 0.115, 8, 'black')
    box(b, (-0.25, -0.13, 0.0), (0.25, -0.115, 0.22), 'black')
    fin('recovery_winch', b)
    # Tow points, standing out toward +z (the rear; the game turns them to their face), ring on the origin.
    b = Builder()
    # The mounts (`towMount`) take the body's color in the garage, the shackle its own.
    torus(b, (0, 0, 0), 0.05, 0.013, 8, 4, 'shackle', plane='yz')
    box(b, (-0.06, -0.065, -0.1), (0.06, 0.065, -0.05), 'towMount')
    fin('recovery_tow_dring', b)
    b = Builder()
    torus(b, (0, 0, 0), 0.032, 0.008, 8, 4, 'chrome', plane='yz')
    cyl(b, (0, 0, -0.1), (0, 0, -0.03), 0.011, 6, 'towMount')
    fin('recovery_tow_eye', b)

    # --- beacon: origin on the base, lens up (+y); base and lens apart, the game flashes the lens -----------
    b = Builder(); cyl(b, (0, 0, 0), (0, 0.04, 0), 0.085, 8, 'black'); fin('beacon_dome_base', b)
    b = Builder(); cyl(b, (0, 0.04, 0), (0, 0.15, 0), 0.075, 8, 'amber', r2=0.055); fin('beacon_dome_lens', b)
    b = Builder(); box(b, (-0.5, 0, -0.1), (0.5, 0.04, 0.1), 'black'); fin('beacon_bar_base', b)
    b = Builder(); box(b, (-0.46, 0.04, -0.08), (0.46, 0.1, 0.08), 'amber'); fin('beacon_bar_lens', b)

    # --- mechanics, fitted, in realistic colors: cast steel blocks and housings, aluminium cases and heads ----
    # V engine: block, two angled heads, intake on top, pulleys ahead.
    b = Builder()
    box(b, (-0.3, -0.5, -0.4), (0.3, 0.05, 0.5), 'steel')
    for s in (1, -1):
        lo, hi = sorted((s * 0.18, s * 0.5))
        box(b, (lo, 0.05, -0.4), (hi, 0.32, 0.5), 'alu')
    box(b, (-0.16, 0.05, -0.35), (0.16, 0.5, 0.45), 'alu')
    cyl(b, (0, -0.15, -0.5), (0, -0.15, -0.4), 0.18, 8, 'black')
    fin('mech_engine_v8', b)
    # Inline engine: tall narrow block, head and cam cover, intake on the left side.
    b = Builder()
    box(b, (-0.25, -0.5, -0.4), (0.25, 0.2, 0.5), 'steel')
    box(b, (-0.22, 0.2, -0.4), (0.22, 0.42, 0.5), 'alu')
    box(b, (-0.16, 0.42, -0.35), (0.16, 0.5, 0.45), 'black')
    box(b, (-0.5, -0.05, -0.3), (-0.25, 0.3, 0.4), 'alu')
    cyl(b, (0, -0.2, -0.5), (0, -0.2, -0.4), 0.18, 8, 'black')
    fin('mech_engine_inline', b)
    # Oil pan: deep at the rear, shallow ahead.
    b = Builder(); prism_x(b, [(0.5, -0.5), (0.5, 0.5), (-0.5, 0.5), (-0.5, 0.0), (0.1, -0.5)], -0.45, 0.45, 'steel'); fin('mech_sump', b)
    # Gearbox: bell housing ahead, tapering to the tail.
    b = Builder()
    loft(b, [((0, 0, -0.5), (0, 0, 1), 0.5, 8), ((0, 0, -0.2), (0, 0, 1), 0.42, 8), ((0, -0.03, 0.15), (0, 0, 1), 0.3, 8),
             ((0, -0.05, 0.5), (0, 0, 1), 0.2, 8)], 'alu')
    fin('mech_gearbox', b)
    # Transfer case: flat chamfered case, input high, outputs low.
    b = Builder(); prism_x(b, [(0.5, -0.3), (0.5, 0.3), (0.1, 0.5), (-0.5, 0.5), (-0.5, -0.5), (0.1, -0.5)], -0.5, 0.5, 'steel'); fin('mech_transfer', b)
    # Differential: the pumpkin round the axle (x), its cover toward +z, the pinion nose toward -z.
    b = Builder()
    loft(b, [((0, 0, -0.15), (0, 0, 1), 0.48, 8), ((0, 0, 0.25), (0, 0, 1), 0.48, 8), ((0, 0, 0.42), (0, 0, 1), 0.32, 8)], 'steel')
    cyl(b, (0, 0, -0.5), (0, 0, -0.15), 0.17, 6, 'steel', r2=0.24)
    cyl(b, (-0.5, 0, 0), (0.5, 0, 0), 0.18, 6, 'steel')
    fin('mech_diff', b)
    # Shafts (propshafts, half-shafts): unit cylinder, radius 1 and length 1 along y, scaled between their ends
    # by the game. Plain grey.
    b = Builder(); cyl(b, (0, -0.5, 0), (0, 0.5, 0), 1.0, 6, 'shaft'); fin('mech_shaft', b)

    # --- chassis, fitted -----------------------------------------------------------------------------
    # Frame rail: a C channel along z, its web outboard (+x; the game mirrors the left one).
    b = Builder()
    prism_z(b, [(-0.5, -0.5), (0.5, -0.5), (0.5, 0.5), (-0.5, 0.5), (-0.5, 0.36), (0.22, 0.36), (0.22, -0.36), (-0.5, -0.36)], -0.5, 0.5, 'steel')
    fin('chassis_rail', b)
    # Crossmember: a square tube along x, its edges chamfered.
    b = Builder(); loft(b, [((-0.5, 0, 0), (1, 0, 0), 0.54, 8), ((0.5, 0, 0), (1, 0, 0), 0.54, 8)], 'steel'); fin('chassis_crossmember', b)
    # Spring bracket: a gusset from the rail (-x end) out to the spring top (+x end, its top face).
    b = Builder(); prism_z(b, [(-0.5, -0.5), (-0.5, 0.5), (0.5, 0.5), (0.5, 0.1)], -0.5, 0.5, 'steel'); fin('chassis_bracket', b)
    # Solid axle housing (fitted to the housing box): a tube along x, flared at the knuckles.
    b = Builder()
    loft(b, [((-0.5, 0, 0), (1, 0, 0), 0.5, 6), ((-0.4, 0, 0), (1, 0, 0), 0.5, 6), ((-0.3, 0, 0), (1, 0, 0), 0.3, 6),
             ((0.3, 0, 0), (1, 0, 0), 0.3, 6), ((0.4, 0, 0), (1, 0, 0), 0.5, 6), ((0.5, 0, 0), (1, 0, 0), 0.5, 6)], 'steel')
    fin('chassis_axle_housing', b)
    # Spring seat (perch) welded on the beam: a block under a plate.
    b = Builder(); box(b, (-0.3, -0.5, -0.3), (0.3, 0.3, 0.3), 'steel'); box(b, (-0.5, 0.3, -0.5), (0.5, 0.5, 0.5), 'steel'); fin('chassis_spring_seat', b)
    # Coil spring: real radius (8.5 cm wire 1.6 cm), unit height along y: the game stretches it between its seats.
    b = Builder(); helix(b, 0.085, 0.016, 4, 6, 3, 'spring'); fin('chassis_coil', b)
    # Locating link: unit rod (radius 1, length 1 along y), like the shafts.
    b = Builder(); cyl(b, (0, -0.5, 0), (0, 0.5, 0), 1.0, 4, 'steel'); fin('chassis_link', b)
    # Fuel tanks: a box with chamfered edges, a drum along z.
    b = Builder(); prism_z(b, [(-0.5, -0.4), (-0.4, -0.5), (0.4, -0.5), (0.5, -0.4), (0.5, 0.4), (0.4, 0.5), (-0.4, 0.5), (-0.5, 0.4)], -0.5, 0.5, 'trim')
    fin('chassis_tank_box', b)
    b = Builder(); cyl(b, (0, 0, -0.5), (0, 0, 0.5), 0.5, 8, 'trim'); fin('chassis_tank_drum', b)

    # --- fifth wheel: the plate anchored on the coupling point (its top), the riser fitted under it ------------
    b = Builder()
    cyl(b, (0, -0.08, 0), (0, 0, 0), 0.45, 10, 'black')
    box(b, (-0.05, 0.0, 0.08), (0.05, 0.004, 0.45), 'trim')
    box(b, (-0.3, -0.16, -0.12), (-0.2, -0.08, 0.12), 'black')
    box(b, (0.2, -0.16, -0.12), (0.3, -0.08, 0.12), 'black')
    fin('hitch_fifth_plate', b)
    b = Builder(); prism_x(b, [(-0.5, -0.5), (-0.5, 0.5), (0.5, 0.4), (0.5, -0.4)], -0.5, 0.5, 'black'); fin('hitch_fifth_riser', b)

    # Viewing layout in the .blend only (positions are not exported): one row per family.
    rows = {}
    for o in sorted(coll.objects, key=lambda o: o.name):
        rows.setdefault(o.name.split('_')[0], []).append(o)
    y = 0.0
    for fam, objs in rows.items():
        x = 0.0
        depth = 0.0
        for o in objs:
            d = o.dimensions
            o.location = (x + d.x / 2, y, 0)
            x += d.x + 0.4
            depth = max(depth, d.y)
        y -= depth + 0.6
    return made
