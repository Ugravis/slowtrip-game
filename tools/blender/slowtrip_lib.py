
import bpy, bmesh, math, json, os
from mathutils import Vector, Matrix

# Palette: key -> (cell index, hex). Cell index = column in the CELLS x 1 palette texture. The one source is
# the game's src/game/vehicle/palette.json (also the roughness and metalness the game gives each cell); the
# repo is found from the .blend's own folder (assets/blender/).
_PALETTE_JSON = os.path.join(os.path.normpath(bpy.path.abspath('//../..')), 'src/game/vehicle/palette.json')
with open(_PALETTE_JSON) as _f:
    _pal = json.load(_f)
CELLS = _pal['cells']
PALETTE = {k: (v['cell'], v['color']) for k, v in _pal['keys'].items()}


def fill_palette_image(img):
    """Writes PALETTE into `img` (resized to CELLS x 1); unused cells black."""
    if tuple(img.size) != (CELLS, 1):
        img.scale(CELLS, 1)
    px = [0.0, 0.0, 0.0, 1.0] * CELLS
    for cell, hexa in PALETTE.values():
        h = hexa.lstrip('#')
        for i in range(3):
            px[cell * 4 + i] = int(h[2 * i:2 * i + 2], 16) / 255
    img.pixels = px
    img.update()

def palette_u(key, where=''):
    """The u of a palette key's cell center. An unknown key stops the export: it would read some other cell."""
    if key not in PALETTE:
        raise KeyError(f"unknown palette key {key!r}{' in ' + where if where else ''}: add it to palette.json or fix the face's material")
    return (PALETTE[key][0] + 0.5) / CELLS


def stamp_palette(path):
    """Writes the palette's layout (key -> cell) into the exported .glb's `asset.extras.palette`: the game's tests
    compare it with palette.json, so a palette changed without re-exporting fails them."""
    import struct
    with open(path, 'rb') as f:
        data = f.read()
    magic, version, _ = struct.unpack_from('<III', data, 0)
    size, kind = struct.unpack_from('<II', data, 12)
    if magic != 0x46546C67 or kind != 0x4E4F534A:
        raise RuntimeError(f'not a glb: {path}')
    doc = json.loads(data[20:20 + size])
    doc.setdefault('asset', {}).setdefault('extras', {})['palette'] = {
        'cells': CELLS, 'keys': {k: c for k, (c, _) in sorted(PALETTE.items())}}
    chunk = json.dumps(doc, separators=(',', ':')).encode()
    chunk += b' ' * (-len(chunk) % 4)
    rest = data[20 + size:]
    out = struct.pack('<III', magic, version, 12 + 8 + len(chunk) + len(rest)) + struct.pack('<II', len(chunk), kind) + chunk + rest
    with open(path, 'wb') as f:
        f.write(out)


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

def zfight_check(prefixes=('body_', 'lamp_', 'door_', 'flap_'), skip=('body_glass',), tol=0.0015, min_overlap=1e-5, back_to_back=False):
    """Faces of different materials lying in the same plane and overlapping: they z-fight in game. Any plane. The
    game draws the palette one-sided (`use_backface_culling`): back to back faces are fine, unless `back_to_back`.
    Doors as they stand (shut them first). Returns (object, face, material) pairs to fix."""
    from collections import defaultdict
    from mathutils import Vector
    faces = []
    for o in bpy.data.objects:
        if o.type != 'MESH' or not o.name.startswith(prefixes) or o.name in skip or not o.material_slots:
            continue
        mw = o.matrix_world; R = mw.to_3x3()
        for pi, p in enumerate(o.data.polygons):
            vs = [mw @ o.data.vertices[i].co for i in p.vertices]
            n = (R @ p.normal).normalized()
            if n.length < 0.5:
                continue
            # One orientation per plane: back to back faces share it.
            ax = max(range(3), key=lambda k: abs(n[k]))
            flip = n[ax] < 0
            if flip:
                n = -n
            mat = o.material_slots[p.material_index].material
            faces.append((o.name, pi, mat.name if mat else '', n, n.dot(vs[0]), vs, flip))
    # Buckets by plane, each face also in its neighbors' (a plane near a bucket edge).
    def key(n, d):
        return (round(n.x, 1), round(n.y, 1), round(n.z, 1), round(d / (tol * 4)))
    planes = defaultdict(list)
    for f in faces:
        for k in {key(f[3], f[4] - tol), key(f[3], f[4] + tol)}:
            planes[k].append(f)

    def project(f, u, v):
        return [(p.dot(u), p.dot(v)) for p in f[5]]

    def overlap(pa, pb):
        """Overlap depth of two convex polygons (separating axis): 0 when apart or only touching."""
        depth = float('inf')
        for poly in (pa, pb):
            for i in range(len(poly)):
                x0, y0 = poly[i]; x1, y1 = poly[(i + 1) % len(poly)]
                ax_, ay_ = y0 - y1, x1 - x0
                ln = (ax_ * ax_ + ay_ * ay_) ** 0.5
                if ln < 1e-9:
                    continue
                ax_ /= ln; ay_ /= ln
                a = [x * ax_ + y * ay_ for x, y in pa]; b = [x * ax_ + y * ay_ for x, y in pb]
                depth = min(depth, min(max(a), max(b)) - max(min(a), min(b)))
                if depth <= tol:
                    return 0.0
        return depth

    pairs = []
    seen = set()
    for fs in planes.values():
        for i, a in enumerate(fs):
            for c in fs[i + 1:]:
                if a[2] == c[2] or (a[0], a[1], c[0], c[1]) in seen:
                    continue
                if a[3].dot(c[3]) < 0.999 or abs(a[4] - c[4]) > tol or (a[6] != c[6] and not back_to_back):
                    continue
                n = a[3]
                u = n.cross(Vector((0, 0, 1)) if abs(n.z) < 0.9 else Vector((1, 0, 0))).normalized(); v = n.cross(u)
                if overlap(project(a, u, v), project(c, u, v)) > min_overlap:
                    seen.add((a[0], a[1], c[0], c[1]))
                    pairs.append(((a[0], a[1], a[2]), (c[0], c[1], c[2])))
    return pairs
