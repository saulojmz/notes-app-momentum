"""Mesh helpers. All coordinates are app space (metres, Y up, camera looks -Z); Blender sees (x, -z, y)."""
import bpy, bmesh, math, random, os, json, glob
import numpy as np
from mathutils import Vector, Matrix, noise
from PIL import Image
H = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SRC, TEX, CACHE = f'{H}/.cache/room/src', f'{H}/public/assets/room/tex', f'{H}/.cache/room'
A2B = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
B2A = A2B.inverted()
rng = random.Random(7)
PARTS = []          # every finished mesh object: custom props mat, atlas, weight
_chart = [0]
def new_chart(): _chart[0] += 1; return _chart[0]

# metres per texture repeat; textures with grain have it along V
TILE = dict(stone=1.5, dressed=2.0, brick=1.0, plaster=2.0, oak=1.83, beam=.95, paint=.5, velvet=.284, wool=.267, bark=.5, brass=.3, iron=.3, rug=1)

def obj(name, me, mat, atlas='A', w=1.0, tint=(1, 1, 1)):
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    o['mat'], o['atlas'], o['w'] = mat, atlas, w
    if 'tint' not in me.color_attributes:
        c = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        c.data.foreach_set('color', np.tile(np.array([*tint, 1], np.float32), len(me.vertices)))
    PARTS.append(o); return o

def finish(o, bm, smooth=True, weighted=False):
    bm.to_mesh(o.data) if o.data else None; bm.free()

def weighted_normals(o):
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('wn', 'WEIGHTED_NORMAL'); m.weight = 100; m.keep_sharp = True
    bpy.ops.object.modifier_apply(modifier='wn')

def b(p): return Vector((p[0], -p[2], p[1]))

def layers(bm): return bm.loops.layers.uv.new('UVMap'), bm.loops.layers.uv.new('lm'), bm.faces.layers.int.new('chart')

def box_uv(bm, mat, grain=None, off=None, chart=None, chart_axis=None, tile=None):
    """uv0 by dominant axis (grain axis -> V); uv1 in metres by dominant axis, one chart per axis side."""
    u0, u1, ch = layers(bm); t = tile or TILE.get(mat, 1)
    off = off or (rng.random() * 7, rng.random() * 7); ids = {}
    for f in bm.faces:
        n = B2A @ f.normal; a = max(range(3), key=lambda i: abs(n[i])); s = n[a] > 0
        ax = [i for i in range(3) if i != a]
        if grain is not None and grain in ax: v = grain; u = [i for i in ax if i != grain][0]
        elif a == 1: u, v = 0, 2
        elif a == 0: u, v = 2, 1
        else: u, v = 0, 1
        k = chart if chart and (chart_axis is None or a == chart_axis[0] and s == chart_axis[1]) else None
        if k is None:
            if (a, s) not in ids: ids[(a, s)] = new_chart()
            k = ids[(a, s)]
        f[ch] = k; f.smooth = True
        fu, fv = (0, 2) if a == 1 else (2, 1) if a == 0 else (0, 1)
        for l in f.loops:
            p = B2A @ l.vert.co
            l[u0].uv = ((p[u] + (.11 * p[v] if mat == 'beam' else 0)) / t + off[0], p[v] / t + off[1]);  # slight slant hides repeats along long timbers
            l[u1].uv = (p[fu], p[fv])

def mk(name, bm, mat, tint=(1, 1, 1), atlas='A', w=1.0, wn=True):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = obj(name, me, mat, atlas, w, tint)
    if wn: weighted_normals(o)
    return o

