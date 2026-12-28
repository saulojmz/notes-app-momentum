"""Denoises, dilates, mixes light groups and encodes them: v = log2(K*x + 1) / log2(K*M + 1), 8-bit lossless WebP.
Usage: lightmaps.py [--raw]"""
import sys, os, ctypes, json
import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter
H = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..')); B = f'{H}/.cache/room/bake'; OUT = f'{H}/public/assets/room'
K, M = 300., 12.
# art-directed mix, kept out of the bake so exposure balance can change without re-rendering
FIRE_GAIN, FIRE_SAT, FIRE_KNEE = 48.0, .88, 3.0
SHIP = dict(A=2048, B=1536)
MIX = dict(practical=1.0, fill=.62, moon=2.2)
SAT = dict(practical=.80, fill=.88, moon=1.0)   # eyes adapt: pure 1900 K light turns the green joinery brown
FILL_TO_FIRE = np.array([.62, .50, .42])   # part of the room fill breathes with the fire

def oidn():
    d = os.environ.get('OIDN_LIB'); L = ctypes.CDLL(d); P = ctypes.c_void_p
    L.oidnNewDevice.restype = P; L.oidnNewDevice.argtypes = [ctypes.c_int]; L.oidnCommitDevice.argtypes = [P]; L.oidnNewFilter.restype = P; L.oidnNewFilter.argtypes = [P, ctypes.c_char_p]
    L.oidnSetSharedFilterImage.argtypes = [P, ctypes.c_char_p, P, ctypes.c_int] + [ctypes.c_size_t] * 5; L.oidnCommitFilter.argtypes = [P]; L.oidnExecuteFilter.argtypes = [P]; L.oidnGetDeviceError.argtypes = [P, ctypes.POINTER(ctypes.c_char_p)]; L.oidnGetDeviceError.restype = ctypes.c_int
    dev = L.oidnNewDevice(1); L.oidnCommitDevice(dev)
    def run(img):
        img = np.ascontiguousarray(img, np.float32); out = np.zeros_like(img); h, w = img.shape[:2]; f = L.oidnNewFilter(dev, b'RTLightmap')
        for n, a in ((b'color', img), (b'output', out)): L.oidnSetSharedFilterImage(f, n, a.ctypes.data, 3, w, h, 0, 0, 0)
        L.oidnCommitFilter(f); L.oidnExecuteFilter(f); e = ctypes.c_char_p()
        if L.oidnGetDeviceError(dev, ctypes.byref(e)): raise RuntimeError(e.value)
        return out
    return run

def fill(img, ok):
    i = distance_transform_edt(~ok, return_distances=False, return_indices=True); return img[i[0], i[1]]
def clean(p, dn):
    ok = p[..., 3] > .5; img = fill(p[..., :3], ok)
    # knock out isolated fireflies before denoising
    lum = img.mean(-1); from scipy.ndimage import median_filter
    med = median_filter(lum, 5); hot = lum > med * 4 + .02; img = np.where(hot[..., None], img * (med / np.maximum(lum, 1e-6))[..., None], img)
    return fill(dn(img) if dn else img, ok)
def encode(x, name, size=None):
    """Lossless: lossy WebP halves chroma resolution, which shows as red/green blotches once log-decoded in the darks."""
    v = np.log2(K * np.clip(x, 0, M) + 1) / np.log2(K * M + 1) * 255
    if size and size != v.shape[0]: v = np.stack([np.asarray(Image.fromarray(v[..., c].astype(np.float32)).resize((size, size), Image.BOX)) for c in range(3)], -1)
    g = v[..., 1]; r, b = (gaussian_filter(v[..., c] - g, .8) for c in (0, 2)); g = np.round(g); v = np.stack([g + np.round(r), g, g + np.round(b)], -1)
    p = f'{OUT}/{name}.webp'; Image.fromarray(np.clip(v, 0, 255).astype(np.uint8)).save(p, lossless=True, quality=80, method=6); print(name, v.shape, 'p50/p99/max', np.percentile(x, 50).round(4), np.percentile(x, 99).round(3), x.max().round(2), os.path.getsize(p) // 1024, 'KB')

if __name__ == '__main__':
    import shutil; g_ = f'{H}/.cache/room/stage/room.glb'
    if os.path.exists(g_): shutil.copy(g_, f'{OUT}/room.glb')
    dn = None if '--raw' in sys.argv else oidn(); w = np.array([.2126, .7152, .0722])
    for i, at in enumerate('AB'):
        c = {}
        for g in ('fire', *MIX):
            src = f'{B}/{g}_{at}.npy'; dst = f'{B}/{g}_{at}.dn.npy'
            if '--raw' in sys.argv or not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src): np.save(dst, np.maximum(clean(np.load(src), dn), 0).astype(np.float32))
            c[g] = np.load(dst); q = (c[g] @ w)[..., None]; c[g] = (q + (c[g] - q) * SAT.get(g, 1)).astype(np.float32)
        l = (c['fire'] @ w)[..., None]; f = (l + (c['fire'] - l) * FIRE_SAT) * FIRE_GAIN
        f = f / (1 + (f @ w)[..., None] / FIRE_KNEE)  # film-like shoulder inside the firebox, untouched in the room
        f += c['fill'] * FILL_TO_FIRE
        encode(f, f'lm_{at}_fire', min(SHIP[at], f.shape[0])); encode(sum(c[g] * m for g, m in MIX.items()), f'lm_{at}_amb', min(SHIP[at], f.shape[0]))
