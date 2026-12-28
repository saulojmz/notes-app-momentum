# Executed inside build_room.py: furniture and dressing.
OXB = (.50, .145, .095)
def armtint(p): return (1, 1, 1)
CH = (-1.52, 0, 1.55); CROT = math.radians(146)
prop('ArmChair_01', CH, CROT, 1.0, tint=OXB, w=1.0)

if os.path.exists(f'{CACHE}/throw.npz'):
    d_ = np.load(f'{CACHE}/throw.npz'); NX_, NY_, W_, L_ = int(d_['nx']), int(d_['ny']), float(d_['w']), float(d_['l']); M_ = Matrix.Translation(b(CH)) @ Matrix.Rotation(CROT, 4, 'Z')
    co_ = [tuple(B2A @ (M_ @ Vector(v))) for v in d_['co']]
    def woven(j):
        e = min(j, NY_ - j) / NY_; return (.36, .085, .06) if .055 < e < .075 or .115 < e < .13 else (.12, .13, .12) if .085 < e < .105 else (.80, .66, .46)
    th = grid('throw', NX_, NY_, lambda i, j: co_[j * (NX_ + 1) + i], 'wool', atlas='B', w=.9, uv=lambda i, j: (i / NX_ * W_ / .2, j / NY_ * L_ / .2), lm=lambda i, j: (i / NX_ * W_, j / NY_ * L_), up=(.0, .2, 1))
    bm_ = bmesh.new(); u0_, u1_, ch_ = layers(bm_); kc = new_chart(); tint_ = []
    for q in range(NX_ * 2):  # knotted fringe continues along the hanging cloth
        for end in (0, 1):
            i = q / 2; i0 = min(int(i), NX_ - 1); f_ = i - i0; ja, jb = (0, 2) if end == 0 else (NY_, NY_ - 2)
            P0 = Vector(co_[ja * (NX_ + 1) + i0]).lerp(Vector(co_[ja * (NX_ + 1) + i0 + 1]), f_); P1 = Vector(co_[jb * (NX_ + 1) + i0]).lerp(Vector(co_[jb * (NX_ + 1) + i0 + 1]), f_)
            side_ = (Vector(co_[ja * (NX_ + 1) + i0 + 1]) - Vector(co_[ja * (NX_ + 1) + i0])).normalized() * .0022; dd = (P0 - P1).normalized().lerp(Vector((0, -1, 0)), .5).normalized() * rng.uniform(.045, .06) + side_ * rng.uniform(-3, 3)
            vv = [bm_.verts.new(b(p)) for p in (P0 - side_, P0 + side_, P0 + dd + side_ * .5, P0 + dd - side_ * .5)]; ff = bm_.faces.new(vv); ff[ch_] = kc
            for l, (a_, c_) in zip(ff.loops, ((0, 0), (1, 0), (1, 1), (0, 1))): l[u0_].uv = (q * .02 + a_ * .01, c_ * .2); l[u1_].uv = (q * .012 + a_ * .004, c_ * .055 + end * .06)
    mk('throwfringe', bm_, 'wool', (.80, .66, .46), 'B', .9, wn=False)
    col_ = th.data.color_attributes['tint'].data
    for i in range(NX_ + 1):
        for j in range(NY_ + 1): col_[i * (NY_ + 1) + j].color = (*woven(j), 1)

def wicks_from(asset, pos, rot, scale, part=None):
    """Lowest point of each flame island becomes a wick position."""
    before = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{SRC}/{asset}/{asset}.gltf'); new = [o for o in bpy.data.objects if o not in before]
    M = Matrix.Translation(b(pos)) @ Matrix.Rotation(rot, 4, 'Z') @ Matrix.Diagonal((scale, scale, scale, 1))
    for o in new:
        if o.type != 'MESH' or (part and part not in o.name): continue
        me = o.data; fi = [i for i, m in enumerate(me.materials) if 'flame' in m.name]
        if not fi: continue
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != fi[0]], context='FACES'); bm.verts.ensure_lookup_table(); todo = set(bm.verts)
        pts = [o.matrix_world @ v.co for v in bm.verts]; groups = []
        for p in pts:
            g = next((g for g in groups if math.hypot(g[0].x - p.x, g[0].y - p.y) < .02), None)
            g.append(p) if g else groups.append([p])
        for g in groups:
            z = min(p.z for p in g); q = Vector((sum(p.x for p in g) / len(g), sum(p.y for p in g) / len(g), z)); w = B2A @ (M @ q); WICKS.append((round(w.x, 4), round(w.y + .004, 4), round(w.z, 4)))
        bm.free()
    for o in new: bpy.data.objects.remove(o, do_unlink=True)