def box(name, lo, hi, mat, tint=(1, 1, 1), bevel=.003, seg=2, grain=None, atlas='A', w=1.0, chart=None, chart_axis=None, off=None, rot=None, drop=()):
    """drop: set of (axis, positive) faces never seen, removed before unwrapping."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    c = [(l + h) / 2 for l, h in zip(lo, hi)]; s = [h - l for l, h in zip(lo, hi)]
    for v in bm.verts: q = B2A @ v.co; v.co = b((c[0] + q.x * s[0], c[1] + q.y * s[1], c[2] + q.z * s[2]))
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, min(s) * .45), segments=seg, profile=.6, affect='EDGES', clamp_overlap=True)
    if drop:
        bm.normal_update()
        kill = [f for f in bm.faces if any((B2A @ f.normal)[a] * (1 if p else -1) > .99 for a, p in drop)]
        bmesh.ops.delete(bm, geom=kill, context='FACES')
    bm.normal_update(); box_uv(bm, mat, grain, off, chart, chart_axis)
    if rot:
        axis, ang, piv = rot; M = Matrix.Translation(b(piv)) @ Matrix.Rotation(ang, 4, A2B.to_3x3() @ Vector(axis)) @ Matrix.Translation(-b(piv)); bm.transform(M)
    return mk(name, bm, mat, tint, atlas, w)

def fbm(p, f, o=4): return noise.fractal(Vector(p) * f, 1.0, 2.0, o)

def rbox(name, lo, hi, mat, r=.01, res=.02, amp=.003, freq=6, tint=(1, 1, 1), grain=None, atlas='A', w=1.0, warp=None, stretch=(1, 1, 1), tintfn=None, disp=None):
    """Subdivided rounded box with fractal surface noise: stone blocks, hewn timber."""
    lo, hi = np.array(lo, float), np.array(hi, float); s = hi - lo; c = (lo + hi) / 2
    bm = bmesh.new(); n = [max(2, int(round(x / res))) for x in s]; vs = {}
    def V(i, j, k):
        if (i, j, k) not in vs:
            p = np.array([i / n[0], j / n[1], k / n[2]]) - .5; vs[(i, j, k)] = bm.verts.new(p)
        return vs[(i, j, k)]
    for a in range(3):
        u, v = (a + 1) % 3, (a + 2) % 3
        for side in (0, n[a]):
            for i in range(n[u]):
                for j in range(n[v]):
                    q = []
                    for di, dj in ((0, 0), (1, 0), (1, 1), (0, 1)):
                        k = [0, 0, 0]; k[a] = side; k[u] = i + di; k[v] = j + dj; q.append(V(*k))
                    bm.faces.new(q if side else q[::-1])
    seed = rng.random() * 100; h = s / 2 - r
    for v in bm.verts:
        q = np.array(v.co)
        # concentrate vertices near the edges so the round-over is resolved
        q = np.sign(q) * np.minimum(np.abs(q), .5); p = q * s; i = np.clip(p, -h, h); d = p - i; L = np.linalg.norm(d)
        nrm = d / L if L > 1e-9 else np.sign(q) * (np.abs(q) > .4999)
        if np.linalg.norm(nrm) < 1e-6: nrm = np.array([0, 1., 0])
        nrm = nrm / np.linalg.norm(nrm); p = i + nrm * r if L > 1e-9 else p
        g = p + c; k = fbm((g * np.array(stretch) + seed), freq) * amp + (disp(g, nrm) if disp else 0)
        g = g + nrm * k
        if warp: g = np.array(warp(g))
        v.co = b(g)
    bm.normal_update(); box_uv(bm, mat, grain)
    if tintfn:
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
        col = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        for v, d in zip(me.vertices, col.data): d.color = (*tintfn(B2A @ v.co), 1)
        o = obj(name, me, mat, atlas, w); return o
    return mk(name, bm, mat, tint, atlas, w, wn=False)

def grid(name, nu, nv, fn, mat, tint=(1, 1, 1), atlas='A', w=1.0, uv=None, lm=None, skip=None, tintfn=None, flip=False, closed=False, up=None):
    """fn(i,j)->(x,y,z). uv/lm: fn(i,j)->(u,v); lm in metres."""
    bm = bmesh.new(); vs = [[bm.verts.new(b(fn(i, j))) for j in range(nv + 1)] for i in range(nu + 1)]
    u0, u1, ch = layers(bm); c = new_chart()
    for i in range(nu):
        for j in range(nv):
            if skip and skip(i, j): continue
            q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            if flip: q = q[::-1]
            f = bm.faces.new([vs[a][d] for a, d in q]); f.smooth = True; f[ch] = c
            for l, (a, d) in zip(f.loops, q): l[u0].uv = uv(a, d); l[u1].uv = lm(a, d)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    if closed: bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    if tintfn:
        col = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        for v, d in zip(me.vertices, col.data): d.color = (*tintfn(B2A @ v.co), 1)
    if up:
        if sum((f.normal * f.area for f in me.polygons), Vector()).dot(b(up)) < 0: me.flip_normals()
    return obj(name, me, mat, atlas, w, tint)

_disp = {}
def dispmap(src):
    if src not in _disp:
        im = Image.open(glob.glob(f'{SRC}/{src}/Displacement.*')[0]); a = np.asarray(im, np.float32)
        a = a / (65535. if a.max() > 300 else 255.); a = a if a.ndim == 2 else a[..., 0]
        _disp[src] = (a - np.median(a))
    return _disp[src]
def sample(a, u, v):
    h, w = a.shape; x, y = (u % 1) * w - .5, ((1 - v) % 1) * h - .5
    x0, y0 = math.floor(x), math.floor(y); fx, fy = x - x0, y - y0; g = lambda i, j: a[j % h, i % w]
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy

def rounded_path(pts, r, step):
    """Polyline in (x,z) with filleted corners -> list of (x,z,nx,nz,s); normal is to the left of travel."""
    out = []; P = [np.array(p, float) for p in pts]; seq = [P[0]]
    for i in range(1, len(P) - 1):
        a, c, d = P[i - 1], P[i], P[i + 1]; u = (a - c) / np.linalg.norm(a - c); v = (d - c) / np.linalg.norm(d - c)
        ang = math.acos(np.clip(u @ v, -1, 1)); t = r / math.tan(ang / 2); p0, p1 = c + u * t, c + v * t
        for k in range(7): s = k / 6; seq.append((1 - s) ** 2 * p0 + 2 * s * (1 - s) * c + s * s * p1)
    seq.append(P[-1]); D = [0]
    for i in range(1, len(seq)): D.append(D[-1] + np.linalg.norm(seq[i] - seq[i - 1]))
    n = int(round(D[-1] / step)); X = np.array(seq)
    for i in range(n + 1):
        s = D[-1] * i / n; x, z = np.interp(s, D, X[:, 0]), np.interp(s, D, X[:, 1]); e = .012
        dx = np.interp(min(s + e, D[-1]), D, X[:, 0]) - np.interp(max(s - e, 0), D, X[:, 0]); dz = np.interp(min(s + e, D[-1]), D, X[:, 1]) - np.interp(max(s - e, 0), D, X[:, 1])
        L = math.hypot(dx, dz); out.append((x, z, -dz / L, dx / L, s))
    return out

def pathwall(name, pts, y0, y1, mat, src, amp, step=.01, r=.02, tris=50000, hole=None, tintfn=None, off=(0, 0), w=1.0, lean=None, flip=False, base=0):
    """Wall extruded up a plan path and displaced by the scanned height map, then decimated."""
    P = rounded_path(pts, r, step); nu = len(P) - 1; nv = int(round((y1 - y0) / step)); d = dispmap(src); t = TILE[mat]
    s = 1 if not flip else -1
    def pos(i, j):
        x, z, nx, nz, u = P[i]; y = y0 + (y1 - y0) * j / nv; k = base + amp * sample(d, u / t + off[0], y / t + off[1])
        q = (x + s * nx * k, y, z + s * nz * k); return lean(q) if lean else q
    def sk(i, j):
        return hole and hole((P[i][0] + P[i + 1][0]) / 2, y0 + (y1 - y0) * (j + .5) / nv, (P[i][1] + P[i + 1][1]) / 2)
    o = grid(name, nu, nv, pos, mat, uv=lambda i, j: (P[i][4] / t + off[0], (y0 + (y1 - y0) * j / nv) / t + off[1]), lm=lambda i, j: (P[i][4], (y1 - y0) * j / nv), skip=sk, tintfn=tintfn, flip=not flip, w=w)
    x, z, nx, nz, _ = P[2]; q = min(o.data.polygons, key=lambda f: (f.center - b((x, (y0 + y1) / 2, z))).length)
    acc = sum((f.normal for f in o.data.polygons if (f.center - q.center).length < .06), Vector())
    if acc.dot(b((s * nx, 0, s * nz))) < 0: o.data.flip_normals()
    decimate(o, tris); return o

def decimate(o, tris):
    n = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if n <= tris: return
    bpy.context.view_layer.objects.active = o; m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier='d')

def sweep(name, prof, path, mat, tint=(1, 1, 1), atlas='A', w=1.0, closed=False, side=1, smooth_ang=35, grain=True):
    """prof: [(out, y)] open profile; path: [(x,z)] polyline, mitred; `side` picks which side is outward."""
    n = len(path); P = [np.array(p, float) for p in path]; N = []
    for i in range(n):
        ds = []
        if i > 0 or closed: d = P[i] - P[i - 1]; ds.append(d / np.linalg.norm(d))
        if i < n - 1 or closed: d = P[(i + 1) % n] - P[i]; ds.append(d / np.linalg.norm(d))
        ns = [np.array([-d[1], d[0]]) * side for d in ds]; m = sum(ns); m = m / np.linalg.norm(m); N.append(m / (m @ ns[0]))
    arc = [0]
    for a, c in zip(prof, prof[1:]): arc.append(arc[-1] + math.hypot(c[0] - a[0], c[1] - a[1]))
    bm = bmesh.new(); u0, u1, ch = layers(bm); t = TILE[mat]; o0 = rng.random() * 5; L = 0
    for i in range(n if closed else n - 1):
        j = (i + 1) % n; seg = np.linalg.norm(P[j] - P[i]); k = new_chart()
        rows = [[bm.verts.new(b((P[q][0] + N[q][0] * a, y, P[q][1] + N[q][1] * a))) for a, y in prof] for q in (i, j)]
        for e in range(len(prof) - 1):
            f = bm.faces.new([rows[0][e], rows[1][e], rows[1][e + 1], rows[0][e + 1]]); f.smooth = True; f[ch] = k
            for l, (s, a) in zip(f.loops, ((0, e), (1, e), (1, e + 1), (0, e + 1))):
                x = L + s * seg; l[u1].uv = (s * seg, arc[a]); l[u0].uv = (arc[a] / t + o0, x / t) if grain else (x / t, arc[a] / t)
        L += seg
    bm.normal_update()
    # orient outward: first segment's mean normal should agree with N
    f0 = max(bm.faces, key=lambda f: f.calc_area()); mean = sum((f.normal * f.calc_area() for f in bm.faces if f[ch] == f0[ch]), Vector()); nn = N[0]
    ii = 0
    acc = 0
    for i in range(n if closed else n - 1):
        pass
    d0 = P[1] - P[0]; d0 = d0 / np.linalg.norm(d0); n0 = np.array([-d0[1], d0[0]]) * side; first = min(f[ch] for f in bm.faces)
    m0 = sum((f.normal * f.calc_area() for f in bm.faces if f[ch] == first), Vector())
    if m0.dot(b((n0[0], .0, n0[1]))) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(smooth_ang): e.smooth = False
    return mk(name, bm, mat, tint, atlas, w)

def lathe(name, prof, centre, mat, tint=(1, 1, 1), n=24, atlas='B', w=1.0, axis='y', smooth_ang=40):
    """prof [(r, h)] revolved about Y (or Z for knobs)."""
    bm = bmesh.new(); u0, u1, ch = layers(bm); t = TILE.get(mat, .3); arc = [0]
    for a, c in zip(prof, prof[1:]): arc.append(arc[-1] + math.hypot(c[0] - a[0], c[1] - a[1]))
    R = max(p[0] for p in prof); k = new_chart(); rows = []
    for i in range(n):
        a = 2 * math.pi * i / n; ca, sa = math.cos(a), math.sin(a)
        rows.append([bm.verts.new(b((centre[0] + r * ca, centre[1] + h, centre[2] + r * sa) if axis == 'y' else (centre[0] + r * ca, centre[1] + r * sa, centre[2] + h))) for r, h in prof])
    for i in range(n):
        for e in range(len(prof) - 1):
            q = [(i, e), (i, e + 1), (i + 1, e + 1), (i + 1, e)]; vs = [rows[a % n][d] for a, d in q]
            f = bm.faces.new(vs); f.smooth = True; f[ch] = k
            for l, (a, d) in zip(f.loops, q): l[u0].uv = (a / n * 2 * math.pi * R / t, arc[d] / t); l[u1].uv = (a / n * 2 * math.pi * R, arc[d])
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6); bmesh.ops.dissolve_degenerate(bm, dist=1e-7, edges=bm.edges[:]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(smooth_ang): e.smooth = False
    return mk(name, bm, mat, tint, atlas, w, wn=False)

def tube(name, pts, r, mat, tint=(1, 1, 1), n=10, atlas='B', w=1.0, caps=True):
    P = [Vector(p) for p in pts]; bm = bmesh.new(); u0, u1, ch = layers(bm); k = new_chart(); rows = []; L = [0]
    for a, c in zip(P, P[1:]): L.append(L[-1] + (c - a).length)
    ref = Vector((0, 1, 0)) if abs((P[1] - P[0]).normalized().y) < .9 else Vector((1, 0, 0))
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized(); s = d.cross(ref).normalized(); u = s.cross(d); rr = r[i] if isinstance(r, (list, tuple)) else r
        rows.append([bm.verts.new(b(p + (s * math.cos(2 * math.pi * q / n) + u * math.sin(2 * math.pi * q / n)) * rr)) for q in range(n)])
    R = max(r) if isinstance(r, (list, tuple)) else r; t = TILE.get(mat, .3)
    for i in range(len(P) - 1):
        for q in range(n):
            c = [(i, q), (i + 1, q), (i + 1, q + 1), (i, q + 1)]; f = bm.faces.new([rows[a][d % n] for a, d in c]); f.smooth = True; f[ch] = k
            for l, (a, d) in zip(f.loops, c): l[u0].uv = (d / n * 2 * math.pi * R / t, L[a] / t); l[u1].uv = (L[a], d / n * 2 * math.pi * R)
    if caps:
        for e, row in ((0, rows[0]), (1, rows[-1][::-1])):
            f = bm.faces.new(row); f[ch] = new_chart(); f.smooth = False
            for l in f.loops: p = B2A @ l.vert.co; l[u0].uv = (p.x, p.z); l[u1].uv = (p.x + p.y, p.z)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > .7: e.smooth = False
    return mk(name, bm, mat, tint, atlas, w, wn=False)

def loop_islands(me, uv):
    """Chart id per face from uv0 connectivity."""
    nf = len(me.polygons); par = list(range(nf))
    def f(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    seen = {}
    lv = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', lv); q = np.round(uv * 8192).astype(int)
    for p in me.polygons:
        for li in p.loop_indices:
            k = (lv[li], q[li, 0], q[li, 1])
            if k in seen: a, c = f(p.index), f(seen[k]); par[a] = c
            else: seen[k] = p.index
    return np.array([f(i) for i in range(nf)])

def prop(asset, pos, rot=0, scale=1, keep=None, tris=None, tint=(1, 1, 1), tints={}, atlas='B', w=1.0, euler=None, recentre=False, tintfn=None):
    """Places Poly Haven glTF objects. keep: predicate on object name. Returns new objects."""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{SRC}/{asset}/{asset}.gltf'); new = [o for o in bpy.data.objects if o not in before]
    sc = Vector(scale) if isinstance(scale, (tuple, list)) else Vector((scale,) * 3)
    out = []; meshes = [o for o in new if o.type == 'MESH' and (keep is None or keep(o.name))]
    cs = [o.matrix_world @ Vector(c) for o in meshes for c in o.bound_box]
    c0 = Vector(((min(c.x for c in cs) + max(c.x for c in cs)) / 2, (min(c.y for c in cs) + max(c.y for c in cs)) / 2, min(c.z for c in cs))) if recentre else Vector()
    R = (A2B.to_3x3() @ __import__('mathutils').Euler(euler, 'XYZ').to_matrix() @ B2A.to_3x3()).to_4x4() if euler else Matrix.Rotation(rot, 4, 'Z')
    M = Matrix.Translation(b(pos)) @ R @ Matrix.Diagonal((sc.x, sc.z, sc.y, 1)) @ Matrix.Translation(-c0)
    for o in meshes:
        me = o.data; me.transform(M @ o.matrix_world); o.matrix_world = Matrix()
        for s in list(range(len(me.materials))):
            m = me.materials[s].name.split('.')[0]
            bm = bmesh.new(); bm.from_mesh(me); kill = [f for f in bm.faces if f.material_index != s]
            if len(kill) == len(bm.faces): bm.free(); continue
            bmesh.ops.delete(bm, geom=kill, context='FACES'); q = bpy.data.meshes.new(o.name)
            bm.to_mesh(q); bm.free(); q.materials.clear()
            for a in list(q.color_attributes): q.color_attributes.remove(a)
            while len(q.uv_layers) > 1: q.uv_layers.remove(q.uv_layers[-1])
            q.uv_layers[0].name = 'UVMap'
            n = obj(o.name + '_' + m, q, m, atlas, w, tints.get(m, tint)); n['world'] = 1
            if tris:
                tot = sum(len(p.vertices) - 2 for p in me.polygons); decimate(n, int(tris * len(q.polygons) / max(len(me.polygons), 1)) if len(me.materials) > 1 else tris)
            q = n.data; uv = np.empty(len(q.loops) * 2, np.float32); q.uv_layers['UVMap'].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
            isl = loop_islands(q, uv); lm = q.uv_layers.new(name='lm'); ch = q.attributes.new('chart', 'INT', 'FACE'); ids = {}
            A3, A2 = {}, {}
            for p in q.polygons:
                k = isl[p.index]; ids.setdefault(k, None); t = uv[list(p.loop_indices)]
                A3[k] = A3.get(k, 0) + p.area; A2[k] = A2.get(k, 0) + abs(np.dot(t[:, 0], np.roll(t[:, 1], 1)) - np.dot(t[:, 1], np.roll(t[:, 0], 1))) / 2
            L = np.empty_like(uv)
            for k in ids: ids[k] = new_chart()
            fc = np.array([ids[isl[p.index]] for p in q.polygons], np.int32); ch.data.foreach_set('value', fc)
            for p in q.polygons:
                k = isl[p.index]; L[list(p.loop_indices)] = uv[list(p.loop_indices)] * min(math.sqrt(A3[k] / max(A2[k], 1e-9)), 6)
            q.uv_layers['lm'].data.foreach_set('uv', L.ravel())
            if tintfn:
                for v, d in zip(q.vertices, q.color_attributes['tint'].data): d.color = (*tintfn(B2A @ v.co), 1)
            out.append(n)
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
    return out
