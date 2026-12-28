import type { TocEntry } from '../../core/contracts';
import { breakParagraph, Measurer, plainLine, runsOf, toItems, type Line, type Paragraph } from './break';
import { CAPS, DISPLAY, font, ITALIC, ROMAN, type Face, type TypeKit } from './fonts';
import type { Hyphenator } from './hyphenate';
import type { Block, TextBook } from './parse';
import type { Theme } from './themes';

/** All layout happens on a 660 \u00d7 1000 page, scaled when drawn. */
export const PAGE_W = 660, PAGE_H = 1000;
export const TEXT_ASPECT = PAGE_W / PAGE_H;

const SIZE = 24, LEAD = 30.4, ROWS = 26;
const TOP = 104;                      // top of the text block
const INNER = 84, OUTER = 74;
const MEASURE = PAGE_W - INNER - OUTER;
const EM = MEASURE / SIZE;
export const INK = '#1b1411';

type Draw = (c: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D) => void;
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

interface LineOp { p: Paragraph; l: Line; x: number; y: number; s: number; }
interface TextOp { text: string; face: Face; size: number; x: number; y: number; align: 'left' | 'center' | 'right'; track?: number; color?: string; }
interface Page { lines: LineOp[]; texts: TextOp[]; draws: Draw[]; head: string; headItalic: boolean; folio: boolean; plain: string[]; }

const blank = (): Page => ({ lines: [], texts: [], draws: [], head: '', headItalic: false, folio: false, plain: [] });

/** One row-group of the vertical list. Coordinates handed to `put` are the group's top in page units, with x relative to the text block. */
interface Slug {
  rows: number;
  gap: number;
  put(page: Page, top: number, left: number): void;
  text?: string;
  first?: boolean;
  last?: boolean;
  /** Rows that must follow on the same page. */
  keep?: number;
}

export interface Edition { year?: string; note?: string; /** Running-head form of a long title. */ short?: string; }

const LABELS = /^(chapter|stave|book|part|letter|act|scene|canto|volume|section)\b/i;

export class Typesetter {
  readonly pages: Page[] = [];
  readonly toc: TocEntry[] = [];
  private m = new Measurer();
  private hy: Hyphenator | null;

  constructor(readonly book: TextBook & Edition, kit: TypeKit, readonly theme: Theme) {
    this.hy = kit.hyphenator;
    this.build();
  }

  get pageCount() { return this.pages.length; }
  text(i: number) { return this.pages[i]?.plain.join('\n').replace(/(\w)-\n(?=[a-z])/g, '$1').replace(/\n+/g, ' ').trim() ?? ''; }

  /* ---------- structure ---------- */

  private build() {
    const heads = this.book.blocks.filter(b => b.t === 'h' && b.depth === 0).length;
    const { pages } = this;
    pages.push(blank());                      // cover, drawn elsewhere
    pages.push(this.halfTitle());
    if (this.theme.frontispiece) {
      const f = blank();
      f.draws.push(c => this.theme.frontispiece!(c));
      pages.push(f, this.titlePage(), this.imprint());
    } else {
      pages[1] = this.titlePage();
      pages.push(this.imprint());
    }
    const contentsAt = pages.length;
    const entries = heads > 1 ? this.tocLayout() : null;
    if (entries) for (let i = 0; i < entries.pages; i++) pages.push(blank());
    if (pages.length % 2 === 0) pages.push(blank());   // the text opens on a right-hand page
    this.body();
    if (entries) entries.fill(contentsAt);
    if (pages.length % 2 === 0) pages.push(blank());
  }

  private halfTitle(): Page {
    const p = blank();
    const t = this.book.title;
    this.balanced(p, t, CAPS, t.length > 34 ? 25 : 29, PAGE_W / 2 + 5, 330, 40, 2.4, 380);
    p.plain.push(t);
    return p;
  }

