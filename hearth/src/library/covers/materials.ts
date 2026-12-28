import { Press, rng, type C2 } from './press';

/** Covers are drawn in the same 660 \u00d7 1000 units as the pages. */
export const COVER_W = 660, COVER_H = 1000;

export function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

export const rgb = (hex: string): [number, number, number] => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };

/** Smooth value noise, tileable over `n` cells. */
function field(r: () => number, nx: number, ny: number) {
  const g = Float32Array.from({ length: (nx + 1) * (ny + 1) }, () => r() * 2 - 1);
  return (u: number, v: number) => {
    const x = u * nx, y = v * ny, i = Math.min(nx - 1, x | 0), j = Math.min(ny - 1, y | 0);
    let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
    const k = j * (nx + 1) + i;
    return (g[k] * (1 - a) + g[k + 1] * a) * (1 - b) + (g[k + nx + 1] * (1 - a) + g[k + nx + 2] * a) * b;
  };
}

/** Book cloth: plain weave with slubby threads and a little age. Kept low-contrast; the 3D material adds its own relief. */
export function cloth(c: C2, w: number, h: number, hex: string, seed: number) {
  const [R, G, B] = rgb(hex), r = rng(seed);
  const s = h / COVER_H, pitch = Math.max(2, 2.3 * s);
  const cols = Math.ceil(w / pitch) + 2, rows = Math.ceil(h / pitch) + 2;
  const warp = Float32Array.from({ length: cols }, () => (r() + r() - 1) * 0.05), weft = Float32Array.from({ length: rows }, () => (r() + r() - 1) * 0.055);
  const mottle = field(r, 9, 13), slub = field(r, 120, 34), slub2 = field(r, 30, 160);
  const img = c.createImageData(w, h), d = img.data;
  for (let y = 0, o = 0; y < h; y++) {
    const fy = y / pitch, j = fy | 0, ty = fy - j, v = y / h;
    for (let x = 0; x < w; x++, o += 4) {
      const fx = x / pitch, i = fx | 0, tx = fx - i, u = x / w;
      const over = (i + j) & 1;
      const t = over ? tx : ty;
      let k = (over ? warp[i] + slub2(u, v) * 0.018 : weft[j] + slub(u, v) * 0.018) + (0.25 - (t - 0.5) * (t - 0.5)) * 0.34 - 0.05;
      k += mottle(u, v) * 0.022 + (r() - 0.5) * 0.05;
      const m = 1 + k;
      d[o] = R * m + k * 9; d[o + 1] = G * m + k * 8; d[o + 2] = B * m + k * 7; d[o + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);
}

export type InkSpec = { foil: 'gold' | 'silver' | 'copper' } | { color: string };

const FOILS = {
  gold: ['#b98a3e', '#e0bb6b', '#f4dda0', '#d4a855', '#b88839', '#e6c478', '#c99a4a'],
  silver: ['#9d9a96', '#cfcac2', '#ece6da', '#bdb8b0', '#a29e99', '#d9d3c8', '#b3aea7'],
  copper: ['#9c5a38', '#cf8a5e', '#efb88e', '#c07a4e', '#9f5c39', '#d9966a', '#b06d45'],
};

let speckle: HTMLCanvasElement | null = null;
/** Tile of light and dark flecks: leaf lies a little unevenly on the weave. */
function flecks(): HTMLCanvasElement {
  if (speckle) return speckle;
  speckle = canvas(256, 256);
  const c = speckle.getContext('2d')!, img = c.createImageData(256, 256), r = rng(77), d = img.data;
  const soft = field(r, 60, 60);
  for (let i = 0; i < 65536; i++) {
    const v = (r() - 0.5) * 0.9 + soft((i % 256) / 256, (i >> 8) / 256) * 0.35, up = v > 0;
    d[i * 4] = up ? 255 : 66; d[i * 4 + 1] = up ? 244 : 36; d[i * 4 + 2] = up ? 208 : 8; d[i * 4 + 3] = Math.min(60, Math.abs(v) * 62);
  }
  c.putImageData(img, 0, 0);
  return speckle;
}

function inkFill(c: C2, w: number, h: number, spec: InkSpec) {
  if ('color' in spec) { c.fillStyle = spec.color; c.fillRect(0, 0, w, h); return; }
  const g = c.createLinearGradient(0, 0, w * 1.05, h * 0.82), st = FOILS[spec.foil];
  st.forEach((x, i) => g.addColorStop(i / (st.length - 1), x));
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.fillStyle = c.createPattern(flecks(), 'repeat')!; c.fillRect(0, 0, w, h);
}

export interface CoverArt {
  cloth: string;
  inks: Record<string, InkSpec>;
  draw(p: Press, seed: number): void;
}

/** Stamps the artwork into the cloth and returns the finished board. */
export function bind(art: CoverArt, height: number, seed = 1): HTMLCanvasElement {
  const h = Math.round(height), w = Math.round((height * COVER_W) / COVER_H), s = h / COVER_H;
  const board = canvas(w, h), c = board.getContext('2d')!;
  cloth(c, w, h, art.cloth, seed);
  const layers = new Map<string, CanvasRenderingContext2D>();
  for (const k of Object.keys(art.inks)) { const l = canvas(w, h).getContext('2d')!; l.scale(s, s); (l as any).textRendering = 'geometricPrecision'; layers.set(k, l); }
  art.draw(new Press(layers, {}, false), seed);

  const tint = canvas(w, h), t = tint.getContext('2d')!;
  const silhouette = (src: HTMLCanvasElement, color: string) => {
    t.globalCompositeOperation = 'copy'; t.drawImage(src, 0, 0);
    t.globalCompositeOperation = 'source-in'; t.fillStyle = color; t.fillRect(0, 0, w, h);
    return tint;
  };
  const e = Math.max(0.6, 0.95 * s);
  for (const [k, l] of layers) {
    // Blind impression: the die pushes the cloth in, so the near edge is shaded and the far one catches light.
    c.globalAlpha = 0.5; c.drawImage(silhouette(l.canvas, '#000'), -e, -e);
    c.globalAlpha = 0.16; c.drawImage(silhouette(l.canvas, '#fff'), e, e);
    c.globalAlpha = 1;
    l.setTransform(1, 0, 0, 1, 0, 0);
    l.globalCompositeOperation = 'source-in';
    const f = tint.getContext('2d')!;
    f.globalCompositeOperation = 'source-over'; inkFill(f, w, h, art.inks[k]);
    l.drawImage(tint, 0, 0);
    // Pigment soaks into the weave; foil bridges it.
    c.globalAlpha = 'color' in art.inks[k] ? 0.93 : 0.985;
    c.drawImage(l.canvas, 0, 0);
    c.globalAlpha = 1;
  }
  return board;
}
