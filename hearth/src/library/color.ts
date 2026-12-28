/** OKLCH helpers for choosing binding colours. */
export type Lch = [L: number, C: number, h: number];
export type Rgb = [number, number, number];

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const gam = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);

export function toLch(r: number, g: number, b: number): Lch {
  const R = lin(r), G = lin(g), B = lin(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const q = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return [L, Math.hypot(a, q), ((Math.atan2(q, a) * 180) / Math.PI + 360) % 360];
}

function fromLch([L, C, h]: Lch): Rgb {
  const a = C * Math.cos((h * Math.PI) / 180), b = C * Math.sin((h * Math.PI) / 180);
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

/** In-gamut hex: chroma is reduced, never clipped per channel, so hues stay clean. */
export function hex(c: Lch): string {
  let [L, C, h] = c, v = fromLch([L, C, h]);
  while (C > 0 && v.some(x => x < -0.0005 || x > 1.0005)) v = fromLch([L, (C -= 0.004), h]);
  return '#' + v.map(x => Math.round(Math.min(255, Math.max(0, gam(Math.max(0, x))))).toString(16).padStart(2, '0')).join('');
}

const lum = (h: string) => { const n = parseInt(h.slice(1), 16); return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255); };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** Lettering for a given cloth: gilt first, then cream, then near-black. */
export function inkFor(accent: string): string {
  for (const c of ['#dcb972', '#f1e4c6']) if (contrast(c, accent) >= 4.6) return c;
  return contrast('#24170f', accent) >= contrast('#fbf3df', accent) ? '#24170f' : '#fbf3df';
}

/** Cloths for covers that offer no colour of their own. */
export const CLOTHS = ['#5a1a22', '#1d3a48', '#23432f', '#3a2440', '#4a2c1a', '#1f2a4a', '#6b3420', '#2b3b3a', '#54203a', '#394021'];

export interface Pixels { data: Uint8ClampedArray; width: number; height: number; }

/** Binding colour from a cover image: the hue that carries the most chromatic weight, taken down to a dyed-cloth depth. */
export function accentFrom(px: Pixels, seed: number): string {
  const bins = Array.from({ length: 36 }, () => ({ w: 0, x: 0, y: 0, c: 0, l: 0 }));
  let total = 0, chroma = 0, dark = 0;
  for (let i = 0; i < px.data.length; i += 4) {
    const [L, C, h] = toLch(px.data[i], px.data[i + 1], px.data[i + 2]);
    total++;
    if (L < 0.3) dark++;
    if (C < 0.028 || L < 0.12 || L > 0.96) continue;
    // Pale tints and near-blacks say little about the book; saturated mid-tones say most.
    const w = C * (0.35 + Math.min(1, C / 0.14)) * (1 - Math.abs(L - 0.52) * 1.1);
    if (w <= 0) continue;
    chroma += w;
    const b = bins[Math.floor(h / 10) % 36], a = (h * Math.PI) / 180;
    b.w += w; b.x += Math.cos(a) * w; b.y += Math.sin(a) * w; b.c += C * w; b.l += L * w;
  }
  if (chroma / total < 0.0022) {
    // Black-and-white cover: soot if it is mostly dark, otherwise one of the house cloths.
    return dark / total > 0.55 ? hex([0.27, 0.018, 60]) : CLOTHS[seed % CLOTHS.length];
  }
  let best = 0, score = -1;
  for (let i = 0; i < 36; i++) { const s = bins[(i + 35) % 36].w * 0.6 + bins[i].w + bins[(i + 1) % 36].w * 0.6; if (s > score) { score = s; best = i; } }
  let x = 0, y = 0, c = 0, l = 0, w = 0;
  for (const i of [(best + 35) % 36, best, (best + 1) % 36]) { const b = bins[i]; x += b.x; y += b.y; c += b.c; l += b.l; w += b.w; }
  let h = ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
  let C = c / w, L = l / w;
  C = Math.min(0.125, Math.max(0.06, C * 0.92));
  if (h > 68 && h < 112) {
    // Yellows turn to mud when darkened: keep them as ochre cloth, or lean browner when the source is dull.
    if (C > 0.085 && L > 0.6) { L = 0.66; C = Math.max(0.105, C); h = Math.min(h, 84); } else { L = 0.36; h = 58; C = 0.07; }
  } else if (h >= 112 && h < 135) { L = 0.36; C = Math.min(C, 0.075); }      // olive
  else if (h > 30 && h <= 68) { L = Math.min(0.42, Math.max(0.33, L * 0.8)); C = Math.max(C, 0.08); } // rust, tan
  else L = Math.min(0.39, Math.max(0.29, L * 0.72));
  return hex([L, C, h]);
}