  private titlePage(): Page {
    const { title, author, year } = this.book;
    const p = blank(), cx = PAGE_W / 2 + 5, acc = this.theme.accent;
    let size = 74;
    let lines: string[];
    do { size -= 3; lines = this.wrap(title, DISPLAY, 440 / size); } while (size > 32 && (lines.length * size > 330 || lines.some(l => this.m.em(l, DISPLAY) * size > 450)));
    const y0 = 226;
    lines.forEach((l, i) => p.texts.push({ text: l, face: DISPLAY, size, x: cx, y: y0 + i * size * 1.1, align: 'center', color: i === 0 && lines.length === 1 ? acc : acc }));
    let y = y0 + (lines.length - 1) * size * 1.1 + 62;
    p.draws.push(c => at(c, cx, y - 8, () => this.theme.rule(c, 190, acc)));
    if (author) {
      p.texts.push({ text: 'by', face: ITALIC, size: 23, x: cx, y: y + 48, align: 'center' });
      this.balanced(p, author, CAPS, 31, cx, y + 92, 40, 2.6, 420);
    }
    p.draws.push(c => at(c, cx, 720, () => this.theme.device(c, 116, INK, acc)));
    p.texts.push({ text: 'Hearth', face: CAPS, size: 21, x: cx, y: 868, align: 'center', track: 3 });
    if (year) p.texts.push({ text: `First published ${year}`, face: ITALIC, size: 19, x: cx, y: 896, align: 'center' });
    p.plain.push(title, author, year ?? '');
    return p;
  }

  private imprint(): Page {
    const p = blank();
    const { note, year } = this.book;
    const s = 18.5, lead = 25;
    const paras = year
      ? [`_${this.book.title}_ was first published in ${year}. ${note ?? ''}`, 'This work is in the public domain in the United States.', 'Set for the fireside in EB Garamond, with headings in a Fell type cut in the seventeenth century.']
      : [`Set for the fireside in EB Garamond.`];
    const w = 330;
    const sets = paras.map(t => breakParagraph(toItems(t, this.m), this.m, this.hy, () => w / s));
    let y = 900 - (sets.reduce((n, q) => n + q.lines.length, 0) - 1 + (sets.length - 1) * 0.6) * lead;
    for (const q of sets) {
      for (const l of q.lines) { p.lines.push({ p: q, l: { ...l, ratio: Math.min(0, l.ratio) }, x: OUTER, y, s }); p.plain.push(plainLine(q, l)); y += lead; }
      y += lead * 0.6;
    }
    return p;
  }

  private tocLayout() {
    const heads = this.book.blocks.filter((b): b is Extract<Block, { t: 'h' }> => b.t === 'h' && b.depth === 0);
    const hasLabel = heads.some(h => h.label);
    const short = heads.map(h => (h.label ?? '').replace(LABELS, '').trim());
    let s = 23, lead = 30, gap = heads.length > 8 ? 11 : 17, lw = 0;
    const setRows = () => {
      lw = hasLabel ? Math.min(112, Math.max(...short.map(t => this.m.em(t, CAPS) * s)) + 16) : 0;
      return heads.map((h, i) => ({ h, label: short[i], lines: this.wrap(h.title.replace(/_/g, ''), ROMAN, (MEASURE - lw - 52) / s) }));
    };
    const total = () => rows.reduce((n, r) => n + r.lines.length * lead + gap, 0);
    let rows = setRows();
    while (total() > 660 && s > 20.5) { s -= 0.5; lead -= 0.75; gap = Math.max(6, gap - 1); rows = setRows(); }
    const split: (typeof rows)[] = [[]];
    let y = 0, room = 670;
    for (const r of rows) {
      const hgt = r.lines.length * lead + gap;
      if (y + hgt > room) { split.push([]); y = 0; room = 780; }
      split[split.length - 1].push(r); y += hgt;
    }
    return {
      pages: split.length,
      fill: (first: number) => split.forEach((set, k) => {
        const pg = this.pages[first + k], n = first + k;
        const L = n % 2 ? INNER : OUTER, R = L + MEASURE;
        let y = k ? TOP + 20 : 262;
        if (!k) {
          pg.texts.push({ text: 'Contents', face: DISPLAY, size: 43, x: L + MEASURE / 2, y: 168, align: 'center', color: this.theme.accent });
          pg.draws.push(c => at(c, L + MEASURE / 2, 198, () => this.theme.rule(c, 150, this.theme.accent)));
          pg.plain.push('Contents');
        }
        pg.folio = k > 0;
        for (const r of set) {
          const page = this.toc.find(t => t.title === tocTitle(r.h))?.page ?? 0;
          const num = String(page);
          if (r.label) pg.texts.push({ text: caps(r.label), face: CAPS, size: s, x: L + lw - 16, y, align: 'right', color: this.theme.accent });
          r.lines.forEach((t, i) => {
            const yy = y + i * lead;
            pg.texts.push({ text: t, face: ROMAN, size: s, x: L + lw + (i ? 14 : 0), y: yy, align: 'left' });
            if (i === r.lines.length - 1) {
              const from = L + lw + (i ? 14 : 0) + this.m.em(t, ROMAN) * s + 9, to = R - this.m.em(num, ROMAN) * s - 9;
              pg.draws.push(c => { c.fillStyle = INK; c.globalAlpha = 0.5; for (let x = Math.ceil(from / 9) * 9; x < to; x += 9) { c.beginPath(); c.arc(x, yy - 1.4, 0.95, 0, 7); c.fill(); } c.globalAlpha = 1; });
              pg.texts.push({ text: num, face: ROMAN, size: s, x: R, y: yy, align: 'right' });
            }
          });
          pg.plain.push(`${r.h.title} ${page}`);
          y += r.lines.length * lead + gap;
        }
      }),
    };
  }