noflame = lambda part: (lambda n: part in n)
MY = 1.361
def candle(part, ox, pos, rot, s):
    M = Matrix.Rotation(rot, 4, 'Z'); off = M @ Vector((ox * s, 0, 0)); p = (pos[0] - off.x, pos[1], pos[2] + off.y)
    os_ = prop('brass_candleholders', p, rot, s, keep=lambda n: part in n, tris=5200, tints=dict.fromkeys(('brass_candleholders_01', 'brass_candleholders_02'), (1.6, 1.65, 1.35))); wicks_from('brass_candleholders', p, rot, s, part)
    for o in os_:
        if 'flame' in o['mat']: PARTS.remove(o); bpy.data.objects.remove(o, do_unlink=True)
candle('candleholder_02', 0, (-.10, MY, .585), .35, .86)
candle('candleholder_01', -.4, (-1.47, MY, .60), .2, .92)
candle('candleholder_01', -.4, (-1.31, MY, .54), 1.2, .70)
prop('mantel_clock_01', (-.745, MY, .575), 0, 1.18, tris=5000, keep=lambda n: 'glass' not in n)
prop('fancy_picture_frame_02', (-.75, 1.925, .482), 0, 1.10, tris=9000)
prop('antique_ceramic_vase_01', (-1.655, MY, .575), .5, .50, tris=3500)
prop('brass_vase_03', (.185, MY, .57), 0, 1.05, tris=2000, tint=(.85, 1.05, .8))

# side table with lamp, tea and a book
T = (1.52, 0, .86); TH = .47
prop('round_wooden_table_01', T, .4, (.40, TH / 1.004, .40), tris=5200, tint=(.8, .8, .8))
prop('vintage_oil_lamp', (1.66, TH, .74), .7, .70, tris=5000, keep=lambda n: 'flame' not in n and 'glass' not in n); wicks_from('vintage_oil_lamp', (1.66, TH, .74), .7, .70)
META['lamp'] = list(WICKS[-1])
prop('vintage_oil_lamp', (1.66, TH, .74), .7, .70, keep=lambda n: 'glass' in n, atlas='G')
def tea(part, pos, rot, s=1.0): return prop('tea_set_01', pos, rot, s, keep=lambda n: part in n, recentre=True, tris=2000)
tea('saucer_circular_03', (1.40, TH, 1.00), .3); tea('cup_small_01', (1.4089, TH + .006, .9909), -.8); tea('teapot_01', (1.36, TH, .74), 2.4, 1.0)
lathe('teasurf', [(0, .0), (.0478, .0)], (1.40, TH + .056, 1.00), 'tea', (.11, .035, .010), n=24)
META['tea'] = [1.40, TH + .058, 1.00]

# log basket
BK = (.735, 0, .60); BS = 1.42
prop('wicker_basket_01', BK, .12, (BS, BS * 1.35, BS), tris=11000)
def outward(o, c, d):
    acc = 0
    for f in o.data.polygons: v = B2A @ f.center - c; v -= d * v.dot(d); acc += (B2A @ f.normal).dot(v) * f.area
    if acc < 0: o.data.flip_normals()
def log(c, d, L, r, split, seed):
    d = Vector(d).normalized(); ref = Vector((0, 1, 0)) if abs(d.y) < .9 else Vector((1, 0, 0)); s = d.cross(ref).normalized(); u = s.cross(d); c = Vector(c); n = 22; m = 10
    ang = [2 * math.pi * k / n for k in range(n)]
    def rad(a, t):
        q = r * (1 + .10 * noise.noise((math.cos(a) * 1.5, math.sin(a) * 1.5, t * 3 + seed)) + .035 * noise.noise((math.cos(a) * 9, math.sin(a) * 9, t * 6 + seed)))
        if split and math.cos(a) < split: q = min(q, r * split / math.cos(a) if math.cos(a) * split > 0 and abs(math.cos(a)) > abs(split) else q)
        return q
    def pos(i, j): a = ang[i % n]; t = j / m - .5; q = rad(a, t); return tuple(c + d * (t * L + .004 * noise.noise((a, seed, t))) + (s * math.cos(a) + u * math.sin(a)) * q)
    flat = [split and math.cos((ang[i] + ang[(i + 1) % n]) / 2 if i < n - 1 else ang[i] + math.pi / n) < split * .98 for i in range(n)]
    for mat, want, tint in (('bark', False, (1, 1, 1)), ('oak', True, (1.15, 1.0, .80))):
        if any(f == want for f in map(bool, flat)): g_ = grid('log', n, m, pos, mat, tint, 'B', .8, uv=lambda i, j: (i / n * 2 * math.pi * r / TILE[mat], j / m * L / TILE[mat] + seed), lm=lambda i, j: (i / n * 2 * math.pi * r, j / m * L), skip=lambda i, j: bool(flat[i]) != want); outward(g_, c, d)
    for j, fl in ((0, 1), (m, 0)):
        bm = bmesh.new(); u0, u1, ch = layers(bm); k = new_chart(); ring = [bm.verts.new(b(pos(i, j))) for i in range(n)]; f = bm.faces.new(ring if fl else ring[::-1]); f[ch] = k; f.normal_update()
        if (B2A @ f.normal).dot(d * (1 if j else -1)) < 0: f.normal_flip()
        for l in f.loops: p = B2A @ l.vert.co - c; l[u0].uv = (p.dot(s) / 1.1 + seed, p.dot(u) / 1.1); l[u1].uv = (p.dot(s), p.dot(u))
        mk('logend', bm, 'oak', (1.0, .86, .66), 'B', .8, wn=False)
