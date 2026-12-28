import type { Settings, TocEntry, UIActions } from '../core/contracts';
import { el, narrow, setText } from './dom';
import { createDrawer, type Drawer } from './drawer';
import { chapterIndex, plural } from './format';
import { icon } from './icons';

/* ---------- contents ---------- */
export interface ContentsDrawer extends Drawer {
  setToc(toc: TocEntry[]): void;
  setBookmarks(pages: number[]): void;
  setPage(page: number): void;
}

export function createContentsDrawer(goTo: (page: number) => void): ContentsDrawer {
  const drawer = createDrawer('Contents', 'drawer-contents');
  let toc: TocEntry[] = [];
  let marks: number[] = [];
  let page = 0;
  let entries: HTMLElement[] = [];
  const marksList = el('ul', { class: 'marks' });
  const marksWrap = el('section', { class: 'marks-wrap', 'aria-label': 'Bookmarks' }, marksList);
  const list = el('ol', { class: 'toc' });
  const empty = el('p', { class: 'empty' }, 'This book didn’t come with a table of contents. Use the line below the page to move around, or press B to mark a place.');
  drawer.body.append(marksWrap, list, empty);

  const pick = (p: number) => { goTo(p); drawer.close(); };
  const line = (title: string, p: number, extra?: Node) => el('button', { class: 'toc-line', type: 'button', onclick: () => pick(p) },
    extra, el('span', { class: 'toc-title' }, title), el('span', { class: 'toc-page' }, p === 0 ? 'Cover' : String(p)));

  const renderMarks = () => {
    marksWrap.hidden = !marks.length;
    marksList.replaceChildren(...marks.map((p) => {
      const i = chapterIndex(toc, p);
      return el('li', {}, line(i >= 0 ? toc[i].title : 'Bookmark', p, icon('ribbon')));
    }));
  };
  const markCurrent = (scroll: boolean) => {
    const at = chapterIndex(toc, page);
    entries.forEach((e, i) => { if (i === at) e.setAttribute('aria-current', 'true'); else e.removeAttribute('aria-current'); });
    if (scroll && at >= 0) entries[at].scrollIntoView({ block: 'center' });
  };

  drawer.onOpen = () => markCurrent(true);
  return Object.assign(drawer, {
    setToc(next: TocEntry[]) {
      toc = next;
      const top = Math.min(...toc.map((t) => t.depth), 9);
      entries = toc.map((t) => { const b = line(t.title, t.page); b.dataset.depth = String(Math.min(3, t.depth - top)); return b; });
      list.replaceChildren(...entries.map((e) => el('li', {}, e)));
      list.hidden = !toc.length; empty.hidden = toc.length > 0;
      renderMarks(); markCurrent(false);
    },
    setBookmarks(next: number[]) {
      const sorted = [...next].sort((a, b) => a - b);
      if (sorted.join() === marks.join()) return;
      marks = sorted; renderMarks();
    },
    setPage(p: number) { if (p === page) return; page = p; if (drawer.isOpen) markCurrent(false); },
  });
}

/* ---------- search inside the book ---------- */
export interface SearchDrawer extends Drawer { reset(): void; focusField(): void; }

export function createSearchDrawer(search: UIActions['search'], goTo: (page: number) => void): SearchDrawer {
  const drawer = createDrawer('Search', 'drawer-search');
  let token = 0, debounce = 0, current = -1, asked = '';
  let hits: { page: number; node: HTMLElement }[] = [];
  const field = el('input', { type: 'search', class: 'field', placeholder: 'A word or a phrase', 'aria-label': 'Search in this book', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
  const status = el('p', { class: 'search-status', role: 'status' });
  const list = el('ul', { class: 'hits' });
  drawer.body.append(el('div', { class: 'search search-sticky' }, icon('search'), field), status, list);

  const mark = (text: string, query: string): Node => {
    const out = document.createDocumentFragment();
    const hay = text.toLocaleLowerCase(), q = query.toLocaleLowerCase();
    // Lower-casing can change length in a few scripts; then the offsets lie, so skip highlighting.
    if (hay.length !== text.length) { out.append(text); return out; }
    let at = 0;
    for (let i = hay.indexOf(q); i >= 0; i = hay.indexOf(q, at)) {
      out.append(text.slice(at, i), el('mark', {}, text.slice(i, i + q.length)));
      at = i + q.length;
    }
    out.append(text.slice(at));
    return out;
  };

  const select = (i: number, go = true) => {
    if (!hits.length) return;
    current = (i + hits.length) % hits.length;
    hits.forEach((h, k) => { if (k === current) h.node.setAttribute('aria-current', 'true'); else h.node.removeAttribute('aria-current'); });
    hits[current].node.scrollIntoView({ block: 'nearest' });
    if (go) goTo(hits[current].page);
  };

  const run = async () => {
    clearTimeout(debounce);
    const q = field.value.trim();
    const mine = ++token;
    if (q.length < 2) { asked = ''; hits = []; current = -1; list.replaceChildren(); setText(status, ''); return; }
    asked = q;
    setText(status, 'Looking through the pages');
    let found: { page: number; snippet: string }[] = [];
    let failed = false;
    try { found = await search(q); } catch { failed = true; }
    if (mine !== token) return;
    current = -1;
    hits = found.map((r, i) => ({
      page: r.page,
      node: el('button', { class: 'hit', type: 'button', onclick: () => { select(i); if (narrow.matches) drawer.close(); } },
        el('span', { class: 'hit-page' }, r.page === 0 ? 'Cover' : `Page ${r.page}`), el('span', { class: 'hit-text' }, mark(r.snippet, q))),
    }));
    list.replaceChildren(...hits.map((h) => el('li', {}, h.node)));
    setText(status, failed ? 'The search stopped partway. Try it once more.'
      : hits.length ? plural(hits.length, 'result')
        : `“${q}” isn’t in this book. If its pages are scans, there may be no text to search.`);
  };

  field.addEventListener('input', () => { clearTimeout(debounce); debounce = window.setTimeout(run, 280); });
  field.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (field.value.trim() !== asked) void run(); else select(current + (e.shiftKey ? -1 : 1));
    }
    if (e.key === 'ArrowDown') { e.preventDefault(); hits[0]?.node.focus(); }
  });
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const i = hits.findIndex((h) => h.node === document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === 'ArrowUp' && i === 0) field.focus(); else hits[i + (e.key === 'ArrowDown' ? 1 : -1)]?.node.focus();
  });

  return Object.assign(drawer, {
    reset() { field.value = ''; void run(); },
    focusField() { drawer.open(field); field.select(); },
  });
}