  /* ---------- running text ---------- */

  private body() {
    const { blocks, title } = this.book;
    let chapter = title;
    let i = 0;
    const chunks: { head: Extract<Block, { t: 'h' }> | null; blocks: Block[] }[] = [];
    if (blocks[0]?.t !== 'h' || blocks[0].depth !== 0) chunks.push({ head: null, blocks: [] });
    for (; i < blocks.length; i++) {
      const b = blocks[i];
      if (b.t === 'h' && b.depth === 0) chunks.push({ head: b, blocks: [] });
      else chunks[chunks.length - 1].blocks.push(b);
    }
    chunks.forEach((ch, ci) => {
      const slugs: Slug[] = [];
      if (ch.head) { chapter = ch.head.title.replace(/_/g, ''); this.toc.push({ title: tocTitle(ch.head), page: this.pages.length, depth: 0 }); }
      const sink = ch.head ? this.opening(ch.head, slugs) : 0;
      this.blocks(ch.blocks, slugs);
      const end = ci === chunks.length - 1;
      this.flow(slugs, chapter, sink, end);
    });
  }

  /** Chapter head; returns nothing on the grid it does not own: every slug is a whole number of rows. */
  private opening(h: Extract<Block, { t: 'h' }>, out: Slug[]): number {
    const title = h.title.replace(/_/g, ''), acc = this.theme.accent;
    let size = title.length > 70 ? 28 : title.length > 44 ? 33 : title.length > 26 ? 38 : 44;
    let lines = this.wrap(title, DISPLAY, 430 / size);
    while (lines.length > 4 && size > 24) { size -= 2; lines = this.wrap(title, DISPLAY, 440 / size); }
    const lead = size * 1.16;
    const height = 150 + (h.label ? 40 : 6) + lines.length * lead + 30;
    const rows = Math.min(14, Math.max(8, Math.ceil(height / LEAD)));
    out.push({
      rows, gap: 0, keep: 3, text: [h.label, title].filter(Boolean).join('. '),
      put: (p, top, left) => {
        const cx = left + MEASURE / 2;
        const slack = rows * LEAD - height;
        p.draws.push(c => at(c, cx, top + 32, () => this.theme.headpiece(c, MEASURE * 0.86, INK, acc)));
        let y = top + 122 + slack * 0.45;
        if (h.label) { p.texts.push({ text: caps(h.label), face: CAPS, size: 25, x: cx, y, align: 'center', track: 3.2, color: acc }); y += size + 12; } else y += size * 0.4;
        lines.forEach((l, i) => p.texts.push({ text: l, face: DISPLAY, size, x: cx, y: y + i * lead, align: 'center' }));
      },
    });
    return rows;
  }