for q in ((( .60, .10, .58), (.12, .03, 1), .36, .052, None, 1), ((.735, .10, .60), (.1, 0, 1), .37, .058, .25, 2), ((.87, .10, .61), (.05, .02, 1), .35, .050, None, 3),
          ((.665, .195, .60), (.16, .04, 1), .38, .054, .3, 4), ((.80, .200, .61), (.02, -.03, 1), .38, .056, None, 5), ((.735, .290, .60), (.26, .10, 1), .36, .050, .2, 6)): log(*q)

# plant on a tall stand
prop('side_table_tall_01', (2.72, 0, .42), .2, (1, .92, 1), tris=3600, tint=(.8, .8, .8)); PS = .62
prop('potted_plant_02', (2.72, .70, .42), 2.6, PS, tris=9000, keep=lambda n: 'dirt' not in n)
prop('fancy_picture_frame_01', (2.76, 1.78, .024), 0, .82)

# books: a stack on the hearth and a pair on the table
def booklie(k, pos, rot, tint=(1, 1, 1), s=1.0):
    return prop('book_encyclopedia_set_01', pos, 0, s, keep=lambda n: n.endswith('book%02d' % k), recentre=True, tris=900, euler=(0, rot, math.pi / 2), tints={'book_encyclopedia_set_01_cover': tint})
def stack(x, y, z, items):
    for k, th, rot, tint in items:
        # lying book: thickness runs along Y after the Z roll
        os_ = booklie(k, (0, 0, 0), rot, tint); vs = [o.matrix_world @ v.co for o in os_ for v in o.data.vertices]
        lo = min(v.z for v in vs); hi = max(v.z for v in vs); cx_ = (min(v.x for v in vs) + max(v.x for v in vs)) / 2; cy_ = (min(v.y for v in vs) + max(v.y for v in vs)) / 2; T_ = b((x, y, z)) - Vector((cx_, cy_, lo))
        for o in os_: o.data.transform(Matrix.Translation(T_))
        y += hi - lo + .0004
    return y
stack(.17, .121, .72, [(1, 0, .15, (.9, .35, .25)), (13, 0, -.1, (.35, .55, .45)), (17, 0, .32, (1, .9, .8)), (3, 0, .05, (.4, .3, .5))])

# hearth tools: stand with poker, brush and shovel
FT = (-1.60, .121, .66)
lathe('tools', [(0, .0), (.075, .0), (.078, .006), (.070, .014), (.040, .020), (.014, .030), (.008, .045), (.0065, .30), (.0065, .60), (.012, .612), (.014, .625), (.009, .64), (.012, .655), (.016, .67), (.012, .685), (0, .692)], FT, 'brass', BRASS, n=22)
for a, kind in ((.5, 0), (2.6, 1), (4.7, 2)):
    ca, sa = math.cos(a) * .055, math.sin(a) * .055; X, Z = FT[0] + ca, FT[2] + sa
    tube('arm', [(FT[0], .70, FT[2]), (FT[0] + ca * .6, .705, FT[2] + sa * .6), (X, .70, Z)], .004, 'brass', BRASS, n=8); tube('tool', [(X, .22, Z), (X, .69, Z)], .0042, 'iron', IRON, n=8)
    lathe('grip', [(0, 0), (.006, .002), (.009, .02), (.010, .05), (.008, .075), (.011, .083), (.009, .094), (0, .098)], (X, .69, Z), 'brass', BRASS, n=12)
    if kind == 0: tube('hook', [(X, .22, Z), (X, .155, Z), (X + .012, .15, Z)], [.0042, .003, .001], 'iron', IRON, n=8)
    if kind == 1: box('shovel', (X - .04, .145, Z - .004), (X + .04, .235, Z + .004), 'iron', IRON, bevel=.003, atlas='B')
    if kind == 2: lathe('brush', [(0, .005), (.030, .0), (.026, .06), (.012, .085), (.010, .10), (0, .102)], (X, .14, Z), 'wool', (.10, .07, .045), n=16)
