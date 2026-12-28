"""Builds the log stack, iron grate, ash bed and coals; settles the logs with Blender's rigid bodies; bakes
per-vertex AO, char, ember heat and soft visibility to four flame emitters; writes one compact binary.
usage: <bpy python> geometry.py <tex dir> <out.bin> [preview.png]
World metres, fire-local origin = (-0.75, 0, 0) (only X is shifted), Y up."""
import sys, json, math, numpy as np, bpy
from mathutils import Vector, Matrix, Quaternion
from mathutils.bvhtree import BVHTree
from PIL import Image
TEX, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(11)

def gray(n):
    im = Image.open(f'{TEX}/{n}'); a = np.asarray(im, np.float32)
    if a.ndim == 3: a = a[..., 0]
    return (a - a.min()) / (a.max() - a.min())
BARK, WOOD = gray('bark_willow_disp_1k.png'), gray('rough_wood_disp_1k.png')
def samp(img, u, v):
    h, w = img.shape; x = (u % 1) * w; y = ((1 - v) % 1) * h
    x0 = np.floor(x).astype(int); y0 = np.floor(y).astype(int); fx, fy = x - x0, y - y0
    g = lambda i, j: img[j % h, i % w]
    return (g(x0, y0) * (1 - fx) + g(x0 + 1, y0) * fx) * (1 - fy) + (g(x0, y0 + 1) * (1 - fx) + g(x0 + 1, y0 + 1) * fx) * fy

_G = rng.standard_normal((32, 32, 32))
def noise(p):
    p = np.asarray(p, float); i = np.floor(p).astype(int); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (f[..., 0] if dx else 1 - f[..., 0]) * (f[..., 1] if dy else 1 - f[..., 1]) * (f[..., 2] if dz else 1 - f[..., 2])
                r = r + w * _G[(i[..., 0] + dx) % 32, (i[..., 1] + dy) % 32, (i[..., 2] + dz) % 32]
    return r
sstep = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def section(kind, R, n):
    """Closed cross-section, evenly resampled. Returns pts (y,z), bark weight."""
    if kind == 'round': a0, a1, poly = 0, 2 * math.pi, None
    half = {'half': 1.50, 'third': 1.08, 'quarter': .82}.get(kind)
    pts, bark = [], []
    if half:
        a = np.linspace(-half, half, 200); arc = np.c_[R * np.cos(a), R * np.sin(a)]
        apex = np.array([R * (.02 if kind == 'half' else -.02), R * .08])
        s1 = np.linspace(arc[-1], apex, 90)[1:]; s2 = np.linspace(apex, arc[0], 90)[1:-1]
        P = np.r_[arc, s1, s2]; B = np.r_[np.ones(200), np.zeros(len(s1) + len(s2))]
    else:
        a = np.linspace(0, 2 * math.pi, 400, endpoint=False); P = np.c_[R * np.cos(a), R * np.sin(a)]; B = np.ones(400)
    Q = np.r_[P, P[:1]]; s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(Q, axis=0), axis=1))]
    t = np.linspace(0, s[-1], n + 1)
    pts = np.c_[np.interp(t, s, Q[:, 0]), np.interp(t, s, Q[:, 1])]
    bark = np.interp(t, s, np.r_[B, B[:1]])
    c = pts[:-1].mean(0)
    return pts - c, bark, t

class Part:
    def __init__(s): s.P, s.U, s.T, s.F, s.I = [], [], [], [], []; s.n = 0
    def add(s, P, U, T, F, ident):
        s.P.append(P); s.U.append(U); s.T.append(T); s.F.append(np.asarray(F) + s.n); s.I.append(np.full(len(P), ident)); s.n += len(P)
    def done(s):
        s.P, s.U, s.T, s.F, s.I = map(np.concatenate, (s.P, s.U, s.T, s.F, s.I)); return s

def grid_faces(nu, nv):
    i = np.arange(nv - 1)[:, None] * nu + np.arange(nu - 1)[None]; i = i.ravel()
    return np.r_[np.c_[i, i + 1, i + nu + 1], np.c_[i, i + nu + 1, i + nu]]