  private blocks(blocks: Block[], out: Slug[]) {
    let opened = !out.length;           // the first paragraph under a heading gets the initial
    let flush = true;
    let prev: Block['t'] | '' = '';
    for (let bi = 0; bi < blocks.length; bi++) {
      const b = blocks[bi], next = blocks[bi + 1];
      switch (b.t) {
        case 'p': {
          if (!opened && this.dropCap(b.x, out)) { opened = true; flush = false; break; }
          opened = true;
          const indent = flush ? 0 : 1.35;
          this.para(b.x, out, { indent, gap: 0 });
          flush = false;
          break;
        }
        case 'q': this.para(b.x, out, { indent: prev === 'q' && !/^\d+\. /.test(b.x) ? 1.35 : 0, gap: prev === 'q' ? 0 : 0.5, inset: 1.5, after: next?.t === 'q' ? 0 : 0.5, hang: /^\d+\. /.test(b.x) }); break;
        case 'v': this.verse(b.l, out); break;
        case 'c':
        case 'r': {
          const q = breakParagraph(toItems(b.x, this.m), this.m, null, () => EM - 3);
          q.lines.forEach((l, i) => {
            const first = i === 0, last = i === q.lines.length - 1;
            const rag: Line = { ...l, ratio: Math.min(0, l.ratio) };
            const w = runsOf(q, rag).width;
            const x = b.t === 'c' ? (EM - w) / 2 : EM - w - 1.2;
            const same = prev === 'c' || prev === 'r' || (b.t === 'r' && (prev === 'q' || prev === 'v'));
            out.push({
              rows: 1, gap: first && !same ? 0.5 : 0, first, last, keep: next && last && b.t === 'c' ? 1 : 0, text: plainLine(q, l),
              put: (p, top, left) => p.lines.push({ p: q, l: rag, x: left + x * SIZE, y: top + BASE, s: SIZE }),
            });
          });
          if (next && next.t !== 'c' && next.t !== 'r') out.push({ rows: 0.5, gap: 0, put() {} });
          break;
        }
        case 'b':
          out.push({ rows: 2, gap: 0, keep: 1, put: (p, top, left) => p.draws.push(c => at(c, left + MEASURE / 2, top + LEAD * 1.02, () => this.theme.fleuron(c, 15, this.theme.accent))) });
          flush = true;
          break;
        case 'h':
          out.push({ rows: 2, gap: out.length > 1 ? 0.5 : 0, keep: 2, text: b.title, put: (p, top, left) => p.texts.push({ text: caps(b.title.replace(/_/g, '')), face: CAPS, size: 25, x: left + MEASURE / 2, y: top + BASE + LEAD * 0.28, align: 'center', track: 2.4, color: this.theme.accent }) });
          if (out.length > 1 && prev) out.push({ rows: 0.5, gap: 0, put() {} });
          if (b.depth === 1) flush = true;
          break;
        case 'w': {
          const words = b.w.map(([lv, t]) => ({ lv, t, w: this.m.em(t, ROMAN) }));
          const total = words.reduce((n, w) => n + w.w + 0.32, -0.32);
          out.push({
            rows: 3, gap: 0, text: b.w.map(w => w[1]).join(' '),
            put: (p, top, left) => {
              let x = left + (MEASURE - total * SIZE) / 2;
              for (const w of words) { p.texts.push({ text: w.t, face: ROMAN, size: SIZE, x, y: top + BASE + LEAD - w.lv * LEAD * 0.62, align: 'left' }); x += (w.w + 0.32) * SIZE; }
            },
          });
          break;
        }
      }
      // Text resumes flush only after a break or heading; after set-off matter it is a new paragraph.
      prev = b.t;
    }
  }

