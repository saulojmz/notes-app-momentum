/**
 * Binding design for a hardback: which cloth/leather, lettering, bands, labels and ornaments a book gets, and the
 * canvas typesetting of its spine. Self-contained and free of scene state so shelf and reader draw the same book.
 *
 * A spine is drawn once as a mask: R = foil/ink coverage, G = label coverage, B = relief (128 = flat).
 * The shelf keeps masks in an atlas and colours them in its shader; `makeSpineTexture` resolves one mask into
 * ordinary PBR maps for a MeshStandardMaterial.
 */
import * as THREE from 'three';
import type { BookDims, BookRecord } from '../core/contracts';
import { loadBytes } from '../core/assets';

export type SpineBook = Pick<BookRecord, 'id' | 'title' | 'author' | 'accent' | 'ink'>;
export type SpineDesign = 'bands' | 'rules' | 'label' | 'modern' | 'ornament' | 'pattern' | 'deco' | 'plain';
/** Index into the surface texture array (see surface.ts). */
export type SurfaceKind = 'cloth' | 'linen' | 'leather' | 'calf';

export interface BindingStyle {
  design: SpineDesign;
  surface: SurfaceKind;
  /** sRGB hex. */
  accent: string;
  ink: string;
  /** Lettering is metal foil rather than printed ink. */
  foil: boolean;
  label: string | null;
  labelInk: string;
  labelFoil: boolean;
  /** Headband thread colours. */
  band: [string, string];
  /** Tint of the page block edge. */
  pageEdge: string;
  seed: number;
}

const SERIF = '"Hearth Goudy","Goudy Old Style","Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif';
const SANS = '"Hearth Aileron","Avenir Next","Segoe UI","Helvetica Neue",Arial,sans-serif';

let fonts: Promise<void> | null = null;
/** Loads the two lettering faces. Resolves even when they are missing; system serifs take over. */
export function loadBindingFonts(): Promise<void> {
  fonts ??= Promise.all([
    ['Hearth Goudy', 'ui/goudy-bookletter-1911.woff2', '400'],
    ['Hearth Aileron', 'shelf/aileron-600.woff2', '600'],
  ].map(async ([family, path, weight]) => {
    try {
      const face = new FontFace(family, await loadBytes(path), { weight });
      document.fonts.add(await face.load());
    } catch (e) { console.warn('[shelf] lettering font unavailable', path, e); }
  })).then(() => undefined);
  return fonts;
}

export function hashId(id: string, salt = 0): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619) >>> 0;
  h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13;
  return h >>> 0;
}
export const hash01 = (id: string, salt = 0) => hashId(id, salt) / 4294967296;

const scratch = new THREE.Color();
function luminance(hex: string) { scratch.set(hex); return 0.2126 * scratch.r + 0.7152 * scratch.g + 0.0722 * scratch.b; }

const GILT = '#dcb667';

export function bindingStyle(b: SpineBook, dims: BookDims): BindingStyle {
  const r = (salt: number) => hash01(b.id, salt);
  const thick = dims.thickness;
  const pool: SpineDesign[] = ['rules', 'modern', 'ornament', 'label', 'deco', 'pattern'];
  if (thick > 0.03) pool.push('bands', 'bands');
  if (thick < 0.022) pool.splice(pool.indexOf('pattern'), 1, 'plain');
  const design = pool[Math.floor(r(1) * pool.length)];
  const leathery = design === 'bands' || (design === 'label' && r(2) < 0.6);
  const surface: SurfaceKind = leathery ? (r(3) < 0.55 ? 'leather' : 'calf') : r(3) < 0.5 ? 'cloth' : 'linen';
  const lum = luminance(b.accent);
  const foil = luminance(b.ink) > 0.22 && !(design === 'modern' && r(4) < 0.6);
  let label: string | null = null, labelInk = GILT, labelFoil = true;
  if (design === 'label' || (design === 'bands' && r(5) < 0.6)) {
    const dark = ['#2a0f0d', '#10201a', '#17171b', '#3a2210'];
    if (design === 'label' && lum < 0.12 && r(6) < 0.5) { label = '#e2d5b6'; labelInk = '#2b2019'; labelFoil = false; }
    else label = dark[Math.floor(r(7) * dark.length)];
  }
  const threads: [string, string][] = [['#7d2a22', '#e6dcc2'], ['#2f4a3c', '#e2cf9a'], ['#27374f', '#e6dcc2'], ['#b08a45', '#5a2a1c']];
  return {
    design, surface, accent: b.accent, ink: b.ink, foil, label, labelInk, labelFoil,
    band: threads[Math.floor(r(8) * threads.length)],
    pageEdge: ['#e7dcc2', '#ddcfae', '#ece4d0', '#d6c49c'][Math.floor(r(9) * 4)],
    seed: r(10),
  };
}