def make_log(kind, R, L, seed, burn=(.6, .6), bend=.01, M=76, K=60, rough=1.0):
    sec, bark, s = section(kind, R, M)
    x = np.linspace(-L / 2, L / 2, K); o = seed * 7.13
    V = np.zeros((K, M + 1, 3)); UV = np.zeros((K, M + 1, 2)); TY = np.zeros((K, M + 1))
    d = np.gradient(sec, axis=0); nrm = np.c_[d[:, 1], -d[:, 0]]; nrm /= np.linalg.norm(nrm, axis=1)[:, None] + 1e-9
    nrm[0] = nrm[-1] = nrm[0] + nrm[-1]; nrm[0] /= np.linalg.norm(nrm[0]); nrm[-1] = nrm[0]
    if (nrm * sec).sum() < 0: nrm = -nrm
    for k, xx in enumerate(x):
        e = [(xx + L / 2), (L / 2 - xx)]
        taper = 1 + .06 * math.sin(xx * 5 + seed) + .05 * noise([xx * 9 + o, 1, 2])
        for q in (0, 1):  # burnt ends erode to an irregular rounded stub
            taper *= 1 - burn[q] * .55 * math.exp(-(e[q] / .035) ** 1.3)
        p3 = np.c_[np.full(M + 1, xx), sec * taper]
        lo = noise(np.c_[p3[:, 0] * 11 + o, sec[:, 0] * 24, sec[:, 1] * 24]); mi = noise(np.c_[p3[:, 0] * 22 + o, sec * 60])
        lo[-1], mi[-1] = lo[0], mi[0]
        ss = s.copy()
        hb = samp(BARK, ss / 1.0 * 1.0 + seed * .37, np.full(M + 1, xx) + seed * .21); hw = samp(WOOD, ss / .5 + seed * .3, np.full(M + 1, xx / .5) + seed * .17)
        w = np.zeros(M + 1); w[:4] = 1 - np.arange(4) / 4; hb = hb * (1 - w) + hb[-1] * w  # close the seam
        fibre = noise(np.c_[np.full(M + 1, xx * 5 + o), s * 130, np.full(M + 1, .5)]); fibre[-1] = fibre[0]
        disp = bark * (.020 * (hb - .5) + .004 * lo + .002 * mi) + (1 - bark) * (.016 * (hw - .6) + .0022 * fibre + .005 * lo) 
        er = sum(burn[q] * math.exp(-e[q] / .05) for q in (0, 1)); disp = disp * rough + er * (.006 * mi + .006 * lo)
        V[k, :, 1:] = sec * taper + nrm * disp[:, None]
        V[k, :, 0] = xx + er * .010 * (lo + mi) * (1 if xx > 0 else -1) * .8
        V[k, :, 1] += bend * (1 - (2 * xx / L) ** 2) + .006 * noise([xx * 6 + o, 7, 7]); V[k, :, 2] += bend * .6 * math.sin(xx * 6 + seed)
        UV[k] = np.c_[s + seed * .37, np.full(M + 1, xx + seed * .21)]; TY[k] = bark
    P = [V.reshape(-1, 3)]; U = [UV.reshape(-1, 2)]; T = [TY.ravel()]; F = [grid_faces(M + 1, K)]; n = len(P[0])
    for k, sgn in ((0, -1), (K - 1, 1)):  # end caps: concentric shrink, with radial checks
        ring = V[k]; c = ring[:-1].mean(0); C = []
        for r in (1, .8, .58, .36, .16, 0):
            q = c + (ring - c) * r; ang = np.arctan2(ring[:, 2] - c[2], ring[:, 1] - c[1])
            chk = np.maximum(0, noise(np.c_[ang * 2.6 + seed, np.full(M + 1, .3), np.full(M + 1, k)]) - .3); chk[-1] = chk[0]
            q[:, 0] += sgn * ((1 - r) * .010 * burn[int(sgn > 0)] - chk * .012 * r * (1 - r) * 4); C.append(q)
        C = np.concatenate(C); f = grid_faces(M + 1, 6) + n
        P.append(C); U.append(np.c_[C[:, 1] + seed, C[:, 2]] * 1.0); T.append(np.full(len(C), .25)); F.append(f if sgn > 0 else f[:, ::-1]); n += len(C)
    P, U, T, F = map(np.concatenate, (P, U, T, F))
    # outward orientation
    a, b, c = P[F[:, 0]], P[F[:, 1]], P[F[:, 2]]; vol = (a * np.cross(b, c)).sum() / 6
    side = len(grid_faces(M + 1, K))
    fa = F[:side]; a, b, c = P[fa[:, 0]], P[fa[:, 1]], P[fa[:, 2]]; nn = np.cross(b - a, c - a)
    if (nn[:, 1:] * ((a + b + c) / 3)[:, 1:]).sum() < 0: F[:side] = F[:side][:, ::-1]
    for i, sgn in ((0, -1), (1, 1)):
        q = slice(side + i * len(grid_faces(M + 1, 6)), side + (i + 1) * len(grid_faces(M + 1, 6))); fa = F[q]
        if np.cross(P[fa[:, 1]] - P[fa[:, 0]], P[fa[:, 2]] - P[fa[:, 0]])[:, 0].sum() * sgn < 0: F[q] = fa[:, ::-1]
    return P, U, T, F

