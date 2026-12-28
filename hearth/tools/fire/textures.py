"""Packs the CC0 bark/wood scans and generates the tileable charcoal maps.
usage: python -I textures.py <dir with Poly Haven 1k pngs> <out dir>"""
import sys, numpy as np
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
N = 1024
rng = np.random.default_rng(7)

def load(n, size, mode='RGB'):
    im = Image.open(f'{src}/{n}')
    if im.mode.startswith('I'):
        a = np.asarray(im, np.float32); a = (a - a.min()) / (a.max() - a.min()) * 255
        im = Image.fromarray(a.astype(np.uint8))
    return np.asarray(im.convert(mode).resize((size, size), Image.LANCZOS), np.float32) / 255

def save(a, n, q, size=None):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))
    if size: im = im.resize((size, size), Image.LANCZOS)
    im.save(f'{out}/{n}', quality=q, method=6)

for name, short, size in (('bark_willow', 'bark', 1024), ('rough_wood', 'wood', 1024)):
    d = load(f'{name}_diff_1k.png', size); ao = load(f'{name}_ao_1k.png', size, 'L')[..., None]
    save(d * (.35 + .65 * ao), f'{short}_d.webp', 72)
    n = load(f'{name}_nor_gl_1k.png', size); h = load(f'{name}_disp_1k.png', size, 'L')
    save(np.dstack([n[..., 0], n[..., 1], h]), f'{short}_n.webp', 74, 768)

def fbm(freqs, amps, sy=1.0):
    """Tileable noise by shaping white noise in frequency space."""
    k = np.fft.fftfreq(N) * N; KX, KY = np.meshgrid(k, k); r = np.sqrt(KX**2 + (KY * sy)**2)
    acc = np.zeros((N, N))
    for f, a in zip(freqs, amps):
        w = np.fft.fft2(rng.standard_normal((N, N))) * np.exp(-((r - f) / (f * .45))**2)
        x = np.fft.ifft2(w).real; acc += a * x / x.std()
    return acc

def voronoi(nx, ny, jit, warp):
    """F2-F1 edge distance of a jittered brick lattice (charcoal checks into blocks across the grain)."""
    gy, gx = np.mgrid[0:N, 0:N] / N
    gx = (gx + warp[0]) % 1; gy = (gy + warp[1]) % 1
    px = rng.uniform(-jit, jit, (ny, nx)); py = rng.uniform(-jit, jit, (ny, nx)); ids = rng.uniform(0, 1, (ny, nx))
    X, Y = gx * nx, gy * ny; cy = np.floor(Y).astype(int)
    f1 = np.full((N, N), 9.); f2 = f1.copy(); idm = np.zeros((N, N))
    for dy in (-2, -1, 0, 1, 2):
        jy = cy + dy; off = (jy % 2) * .5
        cx = np.floor(X - off).astype(int)
        for dx in (-2, -1, 0, 1, 2):
            jx = cx + dx; a, b = jy % ny, jx % nx
            ex = X - (jx + .5 + off + px[a, b]); ey = Y - (jy + .5 + py[a, b])
            d = np.maximum(np.abs(ex), np.abs(ey)) * .55 + np.hypot(ex, ey) * .45
            m = d < f1
            f2 = np.where(m, f1, np.minimum(f2, d)); idm = np.where(m, ids[a, b], idm); f1 = np.where(m, d, f1)
    return f2 - f1, idm

w = [fbm([3, 7, 18, 40], [1, .7, .4, .2]) * .010 for _ in range(2)]
e1, id1 = voronoi(12, 18, .26, w)
w2 = [fbm([8, 20, 50], [1, .6, .3]) * .006 for _ in range(2)]
e2, id2 = voronoi(34, 46, .3, w2)
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
rough = fbm([60, 130, 250], [1, .8, .6]); grain = fbm([40, 90], [1, .7], .12); low = fbm([4, 9, 20], [1, .8, .5])
width = .20 + .10 * np.clip(low, -1.5, 1.5) / 1.5
c1 = sm(0, 1, e1 / np.maximum(width, .05)); c2 = sm(0, .16, e2)
crack = np.minimum(c1, .45 + .55 * c2)
height = .75 * c1 + .22 * c2 + .05 * id1 + .035 * rough + .04 * grain + .03 * low
gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)); gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0))
s = 5.0; nx, ny = -gx * s, gy * s; l = np.sqrt(nx**2 + ny**2 + 1)
hh = (height - height.min()) / (height.max() - height.min())
save(np.dstack([nx / l * .5 + .5, ny / l * .5 + .5, hh]), 'char_n.webp', 74, 768)
flake = sm(-.2, 1.6, low + .55 * rough * .6 + .3 * grain)
save(np.dstack([crack, id1 * .7 + id2 * .3, flake]), 'char_m.webp', 74, 768)