  private para(x: string, out: Slug[], o: { indent: number; gap: number; inset?: number; after?: number; hang?: boolean }) {
    const inset = o.inset ?? 0;
    const hangW = o.hang ? 1.6 : 0;
    const items = toItems(x, this.m);
    if (o.indent && items[0]) items[0].lp = 0;      // only lines at the margin hang their quotes
    const q = breakParagraph(items, this.m, this.hy, n => EM - inset * 2 - (n === 0 ? o.indent : hangW), 1);
    q.lines.forEach((l, i) => out.push({
      rows: 1, gap: i === 0 ? o.gap : 0, first: i === 0, last: i === q.lines.length - 1, text: plainLine(q, l) + (l.hyphen ? '-' : ''),
      put: (p, top, left) => p.lines.push({ p: q, l, x: left + (inset + (i === 0 ? o.indent : hangW)) * SIZE, y: top + BASE, s: SIZE }),
    }));
    if (o.after) out.push({ rows: o.after, gap: 0, put() {} });
  }

  private dropCap(x: string, out: Slug[]): boolean {
    const m = /^(_?)([\u201c\u2018\u2014(]*)([A-Z\u00c0-\u00de])(.*)$/s.exec(x);
    if (!m || x.length < 150) return false;
    const [, italic, quote, letter, tail] = m;
    // Lead-in: the first few words, stopping at punctuation.
    const lead = /^[^\s]*(?:\s[^\s,.;:!?\u2014\u201d]+){0,3}/.exec(tail)![0].length;
    const rest = italic + tail;
    const capH = LEAD * 2 + SIZE * 0.44;          // top of small-cap x-height on row 1 to the baseline of row 3
    const size = capH / this.theme.initialCap;
    const w = this.theme.initialWidth?.(capH) ?? this.m.em(letter, DISPLAY) * size;
    const wide = (w + ('TFPVWY'.includes(letter) ? 2 : 7)) / SIZE;
    const items = toItems(rest.replace(/^(_?) /, '$1'), this.m, ROMAN, italic ? 0 : lead);
    const q = breakParagraph(items, this.m, this.hy, n => EM - (n < 3 ? wide : 0), 3);
    if (q.lines.length < 3) return false;
    out.push({
      rows: 3, gap: 0, first: true, last: q.lines.length === 3,
      text: quote + letter + q.lines.slice(0, 3).map(l => plainLine(q, l) + (l.hyphen ? '-' : '')).join('\n'),
      put: (p, top, left) => {
        const base = top + BASE + LEAD * 2;
        if (quote) p.texts.push({ text: quote, face: ROMAN, size: SIZE * 1.15, x: left - 4, y: top + BASE + 3, align: 'right' });
        if (this.theme.initial) p.draws.push(c => at(c, left, base, () => this.theme.initial!(c, letter, capH)));
        else p.texts.push({ text: letter, face: DISPLAY, size, x: left - size * 0.02, y: base, align: 'left', color: this.theme.accent });
        for (let i = 0; i < 3; i++) p.lines.push({ p: q, l: q.lines[i], x: left + wide * SIZE, y: top + BASE + i * LEAD, s: SIZE });
      },
    });
    for (let i = 3; i < q.lines.length; i++) {
      const l = q.lines[i];
      out.push({ rows: 1, gap: 0, last: i === q.lines.length - 1, text: plainLine(q, l) + (l.hyphen ? '-' : ''), put: (p, top, left) => p.lines.push({ p: q, l, x: left, y: top + BASE, s: SIZE }) });
    }
    return true;
  }

  private verse(lines: [number, string][], out: Slug[]) {
    const S = 1;
    const sets = lines.map(([ind, t]) => (t ? { ind: ind * S, q: breakParagraph(toItems(t, this.m), this.m, null, () => EM - 1.5 - ind * S) } : null));
    const w = Math.max(...sets.map(s => (s ? s.ind + Math.max(...s.q.lines.map(l => runsOf(s.q, { ...l, ratio: Math.min(0, l.ratio) }).width)) : 0)));
    const x0 = Math.max(0, Math.min((EM - w) / 2, EM * 0.24));
    out.push({ rows: 0.5, gap: 0, keep: 2, put() {} });
    let since = 0;
    sets.forEach((s, i) => {
      if (!s) { out.push({ rows: 0.5, gap: 0, put() {} }); since = 0; return; }
      const nextGap = !sets[i + 1];
      s.q.lines.forEach((l, k) => {
        const rag: Line = { ...l, ratio: Math.min(0, l.ratio) };
        out.push({
          rows: 1, gap: 0, first: since === 0, last: nextGap && k === s.q.lines.length - 1, text: plainLine(s.q, l),
          put: (p, top, left) => p.lines.push({ p: s.q, l: rag, x: left + (x0 + s.ind + (k ? 1.5 : 0)) * SIZE, y: top + BASE, s: SIZE }),
        });
        since++;
      });
    });
    out.push({ rows: 0.5, gap: 0, put() {} });
  }

  /** Greedy page filling with widow/orphan control. */
  private flow(slugs: Slug[], chapter: string, sink: number, end: boolean) {
    let page: Page | null = null, row = 0, left = 0, start = true;
    const open = () => {
      page = blank();
      const n = this.pages.length;
      left = n % 2 ? INNER : OUTER;
      page.folio = true;
      if (!start || !sink) { page.head = n % 2 ? chapter : this.book.short ?? this.book.title; page.headItalic = n % 2 === 1; }
      start = false;
      row = 0;
      this.pages.push(page);
    };
    open();
    for (let i = 0; i < slugs.length; i++) {
      const s = slugs[i];
      const top = row === 0;
      if (top && !s.text && s.rows < 1) continue;       // spacing never opens a page
      let need = (top ? 0 : s.gap) + s.rows;
      if (s.keep) { let k = 0, j = i + 1; while (j < slugs.length && k < s.keep) { k += slugs[j].gap + slugs[j].rows; j++; } need += Math.min(k, s.keep + 0.5); }
      const nx = slugs[i + 1];
      if (s.first && !s.last && s.rows === 1 && nx) need = Math.max(need, (top ? 0 : s.gap) + 2);
      if (!s.last && nx?.last && nx.rows === 1 && s.rows === 1) need = Math.max(need, (top ? 0 : s.gap) + 2);
      if (row + need > ROWS + 0.01 && !top) { open(); i--; continue; }
      if (!top) row += s.gap;
      s.put(page!, TOP + row * LEAD, left);
      if (s.text) page!.plain.push(s.text);
      row += s.rows;
      if (row >= ROWS - 0.01 && i < slugs.length - 1) open();
    }
    const p = page!;
    if (!p.plain.length && this.pages[this.pages.length - 1] === p && !p.draws.length) { this.pages.pop(); return; }
    // Tailpiece when the chapter leaves room for one.
    const y = TOP + row * LEAD, room = TOP + ROWS * LEAD - y, cx = left + MEASURE / 2;
    if (end) {
      if (room > 80) p.texts.push({ text: 'The End', face: DISPLAY, size: 29, x: cx, y: y + Math.min(76, room * 0.6), align: 'center', color: this.theme.accent });
      if (room > 200) p.draws.push(c => at(c, cx, y + Math.min(170, room * 0.62), () => this.theme.device(c, 84, INK, this.theme.accent)));
    } else if (room > 190) p.draws.push(c => at(c, cx, y + Math.min(118, room * 0.42), () => this.theme.tailpiece(c, 128, INK, this.theme.accent)));
  }

  /* ---------- small helpers ---------- */

  /** Balanced ragged lines for display text; `w` in ems. */
  private wrap(text: string, face: Face, w: number): string[] {
    const words = text.split(/\s+/).filter(Boolean);
    const greedy = (lim: number) => {
      const out: string[] = []; let cur = '';
      for (const t of words) { const n = cur ? `${cur} ${t}` : t; if (cur && this.m.em(n, face) > lim) { out.push(cur); cur = t; } else cur = n; }
      if (cur) out.push(cur);
      return out;
    };
    const best = greedy(w), n = best.length;
    if (n < 2) return best;
    let lo = w * 0.4, hi = w;
    for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; if (greedy(mid).length <= n) hi = mid; else lo = mid; }
    return greedy(hi);
  }

