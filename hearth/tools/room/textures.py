"""Turns PBR sources into the shipped texture pairs: <name>_a.webp (sRGB albedo with cavity AO folded in)
and <name>_n.webp (R,G = tangent normal xy, B = roughness), plus <name>_m.webp only for part-metal props."""
import json, os, sys, glob
import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter
H = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
SRC = f'{H}/.cache/room/src'
OUT = f'{H}/public/assets/room/tex'
os.makedirs(OUT, exist_ok=True)

def s2l(x): return np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)
def l2s(x): x = np.clip(x, 0, 1); return np.where(x <= .0031308, x * 12.92, 1.055 * x ** (1 / 2.4) - .055)
def load(p, size=None, mode='RGB'):
    im = Image.open(p)
    if im.mode.startswith('I'): return np.asarray(im, np.float32) / 65535.
    im = im.convert(mode)
    if size: im = im.resize((size, size) if isinstance(size, int) else size, Image.LANCZOS)
    return np.asarray(im, np.float32) / 255.
def save(name, arr, q):
    Image.fromarray((np.clip(arr, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{name}.webp', quality=q, method=6)

# tint multiplies linear albedo after desaturation; mean, when given, renormalises average linear luminance.
TILES = {
  'stone':   dict(src='rustic_stone_wall_02', size=2048, sat=.85, mean=.20, tint=(1.04, 1, .95), ao=.75, contrast=1.05),
  'dressed': dict(src='worn_rock_natural_01', size=2048, sat=.55, mean=.165, tint=(1.03, 1, .95), ao=.8, contrast=1.5),
  'brick':   dict(src='red_brick_03', size=1024, sat=.8, mean=.11, tint=(1.05, 1, .95), ao=.8, contrast=1.1),
  'plaster': dict(src='painted_plaster_wall', size=1024, sat=.6, mean=.24, tint=(1.22, .98, .72), ao=.6, contrast=1.5),
  'oak':     dict(src='oak_veneer_01', size=2048, sat=.82, mean=.19, tint=(1.04, .99, .88), ao=.8, contrast=1.35),
  'beam':    dict(src='rough_wood', size=1024, sat=.9, mean=.15, tint=(1.28, 1.0, .72), ao=.9, contrast=1.15),
  'paint':   dict(src='oak_veneer_05', size=512, sat=0, mean=.8, tint=(1, 1, 1), ao=.5, contrast=.25, qa=70),
  'velvet':  dict(src='velour_velvet', size=512, sat=0, mean=.8, tint=(1, 1, 1), ao=.8, contrast=1.6),
  'bark':    dict(src='bark_brown_02', size=1024, sat=.35, mean=.10, tint=(1.15, 1, .85), ao=.9, contrast=1.1),
  'wool':    dict(src='knitted_fleece', size=512, sat=0, mean=.8, tint=(1, 1, 1), ao=.9, contrast=1.0),
}
# Poly Haven props: material name -> look tweaks.
PROPS = {
  'Armchair_01': dict(m='ArmChair_01', size=1024),
  'brass_candleholders_01': dict(m='brass_candleholders', size=512),
  'brass_candleholders_02': dict(m='brass_candleholders', size=512),
  'brass_candleholders_candles': dict(m='brass_candleholders', size=256),
  'mantel_clock_01': dict(m='mantel_clock_01', size=1024),
  'vintage_oil_lamp': dict(m='vintage_oil_lamp', size=1024),
  'wicker_basket_01': dict(m='wicker_basket_01', size=1024),
  'tea_set_01': dict(m='tea_set_01', size=1024),
  'round_wooden_table_01': dict(m='round_wooden_table_01', size=1024, sat=.72, mean=.075, contrast=1.1),
  'side_table_tall_01': dict(m='side_table_tall_01', size=512),
  'fancy_picture_frame_02': dict(m='fancy_picture_frame_02', size=1024, metal=.72, mean=.36, tint=(1.0, .82, .36), sat=.6),
  'fancy_picture_frame_01': dict(m='fancy_picture_frame_01', size=512),
  'fancy_picture_frame_01_canvas': dict(m='fancy_picture_frame_01', size=1024),
  'fancy_picture_frame_02_canvas': dict(m='fancy_picture_frame_02', size=512),
  'book_encyclopedia_set_01_cover': dict(m='book_encyclopedia_set_01', size=1024),
  'book_encyclopedia_set_01_paper': dict(m='book_encyclopedia_set_01', size=256),
  'brass_vase_03': dict(m='brass_vase_03', size=512),
  'antique_ceramic_vase_01': dict(m='antique_ceramic_vase_01', size=1024),
  'potted_plant_02_pot': dict(m='potted_plant_02', size=512),
  'potted_plant_02_leaves': dict(m='potted_plant_02', size=1024),
}

def grade(a, sat=1, mean=None, tint=(1, 1, 1), contrast=1, **_):
    l = s2l(a); w = np.array([.2126, .7152, .0722], np.float32)
    lum = (l @ w)[..., None]; l = lum + (l - lum) * sat
    m = max(float((l @ w).mean()), 1e-4)
    l = m * np.power(np.maximum(l, 1e-5) / m, contrast) * np.array(tint, np.float32)
    if mean: l *= mean / max(float((l @ w).mean()), 1e-4)
    return l

def nr(n, r):
    v = n * 2 - 1; v /= np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-4)
    return np.stack([v[..., 0] * .5 + .5, v[..., 1] * .5 + .5, r], -1)

def tile(name):
    c = TILES[name]; d = f"{SRC}/{c['src']}"; s = c['size']
    f = lambda m: glob.glob(f'{d}/{m}.*')[0]
    a, n, arm = load(f('Diffuse'), s), load(f('nor_gl'), s), load(f('arm'), s)
    l = grade(a, **c) * (1 - c['ao'] + c['ao'] * arm[..., :1])
    save(name + '_a', l2s(l), c.get('qa', 80)); save(name + '_n', nr(n, arm[..., 1]), 84)

def prop(name):
    c = PROPS[name]; d = f"{SRC}/{c['m']}"; s = c['size']; g = json.load(open(f"{d}/{c['m']}.gltf"))
    m = next(x for x in g['materials'] if x['name'] == name)
    img = lambda t: f"{d}/{g['images'][g['textures'][t['index']]['source']]['uri']}"
    p = m['pbrMetallicRoughness']
    a = load(img(p['baseColorTexture']), s, 'RGBA')
    mr = load(img(p['metallicRoughnessTexture']), s) if 'metallicRoughnessTexture' in p else None
    n = load(img(m['normalTexture']), s)
    ao = mr[..., :1] if mr is not None and 'occlusionTexture' in m else 1
    l = grade(a[..., :3], **c) * (.3 + .7 * ao)
    rgb = l2s(l)
    if a[..., 3].min() < .5: rgb = np.concatenate([rgb, a[..., 3:]], -1)
    save(name + '_a', rgb, 80)
    save(name + '_n', nr(n, mr[..., 1] if mr is not None else np.full(n.shape[:2], p.get('roughnessFactor', .6))), 84)
    metal = mr[..., 2] if mr is not None else np.zeros(1)
    if p.get('metallicFactor', 1) == 0: metal = metal * 0
    if 'metal' in c: metal = np.full(1, c['metal'])
    lo, hi, mean = np.percentile(metal, 2), np.percentile(metal, 98), float(metal.mean())
    info = dict(metal=round(mean, 3), alpha=bool(a[..., 3].min() < .5))
    if hi - lo > .3:
        info['metalTex'] = True
        Image.fromarray((np.clip(metal, 0, 1) * 255).astype(np.uint8)).resize((512, 512)).save(f'{OUT}/{name}_m.webp', quality=80, method=6)
    return info

def rug():
    """Heriz-like medallion rug, drawn on one quadrant and mirrored; hand-knotted look from quantising to knots."""
    W, HH = 1024, 720; ss = 2; w, h = W // 2 * ss, HH // 2 * ss
    ox, nv, cr, gd, tl, rs = (94, 20, 18), (24, 30, 48), (206, 182, 140), (160, 108, 48), (62, 82, 80), (150, 62, 40)
    im = Image.new('RGB', (w, h), ox); d = ImageDraw.Draw(im)
    def poly(cx, cy, pts, sc, c, rot=0):
        a = np.radians(rot); R = np.array([[np.cos(a), -np.sin(a)], [np.sin(a), np.cos(a)]])
        d.polygon([tuple(R @ np.array(p) * sc + (cx, cy)) for p in pts], fill=c)
    dia = [(0, -1), (.62, 0), (0, 1), (-.62, 0)]
    star = [(np.cos(t) * r, np.sin(t) * r) for k in range(16) for t, r in [(k * np.pi / 8, 1 if k % 2 == 0 else .55)]]
    leaf = [(0, -1), (.3, -.45), (.75, -.5), (.45, 0), (.8, .5), (.25, .45), (0, 1), (-.25, .45), (-.8, .5), (-.45, 0), (-.75, -.5), (-.3, -.45)]
    def flower(cx, cy, s, c1, c2, c3): poly(cx, cy, star, s, c1); poly(cx, cy, star, s * .68, c2, 22.5); poly(cx, cy, star, s * .34, c3)
    # quadrant: rug centre at (w,h), outer corner at (0,0)
    b = int(h * .36)
    rng = np.random.default_rng(4)
    for i in range(9):
        for j in range(6):
            x, y = b + 30 + i * 92 + (j % 2) * 46, b + 34 + j * 76
            if x > w + 20 or y > h + 20: continue
            c = [gd, tl, cr, rs][rng.integers(4)]
            poly(x, y, leaf, 26, nv, 45 if (i + j) % 2 else -45); poly(x, y, leaf, 19, c, 45 if (i + j) % 2 else -45); poly(x, y, dia, 7, ox)
    # stepped medallion
    for r, c in [(1.0, cr), (.955, nv), (.80, rs), (.76, gd), (.735, nv), (.56, cr), (.53, ox), (.34, gd), (.315, nv), (.16, cr)]:
        A, B = w * .60 * r, h * .66 * r; pts = []
        n = 7
        for k in range(n):
            t0, t1 = k / n, (k + 1) / n
            pts += [(w - A * (1 - t0) , h - B * t0 * 1.0), (w - A * (1 - t0), h - B * t1)]
        d.polygon([(w, h), (w - A, h)] + pts + [(w, h - B)], fill=c)
    for t in np.linspace(.12, .9, 6): flower(w - w * .52 * (1 - t), h - h * .57 * t, 24, cr, rs, nv)
    for t in np.linspace(.0, 1, 5): flower(w - w * .27 * (1 - t), h - h * .29 * t, 19, gd, cr, ox)
    # corner spandrel
    for r, c in [(1, cr), (.95, tl), (.74, gd), (.70, nv)]:
        A, B, pts = w * .34 * r, h * .40 * r, []
        for k in range(5): pts += [(b + A * (1 - k / 5), b + B * k / 5), (b + A * (1 - k / 5), b + B * (k + 1) / 5)]
        d.polygon([(b, b), (b + A, b)] + pts + [(b, b + B)], fill=c)
    flower(b + w * .07, b + h * .09, 30, cr, rs, gd)
    # borders
    def band(o, t, c):
        d.rectangle([o, o, w, o + t], fill=c); d.rectangle([o, o, o + t, h], fill=c)
    band(0, b, nv); band(0, 14, ox); band(14, 5, cr)
    g1, g2 = int(b * .24), int(b * .78)
    band(19, g1 - 19, gd); band(g1, 5, nv); band(g1 + 5, 4, cr); band(g2, 5, cr); band(g2 + 5, b - g2 - 12, rs); band(b - 8, 8, cr)
    def along(o, step, fn):
        for x in np.arange(o, w + step, step): fn(x, o, 0)
        for y in np.arange(o + step, h + step, step): fn(o, y, 90)
    m1 = (19 + g1) / 2; along(m1, 27, lambda x, y, r: (poly(x, y, dia, 11, ox, r), poly(x, y, dia, 5, cr, r)))
    m2 = (g1 + 9 + g2) / 2; R = (g2 - g1) * .40; st = R * 2.35; k = [0]
    def main(x, y, r):
        k[0] += 1
        if k[0] % 2: flower(x, y, R, rs, cr, nv)
        else: poly(x, y, leaf, R * 1.0, cr, r); poly(x, y, leaf, R * .8, tl, r); poly(x, y, dia, R * .3, gd, r)
        for s in (-1, 1): poly(x + (st / 2 if r == 0 else s * R * .55), y + (s * R * .55 if r == 0 else st / 2), dia, R * .26, gd, 45)
    along(m2, st, main)
    m3 = (g2 + 5 + b - 8) / 2; along(m3, 22, lambda x, y, r: poly(x, y, dia, 7, cr, r))
    q = im.resize((W // 2, HH // 2), Image.BOX)
    full = Image.new('RGB', (W, HH)); fx, fy = Image.FLIP_LEFT_RIGHT, Image.FLIP_TOP_BOTTOM
    full.paste(q, (0, 0)); full.paste(q.transpose(fx), (W // 2, 0)); full.paste(q.transpose(fy), (0, HH // 2)); full.paste(q.transpose(fx).transpose(fy), (W // 2, HH // 2))
    a = np.asarray(full, np.float32) / 255
    r = np.random.default_rng(1)
    abrash = np.repeat(np.convolve(r.normal(size=HH + 60), np.ones(24) / 24, 'same')[30:30 + HH, None, None], W, 1)  # dye-lot bands
    knot = r.normal(size=(HH, W, 1))
    wear = gaussian_filter(r.normal(size=(HH, W)), 40)[..., None]; wear /= wear.std()
    l = s2l(a) * (1 + abrash * .55 + knot * .13 + wear * .07)
    g = (l @ np.array([.3, .6, .1]))[..., None]; l = g + (l - g) * .92
    save('rug_a', l2s(l * .92), 82)
    d2 = f'{SRC}/dirty_carpet'; save('rug_n', nr(load(glob.glob(d2 + '/nor_gl.*')[0], 512), .75 + .25 * load(glob.glob(d2 + '/arm.*')[0], 512)[..., 1]), 80)

if __name__ == '__main__':
    only = sys.argv[1:]
    ip = f'{H}/.cache/room/props.json'; info = json.load(open(ip)) if os.path.exists(ip) else {}
    for k in TILES:
        if not only or k in only: tile(k)
    for k in PROPS:
        if not only or k in only: info[k] = prop(k)
    if not only or 'rug' in only: rug()
    json.dump(info, open(ip, 'w'), indent=1); print(info)
