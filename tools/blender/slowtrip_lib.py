
import bpy, bmesh, math
from mathutils import Vector, Matrix

# Palette: key -> (cell index, hex). Cell index = column in the 16x1 palette texture.
PALETTE = {
    'paint':   (0,  '#a8432e'),
    'black':   (1,  '#1b1c1f'),
    'trim':    (2,  '#3a3d42'),
    'chrome':  (3,  '#b9bec5'),
    'lamp':    (4,  '#f3efdc'),
    'red':     (5,  '#c0212b'),
    'amber':   (6,  '#e8901c'),
    'grille':  (7,  '#121315'),
    'liner':   (8,  '#2b2b2d'),
    'under':   (9,  '#202022'),
    'plate':   (10, '#e9e9e4'),
    'interior':(11, '#4a4a4f'),
    'tyre':    (12, '#18181a'),
    'rim':     (13, '#8e939a'),
    # Mechanical parts: painted steel (frame, axle, engine block) and cast aluminium (cases, heads).
    'steel':   (14, '#5d636b'),
    'alu':     (15, '#a7abaf'),
}

def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    lin = [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]
    return (*lin, 1.0)

def key_mat(key):
    name = 'pal_' + key
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
        if key == 'glass':
            m.diffuse_color = (0.08, 0.12, 0.14, 0.45)
            if hasattr(m, 'surface_render_method'):
                m.surface_render_method = 'BLENDED'
        else:
            m.diffuse_color = srgb(PALETTE[key][1])
        m.roughness = 0.6
    return m

def mat_index(me, key):
    m = key_mat(key)
    for i, s in enumerate(me.materials):
        if s == m:
            return i
    me.materials.append(m)
    return len(me.materials) - 1

class Builder:
    """Collects faces with a palette key, then writes one mesh object."""
    def __init__(self):
        self.bm = bmesh.new()
        self.keys = []   # parallel to faces as created
        self.faces = []
    def v(self, p):
        return self.bm.verts.new(p)
    def face(self, verts, key):
        f = self.bm.faces.new(verts)
        self.faces.append((f, key))
        return f
    def finish(self, name, coll='PICKUP', origin=(0, 0, 0), obj=None):
        bm = self.bm
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(name)
        keys = {}
        for f, k in self.faces:
            if f.is_valid:
                keys[f.index if False else id(f)] = k
        for f, k in self.faces:
            if f.is_valid:
                f.material_index = mat_index(me, k)
        bm.transform(Matrix.Translation(-Vector(origin)))
        bm.to_mesh(me)
        bm.free()
        if obj is None:
            old = bpy.data.objects.get(name)
            if old:
                bpy.data.objects.remove(old, do_unlink=True)
            obj = bpy.data.objects.new(name, me)
            bpy.data.collections[coll].objects.link(obj)
            obj.location = origin
        else:
            old_me = obj.data
            obj.data = me
            if old_me.users == 0:
                bpy.data.meshes.remove(old_me)
        for p in me.polygons:
            p.use_smooth = False
        return obj

def ring_of(half):
    """Half profile from top center (x=0) to bottom center (x=0) -> closed ring (x, z), and segment labels."""
    n = len(half) - 1
    pts = list(half) + [(-x, z) for (x, z) in reversed(half[1:-1])]
    seg = list(range(n)) + list(range(n - 1, -1, -1))
    side = [1] * n + [-1] * n
    return pts, seg, side

def loft(b, sections, ys, key_fn, cap_keys=('paint', 'paint')):
    """sections: half profiles (same length) at each y (Blender Y). key_fn(seg, k, side) -> key or None (skip)."""
    rings = []
    for half, y in zip(sections, ys):
        pts, seg, side = ring_of(half)
        rings.append([b.v((x, y, z)) for (x, z) in pts])
    n = len(rings[0])
    for k in range(len(rings) - 1):
        a, c = rings[k], rings[k + 1]
        for i in range(n):
            j = (i + 1) % n
            key = key_fn(seg[i], k, side[i])
            if key:
                b.face([a[i], a[j], c[j], c[i]], key)
    if cap_keys[0]:
        b.face(list(rings[0]), cap_keys[0])
    if cap_keys[1]:
        b.face(list(reversed(rings[-1])), cap_keys[1])
    return rings