/* ---------- words ---------- */

/** "Title: a long subtitle (2nd ed.)" → "Title". */
export function shortTitle(title: string): string {
  let t = title.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
  const cut = t.search(/\s*(:|;|\s[–—-]\s|\(|\[)/);
  if (cut >= 3) t = t.slice(0, cut);
  return t.trim() || 'Untitled';
}

/** Surnames only, the way a spine sets them. */
export function spineAuthor(author: string): string {
  const a = author.replace(/\s+/g, ' ').trim();
  if (!a || /^(unknown|anonymous|n\/a|none|admin|user)$/i.test(a)) return '';
  const surname = (n: string) => {
    const w = n.trim().split(' ').filter((x) => !/^(jr|sr|phd|ph\.d|md|ii|iii|iv)\.?$/i.test(x));
    const last = w[w.length - 1] ?? '';
    const prev = w[w.length - 2] ?? '';
    return /^(de|van|von|der|le|la|du|di|da)$/i.test(prev) ? `${prev} ${last}` : last;
  };
  const inverted = /^([^,;&]+),\s*([^,;&]+)$/.exec(a);
  if (inverted && !inverted[1].trim().includes(' ')) return inverted[1].trim();
  const people = a.split(/\s*(?:,|;|&|\band\b)\s*/i).filter(Boolean);
  if (people.length > 2) return `${surname(people[0])} et al.`;
  return people.map(surname).join(' & ');
}

/* ---------- drawing ---------- */
type C2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const INK = 'rgb(255,0,0)', LABEL = 'rgb(0,255,0)', NO_INK = 'rgb(0,255,255)';

interface Face { font: string; weight: number; upper: boolean; track: number }
const FACE_CAPS: Face = { font: SERIF, weight: 400, upper: true, track: 0.09 };
const FACE_BOOK: Face = { font: SERIF, weight: 400, upper: false, track: 0.015 };
const FACE_SANS: Face = { font: SANS, weight: 600, upper: false, track: 0.0 };
const FACE_SANS_CAPS: Face = { font: SANS, weight: 600, upper: true, track: 0.1 };

function setFace(g: C2D, f: Face, px: number) {
  g.font = `${f.weight} ${px}px ${f.font}`;
  if ('letterSpacing' in g) (g as CanvasRenderingContext2D).letterSpacing = `${(f.track * px).toFixed(2)}px`;
}

function balance(words: string[], n: number): string[] {
  if (n <= 1 || words.length < 2) return [words.join(' ')];
  if (n === 2) {
    let best = 1, d = Infinity;
    for (let i = 1; i < words.length; i++) {
      const v = Math.max(words.slice(0, i).join(' ').length, words.slice(i).join(' ').length);
      if (v < d) { d = v; best = i; }
    }
    return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
  }
  const total = words.join(' ').length, out: string[] = [];
  let line = '';
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (line && next.length > total / n * 1.15 && out.length < n - 1) { out.push(line); line = w; } else line = next;
  }
  out.push(line);
  return out;
}

interface Fit { lines: string[]; px: number }
/** Picks the line count that gives the largest type inside len × depth. */
function fit(g: C2D, text: string, f: Face, len: number, depth: number, maxPx: number, maxLines: number, leading: number): Fit {
  const src = f.upper ? text.toLocaleUpperCase() : text;
  const words = src.split(' ');
  let best: Fit = { lines: [src], px: 0 };
  for (let n = 1; n <= Math.min(maxLines, words.length); n++) {
    const lines = balance(words, n);
    setFace(g, f, 100);
    const w = Math.max(...lines.map((l) => g.measureText(l).width));
    const px = Math.min(maxPx, (100 * len) / w, depth / (0.74 + (lines.length - 1) * leading));
    if (px > best.px * 1.1) best = { lines, px };
  }
  return best;
}

function ellipsize(g: C2D, s: string, f: Face, px: number, len: number) {
  setFace(g, f, px);
  if (g.measureText(s).width <= len) return s;
  let t = s;
  while (t.length > 3 && g.measureText(`${t}…`).width > len) t = t.slice(0, -1).trimEnd();
  return `${t}…`;
}

/** Lettering running down the spine, reading top to bottom. Returns the length used. */
function vertical(g: C2D, text: string, f: Face, cx: number, y: number, len: number, depth: number, maxPx: number, align: 'start' | 'center' | 'end', maxLines = 3): number {
  // Below about a fifth of the spine's width it stops reading as a title: set it tighter first, then shorten.
  const minPx = Math.min(depth * 0.3, maxPx * 0.34);
  let fitted = fit(g, text, f, len, depth, maxPx, maxLines, 1.02);
  if (fitted.px < minPx * 1.6 && f.upper) { f = { ...f, upper: false, track: 0.01 }; fitted = fit(g, text, f, len, depth, maxPx, maxLines, 1.0); }
  if (fitted.px < minPx) fitted = { lines: [ellipsize(g, fitted.lines.join(' '), f, minPx, len)], px: minPx };
  setFace(g, f, fitted.px);
  const used = Math.min(len, Math.max(...fitted.lines.map((l) => g.measureText(l).width)));
  g.save();
  g.translate(cx, align === 'start' ? y : align === 'end' ? y + len - used : y + (len - used) / 2);
  g.rotate(Math.PI / 2);
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  const cap = f.upper ? 0.68 : 0.6, lead = fitted.px * 1.02, n = fitted.lines.length;
  fitted.lines.forEach((l, i) => {
    const w = g.measureText(l).width;
    g.fillText(l, align === 'start' ? 0 : align === 'end' ? used - w : (used - w) / 2, (i - (n - 1) / 2) * lead + (cap * fitted.px) / 2);
  });
  g.restore();
  return used;
}

/** Lettering set across the spine, for thick books. False when it would be too small to read. */
function horizontal(g: C2D, text: string, f: Face, cx: number, y0: number, h: number, w: number, maxPx: number, minPx: number): boolean {
  const ft = fit(g, text, f, w, h, maxPx, 4, 1.12);
  if (ft.px < minPx) return false;
  setFace(g, f, ft.px);
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const lead = ft.px * 1.12, n = ft.lines.length, cy = y0 + h / 2;
  ft.lines.forEach((l, i) => g.fillText(l, cx + (f.track * ft.px) / 2, cy + (i - (n - 1) / 2) * lead + 0.34 * ft.px));
  return true;
}

const ORNAMENTS: ((g: C2D, r: number) => void)[] = [
  // four-petal rosette
  (g, r) => { for (let i = 0; i < 4; i++) { g.rotate(Math.PI / 2); petal(g, r, 0.36); } dot(g, 0, 0, r * 0.13); },
  // eight-point star
  (g, r) => { g.beginPath(); for (let i = 0; i < 16; i++) { const a = (i * Math.PI) / 8, q = i % 2 ? r * 0.34 : i % 4 ? r * 0.72 : r; g.lineTo(Math.sin(a) * q, -Math.cos(a) * q); } g.closePath(); g.fill(); },
  // sprig: stem and paired leaves
  (g, r) => {
    g.lineWidth = Math.max(1, r * 0.09); g.beginPath(); g.moveTo(0, r); g.quadraticCurveTo(r * 0.12, 0, 0, -r * 0.5); g.stroke();
    g.save(); g.translate(0, -r * 0.35); petal(g, r * 0.7, 0.42); g.restore();
    for (const s of [-1, 1]) for (const y of [0.1, 0.62]) { g.save(); g.translate(0, r * y); g.rotate(s * 1.0); petal(g, r * 0.72, 0.36); g.restore(); }
  },
  // flame
  (g, r) => {
    g.beginPath(); g.moveTo(0, -r); g.bezierCurveTo(r * 0.15, -r * 0.35, r * 0.75, -r * 0.05, r * 0.52, r * 0.55); g.bezierCurveTo(r * 0.38, r * 0.95, -r * 0.38, r * 0.95, -r * 0.52, r * 0.55);
    g.bezierCurveTo(-r * 0.68, r * 0.1, -r * 0.2, -r * 0.1, 0, -r); g.fill();
    g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = NO_INK; g.beginPath(); g.moveTo(r * 0.02, r * 0.02); g.quadraticCurveTo(r * 0.36, r * 0.42, 0, r * 0.68); g.quadraticCurveTo(-r * 0.34, r * 0.42, r * 0.02, r * 0.02); g.fill(); g.restore();
  },
  // lozenge
  (g, r) => { g.lineWidth = Math.max(1, r * 0.1); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.62, 0); g.lineTo(0, r); g.lineTo(-r * 0.62, 0); g.closePath(); g.stroke(); g.save(); g.scale(0.5, 0.5); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * 0.62, 0); g.lineTo(0, r); g.lineTo(-r * 0.62, 0); g.fill(); g.restore(); },
  // crescent and star
  (g, r) => { g.beginPath(); g.arc(0, 0, r * 0.9, 0.5, Math.PI * 2 - 0.5); g.arc(r * 0.36, 0, r * 0.68, Math.PI * 2 - 0.75, 0.75, true); g.fill(); dot(g, r * 0.4, 0, r * 0.16); },
];
function petal(g: C2D, r: number, w: number) { g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(r * w, -r * 0.3, r * w, -r * 0.7, 0, -r); g.bezierCurveTo(-r * w, -r * 0.7, -r * w, -r * 0.3, 0, 0); g.fill(); }
function dot(g: C2D, x: number, y: number, r: number) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); }
function ornament(g: C2D, i: number, x: number, y: number, r: number) { g.save(); g.translate(x, y); ORNAMENTS[i % ORNAMENTS.length](g, r); g.restore(); }

