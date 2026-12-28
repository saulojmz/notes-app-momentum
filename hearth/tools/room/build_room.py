"""Models the Hearth room, unwraps lightmap atlases, saves .cache/room/room.blend and exports public/assets/room/room.glb."""
import sys, os; sys.path.insert(0, os.path.dirname(__file__))
from lib import *
import lib, export
bpy.ops.wm.read_factory_settings(use_empty=True)
WICKS, META = [], {}
sm = lambda a, b_, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b_ - a))))

# palette: linear tints, multiplied onto the tiles
GREEN = (.047, .128, .100); CREAM = (.55, .47, .36); OAKF = (1.0, .92, .82); UMBER = (.27, .155, .085); BRASS = (.88, .67, .34); IRON = (.05, .047, .045)
def vary(c, a=.12): k = 1 + rng.uniform(-a, a); return tuple(x * k for x in c)

# ---------- shell ----------
def floor():
    x = -3.2; W = .178
    while x < 3.2:
        z = -.0 - rng.uniform(0, 1.6)
        while z < 5.2:
            L = rng.uniform(1.5, 2.9); z1 = min(z + L, 5.2); z0 = max(z, 0)
            if z1 - z0 > .02:
                h = rng.uniform(-.0006, .0006); t = rng.uniform(.62, 1.0); r = rng.uniform(-.05, .05)
                box('board', (x + .0008, -.02, z0 + .0006), (min(x + W, 3.2) - .0008, h, z1 - .0006), 'oak', (OAKF[0] * t * (1 + r), OAKF[1] * t, OAKF[2] * t * (1 - r)), bevel=.0022, seg=1, grain=2, chart=-1, w=.62,
                    off=(rng.random() * 9, rng.random() * 9), drop=((1, 0),))
            z = z1
        x += W
