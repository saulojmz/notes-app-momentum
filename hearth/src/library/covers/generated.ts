import { CLOTHS, inkFor } from '../color';
import * as art from './art';
import type { CoverArt, InkSpec } from './materials';
import { lettering } from './starters';
import { circle, rng, swelled, type C2, type Press } from './press';

const DISPLAY = 'Hearth Display', CAPS = 'Hearth Small Caps';

function fitted(c: C2, text: string, family: string, max: number, min: number, w: number, h: number, lead: number) {
  const words = text.split(/\s+/).filter(Boolean);
  const width = (s: string, size: number) => { c.font = `${size}px "${family}", Georgia, serif`; return c.measureText(s).width; };
  const wrap = (size: number, lim: number) => {
    const out: string[] = []; let cur = '';
    for (const t of words) { const n = cur ? `${cur} ${t}` : t; if (cur && width(n, size) > lim) { out.push(cur); cur = t; } else cur = n; }
    return cur ? [...out, cur] : out;
  };
  let size = max, lines: string[] = [];
  for (; size >= min; size -= 2) { lines = wrap(size, w); if (lines.length * size * lead <= h && lines.every(l => width(l, size) <= w)) break; }
  size = Math.max(size, min);
  const maxLines = Math.max(1, Math.floor(h / (size * lead)));
  if (lines.length > maxLines) { lines = lines.slice(0, maxLines); lines[maxLines - 1] = lines[maxLines - 1].replace(/[\s,;:]*$/, '') + '\u2026'; }
  // Even out the rag: narrow the measure while the line count holds.
  let lo = w * 0.45, hi = w;
  if (lines.length > 1) for (let i = 0; i < 9; i++) { const m = (lo + hi) / 2; const t = wrap(size, m); if (t.length <= lines.length && t.every(l => width(l, size) <= w)) hi = m; else lo = m; }
  const even = wrap(size, hi);
  return { size, lines: even.length === lines.length && !lines[lines.length - 1].endsWith('\u2026') ? even : lines };
}

const rect = (c: C2, i: number, w: number) => { c.lineJoin = 'miter'; c.lineWidth = w; c.strokeRect(i, i, 660 - i * 2, 1000 - i * 2); };
const each4 = (p: Press, i: number, f: () => void) => { for (const [x, y, a] of [[i, i, 0], [660 - i, i, 1], [660 - i, 1000 - i, 2], [i, 1000 - i, 3]]) p.at(x, y, 1, (a * Math.PI) / 2, f); };