/** Draws one spine mask into the rectangle x,y,w,h of an opaque canvas (w spans the thickness, h the height). */
export function drawSpineMask(g: C2D, x: number, y: number, w: number, h: number, b: SpineBook, dims: BookDims): void {
  const st = bindingStyle(b, dims);
  const mm = h / (dims.height * 1000);
  const r = (salt: number) => hash01(b.id, salt);
  const title = shortTitle(b.title), author = spineAuthor(b.author);
  const cx = x + w / 2, px = (v: number) => v * mm;
  const orn = Math.floor(r(21) * ORNAMENTS.length);
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgb(0,0,128)'; g.fillRect(x, y, w, h);
  g.globalCompositeOperation = 'lighter';
  g.fillStyle = INK; g.strokeStyle = INK;

  const rule = (yy: number, t: number) => g.fillRect(x, y + yy - Math.max(1, t) / 2, w, Math.max(1, t));
  const fill = (color: string, op: GlobalCompositeOperation, fx: number, fy: number, fw: number, fh: number) => {
    g.save(); g.globalCompositeOperation = op; g.fillStyle = color; g.fillRect(fx, fy, fw, fh); g.restore();
  };
  // Lettering stays on the flat of the spine; the outer 13% on each side curves away.
  const usable = w * 0.74;

  switch (st.design) {
    case 'bands': {
      const n = 5, head = px(9), tail = px(13), gap = (h - head - tail) / (n + 1), bh = px(4.6);
      const bandY = (i: number) => y + head + gap * (i + 1);
      for (let i = 0; i < n; i++) {
        const by = bandY(i), grad = g.createLinearGradient(0, by - bh / 2, 0, by + bh / 2);
        for (let k = 0; k <= 6; k++) grad.addColorStop(k / 6, `rgb(0,0,${Math.round(Math.sin((k / 6) * Math.PI) * 126)})`);
        g.fillStyle = grad; g.fillRect(x, by - bh / 2, w, bh);
        g.fillStyle = INK;
        rule(by - y - bh / 2 - px(1.3), px(0.55)); rule(by - y + bh / 2 + px(1.3), px(0.55));
      }
      rule(px(3.4), px(0.6)); rule(h - px(3.4), px(0.6)); rule(h - px(5.2), px(1.3));
      const comp = (i: number): [number, number] => {
        const a = i === 0 ? y + px(6) : bandY(i - 1) + bh / 2 + px(3.4), c = i === n ? y + h - px(8) : bandY(i) - bh / 2 - px(3.4);
        return [a, c - a];
      };
      const [ty, th] = comp(1);
      const caps = title.length < 26 ? FACE_CAPS : FACE_BOOK;
      const spanH = comp(2)[0] + comp(2)[1] - ty;
      // Try the traditional second compartment, else run the title down two of them.
      setFace(g, caps, 10);
      const across = fit(g, title, caps, usable, th * 0.96, px(9), 4, 1.12).px >= px(4.4);
      if (st.label) fill(LABEL, 'lighter', x, ty - px(1.4), w, (across ? th : spanH) + px(2.8));
      if (across) horizontal(g, title, caps, cx, ty, th, usable, px(9), 0);
      else {
        // The band between the two compartments is left out where the title crosses it.
        const by = bandY(1);
        fill('rgb(0,255,128)', 'multiply', x, by - bh / 2 - px(2.2), w, bh + px(4.4));
        fill('rgb(0,0,64)', 'lighter', x, by - bh / 2 - px(2.2), w, bh + px(4.4));
        vertical(g, title, caps, cx, ty, spanH, usable * 0.86, px(13), 'center');
      }
      const authorAt = across ? 3 : 4;
      let used = -1;
      if (author) {
        const [ay, ah] = comp(authorAt);
        if (horizontal(g, author, FACE_CAPS, cx, ay, ah, usable, px(5.4), px(2.7))) used = authorAt;
      }
      for (let i = 0; i <= n; i++) {
        if (i === 1 || i === used || (!across && i === 2)) continue;
        const [oy, oh] = comp(i);
        ornament(g, orn, cx, oy + oh / 2, Math.min(oh * 0.3, w * 0.24));
      }
      break;
    }
    case 'rules': {
      for (const s of [0, 1]) { const at = (v: number) => (s ? h - px(v) : px(v)); rule(at(7), px(1.5)); rule(at(9.6), px(0.5)); }
      const a0 = y + px(17), aEnd = y + h - px(17), aLen = author ? (aEnd - a0) * 0.27 : 0, o = px(8);
      const tl = aEnd - a0 - aLen - (author ? o * 2 : 0);
      vertical(g, title, r(22) < 0.6 ? FACE_CAPS : FACE_BOOK, cx, a0, tl, usable, px(17), 'center');
      if (author) {
        ornament(g, orn, cx, a0 + tl + o, Math.min(px(4), w * 0.2));
        vertical(g, author, FACE_BOOK, cx, a0 + tl + o * 2, aLen, usable * 0.62, px(10), 'center', 1);
      }
      break;
    }
    case 'label': {
      const lt = px(24), wide = w * 0.98, across = dims.thickness > 0.036;
      const lh = across ? Math.min(px(62), w * 1.6) : h * 0.58;
      fill(LABEL, 'lighter', cx - wide / 2, y + lt, wide, lh);
      for (const yy of [lt + px(2.2), lt + lh - px(2.2)]) rule(yy, px(0.55));
      for (const yy of [lt + px(3.8), lt + lh - px(3.8)]) rule(yy, px(0.9));
      if (across) {
        const th = author ? lh * 0.6 : lh - px(12);
        horizontal(g, title, title.length < 24 ? FACE_CAPS : FACE_BOOK, cx, y + lt + px(5.5), th - px(2), usable, px(10), 0);
        if (author) {
          g.fillRect(cx - w * 0.14, y + lt + px(5.5) + th, w * 0.28, Math.max(1, px(0.5)));
          horizontal(g, author, FACE_CAPS, cx, y + lt + th + px(6), lh - th - px(11), usable, px(5.2), 0);
        }
        ornament(g, orn, cx, y + lt + lh + (h - lt - lh) * 0.5, Math.min(px(8), w * 0.25));
      } else {
        vertical(g, title, FACE_CAPS, cx, y + lt + px(7), lh - px(14), usable, px(15), 'center');
        if (author) vertical(g, author, FACE_CAPS, cx, y + lt + lh + px(7), h - lt - lh - px(19), usable * 0.55, px(7.5), 'center', 1);
      }
      rule(px(6), px(0.7)); rule(h - px(6), px(0.7));
      break;
    }
    case 'modern': {
      const top = y + px(13), len = h - px(26), al = author ? len * 0.26 : 0;
      const f = r(23) < 0.45 && title.length < 22 ? FACE_SANS_CAPS : FACE_SANS;
      vertical(g, title, f, cx, top, len - al - (author ? px(9) : px(12)), usable, px(17), 'start');
      if (author) vertical(g, author, FACE_SANS, cx, top + len - al, al - px(11), usable * 0.5, px(8.2), 'end', 1);
      dot(g, cx, y + h - px(11.5), Math.min(px(2.1), w * 0.09));
      break;
    }
    case 'ornament': {
      const ph = h * 0.2, inset = w * 0.12;
      rule(px(5), px(0.8)); rule(h - px(5), px(0.8));
      for (const [oy, dir] of [[y + px(8), 1], [y + h - px(8) - ph, -1]] as const) {
        g.lineWidth = Math.max(1, px(0.5));
        g.strokeRect(x + inset, oy, w - inset * 2, ph);
        g.save(); g.beginPath(); g.rect(x + inset, oy, w - inset * 2, ph); g.clip();
        g.translate(cx, oy + ph / 2); g.scale(1, dir);
        const rr = Math.min(w * 0.3, ph * 0.2);
        ornament(g, 2, 0, -ph * 0.22, rr); ornament(g, 2, 0, ph * 0.24, rr);
        for (const sx of [-1, 1]) for (const sy of [-1, 0, 1]) dot(g, sx * (w * 0.5 - inset) * 0.72, sy * ph * 0.42, Math.max(0.8, px(0.7)));
        g.restore();
      }
      const a = y + ph + px(15), len = h - ph * 2 - px(30), al = author && len > px(120) ? len * 0.28 : 0;
      vertical(g, title, FACE_CAPS, cx, a, len - al, usable, px(15), 'center');
      if (al) vertical(g, author, FACE_BOOK, cx, a + len - al + px(5), al - px(5), usable * 0.58, px(8.5), 'center', 1);
      break;
    }
    case 'pattern': {
      const step = Math.max(px(7.5), Math.min(px(11), w / 3)), cols = Math.max(2, Math.round(w / step)), sx = w / cols;
      for (let j = 0; j * sx * 0.86 < h + sx; j++) for (let i = -1; i <= cols; i++) {
        const qx = x + (i + (j % 2 ? 1 : 0.5)) * sx, qy = y + (j + 0.4) * sx * 0.86;
        g.save(); g.translate(qx, qy); if (orn === 2) g.rotate((j % 2 ? 1 : -1) * 0.5);
        ORNAMENTS[orn](g, sx * 0.3); g.restore();
      }
      const len = h * 0.62, cy = y + h * 0.16, pw = w * 0.8;
      fill(NO_INK, 'multiply', cx - pw / 2, cy, pw, len);
      g.lineWidth = Math.max(1, px(0.6)); g.strokeRect(cx - pw / 2, cy, pw, len);
      const al = author ? len * 0.27 : 0;
      vertical(g, title, r(24) < 0.5 ? FACE_CAPS : FACE_BOOK, cx, cy + px(5), len - al - px(10), usable * 0.9, px(15), 'center');
      if (author) vertical(g, author, FACE_BOOK, cx, cy + len - al, al - px(5), usable * 0.55, px(8.5), 'center', 1);
      break;
    }
    case 'deco': {
      for (const s of [1, -1]) {
        g.save(); g.translate(cx, s > 0 ? y : y + h); g.scale(1, s);
        g.lineWidth = Math.max(1, px(0.55));
        for (let k = 0; k < 5; k++) { const q = w * 0.5 * (1 - k * 0.17), d = px(26 - k * 4.6); g.beginPath(); g.moveTo(-q, 0); g.lineTo(-q, d * 0.55); g.lineTo(0, d); g.lineTo(q, d * 0.55); g.lineTo(q, 0); g.stroke(); }
        g.restore();
      }
      const a = y + px(33), len = h - px(66), al = author ? len * 0.27 : 0;
      vertical(g, title, title.length < 24 ? FACE_SANS_CAPS : FACE_SANS, cx, a, len - al, usable, px(14), 'center');
      if (author) vertical(g, author, FACE_SANS_CAPS, cx, a + len - al + px(4), al - px(4), usable * 0.46, px(6.8), 'center', 1);
      break;
    }
    case 'plain': {
      const a = y + px(15), len = h - px(30), al = author ? len * 0.27 : 0;
      vertical(g, title, FACE_BOOK, cx, a, len - al - px(4), usable * 1.05, px(15), 'start', 1);
      if (author) vertical(g, author, FACE_BOOK, cx, a + len - al, al, usable * 0.72, px(9), 'end', 1);
      rule(px(6), px(0.8)); rule(h - px(6), px(0.8));
      break;
    }
  }
  g.restore();
}