def plane(name, lo, hi, mat, tint, w, chart=None, axis=1, res=None):
    """Axis-aligned quad facing into the room; lo/hi share one coordinate."""
    a = [i for i in range(3) if i != axis]; bm = bmesh.new(); u0, u1, ch = layers(bm); k = chart or new_chart(); t = TILE[mat]
    P = []
    for s, q in ((0, 0), (1, 0), (1, 1), (0, 1)):
        p = [0, 0, 0]; p[axis] = lo[axis]; p[a[0]] = (lo, hi)[s][a[0]]; p[a[1]] = (lo, hi)[q][a[1]]; P.append(p)
    f = bm.faces.new([bm.verts.new(b(p)) for p in P]); f[ch] = k
    ctr = Vector(((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2)); inward = Vector((0, 1.35, 2.6)) - ctr
    bm.normal_update()
    if META.get('flip', 0) != ((B2A @ f.normal).dot(inward) < 0): f.normal_flip()
    uv = (0, 1) if axis == 2 else (2, 1) if axis == 0 else (0, 2)
    for l in f.loops: p = B2A @ l.vert.co; l[u0].uv = (p[uv[0]] / t, p[uv[1]] / t); l[u1].uv = (p[uv[0]], p[uv[1]])
    return mk(name, bm, mat, tint, 'A', w, wn=False)
floor()
WALL = (1, 1, 1); bw = new_chart()
# back wall around the window opening; nothing behind the breast
for lo, hi in (((-3.2, 0, 0), (-2.95, 2.7, 0)), ((-2.95, 0, 0), (-1.95, .95, 0)), ((-2.95, 2.25, 0), (-1.95, 2.7, 0)), ((-1.95, 0, 0), (-1.70, 2.7, 0))): plane('wall', lo, hi, 'plaster', WALL, .8, bw, 2)
plane('wall', (.2, 0, 0), (3.2, 2.7, 0), 'plaster', WALL, .8, None, 2)
plane('wall', (-3.2, 0, 0), (-3.2, 2.7, 5.2), 'plaster', WALL, .4, None, 0); plane('wall', (3.2, 0, 0), (3.2, 2.7, 5.2), 'plaster', WALL, .4, None, 0)
plane('wall', (-3.2, 0, 5.2), (3.2, 2.7, 5.2), 'plaster', WALL, .2, None, 2); plane('ceil', (-3.2, 2.7, 0), (3.2, 2.7, 5.2), 'plaster', (1.25, 1.35, 1.5), .3, None, 1)
for z in (.98, 2.05, 3.12, 4.19): rbox('beam', (-3.22, 2.52, z - .09), (3.22, 2.72, z + .09), 'beam', r=.014, res=.07, amp=.008, freq=3, grain=0, w=.4, stretch=(.3, 1, 1), tint=(.8, .75, .7))
SK = [(0, .13), (.006, .13), (.010, .122), (.010, .112), (.016, .106), (.018, .10), (.018, .012), (.021, .008), (.021, 0)]
PW = (.13, .105, .08)
sweep('skirt', SK, [(-1.75, .0), (-3.2, .0), (-3.2, 5.2), (3.2, 5.2), (3.2, .0), (2.30, .0)], 'paint', PW, w=.7, side=-1)
sweep('skirt', SK, [(.40, .0), (.25, .0)], 'paint', PW, w=.7, side=-1)

# ---------- window ----------
X0, X1, Y0, Y1, D = -2.95, -1.95, .95, 2.25, -.24
META['flip'] = True
for a, lo, hi in ((0, (X0, Y0, D), (X0, Y1, 0)), (0, (X1, Y0, D), (X1, Y1, 0)), (1, (X0, Y1, D), (X1, Y1, 0))): plane('reveal', lo, hi, 'plaster', WALL, 1.0, None, a)
META['flip'] = False
for o in PARTS[-3:]:  # reveals must face the opening's centre
    me = o.data; c = Vector((-2.45, 1.6, -.12)); p = me.polygons[0]
    if (B2A @ p.normal).dot(c - B2A @ p.center) < 0: me.flip_normals()
box('sill', (X0 - .06, Y0 - .035, D), (X1 + .06, Y0 + .004, .085), 'oak', (.62, .55, .48), bevel=.006, seg=3, grain=0)
FR = (.42, .39, .34)
def fr(lo, hi, bev=.005): box('sash', lo, hi, 'paint', FR, bevel=bev, seg=2)
zb, zf = D - .03, D + .03; y0, y1 = Y0 + .004, Y1
fr((X0, y0, zb), (X0 + .055, y1, zf)); fr((X1 - .055, y0, zb), (X1, y1, zf)); fr((X0 + .055, y1 - .055, zb), (X1 - .055, y1, zf)); fr((X0 + .055, y0, zb), (X1 - .055, y0 + .07, zf))
xm = (X0 + X1) / 2; fr((xm - .035, y0 + .07, zb), (xm + .035, y1 - .055, zf + .006))
gy = [y0 + .07 + (y1 - .125 - y0) * k / 3 for k in (1, 2)]
for xa, xb in ((X0 + .055, xm - .035), (xm + .035, X1 - .055)):
    for y in gy: fr((xa, y - .011, zb + .012), (xb, y + .011, zf - .008), .004)
    c = (xa + xb) / 2; fr((c - .011, y0 + .07, zb + .012), (c + .011, y1 - .055, zf - .008), .004)
lathe('latch', [(0, .0), (.012, .0), (.012, .006), (.006, .008), (.005, .02), (.009, .024), (.009, .03), (0, .034)], (xm, 1.55, zf + .006), 'brass', BRASS, n=12, axis='z')
# curtains: pleated velvet with folds that deepen toward the hem
def curtain(xa, xb, seed, folds):
    top, bot = 2.36, .012; nu, nv = folds * 12, 26; lm = [0]; P = {}
    def pos(i, j):
        u = i / nu; v = j / nv; y = bot + (top - bot) * v; f = noise.noise((u * 3.1, seed, 0)) * .9; ph = u * folds * 2 * math.pi + f + .35 * math.sin(v * 2.2 + seed) * (1 - v)
        d = (.030 + .022 * (1 - v)) * (1 + .5 * noise.noise((u * folds * .7, seed + 5, v * .8))); s = math.sin(ph); s = math.copysign(abs(s) ** .8, s)
        xx = xa + (xb - xa) * u + .012 * math.sin(ph * 2) + .02 * (1 - v) * noise.noise((u * 4, v * 2, seed)); zz = .105 + d * s + .012 * noise.noise((u * 6, v * 3, seed + 9)) * (1 - v)
        if v < .03: zz += .012 * (1 - v / .03)
        return (xx, y, max(zz, .028))
    for i in range(nu + 1): P[i] = pos(i, nv // 2)
    for i in range(nu): lm.append(lm[-1] + math.dist(P[i], P[i + 1]))
    t = TILE['velvet']; grid('curtain', nu, nv, pos, 'velvet', UMBER, 'A', .9, uv=lambda i, j: (lm[i] / t, (top - bot) * j / nv / t), lm=lambda i, j: (lm[i], (top - bot) * j / nv), up=(0, 0, 1))
    for k in range(folds): lathe('ring', [(.017, -.003), (.020, 0), (.017, .003), (.014, 0), (.017, -.003)], (xa + (xb - xa) * (k + .5) / folds, 2.388, .105), 'brass', BRASS, n=14, axis='z', w=.4)
curtain(-3.17, -2.76, 1.3, 7); curtain(-2.12, -1.775, 4.1, 6)
tube('rod', [(-3.19, 2.40, .105), (-1.765, 2.40, .105)], .011, 'brass', BRASS, w=.5)

# ---------- chimney breast ----------
OX0, OX1, OY0, OY1 = -1.25, -.25, .12, .90
def soot_breast(p):
    # smoke stain above the opening, slight darkening at the foot
    s = math.exp(-((p.x + .75) / .55) ** 2) * sm(1.75, 1.05, p.y) * (p.z > .3) * .45; k = (1 - s) * (.82 + .18 * sm(0, .4, p.y)); return (k, k * (1 - s * .05), k * (1 - s * .1))
pathwall('breast', [(-1.75, 0), (-1.75, .45), (.25, .45), (.25, 0)], 0, 2.7, 'stone', 'rustic_stone_wall_02', .085, step=.0095, r=.022, tris=60000, base=-.004,
         hole=lambda x, y, z: z > .40 and -1.385 < x < -.115 and y < 1.075, tintfn=soot_breast, off=(.13, .31))
DR = (.92, .88, .82)
def block(lo, hi, **k): return rbox('block', lo, hi, 'dressed', r=.011, res=.020, amp=.0045, freq=9, tint=(lambda q: tuple(c * q for c in DR))(rng.uniform(.78, 1.05)), **k)
ys = [.12, .335, .52, .73, .90]
for xa, xb in ((-1.425, OX0), (OX1, -.075)):
    for i in range(4): e = .0 if i % 2 else .012; block((xa - (e if xa < -1 else 0), ys[i] + .0004, .27), (xb + (e if xb > -.2 else 0), ys[i + 1] - .0004, .482 + rng.uniform(-.003, .004)))
n = 7; lx0, lx1 = -1.425, -.075; cx = -.75
for i in range(n):
    a, c = lx0 + (lx1 - lx0) * i / n, lx0 + (lx1 - lx0) * (i + 1) / n; key = i == n // 2; top = 1.115 if key else 1.095
    wv = lambda g, a=a, c=c, i=i: (g[0] + (g[0] - cx) * .32 * (g[1] - .995) / .2 * (max(0, min(1, (g[0] - a) / (c - a))) if i == 0 else max(0, min(1, (c - g[0]) / (c - a))) if i == n - 1 else 1), g[1], g[2])
    block((a + .0004, OY1 + (-.0 if not key else -.008), .27), (c - .0004, top, .486 + (.012 if key else rng.uniform(-.003, .003))), warp=wv)
# mortar core: fills the joints and closes every sightline between surround and firebrick
MO = (.42, .39, .35)
for xa, xb in ((-1.415, OX0 - .007), (OX1 + .007, -.085)): box('mortar', (xa, .09, .262), (xb, 1.09, .462), 'dressed', MO, bevel=0, w=.8)
box('mortar', (-1.415, OY1 + .007, .262), (-.085, 1.086, .462), 'dressed', MO, bevel=0, w=.8)
# firebox
def soot(p):
    # heavy soot: near-black throat and corners, a cleaner halo only where the coals have burnt it off, bare brick at the mouth
    n = .5 + .5 * fbm((p.x * 1.3, p.y, p.z), 5); up = sm(.98, .30, p.y + .10 * (n - .5))
    burn = math.exp(-((p.x + .75) / .30) ** 2 - ((p.y - .28) / .15) ** 2); mouth = sm(.12, .30, p.z)
    k = .035 + .13 * up * (.6 + .4 * n) + .15 * burn + .14 * mouth * up; return (k, k * .90, k * .78)
def lean(q): x, y, z = q; f = sm(.45, 1.1, y) * .16; return (x + (-.75 - x) * f * .5, y, z + f * (.32 if z < .05 else .1 * (1 - z / .45)))
pathwall('firebox', [(OX0 - .12, .288), (OX0 - .013, .288), (-1.13, -.10), (-.37, -.10), (OX1 + .013, .288), (OX1 + .12, .288)], .10, 1.12, 'brick', 'red_brick_03', .03, step=.0095, r=.012, tris=20000, tintfn=soot, off=(.12, .06), lean=lean, w=1.0)
box('throat', (-1.3, 1.08, -.14), (-.2, 1.12, .30), 'brick', (.05, .045, .04), bevel=0, w=.4)
box('lintelback', (-1.27, .905, .235), (-.23, 1.10, .275), 'brick', (.05, .046, .042), bevel=0, w=.6)
fl = grid('firefloor', 56, 34, lambda i, j: (-1.27 + 1.04 * i / 56, .117 + .010 * max(0, fbm((i * .02, 3, j * .02), 7)) * sm(.40, .2, -.12 + .60 * j / 34) , -.12 + .60 * j / 34), 'brick', uv=lambda i, j: (1.04 * i / 56 + .3, .60 * j / 34), lm=lambda i, j: (1.04 * i / 56, .60 * j / 34), up=(0, 1, 0),
          tintfn=lambda p: (lambda k: (k, k * .96, k * .92))(.14 + .34 * math.exp(-((p.x + .75) / .30) ** 2 - ((p.z - .16) / .17) ** 2)))
# hearth slab: three flags on a coursed base
hx = [-1.95, -1.21, -.36, .45]
for i in range(3): rbox('flag', (hx[i] + .002, .066, .455 if i != 1 else .455), (hx[i + 1] - .002, .120, .950), 'dressed', r=.011, res=.030, amp=.0028, freq=5, tint=tuple(c * k for c, k in zip((.80, .76, .71), (rng.uniform(.88, 1),) * 3)))
for xa, xb in ((-1.95, -1.755), (.255, .45)): rbox('flag', (xa, .066, .004), (xb, .120, .452), 'dressed', r=.011, res=.030, amp=.0028, freq=5, tint=(.72, .68, .63))
bx = [-1.93, -1.42, -.98, -.45, .02, .43]
for i in range(5): rbox('riser', (bx[i] + .002, -.01, .62), (bx[i + 1] - .002, .067, .930), 'dressed', r=.009, res=.030, amp=.004, freq=7, tint=(lambda q: tuple(c * q for c in DR))(rng.uniform(.6, .78)))
for xa, xb in ((-1.93, -1.75), (.25, .43)): rbox('riser', (xa, -.01, .01), (xb, .067, .63), 'dressed', r=.009, res=.03, amp=.004, freq=7, tint=(.6, .57, .53))
# mantel
OAKB = (1.15, 1.0, .85)
def adze(p, n): return -.0035 * max(0, math.sin(p[0] * 38 + 3 * fbm((p[0], p[1] * 2, p[2] * 2), 2)) * noise.noise((p[0] * 9, p[1] * 14, p[2] * 14)) + .15)
rbox('mantel', (-1.8, 1.22, .40), (.3, 1.36, .72), 'beam', r=.013, res=.019, amp=.007, freq=4, grain=0, stretch=(.35, 1, 1), tint=OAKB, disp=adze)
for xa in (-1.565, -.075):
    prof = [(.44, 1.222), (.655, 1.222), (.655, 1.175), (.64, 1.165)] + [(.64 - .165 * math.sin(t * math.pi / 2), 1.165 - .16 * (1 - math.cos(t * math.pi / 2)) - .0) for t in np.linspace(0, 1, 9)][1:] + [(.475, .975), (.44, .965)]
    bm = bmesh.new(); L = [bm.verts.new(b((xa, y, z))) for z, y in prof]; f = bm.faces.new(L); r = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)], vec=b((.13, 0, 0)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > .5], offset=.005, segments=2, affect='EDGES'); bm.normal_update(); box_uv(bm, 'beam', 1); mk('corbel', bm, 'beam', OAKB)

