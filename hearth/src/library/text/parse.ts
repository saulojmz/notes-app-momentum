// Self-contained (no imports): also run by node in tools/library/build-texts.mjs.

/** Inline markup inside strings: _italic_. */
export type Block =
  | { t: 'h'; label?: string; title: string; depth: 0 | 1 }
  | { t: 'p' | 'q' | 'c' | 'r'; x: string }
  | { t: 'v'; l: [indent: number, text: string][] }
  | { t: 'b' }
  /** One line whose words bounce up and down; levels are -1, 0 or 1. */
  | { t: 'w'; w: [level: number, word: string][] };

export interface TextBook { title: string; author: string; blocks: Block[]; }

const NUM = '(?:[ivxlcdm]+|\\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|the first|the second|the third|the last)';
const CHAPTER = new RegExp(`^(chapter|stave|book|part|letter|act|scene|canto|volume|section)\\s+(${NUM}(?:[- ]\\w+)?)\\b\\s*[.:\u2014\u2013-]*\\s*(.*)$`, 'i');
const ROMAN = /^([IVXLC]{1,7})\.?\s*(.*)$/;
const NAMED = /^(preface|introduction|prologue|epilogue|foreword|afterword|dedication|conclusion|appendix|author['\u2019]s note|acknowledge?ments)\.?$/i;
const BREAK = /^[\s*\u00b7\u2022~#\u2014_-]+$/;

const ELISION = /^(tis|twas|twere|twill|twould|em|cos|cause|bout|til|till|change|prentice|prentices|n|ere|neath|round|gainst|pon|ave|ud|\d\ds?)\b/i;

/** Straight quotes and typewriter dashes to typographic ones; leaves already-curly text alone. */
export function smarten(s: string): string {
  s = s.replace(/-{4,}/g, '\u2014\u2014').replace(/\s*--\s*(?=[A-Za-z\u201c"'_])/g, '\u2014').replace(/--/g, '\u2014')
    .replace(/(\w) - (?=\w)/g, '$1 \u2013 ').replace(/\.\s?\.\s?\.\s?\./g, '.\u2026').replace(/\.\s?\.\s?\./g, '\u2026');
  if (!/["'`]/.test(s)) return s;
  let out = '';
  const solid = (i: number, d: number) => { let j = i + d; while (s[j] === '_') j += d; return s[j] ?? ' '; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '"' && c !== "'" && c !== '`') { out += c; continue; }
    const prev = solid(i, -1), next = solid(i, 1);
    const opens = /[\s([{\u2014\u2013\-/\u201c\u2018"']/.test(prev) && !/[\s)\]}.,;:!?]/.test(next);
    if (c === '"') out += opens ? '\u201c' : '\u201d';
    else if (c === '`') out += '\u2018';
    else out += opens && !ELISION.test(s.slice(i + 1).replace(/^_+/, '')) ? '\u2018' : '\u2019';
  }
  return out;
}

const SMALL = new Set(['a', 'an', 'the', 'and', 'but', 'or', 'nor', 'of', 'in', 'on', 'at', 'to', 'by', 'for', 'from', 'with', 'as', 'is', 'it', 'its', 'into']);
/** "MARLEY'S GHOST" to "Marley's Ghost"; mixed-case input is returned untouched. */
export function titleCase(s: string): string {
  if (/[a-z]/.test(s.replace(/\b[a-z]\b/g, ''))) return s;
  const words = s.toLowerCase().split(/(\s+|-|\u2014)/);
  return words.map((w, i) => {
    if (/^(mr|mrs|dr|st)\.?$/.test(w)) return w[0].toUpperCase() + w.slice(1);
    if (/^[ivxlc]{2,6}[.:]?$/.test(w) && !/^(mix|dim|mild|vivid|civil|livid|mill|ill|lil)$/.test(w)) return w.toUpperCase();
    if (i > 0 && i < words.length - 1 && SMALL.has(w)) return w;
    return w.replace(/^([^a-z\u00e0-\u00ff]*)([a-z\u00e0-\u00ff])/, (_, a, b) => a + b.toUpperCase());
  }).join('');
}

interface Chunk { lines: string[]; gap: number; indent: number; }

function stripGutenberg(s: string): string {
  const a = [...s.matchAll(/^\*{3}\s*START OF TH(?:E|IS) PROJECT GUTENBERG.*$/gim)].pop();
  if (a) s = s.slice(a.index! + a[0].length);
  const z = s.search(/^\*{3}\s*END OF TH(?:E|IS) PROJECT GUTENBERG/im);
  return z > 0 ? s.slice(0, z) : s;
}

const indentOf = (l: string) => l.length - l.trimStart().length;

function toChunks(text: string): Chunk[] {
  const out: Chunk[] = [];
  let cur: string[] = [], gap = 9;
  const flush = (g: number) => {
    if (cur.length) { out.push({ lines: cur, gap, indent: Math.min(...cur.map(indentOf)) }); cur = []; gap = g; }
    else gap = Math.max(gap, g);
  };
  let blanks = 0;
  for (const line of text.split('\n')) {
    if (!line.trim()) { if (cur.length) flush(0); blanks++; continue; }
    if (blanks) { gap = Math.max(gap, blanks); blanks = 0; }
    cur.push(line);
  }
  flush(0);
  return out;
}

/** `bodyOnly`: the text starts with prose, so nothing at the top is taken for a title page. */
export function parsePlainText(raw: string, fallbackTitle = 'Untitled', bodyOnly = false): TextBook {
  let text = stripGutenberg(raw.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n')).replace(/\t/g, '    ').replace(/\f/g, '\n\n\n\n').replace(/[ \u00a0]+$/gm, '');
  const declared = { title: /^Title:\s*(.+)$/m.exec(raw.slice(0, 4000))?.[1]?.trim(), author: /^Author:\s*(.+)$/m.exec(raw.slice(0, 4000))?.[1]?.trim() };

  const lines = text.split('\n').filter(l => l.trim());
  if (!lines.length) return { title: fallbackTitle, author: '', blocks: [] };
  const sorted = lines.map(l => l.length).sort((a, b) => a - b);
  const wrap = sorted[Math.floor(sorted.length * 0.8)];
  const unwrapped = sorted[Math.floor(sorted.length * 0.95)] > 130;

  // Files without blank lines between paragraphs: a first-line indent starts a paragraph.
  const blankRatio = 1 - lines.length / text.split('\n').length;
  if (!unwrapped && blankRatio < 0.03 && lines.length > 60) {
    const indented = lines.filter(l => { const n = indentOf(l); return n > 0 && n < 9; }).length / lines.length;
    if (indented > 0.02 && indented < 0.6) text = text.replace(/\n(?= {1,8}\S)/g, '\n\n');
  }
  // One paragraph per line, no blank lines between.
  if (unwrapped && blankRatio < 0.2) text = text.replace(/\n/g, '\n\n');

  // Whole-file left margin.
  const long = lines.filter(l => l.length > wrap * 0.7);
  const margin = long.length ? long.map(indentOf).sort((a, b) => a - b)[long.length >> 1] : 0;
  if (margin > 0) text = text.replace(new RegExp(`^ {1,${margin}}`, 'gm'), '');

  const chunks = toChunks(text);
  const blocks: Block[] = [];
  const clean = (s: string) => smarten(s.replace(/\s+/g, ' ').replace(/\*\*(.+?)\*\*/g, '$1').trim());
  let title = declared.title ?? '', author = declared.author ?? '', seenProse = bodyOnly;

  for (let i = 0; i < chunks.length; i++) {
    const c = chunks[i];
    const body = c.lines.map(l => l.trim());
    const joined = body.join(' ').replace(/\s+/g, ' ');

    if (/^\[(illustration|picture|image)[^\]]*\]$/i.test(joined)) continue;
    if (BREAK.test(joined) && joined.replace(/\s/g, '').length >= 3) { if (blocks.length) blocks.push({ t: 'b' }); continue; }

    const md = /^(#{1,6})\s+(.+?)\s*#*$/.exec(body[0]);
    if (md) {
      if (!title && md[1].length === 1 && !seenProse) title = clean(md[2]);
      else blocks.push({ t: 'h', title: clean(md[2]), depth: md[1].length <= 2 ? 0 : 1 });
      const rest = body.slice(1).join(' ');
      if (rest) blocks.push({ t: 'p', x: clean(rest) });
      continue;
    }

    if (/^(table of )?contents\.?$/i.test(body[0])) {
      // Skip the printed contents: short entries up to the next big gap.
      if (body.length > 1) continue;
      let j = i + 1;
      while (j < chunks.length && chunks[j].gap < 3 && Math.max(...chunks[j].lines.map(l => l.trim().length)) < 90) j++;
      if (j > i + 1) i = j - 1;
      else if (chunks[j]) i = j;
      continue;
    }

    const heading = joined.length < 110 && c.lines.length <= 4 ? readHeading(body, c, chunks[i + 1]) : null;
    if (heading) {
      if (heading.used) i++;
      blocks.push(heading.block);
      continue;
    }

    const w = Math.max(...body.map(l => l.length));
    const rel = c.indent;
    // Title-page matter before any prose.
    if (!seenProse && !blocks.length && w < 70 && c.lines.length <= 4 && !/[.!?]["\u201d]?$/.test(joined)) {
      const by = /^(?:_?by_?|written by)\s+(.+)$/i.exec(joined);
      if (by) { author ||= titleCase(clean(by[1].replace(/_/g, ''))); continue; }
      if (!title) { title = titleCase(clean(joined.replace(/_/g, ''))); continue; }
      if (c.gap >= 1 && joined.toLowerCase().replace(/\W/g, '') === title.toLowerCase().replace(/\W/g, '')) continue;
    }

    if (!unwrapped && c.lines.length === 1 && rel >= 8 && w < wrap * 0.8) {
      blocks.push({ t: rel > wrap * 0.42 && rel + w > wrap * 0.85 ? 'r' : 'c', x: clean(joined) });
      continue;
    }
    const shortLines = body.filter((l, k) => k === body.length - 1 || l.length < wrap * 0.8).length === body.length;
    const indented = c.lines.every(l => indentOf(l) >= 2);
    if (!unwrapped && c.lines.length >= 2 && shortLines && (indented || (c.lines.length >= 3 && w < wrap * 0.78))) {
      const line: [number, string][] = c.lines.map(l => [Math.min(6, Math.round((indentOf(l) - rel) / 2)), clean(l)]);
      // smarten() works per line; a verse line that opens inside a quotation keeps its own marks.
      const prev = blocks[blocks.length - 1];
      if (prev?.t === 'v' && c.gap <= 1) { prev.l.push([0, ''], ...line); } else blocks.push({ t: 'v', l: line });
      seenProse = true;
      continue;
    }
    const last = blocks[blocks.length - 1];
    if (c.gap >= 2 && c.gap <= 4 && seenProse && last?.t === 'p' && rel < 4 && !unwrapped && blankRatio < 0.45) blocks.push({ t: 'b' });
    seenProse = true;
    blocks.push({ t: rel >= 4 && !unwrapped ? 'q' : 'p', x: clean(joined) });
  }
  while (blocks.length && blocks[blocks.length - 1].t === 'b') blocks.pop();
  return { title: title || fallbackTitle, author, blocks };
}

function readHeading(body: string[], c: Chunk, next: Chunk | undefined): { block: Block; used: boolean } | null {
  const first = body[0].replace(/_/g, '');
  const tidy = (s: string) => titleCase(smarten(s.replace(/_/g, '').replace(/\s+/g, ' ').trim())).replace(/(?<!\b(?:Mr|Mrs|Dr|St|etc))\.$/, '');
  const caps = (s: string) => s === s.toUpperCase() && /[A-Z]{2}/.test(s);
  const titleFromNext = () => {
    if (!next || next.lines.length > 3 || next.gap > 2) return '';
    const t = next.lines.map(l => l.trim()).join(' ');
    return t.length < 110 && (caps(t) || (next.indent >= 8 && !/[.!?]$/.test(t))) ? tidy(t) : '';
  };
  let m = CHAPTER.exec(first);
  if (m && c.gap >= 1 && !/[a-z]{3,}.*[,;]$/.test(first)) {
    const label = tidy(`${m[1]} ${m[2]}`);
    let title = tidy([m[3], ...body.slice(1)].filter(Boolean).join(' '));
    let used = false;
    if (!title) { title = titleFromNext(); used = !!title; }
    return { block: { t: 'h', label: title ? label : undefined, title: title || label, depth: 0 }, used };
  }
  if (NAMED.test(first) && body.length === 1) return { block: { t: 'h', title: tidy(first), depth: 0 }, used: false };
  m = ROMAN.exec(first);
  if (m && c.gap >= 2 && (first === m[1] || first[m[1].length] === '.')) {
    const own = [m[2], ...body.slice(1)].filter(Boolean).join(' ');
    if (!own) {
      const t = titleFromNext();
      return t ? { block: { t: 'h', label: m[1], title: t, depth: 0 }, used: true } : { block: { t: 'h', title: m[1], depth: 1 }, used: false };
    }
    if (caps(own)) return { block: { t: 'h', label: m[1], title: tidy(own), depth: 0 }, used: false };
  }
  const joined = body.join(' ');
  if (c.gap >= 3 && caps(joined) && joined.length > 3 && joined.length < 70 && !/["\u201c!?]/.test(joined)) return { block: { t: 'h', title: tidy(joined), depth: 0 }, used: false };
  return null;
}