  private balanced(p: Page, text: string, face: Face, size: number, cx: number, y: number, lead: number, track: number, w: number) {
    this.wrap(text, face, w / (size * (1 + track / size / 0.45))).forEach((l, i) => p.texts.push({ text: l, face, size, x: cx, y: y + i * lead, align: 'center', track }));
  }

  /* ---------- drawing ---------- */

  draw(c: Ctx2D, index: number) {
    const p = this.pages[index];
    if (!p) return;
    c.fillStyle = INK;
    c.textAlign = 'left';
    c.textBaseline = 'alphabetic';
    if ('textRendering' in c) (c as any).textRendering = 'geometricPrecision';
    let f = '';
    const set = (face: Face, size: number) => { const s = font(face, size); if (s !== f) { c.font = s; f = s; } };
    for (const o of p.lines) for (const r of runsOf(o.p, o.l).runs) { set(r.face, o.s); c.fillText(r.text, o.x + r.x * o.s, o.y); }
    for (const t of p.texts) { set(t.face, t.size); c.fillStyle = t.color ?? INK; this.tracked(c, t); }
    c.fillStyle = INK;
    const recto = index % 2 === 1, left = recto ? INNER : OUTER, cx = left + MEASURE / 2;
    if (p.head) {
      let h = p.head, lim = 400;
      const face = p.headItalic ? ITALIC : CAPS, size = p.headItalic ? 20.5 : 19.5;
      while (this.m.em(h, face) * size > lim && h.includes(' ')) h = h.slice(0, h.lastIndexOf(' '));
      if (h !== p.head) h = h.replace(/[,;:\s]+$/, '') + '\u2026';
      set(face, size);
      this.tracked(c, { text: p.headItalic ? h : caps(h), face, size, x: cx, y: 68, align: 'center', track: p.headItalic ? 0.2 : 1.6 });
    }
    if (p.folio) { set(ROMAN, 20.5); this.tracked(c, { text: String(index), face: ROMAN, size: 20.5, x: cx, y: 940, align: 'center', track: 0.6 }); }
    for (const d of p.draws) { c.save(); d(c); c.restore(); }
  }