# ---------- bookcase ----------
G = GREEN; BX0, BX1 = .40, 2.30; IX0, IX1 = .46, 2.24
def pb(lo, hi, bev=.003, seg=2, w=1.0, **k): return box('case', lo, hi, 'paint', vary(G, .04), bevel=bev, seg=seg, w=w, grain=k.pop('grain', 1), **k)
pb((BX0, .0, .0), (IX0, 2.40, .36), .004); pb((IX1, .0, .0), (BX1, 2.40, .36), .004)
for xa in (BX0 + .018, IX1 + .018): pb((xa, 1.02, .358), (xa + .024, 2.30, .3635), .0025, 2)   # applied bead on the stiles
nb = 16; bwid = (IX1 - IX0) / nb
for i in range(nb): pb((IX0 + i * bwid + .0006, .94, .0), (IX0 + (i + 1) * bwid - .0006, 2.385, .014), .003, 1, drop=((2, 0),))
for y in (1.31, 1.68, 2.05): pb((IX0, y - .035, .012), (IX1, y, .345), .0045, 3, grain=0)
box('counter', (BX0 - .0, .900, .0), (BX1 + .012, .940, .392), 'oak', (.60, .52, .44), bevel=.006, seg=3, grain=0)
pb((IX0, 2.385, .0), (IX1, 2.42, .345), .003, grain=0); pb((IX0 - .001, 2.385, .335), (IX1 + .001, 2.45, .3595), .003, grain=0)
CR = [(.0, 2.372), (.006, 2.372), (.008, 2.380), (.014, 2.384), (.016, 2.392), (.024, 2.400), (.036, 2.408), (.046, 2.420), (.050, 2.430), (.056, 2.432), (.058, 2.450), (.0, 2.450)]
sweep('crown', CR, [(BX0, .0), (BX0, .36), (BX1, .36), (BX1, .0)], 'paint', G, side=1)
pb((BX0, .0, .30), (BX1, .10, .345), .003, grain=0); pb((IX0, .10, .335), (IX1, .125, .36), .002, grain=0); pb((IX0, .872, .335), (IX1, .900, .36), .002, grain=0)
pb((IX0, .1, .30), (IX1, .9, .31), 0, w=.3)
nd = 4; dw = (IX1 - IX0) / nd
for i in range(nd):
    xa, xb = IX0 + i * dw + .002, IX0 + (i + 1) * dw - .002; ya, yb = .127, .870; s = .062; z0, z1 = .335, .3615
    pb((xa, ya, z0), (xa + s, yb, z1), .0025); pb((xb - s, ya, z0), (xb, yb, z1), .0025); pb((xa + s, yb - s, z0), (xb - s, yb, z1), .0025, grain=0); pb((xa + s, ya, z0), (xb - s, ya + s, z1), .0025, grain=0)
    pb((xa + s - .005, ya + s - .005, z0 - .01), (xb - s + .005, yb - s + .005, z0 + .008), 0)
    M = [(-.0, 0), (.0, 0)]
    # raised field with a wide chamfer
    e = .028; bm = bmesh.new(); f0, f1 = xa + s + e * .35, xb - s - e * .35; g0, g1 = ya + s + e * .35, yb - s - e * .35
    ring = lambda k, z: [bm.verts.new(b(p)) for p in ((f0 + k, g0 + k, z), (f1 - k, g0 + k, z), (f1 - k, g1 - k, z), (f0 + k, g1 - k, z))]
    R = [ring(0, z0 + .0085), ring(e, z0 + .0165), ring(e + .003, z0 + .019)]
    for a, c in zip(R, R[1:]):
        for q in range(4): bm.faces.new((a[q], a[(q + 1) % 4], c[(q + 1) % 4], c[q]))
    bm.faces.new(R[-1]); bm.normal_update(); box_uv(bm, 'paint', 1, chart=new_chart()); mk('field', bm, 'paint', vary(G, .04))
    kx = xb - s / 2 if i % 2 == 0 else xa + s / 2
    lathe('knob', [(0, 0), (.0145, 0), (.0145, .002), (.007, .004), (.0055, .010), (.007, .014), (.0135, .019), (.0155, .024), (.0135, .029), (.007, .032), (0, .0325)], (kx, .70, z1), 'brass', BRASS, n=20, axis='z', w=.8)