/* ---------- resolved maps, for a plain MeshStandardMaterial ---------- */

export interface SpineTextures {
  /** sRGB albedo. */
  map: THREE.CanvasTexture;
  /** G = roughness, B = metalness; assign to both roughnessMap and metalnessMap with roughness = metalness = 1. */
  ormMap: THREE.CanvasTexture;
  /** Relief of raised bands and pressed lettering, for bumpMap (scale ≈ 0.6 mm). */
  bumpMap: THREE.CanvasTexture;
  style: BindingStyle;
  dispose(): void;
}

/** Same spine as on the shelf as standalone PBR textures. U runs back board → front board, V bottom → top. */
export async function makeSpineTexture(b: SpineBook, dims: BookDims, pxHeight = 1024): Promise<SpineTextures> {
  await loadBindingFonts();
  const h = Math.round(pxHeight), w = Math.max(8, Math.round((h * dims.thickness) / dims.height));
  const canvas = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const opts = { willReadFrequently: true } as const;
  const mask = canvas(), g = mask.getContext('2d', opts) as CanvasRenderingContext2D;
  drawSpineMask(g, 0, 0, w, h, b, dims);
  const src = g.getImageData(0, 0, w, h), st = bindingStyle(b, dims);
  const [ca, co, cb] = [canvas(), canvas(), canvas()];
  const [ga, go, gb] = [ca, co, cb].map((c) => c.getContext('2d')!);
  const albedo = ga.createImageData(w, h), orm = go.createImageData(w, h), bump = gb.createImageData(w, h);
  const rgb = (hex: string) => { const n = parseInt(hex.replace('#', ''), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
  const base = rgb(st.accent), ink = rgb(st.ink), lab = rgb(st.label ?? st.accent), labInk = rgb(st.labelInk);
  const baseRough = SURFACE_ROUGHNESS[st.surface] * 255;
  for (let i = 0; i < src.data.length; i += 4) {
    const k = src.data[i] / 255, l = src.data[i + 1] / 255, on = l > 0.5;
    const metal = (on ? st.labelFoil : st.foil) ? k : 0;
    for (let c = 0; c < 3; c++) albedo.data[i + c] = (base[c] * (1 - l) + lab[c] * l) * (1 - k) + (on ? labInk : ink)[c] * k;
    orm.data[i] = 255;
    orm.data[i + 1] = baseRough * (1 - metal) + FOIL_ROUGHNESS * 255 * metal;
    orm.data[i + 2] = metal * FOIL_METALNESS * 255;
    bump.data[i] = bump.data[i + 1] = bump.data[i + 2] = Math.max(0, src.data[i + 2] - 22 * k);
    albedo.data[i + 3] = orm.data[i + 3] = bump.data[i + 3] = 255;
  }
  ga.putImageData(albedo, 0, 0); go.putImageData(orm, 0, 0); gb.putImageData(bump, 0, 0);
  const tex = (c: HTMLCanvasElement, srgb = false) => {
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const map = tex(ca, true), ormMap = tex(co), bumpMap = tex(cb);
  return { map, ormMap, bumpMap, style: st, dispose() { map.dispose(); ormMap.dispose(); bumpMap.dispose(); } };
}

export const FOIL_ROUGHNESS = 0.3;
export const FOIL_METALNESS = 0.8;
export const SURFACE_ROUGHNESS: Record<SurfaceKind, number> = { cloth: 0.86, linen: 0.82, leather: 0.52, calf: 0.44 };
export const SURFACE_INDEX: Record<SurfaceKind, number> = { cloth: 0, linen: 1, leather: 2, calf: 3 };

/** Physical construction shared by both renderers, metres. */
export const CASE = {
  board: 0.0028,
  /** Boards overhang the page block by this much at head, tail and fore edge. */
  square: 0.003,
  /** Centre of the hinge groove, measured from the spine shoulder (crest + bulge × thickness). */
  hingeAt: 0.0062,
  hingeWidth: 0.0065,
  hingeDepth: 0.0011,
  /** Spine crest bulge as a fraction of thickness. */
  bulge: 0.15,
};

/** Book-local x of the hinge groove centre. */
export const hingeX = (dims: BookDims) => -dims.width / 2 + CASE.bulge * dims.thickness + CASE.hingeAt;

/** Where the front-cover art sits on the front board, in book-local x/y (metres). Everything left of x0 is binding cloth. */
export function coverRect(dims: BookDims) {
  return { x0: hingeX(dims) + CASE.hingeWidth * 0.6, x1: dims.width / 2, y0: -dims.height / 2, y1: dims.height / 2 };
}