def box(b, lo, hi, key, keys=None):
    """Axis aligned box; keys: optional dict face-> key for '+x','-x','+y','-y','+z','-z'."""
    x0, y0, z0 = lo; x1, y1, z1 = hi
    V = [b.v(p) for p in [(x0,y0,z0),(x1,y0,z0),(x1,y1,z0),(x0,y1,z0),(x0,y0,z1),(x1,y0,z1),(x1,y1,z1),(x0,y1,z1)]]
    F = {'-z': [0,3,2,1], '+z': [4,5,6,7], '-y': [0,1,5,4], '+y': [2,3,7,6], '-x': [3,0,4,7], '+x': [1,2,6,5]}
    for s, idx in F.items():
        b.face([V[i] for i in idx], (keys or {}).get(s, key))

def prism(b, poly, z0, z1, key, top=None, bottom=None, axis='z'):
    """Polygon (list of 2D points, CCW seen from +axis) extruded along axis from z0 to z1."""
    def P(u, w, h):
        return {'z': (u, w, h), 'x': (h, u, w), 'y': (u, h, w)}[axis]
    lo = [b.v(P(u, w, z0)) for (u, w) in poly]
    hi = [b.v(P(u, w, z1)) for (u, w) in poly]
    n = len(poly)
    for i in range(n):
        j = (i + 1) % n
        b.face([lo[i], lo[j], hi[j], hi[i]], key)
    b.face(list(reversed(lo)), bottom or key)
    b.face(hi, top or key)

def sweep(b, path, section, key, close=False, caps=True):
    """path: list of (origin Vector, u axis Vector, w axis Vector); section: list of (u, w) closed polygon."""
    rings = [[b.v(o + u * su + w * sw) for (su, sw) in section] for (o, u, w) in path]
    n = len(section)
    for k in range(len(rings) - 1):
        for i in range(n):
            j = (i + 1) % n
            b.face([rings[k][i], rings[k][j], rings[k+1][j], rings[k+1][i]], key)
    if caps:
        b.face(list(reversed(rings[0])), key)
        b.face(list(rings[-1]), key)


def obox(b, center, size, rx, key):
    """Box of size (x, y, z) turned rx rad about X, centered at center."""
    from mathutils import Matrix, Vector
    R = Matrix.Rotation(rx, 3, 'X')
    sx, sy, sz = (s / 2 for s in size)
    c = Vector(center)
    P = [c + R @ Vector((x, y, z)) for (x, y, z) in [(-sx,-sy,-sz),(sx,-sy,-sz),(sx,sy,-sz),(-sx,sy,-sz),(-sx,-sy,sz),(sx,-sy,sz),(sx,sy,sz),(-sx,sy,sz)]]
    V = [b.v(p) for p in P]
    for idx in ([0,3,2,1],[4,5,6,7],[0,1,5,4],[2,3,7,6],[3,0,4,7],[1,2,6,5]):
        b.face([V[i] for i in idx], key)

def zfight_check(prefixes=('body_', 'lamp_', 'door_', 'flap_'), skip=('body_glass',), tol=0.002):
    """Faces of different materials lying in the same plane, facing the same way and overlapping: they z-fight in
    game. Axis-aligned faces only (most of a low-poly body). Returns (object, face, material) pairs to fix."""
    from collections import defaultdict
    faces = []
    for o in bpy.data.objects:
        if o.type != 'MESH' or not o.name.startswith(prefixes) or o.name in skip or not o.material_slots:
            continue
        mw = o.matrix_world; R = mw.to_3x3()
        for pi, p in enumerate(o.data.polygons):
            vs = [mw @ o.data.vertices[i].co for i in p.vertices]
            n = (R @ p.normal).normalized()
            ax = max(range(3), key=lambda k: abs(n[k]))
            if abs(n[ax]) < 0.95:
                continue
            faces.append((o.name, pi, o.material_slots[p.material_index].material.name, ax, sum(v[ax] for v in vs) / len(vs),
                          [min(v[k] for v in vs) for k in range(3)], [max(v[k] for v in vs) for k in range(3)], n[ax] > 0))
    planes = defaultdict(list)
    for f in faces:
        planes[(f[3], round(f[4], 2))].append(f)
    pairs = []
    for fs in planes.values():
        for i, a in enumerate(fs):
            for c in fs[i + 1:]:
                if abs(a[4] - c[4]) > tol or a[2] == c[2] or a[7] != c[7]:
                    continue
                if all(min(a[6][j], c[6][j]) - max(a[5][j], c[5][j]) > tol for j in range(3) if j != a[3]):
                    pairs.append(((a[0], a[1], a[2]), (c[0], c[1], c[2])))
    return pairs