# picture light
PL = (1.35, 2.362, .56)
lathe('rose', [(0, 0), (.032, 0), (.032, .004), (.022, .010), (.010, .012), (0, .012)], (1.35, 2.418, .405), 'brass', BRASS, axis='z', n=20)
tube('arm', [(1.35, 2.418, .41), (1.35, 2.432, .455), (1.35, 2.436, .50), (1.35, 2.425, .54), (1.35, 2.395, .556), (1.35, 2.378, .56)], .0062, 'brass', BRASS, n=10)
def shade(i, j):
    a = math.radians(-70 + 220 * j / 14); return (1.35 - .27 + .54 * i / 2, PL[1] + .026 * math.sin(a + .0) * -1 + .0, PL[2] + .026 * math.cos(a)) if 0 else (1.35 - .27 + .54 * i / 2, PL[1] + .026 * math.sin(math.radians(-35 + 215 * j / 14)), PL[2] + .026 * math.cos(math.radians(-35 + 215 * j / 14)))
sh = grid('shade', 2, 14, shade, 'brass', BRASS, 'B', uv=lambda i, j: (i * .9, j * .03), lm=lambda i, j: (.27 * i, .0073 * j))
s = sh.modifiers.new('s', 'SOLIDIFY'); s.thickness = .0025; s.offset = 0; bpy.context.view_layer.objects.active = sh; bpy.ops.object.modifier_apply(modifier='s')
for xa in (1.35 - .271, 1.35 + .271): lathe('cap', [(0, 0), (.027, 0), (.027, .003), (0, .003)], (0, 0, 0), 'brass', BRASS, n=20); o = PARTS[-1]; o.data.transform(Matrix.Translation(b((xa, PL[1], PL[2]))) @ Matrix.Rotation(math.pi / 2, 4, 'Y'))