/* ---------- settings ---------- */
export interface SettingsDrawer extends Drawer { set(s: Settings): void; }

const FIRE_WORDS: [number, string][] = [[0.15, 'Embers'], [0.6, 'Low'], [1.1, 'Steady'], [1.35, 'High'], [9, 'Roaring']];
const SHORTCUTS: [string[], string][] = [
  [['←', '→'], 'Turn the page'],
  [['Home', 'End'], 'First or last page'],
  [['H'], 'Hide or show the controls'],
  [['L'], 'Large text, one page at a time'],
  [['Scroll'], 'Zoom in or out at the cursor'],
  [['Space'], 'Move down, then turn'],
  [['+', '−', '0'], 'Closer, further, fit'],
  [['B'], 'Bookmark this page'],
  [['T'], 'Contents'],
  [['F'], 'Search'],
  [['M'], 'Sound on or off'],
  [['O'], 'Add a book'],
  [['Esc'], 'Step back'],
];

export function createSettingsDrawer(change: UIActions['setting'], fullscreen: HTMLElement | null): SettingsDrawer {
  const drawer = createDrawer('Settings', 'drawer-settings');
  const sync: ((s: Settings) => void)[] = [];

  const slider = (key: 'volume' | 'fire' | 'wind' | 'music' | 'stoke' | 'paperWarmth', label: string, max: number, words: (v: number) => string) => {
    const out = el('output', { class: 'slider-value' });
    const input = el('input', { type: 'range', class: 'range', min: 0, max, step: 0.01, 'aria-label': label });
    const show = (v: number) => {
      input.style.setProperty('--fill', String(v / max));
      const w = words(v);
      setText(out, w); input.setAttribute('aria-valuetext', w);
    };
    input.addEventListener('input', () => { const v = Number(input.value); show(v); change(key, v); });
    sync.push((s) => { if (Math.abs(Number(input.value) - s[key]) > 0.006) input.value = String(s[key]); show(s[key]); });
    return el('div', { class: 'slider' }, el('span', { class: 'slider-label', 'aria-hidden': 'true' }, label), out, input);
  };
  const toggle = (key: 'muted' | 'reducedMotion', label: string, invert = false) => {
    const input = el('input', { type: 'checkbox', role: 'switch', class: 'switch' });
    input.addEventListener('change', () => change(key, input.checked !== invert));
    sync.push((s) => { input.checked = s[key] !== invert; });
    return el('label', { class: 'toggle' }, label, input);
  };
  const pct = (v: number) => (v < 0.005 ? 'Off' : `${Math.round(v * 100)}%`);
  const group = (title: string, ...kids: (Node | null)[]) => el('section', { class: 'group' }, el('h3', {}, title), ...kids);

  const radios = (['auto', 'low', 'medium', 'high', 'ultra'] as const).map((q) => {
    const input = el('input', { type: 'radio', name: 'hearth-quality', value: q });
    input.addEventListener('change', () => change('quality', q));
    sync.push((s) => { input.checked = s.quality === q; });
    return el('label', {}, input, el('span', {}, q === 'medium' ? 'Mid' : q[0].toUpperCase() + q.slice(1)));
  });

  drawer.body.append(
    group('Fire', slider('stoke', 'Size', 1.5, (v) => FIRE_WORDS.find(([m]) => v < m)![1])),
    group('Sound', toggle('muted', 'Play sounds', true),
      slider('volume', 'Everything', 1, pct), slider('fire', 'Fire', 1, pct), slider('wind', 'Wind outside', 1, pct), slider('music', 'Music', 1, pct)),
    group('Page', slider('paperWarmth', 'Paper', 1, (v) => (v < 0.2 ? 'White' : v < 0.45 ? 'Ivory' : v < 0.75 ? 'Cream' : 'Candlelit'))),
    group('Picture', el('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'Picture quality' }, ...radios),
      el('p', { class: 'note' }, 'Auto keeps things smooth on this machine.'),
      toggle('reducedMotion', 'Less movement'), fullscreen),
    el('section', { class: 'group group-keys' }, el('h3', {}, 'Keyboard'), el('dl', { class: 'keys' },
      ...SHORTCUTS.map(([keys, what]) => el('div', {}, el('dt', {}, ...keys.map((k) => el('kbd', {}, k))), el('dd', {}, what))))),
    group('Credits', el('p', { class: 'note' }, 'Models, textures and skies by Poly Haven, CC0. Type is Goudy Bookletter 1911 by Barry Schwartz and Alegreya Sans by Juan Pablo del Peral, under the Open Font License.')),
  );
  return Object.assign(drawer, { set(s: Settings) { for (const f of sync) f(s); } });
}