# ---------------------------------------------------------------- iron
iron = Part()
def sweep(path, w, h, ident, bevel=.25, up=(0, 1, 0), taper=None):
    """Bevelled rectangular bar along a polyline."""
    path = np.asarray(path, float); b = bevel * min(w, h)
    x, y = w / 2, h / 2; sec = np.array([(-x + b, -y), (x - b, -y), (x, -y + b), (x, y - b), (x - b, y), (-x + b, y), (-x, y - b), (-x, -y + b)])
    P, U = [], []; t = np.gradient(path, axis=0); t /= np.linalg.norm(t, axis=1)[:, None]
    for i, p in enumerate(path):
        r = np.cross(t[i], up); 
        if np.linalg.norm(r) < 1e-3: r = np.array([1., 0, 0])
        r /= np.linalg.norm(r); u = np.cross(r, t[i]); k = 1 if taper is None else taper[i]
        jit = 1 + .05 * noise([p[0] * 30, p[1] * 30, p[2] * 30])
        P.append(p + (sec[:, :1] * r + sec[:, 1:] * u) * k * jit); U.append(np.c_[np.arange(8) * .006, np.full(8, i * .01)])
    n = len(path); F = []
    for i in range(n - 1):
        for j in range(8): a, b_ = i * 8 + j, i * 8 + (j + 1) % 8; F += [(a, b_, b_ + 8), (a, b_ + 8, a + 8)]
    for j in range(1, 7): F += [(0, j + 1, j), ((n - 1) * 8, (n - 1) * 8 + j, (n - 1) * 8 + j + 1)]
    iron.add(np.concatenate(P), np.concatenate(U), np.zeros(n * 8), F, ident)
def lathe(prof, at, ident, seg=20, ty=0.):
    prof = np.asarray(prof, float); a = np.linspace(0, 2 * math.pi, seg + 1)
    P = np.array([[r * math.cos(t), y, r * math.sin(t)] for r, y in prof for t in a]) + at
    U = np.array([[t * .02, y] for r, y in prof for t in a]); f = grid_faces(seg + 1, len(prof))
    iron.add(P, U, np.full(len(P), ty), f[:, ::-1], ident)
def curve(pts, n=10):
    pts = [np.array(p, float) for p in pts]; o = []
    P = [2 * pts[0] - pts[1]] + pts + [2 * pts[-1] - pts[-2]]
    for i in range(1, len(P) - 2):
        for t in np.linspace(0, 1, n, endpoint=False):
            a, b, c, d = P[i - 1:i + 3]; o.append(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3))
    return np.array(o + [pts[-1]])

GT = .22  # grate top
for i, x in enumerate(np.linspace(-.27, .27, 6)):
    # bars run front to back and curl up at both ends to cradle the logs
    sweep(curve([(x, GT + .055, -.005), (x, GT + .015, .012), (x, GT - .008, .05), (x, GT - .008, .20), (x, GT - .008, .33), (x, GT + .012, .366), (x * 1.01, GT + .062, .378)], 7), .017, .015, 10 + i)
for z in (.075, .305): sweep(np.c_[np.linspace(-.31, .31, 12), np.full(12, GT - .023), np.full(12, z)], .018, .015, 20)
for x in (-.285, .285):
    for z in (.075, .305): sweep([(x, GT - .03, z), (x * 1.01, .17, z), (x * 1.03, .118, z)], .018, .018, 21, up=(0, 0, 1))
