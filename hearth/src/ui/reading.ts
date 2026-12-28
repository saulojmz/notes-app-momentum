import type { BookRecord, ReaderState, TocEntry, UIActions } from '../core/contracts';
import { el, once, setAttr, setText } from './dom';
import { chapterIndex, lastPageOf, spreadText } from './format';
import { icon, swapIcon } from './icons';

const STILL_MS = 2500;
const ZOOMS = [1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

export interface ReadingChrome {
  node: HTMLElement;
  topRight: HTMLElement;
  /** Hides and shows every other control. It lives outside them and is always on screen while a book is open. */
  toggle: HTMLElement;
  setHidden(on: boolean): void;
  toggleControls(): void;
  /** Show the controls and restart the stillness timer. */
  wake(): void;
  /** The mouse moved at `y` (0 top, 1 bottom): brings the controls back, unless that would cover an enlarged page being read. */
  stir(y: number): void;
  hush(): void;
  setActive(on: boolean): void;
  setReader(s: ReaderState, book: BookRecord | null): void;
  setToc(toc: TocEntry[]): void;
  zoomBy(dir: 1 | -1 | 0): void;
  setLargeText(on: boolean): void;
  toggleBookmark(): void;
  editPage(): void;
  escape(): boolean;
  readonly page: number;
}

export function createReadingChrome(actions: UIActions, opts: {
  openContents(): void; openSearch(): void; openSettings(): void; fullscreen: HTMLElement | null;
  held(): boolean; onFirstRead(): void; onPage(page: number): void;
}): ReadingChrome {
  let active = false, reading = false, awake = false, scrubbing = false;
  let timer = 0, stirTimer = 0, stirred = false, hidden = false;
  let left: number | null = null, right: number | null = null, last = 1, zoom = 1, page = 0;
  let marks: number[] = [], toc: TocEntry[] = [], marksKey = '';

  const btn = (label: string, ic: Parameters<typeof icon>[0], onclick: () => void, cls = '') =>
    el('button', { class: `btn btn-icon ${cls}`, type: 'button', 'aria-label': label, 'data-tip': label, onclick }, icon(ic));

  const bookmark = btn('Bookmark', 'ribbon', () => toggleBookmark(), 'btn-ribbon');
  const largeText = btn('Large text', 'type', () => actions.setting('largeText', largeText.getAttribute('aria-pressed') !== 'true'), 'btn-toggle');
  largeText.setAttribute('aria-pressed', 'false');
  const zoomOut = btn('Move back', 'minus', () => zoomBy(-1), 'btn-step');
  const zoomIn = btn('Look closer', 'plus', () => zoomBy(1), 'btn-step');
  const zoomReset = el('button', { class: 'btn btn-zoom', type: 'button', 'aria-label': 'Fit the page', 'data-tip': 'Fit the page', onclick: () => { if (largeText.getAttribute('aria-pressed') === 'true') actions.setting('largeText', false); zoomBy(0); } }, '100%');

  const topLeft = el('div', { class: 'tray corner corner-left', 'data-cap': true },
    el('button', { class: 'btn', type: 'button', onclick: () => actions.closeBook() }, icon('back'), el('span', {}, 'Close book')));
  const topRight = el('div', { class: 'tray corner corner-right', 'data-cap': true },
    btn('Contents', 'contents', opts.openContents), btn('Search', 'search', opts.openSearch), bookmark,
    el('span', { class: 'rule' }), largeText, zoomOut, zoomReset, zoomIn, el('span', { class: 'rule rule-wide' }),
    opts.fullscreen, btn('Settings', 'settings', opts.openSettings));

  const range = el('input', { type: 'range', class: 'scrub', min: 0, max: 1, step: 1, value: '0', 'aria-label': 'Page' });
  const ticks = el('div', { class: 'ticks', 'aria-hidden': 'true' });
  const slipPage = el('span', { class: 'scrub-page' });
  const slipChapter = el('span', { class: 'scrub-chapter' });
  const slip = el('div', { class: 'slip scrub-slip', 'aria-hidden': 'true', hidden: true }, slipPage, slipChapter);
  const track = el('div', { class: 'track' }, ticks, range, slip);
  const where = el('button', { class: 'btn where', type: 'button', 'data-tip': 'Go to a page', onclick: () => editPage() });
  const jump = el('input', { class: 'field jump', inputmode: 'numeric', pattern: '[0-9]*', 'aria-label': 'Go to page', autocomplete: 'off' });
  const jumpForm = el('form', { class: 'jump-form', hidden: true, novalidate: true }, el('span', { 'aria-hidden': 'true' }, 'Go to page'), jump);
  const chapter = el('span', { class: 'chapter' });
  const live = el('span', { class: 'sr-only', 'aria-live': 'polite' });
  const bottom = el('div', { class: 'tray desk', 'data-cap': true, role: 'group', 'aria-label': 'Pages' },
    btn('Previous page', 'left', () => actions.prev(), 'desk-prev'), el('div', { class: 'desk-where' }, where, jumpForm), track, chapter,
    btn('Next page', 'right', () => actions.next(), 'desk-next'));

  const node = el('div', { class: 'reading' }, topLeft, topRight, bottom, live);

  const toggleText = el('span', {});
  const toggle = el('button', { class: 'btn controls-toggle', type: 'button', 'data-cap': true, onclick: () => toggleControls() }, toggleText, icon('eye'));
  // The button always does what it says: what matters is whether the controls are on screen now, not why they went.
  const toggleControls = () => {
    if (hidden) actions.setting('hideControls', false);
    else if (awake) actions.setting('hideControls', true);
    else wake();
  };

  /* ----- stillness ----- */
  const held = () => scrubbing || opts.held() || !jumpForm.hidden || node.querySelector(':focus-visible') !== null;
  const apply = () => {
    const show = active && reading && awake && !hidden;
    node.classList.toggle('is-awake', show);
    // Faded controls stay reachable by Tab, which wakes them; hidden ones must not catch the focus.
    for (const t of [topLeft, topRight, bottom]) t.inert = hidden;
    toggle.classList.toggle('is-quiet', !show);
    const label = show ? 'Hide controls' : 'Show controls';
    if (toggle.dataset.tip !== label) { swapIcon(toggle, show ? 'eyeOff' : 'eye'); setText(toggleText, show ? 'Hide controls' : ''); setAttr(toggle, 'aria-label', label); setAttr(toggle, 'data-tip', label); }
    document.documentElement.classList.toggle('hearth-still', active && reading && !awake && !stirred);
  };
  const arm = () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => { if (held()) arm(); else hush(); }, STILL_MS);
  };
  const wake = () => { if (!active || !reading) return; if (!awake) { awake = true; apply(); } arm(); };
  const hush = () => { clearTimeout(timer); awake = false; apply(); };

  /* ----- page line ----- */
  const place = (p: number) => {
    const f = last ? p / last : 0;
    range.style.setProperty('--fill', String(f));
    slip.style.setProperty('--at', String(f));
  };
  const setPageUi = () => {
    page = Math.max(left ?? 0, right ?? 0);
    const text = spreadText(left, right, last);
    setText(where, text);
    if (live.textContent !== text) live.textContent = text;
    const c = chapterIndex(toc, page);
    setText(chapter, c >= 0 ? toc[c].title : '');
    if (!scrubbing) { range.value = String(page); place(page); setAttr(range, 'aria-valuetext', text); }
    const on = marks.some((m) => m === left || m === right);
    setAttr(bookmark, 'aria-pressed', String(on));
    setAttr(bookmark, 'data-tip', on ? 'Remove bookmark' : 'Bookmark');
    opts.onPage(page);
  };
  const drawTicks = () => {
    const at = (p: number, cls: string) => { const t = el('span', { class: cls }); t.style.setProperty('--at', String(last ? p / last : 0)); return t; };
    const tops = toc.filter((t) => t.depth === Math.min(...toc.map((x) => x.depth)) && t.page > 0 && t.page <= last);
    ticks.replaceChildren(...(tops.length <= 60 ? tops.map((t) => at(t.page, 'tick')) : []), ...marks.map((m) => at(m, 'tick tick-mark')));
  };
  const scrubText = () => {
    const p = Number(range.value);
    place(p);
    const label = p === 0 ? 'Cover' : `Page ${p}`;
    setText(slipPage, label);
    const c = chapterIndex(toc, p);
    setText(slipChapter, c >= 0 ? toc[c].title : '');
    slipChapter.hidden = c < 0;
    setAttr(range, 'aria-valuetext', label);
    slip.hidden = false;
    // Keep the slip inside the window near either end of the line.
    slip.style.setProperty('--nudge', '0px');
    const r = slip.getBoundingClientRect();
    const n = r.left < 12 ? 12 - r.left : r.right > innerWidth - 12 ? innerWidth - 12 - r.right : 0;
    slip.style.setProperty('--nudge', `${n}px`);
  };
  range.addEventListener('pointerdown', () => { scrubbing = true; });
  range.addEventListener('input', () => { if (scrubbing) scrubText(); });
  range.addEventListener('change', () => { actions.goToPage(Number(range.value)); endScrub(); });
  const endScrub = () => { if (!scrubbing) return; scrubbing = false; slip.hidden = true; range.blur(); arm(); };
  range.addEventListener('pointerup', () => setTimeout(endScrub));
  range.addEventListener('pointercancel', () => { endScrub(); setPageUi(); });

  /* ----- typed page ----- */
  const editPage = () => {
    where.hidden = true; jumpForm.hidden = false;
    jump.value = String(page || ''); wake(); jump.focus(); jump.select();
  };
  const endEdit = () => { if (jumpForm.hidden) return; jumpForm.hidden = true; where.hidden = false; arm(); };
  jumpForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = parseInt(jump.value, 10);
    if (Number.isFinite(n)) actions.goToPage(Math.min(last, Math.max(0, n)));
    jump.blur();
  });
  jump.addEventListener('blur', endEdit);

  const zoomBy = (dir: 1 | -1 | 0) => {
    const next = dir === 0 ? 1 : dir > 0 ? ZOOMS.find((z) => z > zoom + 0.01) ?? zoom : [...ZOOMS].reverse().find((z) => z < zoom - 0.01) ?? zoom;
    if (Math.abs(next - zoom) > 0.001) actions.setZoom(next);
  };
  const toggleBookmark = () => {
    const on = marks.find((m) => m === left || m === right);
    actions.toggleBookmark(on ?? left ?? right ?? 0);
    wake();
  };

  let was = '';
  return {
    stir(y: number) {
      if (!hidden && (zoom <= 1.01 || y < 0.09 || y > 0.91 || opts.held())) { wake(); return; }
      clearTimeout(stirTimer);
      stirTimer = window.setTimeout(() => { stirred = false; apply(); }, STILL_MS);
      if (!stirred) { stirred = true; apply(); }
    },
    setLargeText(on: boolean) { largeText.setAttribute('aria-pressed', String(on)); },
    setHidden(on: boolean) { if (on === hidden) return; hidden = on; if (on) { if (!jumpForm.hidden) jump.blur(); hush(); } else wake(); apply(); },
    node, topRight, toggle, toggleControls, wake, hush, zoomBy, toggleBookmark, editPage,
    get page() { return page; },
    escape() { if (jumpForm.hidden) return false; jump.blur(); return true; },
    setActive(on) { active = on; if (!on) hush(); else if (reading) wake(); apply(); },
    setReader(s, book) {
      const now = s.phase === 'reading';
      const n = book ? lastPageOf(book) : Math.max(1, s.pageCount - 1);
      const zoomed = Math.abs(s.zoom - zoom) > 0.004;
      const bm = book ? book.bookmarks.join() : '';
      const key = `${s.left}|${s.right}|${n}|${bm}|${book?.id}`;
      if (key !== was) {
        was = key; left = s.left; right = s.right;
        if (n !== last || bm !== marksKey) { last = n; marksKey = bm; marks = book ? [...book.bookmarks] : []; range.max = String(last); drawTicks(); }
        setPageUi();
      }
      if (zoomed || !zoomReset.dataset.set) {
        if (zoom <= 1.01 && s.zoom > 1.01 && !held()) hush();
        zoom = s.zoom; zoomReset.dataset.set = '1';
        setText(zoomReset, `${Math.round(zoom * 100)}%`);
        zoomOut.disabled = zoom <= ZOOMS[0] + 0.01; zoomIn.disabled = zoom >= ZOOMS[ZOOMS.length - 1] - 0.01;
      }
      if (now !== reading) {
        reading = now;
        if (now) { wake(); if (active && once('reading')) opts.onFirstRead(); } else hush();
      }
    },
    setToc(next) { toc = next; drawTicks(); setPageUi(); },
  };
}