/** A trade binding for a book that arrives without a cover. Deterministic for a given seed. */
export function generatedCover(title: string, author: string, seed: number, accent?: string): CoverArt & { ink: string } {
  const r = rng(seed), style = Math.floor(r() * 3), cloth = accent ?? CLOTHS[Math.floor(r() * CLOTHS.length)];
  const ink = inkFor(cloth);
  if (author.length > 44) author = author.split(/,\s*/)[0];
  const main: InkSpec = ink === '#24170f' ? { color: ink } : { foil: 'gold' };

  // Paper label pasted on plain cloth.
  if (style === 0) return {
    cloth, ink, inks: { paper: { color: '#efe2c4' }, text: { color: '#2a1a12' }, rule: { color: cloth }, main },
    draw(p) {
      p.put('main', c => { rect(c, 34, 1.8); rect(c, 42, 4); });
      const x = 118, w = 424, y = 168, h = 420;
      p.put('paper', c => c.fillRect(x, y, w, h));
      p.put('rule', c => { c.lineJoin = 'miter'; c.lineWidth = 3; c.strokeRect(x + 13, y + 13, w - 26, h - 26); c.lineWidth = 1.2; c.strokeRect(x + 20, y + 20, w - 40, h - 40); });
      const shown = author.length > 60 ? '' : author;
      p.put('text', c => {
        const t = fitted(c, title, DISPLAY, 66, 25, w - 84, shown ? 220 : 290, 1.12);
        const top = y + (shown ? 170 : 215) - ((t.lines.length - 1) * t.size * 1.12) / 2 + t.size * 0.3;
        t.lines.forEach((l, i) => lettering(c, l, DISPLAY, t.size, 330, top + i * t.size * 1.12));
        if (shown) { const a = fitted(c, shown, CAPS, 29, 19, w - 90, 60, 1.2); a.lines.forEach((l, i) => lettering(c, l, CAPS, a.size, 330, y + h - 66 - (a.lines.length - 1) * a.size * 1.2 + i * a.size * 1.2, 1.6)); }
      });
      if (shown) p.put('rule', c => { swelled(c, 236, 424, y + h - 118, 2.4); });
      p.at(330, 770, 1.5, 0, () => art.arabesque(p, 1));
    },
  };

  // Gilt panel with corner arabesques.
  if (style === 1) return {
    cloth, ink, inks: { main },
    draw(p) {
      p.put('main', c => { rect(c, 32, 5); rect(c, 43, 1.6); rect(c, 104, 1.6); });
      each4(p, 73.5, () => { p.put('main', c => { circle(c, 0, 0, 5); c.fill(); c.lineWidth = 1.6; circle(c, 0, 0, 12); c.stroke(); }); });
      for (const [x, y, a, n] of [[330, 73.5, 0, 3], [330, 926.5, Math.PI, 3], [73.5, 500, -Math.PI / 2, 5], [586.5, 500, Math.PI / 2, 5]]) p.at(x, y, 1, a, () => { for (let i = 0; i < n; i++) p.at((i - (n - 1) / 2) * 152, 0, 0.86, 0, () => art.arabesque(p, 1)); });
      each4(p, 104, () => p.at(46, 46, 1.05, Math.PI / 4 + Math.PI, () => art.aldine(p, 1, 'main')));
      p.put('main', c => {
        const t = fitted(c, title, DISPLAY, 78, 27, 384, 330, 1.12);
        const top = 392 - ((t.lines.length - 1) * t.size * 1.12) / 2 + t.size * 0.3;
        t.lines.forEach((l, i) => lettering(c, l, DISPLAY, t.size, 330, top + i * t.size * 1.12, 0.5));
        if (author) { const a = fitted(c, author, CAPS, 32, 19, 370, 80, 1.2); a.lines.forEach((l, i) => lettering(c, l, CAPS, a.size, 330, 772 + i * a.size * 1.2, 2)); }
      });
      p.at(330, 668, 1, 0, () => art.ruleWith(p, 230));
    },
  };

  // Rays rising from a low sun, title above.
  return {
    cloth, ink, inks: { main },
    draw(p) {
      p.put('main', c => { rect(c, 32, 1.8); rect(c, 41, 5.5); });
      const box = new Path2D(); box.rect(58, 560, 544, 384);
      p.clip(box, () => {
        p.put('main', c => {
          for (let i = 0; i <= 44; i++) { const a = Math.PI + (i / 44) * Math.PI, w = i % 2 ? 0.006 : 0.013, r0 = 128 + (i % 2) * 14, r1 = 470; c.beginPath(); c.moveTo(330 + Math.cos(a) * r0, 860 + Math.sin(a) * r0); c.lineTo(330 + Math.cos(a - w) * r1, 860 + Math.sin(a - w) * r1); c.lineTo(330 + Math.cos(a + w) * r1, 860 + Math.sin(a + w) * r1); c.fill(); }
          c.beginPath(); c.arc(330, 860, 110, Math.PI, 0); c.fill();
        });
        p.cut(c => { c.lineWidth = 2; for (let i = 1; i < 5; i++) { c.beginPath(); c.arc(330, 860, 110 - i * 9, Math.PI, 0); c.stroke(); } c.fillRect(58, 860, 544, 90); });
        p.put('main', c => { c.fillRect(58, 858, 544, 2.6); });
      });
      p.put('main', c => {
        c.fillRect(58, 558, 544, 2.2);
        const t = fitted(c, title, DISPLAY, 88, 29, 470, 330, 1.1);
        const top = 300 - ((t.lines.length - 1) * t.size * 1.1) / 2 + t.size * 0.3;
        t.lines.forEach((l, i) => lettering(c, l, DISPLAY, t.size, 330, top + i * t.size * 1.1, 0.8));
        if (author) { const a = fitted(c, author, CAPS, 34, 19, 480, 44, 1.2); lettering(c, a.lines.join(' '), CAPS, a.size, 330, 916, 2.4); }
      });
    },
  };
}