for x in (-.372, .372):  # andirons just inside the mouth of the firebox
    z = .405; s = np.sign(x)
    sweep(curve([(x - s * .055, .122, z + .030), (x - s * .038, .150, z + .018), (x, .172, z), (x + s * .038, .150, z + .018), (x + s * .055, .122, z + .030)], 7), .017, .013, 30)
    sweep(np.c_[np.full(8, x), np.linspace(.165, .20, 8), np.linspace(z, z, 8)], .020, .020, 30, up=(0, 0, 1))
    sweep(np.c_[np.full(6, x), np.full(6, .178), np.linspace(z, .0, 6)], .016, .018, 30)
    lathe([(0, .19), (.016, .19), (.017, .196), (.011, .203), (.009, .215), (.0115, .235), (.0125, .255), (.0105, .278), (.0085, .296), (.0085, .302), (.015, .306), (.015, .311), (.009, .315), (.009, .32)], (x, 0, z), 30)
    a = np.linspace(-1.2, math.pi / 2, 12); lathe([(max(1e-4, .0185 * math.cos(t)), .336 + .0185 * math.sin(t)) for t in a], (x, 0, z), 31, 24, 1.)
iron.done()

# ---------------------------------------------------------------- logs, rigid-body settled
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
def obj(name, P, F, kind, shape, mass=1., mat=None):
    me = bpy.data.meshes.new(name); me.from_pydata([(p[0], -p[2], p[1]) for p in P], [], [tuple(map(int, f)) for f in F]); me.update()
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if mat is not None: o.matrix_world = mat
    bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.rigidbody.object_add(type=kind); o.select_set(False)
    b = o.rigid_body; b.collision_shape = shape; b.friction = 1.; b.mass = mass; b.use_margin = True; b.collision_margin = .0005
    b.linear_damping = .3; b.angular_damping = .5; b.restitution = 0; return o
Y = lambda v: Vector((v[0], -v[2], v[1]))
C = np.array  # yup basis change
def pose(pos, yaw, pitch, roll):
    # log axis = local X; y-up euler -> z-up blender
    R = Matrix.Rotation(yaw, 4, 'Z') @ Matrix.Rotation(-pitch, 4, 'Y') @ Matrix.Rotation(roll, 4, 'X')
    return Matrix.Translation(Y(pos)) @ R
LOGS = [  # kind R L burn pos yaw pitch roll bend
    ('half', .072, .60, (.35, .5), (-.02, 0, .285), .04, 0, 0., .008),
    ('round', .062, .62, (.5, .4), (.03, 0, .080), -.05, 0, .3, .010),
    ('quarter', .058, .40, (.9, .9), (-.03, 0, .180), .06, 0, 1.6, .004),
    ('third', .055, .40, (.7, .5), (-.115, 0, .172), .36, 0, 1.6, -.006),
    ('quarter', .050, .27, (.3, .75), (.175, 0, .205), -.80, 0, .8, .003),
]
SETTLE = [40, 40, 40, 30, 14]
raw, logs = [], Part()
_Y = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]], float)  # z-up -> y-up
def zup(p): return np.c_[p[:, 0], -p[:, 2], p[:, 1]]
def yup(p): return np.c_[p[:, 0], p[:, 2], -p[:, 1]]
SP, SF_ = [iron.P], [iron.F]
def bvh(P, F): return BVHTree.FromPolygons(list(map(tuple, P)), [tuple(map(int, f)) for f in F])
for i, (k, R, L, burn, pos, yaw, pit, rol, bend) in enumerate(LOGS):
    # one log at a time: lower to first contact, then a heavily damped settle against everything already in place
    m = make_log(k, R, L, i + 1, burn, bend, M=60 if i < 2 else 48, K=52 if L > .5 else 40); raw.append(m)
    W = np.array(pose(pos, yaw, pit, rol)); p = yup(zup(m[0]) @ W[:3, :3].T + W[:3, 3]); p[:, 1] += .6; W[2, 3] += .6
    P0 = np.concatenate(SP); F0 = np.concatenate([f + sum(len(q) for q in SP[:j]) for j, f in enumerate(SF_)])
    t0, t1 = bvh(P0, F0), bvh(p, m[3]); gap = 9
    for q in p[::2]:
        r = t0.ray_cast(Vector(q), Vector((0, -1, 0)));  gap = min(gap, r[3]) if r[0] is not None else gap
    for q in P0[::2]:
        r = t1.ray_cast(Vector(q), Vector((0, 1, 0)));  gap = min(gap, r[3]) if r[0] is not None else gap
    W[2, 3] -= gap - .001
    if sc.rigidbody_world: bpy.ops.rigidbody.world_remove()
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    bpy.ops.rigidbody.world_add(); w = sc.rigidbody_world; w.substeps_per_frame = 40; w.solver_iterations = 40; w.point_cache.frame_end = 70
    sc.frame_set(1); obj('static', P0, F0, 'PASSIVE', 'MESH')
    o = obj('log', m[0], m[3], 'ACTIVE', 'CONVEX_HULL', L * R * R * 700, Matrix(W)); o.rigid_body.linear_damping = .6; o.rigid_body.angular_damping = .9
    for f in range(1, SETTLE[i]): sc.frame_set(f)
    M = np.array(o.evaluated_get(bpy.context.evaluated_depsgraph_get()).matrix_world)
    w = yup(zup(m[0]) @ M[:3, :3].T + M[:3, 3]); print('log', i, w.min(0).round(3), w.max(0).round(3), 'moved', np.abs(M[:3, 3] - W[:3, 3]).round(3), flush=True)
    SP.append(w); SF_.append(m[3]); logs.add(w, m[1], m[2], m[3], i)