# ---------- rug ----------
RX, RZ, RW, RH = -.4, 2.0, 2.95, 2.07
def ruggy(i, j):
    x, z = RX - RW / 2 + RW * i / 74, RZ - RH / 2 + RH * j / 52; e = min(i, 74 - i, j, 52 - j)
    return (x, .009 + .0035 * noise.noise((x * 2.2, 0, z * 2.2)) - (.008 if e == 0 else 0), z)
grid('rug', 74, 52, ruggy, 'rug', atlas='A', w=.75, uv=lambda i, j: (i / 74, 1 - j / 52), lm=lambda i, j: (RW * i / 74, RH * j / 52), up=(0, 1, 0))
fr_ = []
bm = bmesh.new(); u0, u1, ch = layers(bm); k = new_chart()
for sx in (-1, 1):
    for q in range(300):
        z = RZ - RH / 2 + .01 + (RH - .02) * q / 299; x = RX + sx * RW / 2; L = .055 + rng.uniform(-.008, .008); dz = rng.uniform(-.009, .009)
        v = [bm.verts.new(b(p)) for p in ((x, .008, z - .0022), (x, .008, z + .0022), (x + sx * L, .003, z + dz + .0016), (x + sx * L, .003, z + dz - .0016))]
        f = bm.faces.new(v); f[ch] = k; f.normal_update()
        if f.normal.z < 0: f.normal_flip()
        for l in f.loops: p = B2A @ l.vert.co; l[u0].uv = (p.x * 4, p.z * 4); l[u1].uv = (p.x if sx < 0 else p.x - RW + .15, p.z)
mk('fringe', bm, 'wool', (.62, .52, .38), 'A', .5, wn=False)

# ---------- props ----------
exec(open(os.path.join(os.path.dirname(__file__), 'props.py')).read())

META['wicks'] = [list(w) for w in WICKS]
export.finish(PARTS, META)
