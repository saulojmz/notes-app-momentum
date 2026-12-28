import { CAPS, ITALIC, ROMAN, font, type Face } from './fonts';
import type { Hyphenator } from './hyphenate';

/** A run of same-face text. `glue` marks the inter-word space that may stretch or vanish at a break. */
export interface Item {
  kind: 'box' | 'glue' | 'pen';
  text: string;
  face: Face;
  w: number;
  /** Optical-margin allowance at the left / right line edge. */
  lp: number;
  rp: number;
  cost: number;
  /** Original spelling when the drawn text was recased for small capitals. */
  raw?: string;
}
export interface Line { from: number; to: number; hyphen: boolean; ratio: number; }
export interface Run { x: number; text: string; face: Face; }

const HANG_R: Record<string, number> = { '-': 0.55, '\u2010': 0.55, '.': 0.7, ',': 0.7, '\u2019': 0.6, '\u201d': 0.45, ';': 0.3, ':': 0.3, '\u2014': 0.18, '!': 0.15, '\u2026': 0.1 };
const HANG_L: Record<string, number> = { '\u201c': 0.5, '\u2018': 0.6, '\u2014': 0.18, 'T': 0.05, 'V': 0.05, 'W': 0.04, 'Y': 0.06, 'A': 0.04 };

const PROBE = 200;
export class Measurer {
  private ctx: CanvasRenderingContext2D;
  private cache: Map<string, number>[] = [new Map(), new Map(), new Map(), new Map()];
  private face: Face | -1 = -1;
  constructor() {
    const c = document.createElement('canvas');
    c.width = c.height = 4;
    this.ctx = c.getContext('2d')!;
  }
  /** Width in ems. */
  em(text: string, face: Face): number {
    const m = this.cache[face];
    let w = m.get(text);
    if (w === undefined) {
      if (this.face !== face) { this.ctx.font = font(face, PROBE); this.face = face; }
      w = this.ctx.measureText(text).width / PROBE;
      m.set(text, w);
    }
    return w;
  }
}

const LETTERS = /[A-Za-z\u00c0-\u00ff]+/g;
const isCaps = (s: string) => { const l = s.replace(/[^A-Za-z\u00c0-\u00ff]/g, ''); return l.length >= 3 && l === l.toUpperCase() && !/[a-z]/.test(s); };

/** Splits markup into boxes, glue and break opportunities. Sizes are in ems. `caps` sets that many leading characters in small capitals. */
export function toItems(text: string, m: Measurer, base: Face = ROMAN, capsUntil = 0): Item[] {
  const items: Item[] = [];
  let face = base, word = '', pos = 0;
  const other: Face = base === ITALIC ? ROMAN : ITALIC;
  const push = (t: string, f: Face, raw?: string) => {
    const first = t[0], last = t[t.length - 1];
    items.push({ kind: 'box', text: t, face: f, w: m.em(t, f), lp: HANG_L[first] ? HANG_L[first] * m.em(first, f) : 0, rp: HANG_R[last] ? HANG_R[last] * m.em(last, f) : 0, cost: 0, raw });
  };
  const flush = () => {
    if (!word) return;
    let f = face, t = word;
    if (face !== CAPS && (pos - word.length < capsUntil || isCaps(word))) {
      f = CAPS;
      // An opening word keeps its full capital; shouted words become even small caps.
      t = isCaps(word) && pos - word.length >= capsUntil ? word.toLowerCase() : word.replace(LETTERS, l => (isCaps(l) ? l[0] + l.slice(1).toLowerCase() : l));
    }
    push(t, f, t === word ? undefined : word);
    word = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '_') { flush(); face = face === base ? other : base; continue; }
    if (c === ' ') {
      flush();
      const s = m.em(' ', face);
      items.push({ kind: 'glue', text: ' ', face, w: s, lp: 0, rp: 0, cost: 0 });
      pos++;
      continue;
    }
    word += c; pos++;
    const next = text[i + 1];
    if ((c === '\u2014' || c === '-' || c === '\u2010') && next && next !== ' ' && next !== '\u2014' && !/[\u201d\u2019,.;:!?)]/.test(next) && word.length > 1) {
      flush();
      items.push({ kind: 'pen', text: '', face, w: 0, lp: 0, rp: 0, cost: c === '\u2014' ? 20 : 40 });
    }
  }
  flush();
  return items;
}

/** Adds discretionary hyphens inside boxes. */
function hyphenate(items: Item[], m: Measurer, h: Hyphenator): Item[] {
  const out: Item[] = [];
  for (const it of items) {
    if (it.kind !== 'box' || it.text.length < 7 || it.text.length > 40) { out.push(it); continue; }
    const cuts: number[] = [];
    LETTERS.lastIndex = 0;
    for (let k; (k = LETTERS.exec(it.text));) for (const p of h.points(k[0])) cuts.push(k.index + p);
    if (!cuts.length) { out.push(it); continue; }
    let a = 0;
    const hy = m.em('-', it.face);
    for (const c of [...cuts, it.text.length]) {
      const t = it.text.slice(a, c);
      out.push({ ...it, text: t, raw: it.raw?.slice(a, c), w: m.em(it.text.slice(0, c), it.face) - m.em(it.text.slice(0, a), it.face), lp: a ? 0 : it.lp, rp: c === it.text.length ? it.rp : 0 });
      if (c < it.text.length) out.push({ kind: 'pen', text: '-', face: it.face, w: hy, lp: 0, rp: hy * HANG_R['-'], cost: 60 });
      a = c;
    }
  }
  return out;
}