logs.done()

# ---------------------------------------------------------------- ash bed + coals
bed = Part()
nx, nz = 66, 34; X, Z = np.meshgrid(np.linspace(-.46, .46, nx), np.linspace(-.075, .43, nz))
def ash_h(x, z):
    p = np.stack([x, z], -1); m = np.exp(-(x / .33)**4 - ((z - .18) / .19)**4)
    return .1215 + m * (.026 + .010 * noise(np.stack([x * 13, z * 13, x * 0 + 1], -1)) + .005 * noise(np.stack([x * 34, z * 34, x * 0 + 4], -1))) \
        + .0022 * m**.3 * noise(np.stack([x * 90, z * 90, x * 0], -1)) - .004 * (1 - sstep(0, .12, m))
bed.add(np.stack([X, ash_h(X, Z), Z], -1).reshape(-1, 3), np.c_[X.ravel(), Z.ravel()], np.zeros(nx * nz), grid_faces(nx, nz)[:, ::-1], 0)
import bmesh
def coal(size, seed):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=3, use_grid_fill=True)
    P = np.array([v.co[:] for v in bm.verts]); bm.faces.ensure_lookup_table(); bmesh.ops.triangulate(bm, faces=bm.faces[:]); F = np.array([[v.index for v in f.verts] for f in bm.faces]); bm.free()
    q = P / np.linalg.norm(P, axis=1)[:, None]; P = P * .55 + q * .6
    P += .22 * np.c_[[noise(P * 1.1 + seed * 3.1 + j * 9) for j in range(3)]].T + .07 * np.c_[[noise(P * 3.1 + seed + j * 5) for j in range(3)]].T
    return P * size, F
for i in range(96):
    x = np.clip(rng.normal(0, .17), -.36, .36); z = np.clip(rng.normal(.19, .085), 0.0, .385); s = rng.uniform(.007, .021) * (1 - .35 * abs(x) / .36)
    P, F = coal(s, i); ax = Vector(rng.normal(size=3)).normalized(); R = np.array(Quaternion(ax, rng.uniform(0, 6)).to_matrix())
    P = P * [1, .8, 1.35] @ R.T; P = P + [x, ash_h(np.array(x), np.array(z)) + s * .45, z]
    bed.add(P, np.c_[P[:, 0] + P[:, 1] * .7, P[:, 2] + P[:, 1] * .7] + i * .173, np.full(len(P), 1.), F, 1 + i)
bed.done()

# ---------------------------------------------------------------- bakes
def normals(p):
    n = np.zeros_like(p.P); a, b, c = p.P[p.F[:, 0]], p.P[p.F[:, 1]], p.P[p.F[:, 2]]; fn = np.cross(b - a, c - a)
    for j in range(3): np.add.at(n, p.F[:, j], fn)
    key = np.round(p.P * 2e4).astype(np.int64); _, inv = np.unique(np.c_[key, p.I], axis=0, return_inverse=True); inv = inv.ravel()
    s = np.zeros((inv.max() + 1, 3)); np.add.at(s, inv, n); n = s[inv]  # weld seams
    return n / (np.linalg.norm(n, axis=1)[:, None] + 1e-12)
