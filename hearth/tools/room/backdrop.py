"""Snowy night outside the window: a rectilinear crop of a CC0 Poly Haven panorama, graded day-for-night."""
import os
import numpy as np
from PIL import Image
from scipy.ndimage import map_coordinates, gaussian_filter
Image.MAX_IMAGE_PIXELS = None
H = os.path.abspath(os.path.join(os.path.dirname(__file__), '../..'))
W, Hh = 1024, 640; YAW, FOV, HORIZON = 335 / 1600, np.radians(64), .60
p = np.asarray(Image.open(f'{H}/.cache/room/src/hdri/snowy_forest_path_01.jpg').resize((4096, 2048), Image.LANCZOS), np.float32) / 255; ph, pw = p.shape[:2]
f = W / 2 / np.tan(FOV / 2); X, Y = np.meshgrid(np.arange(W) - W / 2, np.arange(Hh) - HORIZON * Hh)
u = ((np.arctan2(X, f) / (2 * np.pi) + YAW) % 1) * pw; v = (.5 + np.arctan2(Y, np.hypot(X, f)) / np.pi) * ph
a = np.stack([map_coordinates(p[..., c], [v, u], order=1, mode='wrap') for c in range(3)], -1)
l = np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4); lum = l @ [.2126, .7152, .0722]
sky = gaussian_filter(np.clip((l[..., 2] - l[..., 0] * 1.05) * 3.2, 0, 1) * np.clip((HORIZON * Hh - np.arange(Hh))[:, None] / 60, 0, 1), 1.0)
n = np.clip(lum, 0, 1) ** 1.35 * (1 - .62 * sky)      # crush the daylight sky, keep snow as the brightest thing
yy = np.linspace(0, 1, Hh)[:, None]; n = n * (.55 + .6 * np.clip(yy / .62, 0, 1))
img = n[..., None] * np.array([.17, .30, .60]) * 1.0 + np.array([.0022, .0045, .011])
mist = np.exp(-((yy - HORIZON + .03) / .07) ** 2) * .10; img = img * (1 - mist[..., None]) + np.array([.030, .058, .125]) * mist[..., None]
img = gaussian_filter(img, (1.1, 1.1, 0))
o = np.where(img <= .0031308, img * 12.92, 1.055 * np.clip(img, 0, 1) ** (1 / 2.4) - .055) * 255 + np.random.default_rng(0).uniform(-.5, .5, img.shape)
Image.fromarray(np.clip(o, 0, 255).astype(np.uint8)).save(f'{H}/public/assets/room/backdrop.webp', quality=88, method=6)