const STRETCH = 0.55, SHRINK = 0.28;

/** Knuth\u2013Plass total-fit. `width(n)` is the measure of line n in ems. */
function fit(items: Item[], width: (line: number) => number, tol: number, special: number): Line[] | null {
  const n = items.length;
  const W = new Float64Array(n + 1), G = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    const it = items[i];
    W[i + 1] = W[i] + (it.kind === 'pen' ? 0 : it.w);
    G[i + 1] = G[i] + (it.kind === 'glue' ? it.w : 0);
  }
  interface Node { start: number; at: number; line: number; d: number; ratio: number; flag: boolean; prev: Node | null; }
  let active: Node[] = [{ start: 0, at: -1, line: 0, d: 0, ratio: 0, flag: false, prev: null }];
  for (let b = 1; b <= n; b++) {
    const end = b === n;
    const it = items[b];
    if (!end && it.kind === 'box') continue;
    if (!end && it.kind === 'glue' && items[b - 1].kind === 'glue') continue;
    const last = items[b - 1];
    const pen = !end && it.kind === 'pen';
    const best = new Map<number, Node>();
    let dropped: Node | null = null;
    const keep: Node[] = [];
    for (const a of active) {
      if (a.start >= b) { keep.push(a); continue; }
      const L = width(a.line) + items[a.start].lp + (pen && it.text ? it.rp : last.rp);
      const w = W[b] - W[a.start] + (pen ? it.w : 0);
      const g = G[b] - G[a.start];
      let r: number;
      if (end && w <= L) r = 0;
      else if (w <= L) r = g > 0 ? (L - w) / (g * STRETCH) : L - w < 0.3 ? 0 : 99;
      else r = g > 0 ? (L - w) / (g * SHRINK) : -99;
      if (r < -1) { if (!dropped || a.d < dropped.d) dropped = a; continue; }
      keep.push(a);
      if (r > tol) continue;
      const cost = pen ? it.cost : 0;
      let d = (1 + 100 * Math.abs(r) ** 3 + cost) ** 2;
      if (pen && it.text && a.flag) d += 60000;
      // A last line of one short word, or a hyphen right before it, looks careless.
      if (end && a.line > 0 && w < 2.2) d += 40000;
      if (Math.abs(r - a.ratio) > 1.1 && a.line) d += 8000;
      const node: Node = { start: b + (end ? 0 : 1), at: b, line: a.line + 1, d: a.d + d, ratio: r, flag: pen && !!it.text, prev: a };
      const key = Math.min(node.line, special);
      const o = best.get(key);
      if (!o || node.d < o.d) best.set(key, node);
    }
    if (!keep.length && !best.size) {
      if (tol < 50 || !dropped) return null;
      best.set(0, { start: b + (end ? 0 : 1), at: b, line: dropped.line + 1, d: dropped.d + 1e9, ratio: -1, flag: false, prev: dropped });
    }
    active = end ? [...best.values()] : keep.concat([...best.values()]);
    if (!active.length) return null;
  }
  let node: Node | null = active.reduce<Node | null>((p, c) => (!p || c.d < p.d ? c : p), null);
  if (!node) return null;
  const lines: Line[] = [];
  for (; node.prev; node = node.prev) lines.push({ from: node.prev.start, to: node.at, hyphen: node.flag, ratio: node.ratio });
  return lines.reverse();
}

export interface Paragraph { items: Item[]; lines: Line[]; }

export function breakParagraph(items: Item[], m: Measurer, h: Hyphenator | null, width: (line: number) => number, special = 0): Paragraph {
  const plain = fit(items, width, 1.7, special);
  if (plain) return { items, lines: plain };
  const hy = h ? hyphenate(items, m, h) : items;
  return { items: hy, lines: fit(hy, width, 3, special) ?? fit(hy, width, 99, special) ?? [{ from: 0, to: hy.length, hyphen: false, ratio: 0 }] };
}

/** Positions of one line, in ems from its left edge. Adjacent boxes of one face are joined so ligatures and kerning survive. */
export function runsOf(p: Paragraph, l: Line): { runs: Run[]; width: number } {
  const runs: Run[] = [];
  let x = -(p.items[l.from]?.lp ?? 0);
  let open: Run | null = null;
  for (let i = l.from; i < l.to; i++) {
    const it = p.items[i];
    if (it.kind === 'glue') { x += it.w * (1 + (l.ratio > 0 ? l.ratio * STRETCH : l.ratio * SHRINK)); open = null; continue; }
    if (it.kind === 'pen') continue;
    if (open && open.face === it.face) open.text += it.text;
    else runs.push((open = { x, text: it.text, face: it.face }));
    x += it.w;
  }
  if (l.hyphen) { if (open) open.text += '-'; x += p.items[l.to].w; }
  return { runs, width: x };
}

export function plainLine(p: Paragraph, l: Line): string {
  let s = '';
  for (let i = l.from; i < l.to; i++) if (p.items[i].kind !== 'pen') s += p.items[i].raw ?? p.items[i].text;
  return s;
}