parts = dict(logs=logs, bed=bed, iron=iron)
for p in parts.values(): p.N = normals(p)
allP, allF, o = [], [], 0
for p in parts.values(): allP.append(p.P); allF.append(p.F + o); o += len(p.P)
allP, allF = np.concatenate(allP), np.concatenate(allF)
# firebox shell so AO knows about brick
sh = [((-.5, .12, .6), (.5, .12, .6), (.42, .12, -.1), (-.42, .12, -.1)), ((-.42, .12, -.1), (.42, .12, -.1), (.42, .95, -.1), (-.42, .95, -.1)),
      ((-.5, .12, .45), (-.42, .12, -.1), (-.42, .95, -.1), (-.5, .95, .45)), ((.5, .12, .45), (.42, .12, -.1), (.42, .95, -.1), (.5, .95, .45))]
SV = list(map(tuple, allP)); SF = [tuple(map(int, f)) for f in allF]
for q in sh: SF.append(tuple(range(len(SV), len(SV) + 4))); SV += q
tree = BVHTree.FromPolygons(SV, SF); fire_only = BVHTree.FromPolygons(SV[:len(allP)], SF[:len(allF)])
logtree = [BVHTree.FromPolygons(list(map(tuple, logs.P)), [tuple(map(int, f)) for f in logs.F[(logs.I[logs.F[:, 0]] == i)]]) for i in range(len(LOGS))]
EM = [((.0, .47, .185), (.12, .11, .07)), ((-.21, .40, .20), (.06, .07, .06)), ((.21, .40, .19), (.06, .07, .06)), ((0, .165, .19), (.20, .01, .11))]
import os
FAST = bool(os.environ.get('FAST'))
def bake(p, nao=6 if FAST else 48, nv=3 if FAST else 16):
    n = len(p.P); ao = np.zeros(n); vis = np.zeros((n, 4))
    for i in range(n):
        P, N = p.P[i], p.N[i]; o = Vector(P + N * .0025); q = Vector(N)
        d = rng.normal(size=(nao, 3)); d /= np.linalg.norm(d, axis=1)[:, None]; d = d + N; d /= np.linalg.norm(d, axis=1)[:, None]
        h = 0
        for k in range(nao):
            r = tree.ray_cast(o, Vector(d[k]), .22)
            if r[0] is not None: h += (1 - r[3] / .22)
        ao[i] = 1 - h / nao
        for e, (c, s) in enumerate(EM):
            t = np.array(c) + rng.uniform(-1, 1, (nv, 3)) * s; v = 0
            for k in range(nv):
                w = t[k] - P; L = np.linalg.norm(w); w /= L
                if w @ N < -.25: continue
                if fire_only.ray_cast(o, Vector(w), L)[0] is None: v += 1
            vis[i, e] = v / nv
    return ao, vis
import time; t0 = time.time()
for k, p in parts.items(): p.ao, p.vis = bake(p); print(k, len(p.P), len(p.F), round(time.time() - t0))
def smooth(p, a, it=2):
    a = np.asarray(a, float)
    for _ in range(it):
        s = a.copy() * 2; w = np.full(len(a), 2.) if a.ndim == 1 else np.full((len(a), 1), 2.)
        for i, j in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)): np.add.at(s, p.F[:, i], a[p.F[:, j]]); np.add.at(w, p.F[:, i], 1.)
        a = s / w
    return a
for p in (logs, bed): p.ao = smooth(p, p.ao); p.vis = smooth(p, p.vis, 3)

# char + ember heat
P, N = logs.P, logs.N; near = np.full(len(P), 1.)
for i in range(len(P)):
    for j in range(len(LOGS)):
        if j != logs.I[i]:
            r = logtree[j].find_nearest(Vector(P[i]), .08)
            if r[0] is not None: near[i] = min(near[i], r[3])