  private tracked(c: Ctx2D, t: TextOp) {
    const tr = t.track ?? 0;
    if (!tr) {
      const w = t.align === 'left' ? 0 : this.m.em(t.text, t.face) * t.size;
      c.fillText(t.text, t.x - (t.align === 'center' ? w / 2 : w), t.y);
      return;
    }
    const chars = [...t.text];
    const adv = chars.map((ch, i) => (i < chars.length - 1 ? (this.m.em(ch + chars[i + 1], t.face) - this.m.em(chars[i + 1], t.face)) * t.size + tr : this.m.em(ch, t.face) * t.size));
    const w = adv.reduce((a, b) => a + b, 0);
    let x = t.x - (t.align === 'center' ? w / 2 : t.align === 'right' ? w : 0);
    chars.forEach((ch, i) => { c.fillText(ch, x, t.y); x += adv[i]; });
  }
}

const BASE = SIZE * 0.82 + (LEAD - SIZE) / 2 - 1;

const caps = (s: string) => /^[IVXLC]+$/.test(s) ? s.toLowerCase() : s.replace(/[A-Z\u00c0-\u00de]{2,}/g, w => (/^[IVXLC]+$/.test(w) ? w.toLowerCase() : w[0] + w.slice(1).toLowerCase()));
const tocTitle = (h: Extract<Block, { t: 'h' }>) => (h.label && /^(chapter|stave|book|part|letter|act|canto)/i.test(h.label) ? `${h.label}: ` : h.label ? `${h.label}. ` : '') + h.title.replace(/_/g, '');

export function at(c: Ctx2D, x: number, y: number, f: () => void) {
  c.save(); c.translate(x, y); f(); c.restore();
}