contact = np.exp(-near / .012); mid = np.exp(-(P[:, 0] / .20)**2 - ((P[:, 2] - .18) / .13)**2)
under = np.clip(-N[:, 1] * .8 + .2, 0, 1); inner = np.clip(np.where(P[:, 2] > .18, -N[:, 2], N[:, 2]), 0, 1) * np.exp(-((P[:, 2] - .18) / .13)**2)
n1 = noise(P * 17); n2 = noise(P * 45)
heat = (.75 * contact * (.35 + .65 * mid) + .55 * under * mid + .45 * inner * np.exp(-(P[:, 0] / .22)**2)) * (1 + .35 * n1) * np.exp(-np.maximum(0, P[:, 1] - .36) / .10)
ex = np.zeros(len(P))
for i, (k, R, L, burn, *_r) in enumerate(LOGS):
    m = logs.I == i; ax = raw[i][0][:, 0]; e0, e1 = ax + L / 2, L / 2 - ax
    ex[m] = np.maximum(burn[0] * np.exp(-np.maximum(e0, 0) / .05), burn[1] * np.exp(-np.maximum(e1, 0) / .05))
flame = (logs.vis[:, 0] * .55 + logs.vis[:, 1] * .3 + logs.vis[:, 2] * .3) * np.clip(1.2 - np.maximum(0, P[:, 2] - .20) / .10, .1, 1)
char = .15 + 1.0 * ex + .9 * heat + .75 * flame + .22 * n1 + .10 * n2 + np.array([-.12, .05, .6, .22, -.02])[logs.I.astype(int)]
heat = heat + .30 * ex * np.clip(1 - (P[:, 1] - .25) / .2, .15, 1) * (.6 + .5 * n2) * mid**.3
logs.char, logs.heat = smooth(logs, np.clip(char, 0, 1)), smooth(logs, np.clip(heat, 0, 1))
# bed: coals hottest at the heart, ash pale at the rim
P = bed.P; r = np.exp(-(P[:, 0] / .22)**2 - ((P[:, 2] - .19) / .115)**2)
jit = rng.uniform(.35, 1.25, bed.I.max() + 1)[bed.I.astype(int)]
bed.heat = np.clip(np.where(bed.T > .5, r * jit * (.75 + .5 * np.clip(.3 - bed.N[:, 1], 0, 1)), r * .85 * (.8 + .4 * noise(P * 30)) - .12), 0, 1)
bed.char = np.clip(np.where(bed.T > .5, .9 - .35 * np.clip(bed.N[:, 1], 0, 1), .25 + .3 * noise(P * 22) + .35 * r), 0, 1)
iron.heat = np.clip(np.exp(-(iron.P[:, 0] / .2)**2 - ((iron.P[:, 2] - .19) / .10)**2) * (iron.P[:, 1] < .24) * .55, 0, 1); iron.char = np.zeros(len(iron.P))

# height of the topmost log under a grid, so flames can anchor on real surfaces
hx, hz = 48, 24; H = []
lt = BVHTree.FromPolygons(list(map(tuple, logs.P)), [tuple(map(int, f)) for f in logs.F])
for z in np.linspace(-.05, .42, hz):
    for x in np.linspace(-.42, .42, hx):
        r = lt.ray_cast(Vector((x, 1, z)), Vector((0, -1, 0))); H.append(round(r[0][1], 4) if r[0] is not None else 0.15)

# ---------------------------------------------------------------- write
S = 1 / 32767; meta = dict(parts={}, heights=dict(nx=hx, nz=hz, data=H), emitters=[c for c, s in EM]); blob = b''
def put(a):
    global blob; off = len(blob); blob += a.tobytes(); blob += b'\0' * (-len(blob) % 4); return off
for k, p in parts.items():
    q = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
    # drop flat uv offset so int16 keeps precision (1/8192 m)
    u = np.zeros((len(p.P), 2), np.int16); base = np.floor(p.U.min(0)); u[:] = np.round((p.U - base) * 4096).clip(-32768, 32767)
    pos = np.zeros((len(p.P), 4), np.int16); pos[:, :3] = np.round(p.P / S); pos[:, 3] = p.I % 32000
    nn = np.zeros((len(p.P), 4), np.int8); nn[:, :3] = np.round(p.N * 127)
    meta['parts'][k] = dict(verts=len(p.P), tris=len(p.F), pos=put(pos), nor=put(nn), uv=put(u), col=put(np.c_[q(p.char), q(p.ao), q(p.heat), q(p.T)]), vis=put(q(p.vis)), idx=put(p.F.astype(np.uint16)))
j = json.dumps(meta, separators=(',', ':')).encode(); j += b' ' * (-(len(j) + 4) % 4)
open(OUT, 'wb').write(np.uint32(len(j)).tobytes() + j + blob); print('bytes', 4 + len(j) + len(blob))
