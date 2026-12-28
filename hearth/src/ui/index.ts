import type { BookRecord, ImportProgress, Settings, TocEntry, UI, UIActions, ViewName } from '../core/contracts';
import '../app.css';
import { paintCover } from './cover';
import { coarse, el, narrow, once, setAttr, setText } from './dom';
import type { Drawer } from './drawer';
import { createEmber } from './ember';
import { loadFonts } from './fonts';
import { isInProgress, lastPageOf, plural, progressText } from './format';
import { icon, swapIcon } from './icons';
import { createLibraryDrawer } from './library';
import { createContentsDrawer, createSearchDrawer, createSettingsDrawer } from './panels';
import { createReadingChrome } from './reading';
import { rug } from './rug';
import { guessRows, step } from './shelfgrid';

const ACCEPT = ['.pdf', '.txt', '.md'];
const DEFAULTS: Settings = { muted: false, volume: 0.8, fire: 0.8, wind: 0.4, music: 0, stoke: 1, paperWarmth: 0.5, largeText: false, quality: 'auto', reducedMotion: false };

export interface HearthUI extends UI {
  /** Optional: the shelf's real row layout (top to bottom), so up/down arrows land on the book above or below. */
  setShelfRows(rows: string[][]): void;
}

export function createUI(actions: UIActions): HearthUI {
  void loadFonts().then(() => { labelKey = ''; });
  const life = new AbortController();
  const on = <K extends keyof WindowEventMap>(type: K, fn: (e: WindowEventMap[K]) => void, capture = false) =>
    window.addEventListener(type, fn, { capture, signal: life.signal, passive: false });

  let view: ViewName = 'home';
  let entered = false, ready = false, dragging = false;
  let books: BookRecord[] = [];
  let settings: Settings = { ...DEFAULTS };
  let shelfFocus: string | null = null;
  let shelfRows: string[][] | null = null;
  let current: BookRecord | null = null;
  let bookId: string | null = null;

  const setting = <K extends keyof Settings>(key: K, value: Settings[K]) => {
    settings = { ...settings, [key]: value };
    renderSettings();
    actions.setting(key, value);
  };

  /* ---------- adding books ---------- */
  const picker = el('input', { type: 'file', multiple: true, accept: '.pdf,.txt,.md,application/pdf,text/plain,text/markdown', hidden: true, tabindex: '-1', 'aria-hidden': 'true' });
  const addBook = () => { hideHint(); picker.click(); };
  picker.addEventListener('change', () => { take([...(picker.files ?? [])]); picker.value = ''; });
  const take = (files: File[]) => {
    if (!files.length || !entered) return;
    const good = files.filter((f) => ACCEPT.some((x) => f.name.toLowerCase().endsWith(x)) || f.type === 'application/pdf');
    const bad = files.filter((f) => !good.includes(f));
    if (bad.length) toast(bad.length === 1 ? `Hearth reads PDF, TXT and Markdown, so “${bad[0].name}” was left out.` : `Hearth reads PDF, TXT and Markdown, so ${plural(bad.length, 'file')} were left out.`, 'error');
    if (good.length) { hideHint(); actions.importFiles(good); }
  };

  /* ---------- fullscreen ---------- */
  const doc = document as Document & { webkitFullscreenEnabled?: boolean; webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
  const canFull = Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled);
  const isFull = () => Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  const fullButtons: HTMLElement[] = [];
  const toggleFull = () => {
    const root = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      if (isFull()) void (doc.exitFullscreen ? doc.exitFullscreen() : doc.webkitExitFullscreen?.());
      else void (root.requestFullscreen ? root.requestFullscreen() : root.webkitRequestFullscreen?.())?.catch?.(() => {});
    } catch { /* refused by the host */ }
  };
  const fullButton = (labelled = false): HTMLElement | null => {
    if (!canFull) return null;
    const b = labelled
      ? el('button', { class: 'btn btn-line only-narrow', type: 'button', onclick: toggleFull }, icon('expand'), 'Fill the screen')
      : el('button', { class: 'btn btn-icon btn-full', type: 'button', 'aria-label': 'Fill the screen', 'data-tip': 'Fill the screen', onclick: toggleFull }, icon('expand'));
    fullButtons.push(b);
    return b;
  };
  const syncFull = () => {
    const full = isFull();
    document.documentElement.classList.toggle('is-fullscreen', full || matchMedia('(display-mode: fullscreen)').matches);
    for (const b of fullButtons) {
      swapIcon(b, full ? 'compress' : 'expand');
      const label = full ? 'Leave full screen' : 'Fill the screen';
      if (b.classList.contains('btn-icon')) { setAttr(b, 'aria-label', label); setAttr(b, 'data-tip', label); } else b.lastChild!.textContent = label;
    }
  };
  for (const t of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(t, syncFull, { signal: life.signal });
  on('resize', syncFull);

  /* ---------- drawers ---------- */
  const goTo = (p: number) => actions.goToPage(p);
  const library = createLibraryDrawer(actions, addBook);
  const contents = createContentsDrawer(goTo);
  const search = createSearchDrawer((q) => actions.search(q), goTo);
  const settingsPanel = createSettingsDrawer(setting, fullButton(true));
  const drawers: Drawer[] = [library, contents, search, settingsPanel];
  const openDrawer = () => drawers.find((d) => d.isOpen);
  const show = (d: Drawer, focus?: () => void) => {
    hideHint();
    if (d.isOpen && !focus) { d.close(); return; }
    for (const o of drawers) if (o !== d) o.close();
    if (focus) focus(); else d.open();
    root.classList.add('has-drawer');
    stage.inert = narrow.matches;
  };
  for (const d of drawers) { const was = d.onClose; d.onClose = () => { was?.(); root.classList.remove('has-drawer'); stage.inert = false; stale = true; reading.wake(); }; }

  /* ---------- shared top-right buttons ---------- */
  const iconBtn = (label: string, ic: Parameters<typeof icon>[0], onclick: () => void) =>
    el('button', { class: 'btn btn-icon', type: 'button', 'aria-label': label, 'data-tip': label, onclick }, icon(ic));
  const soundButtons: HTMLElement[] = [];
  const soundButton = () => { const b = iconBtn('Turn sound off', 'sound', () => setting('muted', !settings.muted)); soundButtons.push(b); return b; };
  const corner = () => el('div', { class: 'tray corner corner-right', 'data-cap': true }, soundButton(), iconBtn('Settings', 'settings', () => show(settingsPanel)), fullButton());

  /* ---------- home ---------- */
  const contCover = el('canvas', { class: 'cover', 'aria-hidden': 'true' });
  const contTitle = el('span', { class: 'continue-title' });
  const contPage = el('span', { class: 'continue-page' });
  const cont = el('button', { class: 'slip continue', type: 'button', hidden: true, 'data-cap': true, onclick: () => { const b = inProgress(); if (b) actions.openBook(b.id); } },
    contCover, el('span', { class: 'continue-text' }, el('span', { class: 'continue-label' }, 'Continue'), contTitle, contPage), el('span', { class: 'continue-ribbon', 'aria-hidden': 'true' }));
  const home = el('div', { class: 'view home' },
    el('h1', { class: 'plate corner-left' }, el('span', {}, 'Hearth')), corner(),
    el('div', { class: 'foot' }, cont,
      el('div', { class: 'tray', 'data-cap': true },
        el('button', { class: 'btn', type: 'button', onclick: () => actions.goto('shelf') }, icon('shelf'), 'Bookshelf'),
        el('span', { class: 'rule' }),
        el('button', { class: 'btn', type: 'button', onclick: addBook }, icon('plus'), 'Add a book'))));

  const inProgress = () => books.filter((b) => b.lastOpenedAt && isInProgress(b)).sort((a, b) => b.lastOpenedAt! - a.lastOpenedAt!)[0];
  let contId = '';
  const renderContinue = () => {
    const b = inProgress();
    cont.hidden = !b;
    if (!b) return;
    setText(contTitle, b.title);
    setText(contPage, progressText(b));
    setAttr(cont, 'aria-label', `Continue ${b.title}, page ${b.lastPage}`);
    if (contId !== b.id) { contId = b.id; contCover.style.backgroundColor = b.accent; void paintCover(contCover, b.cover, 76, b.aspect); }
  };

  /* ---------- shelf ---------- */
  const shelfEmpty = el('div', { class: 'slip shelf-empty', 'data-cap': true, hidden: true },
    el('p', { class: 'shelf-empty-title' }, 'Nothing on the shelf yet'),
    el('p', {}, 'Add a PDF or a text file and it will be bound and put here.'),
    el('button', { class: 'btn btn-ink', type: 'button', onclick: addBook }, icon('plus'), 'Add a book'));
  const shelf = el('div', { class: 'view shelf' },
    el('div', { class: 'tray corner corner-left', 'data-cap': true }, el('button', { class: 'btn', type: 'button', onclick: () => actions.goto('home') }, icon('back'), el('span', {}, 'Fireside'))),
    corner(), shelfEmpty,
    el('div', { class: 'foot foot-shelf' }, el('div', { class: 'tray', 'data-cap': true },
      el('button', { class: 'btn', type: 'button', onclick: () => show(library) }, icon('search'), 'All books'),
      el('span', { class: 'rule' }),
      el('button', { class: 'btn', type: 'button', onclick: addBook }, icon('plus'), 'Add a book'))));

  const labelTitle = el('span', { class: 'label-title' });
  const labelAuthor = el('span', { class: 'label-author' });
  const labelMeta = el('span', { class: 'label-meta' });
  const label = el('div', { class: 'slip label', 'aria-hidden': 'true' }, labelTitle, labelAuthor, labelMeta);
  const spoken = el('span', { class: 'sr-only', 'aria-live': 'polite' });
  let labelW = 0, labelH = 0, labelKey = '';

  /* ---------- hint ---------- */
  const hint = el('p', { class: 'hint', 'aria-hidden': 'true' });
  let hintTimer = 0;
  const showHint = (text: string) => {
    hint.textContent = text; hint.classList.add('is-on');
    clearTimeout(hintTimer); hintTimer = window.setTimeout(hideHint, 9000);
  };
  function hideHint() { clearTimeout(hintTimer); hint.classList.remove('is-on'); }

  /* ---------- reading ---------- */
  let over = false, stale = false, px = -1, py = -1;
  const reading = createReadingChrome(actions, {
    openContents: () => show(contents), openSearch: () => show(search, () => search.focusField()), openSettings: () => show(settingsPanel),
    fullscreen: fullButton(),
    held: () => isOver() || Boolean(openDrawer()),
    onPage: (p) => contents.setPage(p),
    onFirstRead: () => showHint(coarse.matches ? 'Tap the edge of a page to turn it' : 'Scroll to zoom, move the mouse to look around, click a page to turn it'),
  });

  /* ---------- slips: imports and messages ---------- */
  const slips = el('div', { class: 'slips' });
  const barName = el('span', { class: 'import-name' });
  const barStage = el('span', { class: 'import-stage' });
  const bar = el('div', { class: 'import-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': 'Adding a book' });
  const importSlip = el('div', { class: 'slip import', hidden: true }, barName, barStage, bar);
  const polite = el('div', { class: 'toasts', role: 'status' });
  const urgent = el('div', { class: 'toasts', role: 'alert' });
  slips.append(importSlip, urgent, polite);

  function toast(message: string, kind: 'info' | 'error' = 'info') {
    const host = kind === 'error' ? urgent : polite;
    if ([...host.children].some((c) => c.firstElementChild?.nextSibling?.textContent === message || c.textContent === message)) return;
    while (urgent.children.length + polite.children.length >= 3) (urgent.firstChild ?? polite.firstChild)!.remove();
    const gone = () => { clearTimeout(t); node.remove(); stale = true; };
    const node = el('div', { class: `slip toast toast-${kind}`, 'data-cap': kind === 'error' },
      kind === 'error' && icon('alert'), el('span', {}, message),
      kind === 'error' && el('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Dismiss', onclick: gone }, icon('close')));
    const t = window.setTimeout(gone, kind === 'error' ? 12000 : 3000 + message.length * 45);
    host.append(node);
  }

  const STAGE: Record<ImportProgress['stage'], string> = { reading: 'Reading it through', cover: 'Binding the cover', saving: 'Finding it a place', done: 'On the shelf' };
  const SPAN: Record<ImportProgress['stage'], [number, number]> = { reading: [0, 0.6], cover: [0.6, 0.85], saving: [0.85, 1], done: [1, 1] };
  let importTimer = 0;
  const setImport = (p: ImportProgress | null) => {
    clearTimeout(importTimer);
    if (!p) { importSlip.hidden = true; return; }
    importSlip.hidden = false;
    setText(barName, p.fileName.replace(/\.(pdf|txt|md)$/i, ''));
    setText(barStage, STAGE[p.stage]);
    const [a, b] = SPAN[p.stage];
    const f = a + (b - a) * Math.min(1, Math.max(0, p.ratio || 0));
    bar.style.setProperty('--fill', String(f));
    setAttr(bar, 'aria-valuenow', String(Math.round(f * 100)));
    if (p.stage === 'done') importTimer = window.setTimeout(() => { importSlip.hidden = true; }, 1800);
  };

  /* ---------- drop ---------- */
  const drop = el('div', { class: 'drop', hidden: true }, rug(),
    el('div', { class: 'slip drop-slip' }, el('p', { class: 'drop-title' }, 'Drop it on the rug'), el('p', {}, 'PDF, TXT or Markdown, as many as you like')));
  const hasFiles = (e: DragEvent) => Boolean(e.dataTransfer && [...e.dataTransfer.types].includes('Files'));
  const setDrag = (v: boolean) => { if (v === dragging) return; dragging = v; drop.hidden = !v; if (v) hideHint(); };
  on('dragenter', (e) => { if (hasFiles(e)) { e.preventDefault(); if (entered) setDrag(true); } });
  on('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer!.dropEffect = entered ? 'copy' : 'none'; if (entered) setDrag(true); } });
  on('dragleave', (e) => { if (!e.relatedTarget) setDrag(false); });
  on('dragend', () => setDrag(false));
  on('drop', (e) => { if (!hasFiles(e)) return; e.preventDefault(); setDrag(false); take([...e.dataTransfer!.files]); });
  on('paste', (e) => { const f = [...(e.clipboardData?.files ?? [])]; if (f.length) { e.preventDefault(); take(f); } });

  /* ---------- loading ---------- */
  const ember = createEmber();
  const loadLabel = el('p', { class: 'loading-label', role: 'status' }, 'Lighting the fire');
  const sit = el('button', { class: 'btn btn-paper sit', type: 'button', hidden: true }, 'Sit down');
  const loadBar = el('div', { class: 'loading-bar', role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 }, ember.node);
  const loading = el('div', { class: 'loading', 'data-cap': true }, el('div', { class: 'loading-inner' },
    el('p', { class: 'loading-title' }, 'Hearth'), loadBar, el('div', { class: 'loading-foot' }, loadLabel, sit)));
  const enter = () => {
    if (!ready || entered) return;
    entered = true;
    actions.enter();
    loading.classList.add('is-leaving');
    setTimeout(() => { ember.stop(); loading.remove(); }, 1500);
    render();
    if (view === 'home') setTimeout(() => {
      if (view === 'home' && !openDrawer() && once('home')) showHint(!books.length ? 'Add a PDF and it becomes a book on the shelf' : coarse.matches ? 'Tap the bookcase to choose a book, or the fire to stir it' : 'Click the bookcase to choose a book, or the fire to stir it');
    }, 2600);
  };
  loading.addEventListener('click', enter);

  /* ---------- assembly ---------- */
  const strip = el('div', { class: 'drag-strip', 'aria-hidden': 'true' });
  const stage = el('div', { class: 'stage' }, home, shelf, reading.node);
  const root = el('div', { class: 'hearth-ui is-loading' }, strip, stage, label, hint, ...drawers.map((d) => d.node), slips, drop, loading, picker, spoken);
  document.body.append(root);

  function render() {
    root.classList.toggle('is-loading', !entered);
    root.dataset.view = view;
    for (const [name, node] of [['home', home], ['shelf', shelf], ['reading', reading.node]] as const) {
      const on = entered && view === name;
      node.classList.toggle('is-here', on);
      node.inert = !on;
    }
    reading.setActive(entered && view === 'reading');
    stale = true;
  }
  function renderSettings() {
    settingsPanel.set(settings);
    root.classList.toggle('is-calm', settings.reducedMotion);
    ember.still = settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const b of soundButtons) {
      swapIcon(b, settings.muted ? 'muted' : 'sound');
      const l = settings.muted ? 'Turn sound on' : 'Turn sound off';
      setAttr(b, 'aria-label', l); setAttr(b, 'data-tip', l);
    }
  }

  /* ---------- pointer ---------- */
  const hits = (t: EventTarget | null) => t instanceof Element && root.contains(t) && Boolean(t.closest('[data-cap]'));
  /** Panels can vanish from under a still pointer, so re-test lazily after layout changes. */
  function isOver() {
    if (stale && px >= 0) over = hits(document.elementFromPoint(px, py));
    stale = false;
    return over;
  }
  on('pointermove', (e) => {
    const moved = Math.abs(e.clientX - px) + Math.abs(e.clientY - py);
    over = hits(e.target); stale = false;
    if (moved < 2) return;
    px = e.clientX; py = e.clientY;
    if (view === 'reading' && e.pointerType !== 'touch') reading.stir(e.clientY / innerHeight);
  }, true);
  let downX = 0, downY = 0, downT = 0;
  on('pointerdown', (e) => {
    px = downX = e.clientX; py = downY = e.clientY; downT = e.timeStamp;
    over = hits(e.target); stale = false;
    if (!over) {
      hideHint();
      const a = document.activeElement;
      if (a instanceof HTMLElement && root.contains(a)) a.blur();
    }
  }, true);
  on('pointerup', (e) => {
    // Touch: a tap in the middle, or near the top or bottom, brings the controls back; page-turn taps at the sides don't.
    if (view === 'reading' && e.pointerType === 'touch' && !over && e.timeStamp - downT < 400 && Math.hypot(e.clientX - downX, e.clientY - downY) < 12) {
      const x = e.clientX / innerWidth, y = e.clientY / innerHeight;
      if (y < 0.14 || y > 0.86 || (x > 0.32 && x < 0.68)) reading.wake();
    }
  }, true);
  // A button clicked with the mouse shouldn't keep focus, or Space would press it again instead of turning the page.
  on('click', (e) => {
    const b = e.target instanceof Element ? e.target.closest('button') : null;
    if (b && e.detail > 0 && root.contains(b) && document.activeElement === b) b.blur();
  });
  document.documentElement.addEventListener('pointerleave', () => { over = false; }, { signal: life.signal });

  /* ---------- keyboard ---------- */
  const typing = (t: EventTarget | null) => t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement
    || (t instanceof HTMLInputElement && !['range', 'checkbox', 'radio'].includes(t.type));
  const escape = () => {
    if (dragging) { setDrag(false); return; }
    const d = openDrawer();
    if (d) { if (!d.escape?.()) d.close(); return; }
    if (view === 'reading') { if (!reading.escape()) actions.closeBook(); }
    else if (view === 'shelf') actions.goto('home');
  };
  const moveOnShelf = (dx: number, dy: number) => {
    const next = step(shelfRows ?? guessRows(books), shelfFocus, dx, dy);
    if (!next) return;
    shelfFocus = next;
    actions.hoverBook(next);
    const b = books.find((x) => x.id === next);
    if (b) setText(spoken, `${b.title}${b.author ? `, ${b.author}` : ''}. ${progressText(b)}`);
  };
  on('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing) return;
    if (!entered) {
      if ((e.key === 'Enter' || e.key === ' ') && ready) { e.preventDefault(); enter(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); escape(); return; }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
      e.preventDefault();
      if (view === 'reading') show(search, () => search.focusField()); else show(library, () => library.focusSearch());
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || typing(e.target)) return;
    const t = e.target as Element;
    const onButton = t instanceof Element && Boolean(t.closest('button, label, [role="switch"]'));
    const inDrawer = t instanceof Element && Boolean(t.closest('.drawer'));
    const slider = t instanceof HTMLInputElement && t.type !== 'checkbox' && inDrawer;
    const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    let used = true;

    if (k === 'm') setting('muted', !settings.muted);
    else if (k === 'o') addBook();
    else if (view === 'reading' && k === 'b') reading.toggleBookmark();
    else if (view === 'reading' && k === 't') show(contents);
    else if (k === 'f' || k === '/') { if (view === 'reading') show(search, () => search.focusField()); else show(library, () => library.focusSearch()); }
    else if (view === 'reading' && (k === '+' || k === '=')) reading.zoomBy(1);
    else if (view === 'reading' && (k === '-' || k === '_')) reading.zoomBy(-1);
    else if (view === 'reading' && k === 'l') setting('largeText', !settings.largeText);
    else if (view === 'reading' && k === '0') { if (settings.largeText) setting('largeText', false); reading.zoomBy(0); }
    // Inside a panel, arrows, Space and Home/End belong to the panel's own controls and scrolling.
    else if (slider || inDrawer) used = false;
    else if (k === ' ' && onButton) used = false;
    else if (view === 'reading') {
      if (k === 'ArrowRight') actions.next();
      else if (k === 'ArrowLeft') actions.prev();
      else if (k === 'ArrowDown' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) actions.advance(1);
      else if (k === 'ArrowUp' || k === 'PageUp' || (k === ' ' && e.shiftKey)) actions.advance(-1);
      else if (k === 'Home') actions.goToPage(0);
      else if (k === 'End') actions.goToPage(current ? lastPageOf(current) : 0);
      else { used = false; if (k === 'Tab') reading.wake(); }
    } else if (view === 'shelf') {
      if (k === 'ArrowRight') moveOnShelf(1, 0);
      else if (k === 'ArrowLeft') moveOnShelf(-1, 0);
      else if (k === 'ArrowDown') moveOnShelf(0, 1);
      else if (k === 'ArrowUp') moveOnShelf(0, -1);
      else if (k === 'Home') { shelfFocus = null; moveOnShelf(1, 0); }
      else if ((k === 'Enter' || k === ' ') && !onButton && shelfFocus) actions.openBook(shelfFocus);
      else used = false;
    } else used = false;
    if (!used) return;
    e.preventDefault();
    // Turning pages means the reader is done with the button they last tabbed to; let the controls rest.
    if (view === 'reading' && onButton && !inDrawer) (document.activeElement as HTMLElement | null)?.blur();
  });

  const osMotion = matchMedia('(prefers-reduced-motion: reduce)');
  osMotion.addEventListener('change', renderSettings, { signal: life.signal });

  renderSettings();
  render();
  syncFull();

  return {
    setLoading(p, text) {
      if (entered) return;
      ember.set(p);
      setAttr(loadBar, 'aria-valuenow', String(Math.round(Math.min(1, Math.max(0, p)) * 100)));
      if (text && !ready) setText(loadLabel, text);
    },
    setReady() {
      if (ready) return;
      ready = true;
      ember.set(1);
      setAttr(loadBar, 'aria-valuenow', '100');
      setText(loadLabel, 'The fire is lit');
      sit.hidden = false;
      loading.classList.add('is-ready');
      sit.focus({ preventScroll: true });
    },
    setView(v) {
      if (v === view) return;
      view = v;
      hideHint();
      for (const d of drawers) d.close();
      if (v !== 'shelf') { shelfFocus = null; label.classList.remove('is-on'); }
      render();
    },
    setBooks(next, persistent) {
      books = next;
      if (shelfFocus && !books.some((b) => b.id === shelfFocus)) shelfFocus = null;
      if (shelfRows) { const ids = new Set(books.map((b) => b.id)); if (shelfRows.flat().length !== ids.size) shelfRows = null; }
      shelfEmpty.hidden = books.length > 0;
      library.setBooks(next, persistent);
      renderContinue();
    },
    setHover(book, anchor) {
      if (!book || !anchor || view !== 'shelf') { label.classList.remove('is-on'); return; }
      shelfFocus = book.id;
      const key = `${book.id}|${book.title}|${book.author}|${book.lastPage}`;
      if (key !== labelKey) {
        labelKey = key;
        setText(labelTitle, book.title);
        setText(labelAuthor, book.author); labelAuthor.hidden = !book.author;
        setText(labelMeta, book.lastPage > 0 ? progressText(book) : plural(lastPageOf(book), 'page'));
        label.classList.toggle('is-started', isInProgress(book));
        labelW = label.offsetWidth; labelH = label.offsetHeight;
      }
      let x = anchor.x - labelW / 2, y = anchor.y - labelH - 12 - innerHeight * 0.012;
      // The buttons in the top corners reach down to 88.
      if (y < (x > 180 && x + labelW < innerWidth - 200 ? 12 : 88)) {
        // No headroom: stand beside the book rather than in front of it.
        const gap = (anchor.half ?? 0) + 18;
        y = Math.min(Math.max(anchor.y + 8, 88), innerHeight - labelH - 12);
        x = anchor.x + gap + labelW + 12 <= innerWidth ? anchor.x + gap : anchor.x - gap - labelW;
      }
      x = Math.round(Math.min(Math.max(x, 12), innerWidth - labelW - 12)); y = Math.round(y);
      label.style.transform = `translate(${x}px, ${y}px)`;
      label.classList.add('is-on');
    },
    setReader(s, book) {
      current = book;
      if (s.phase === 'closed') bookId = null;
      else if (book && book.id !== bookId) { bookId = book.id; search.reset(); }
      if (book) contents.setBookmarks(book.bookmarks);
      reading.setReader(s, book);
    },
    setToc(toc: TocEntry[]) { contents.setToc(toc); reading.setToc(toc); },
    setSettings(s) { settings = { ...s }; reading.setLargeText(s.largeText); renderSettings(); },
    setImport,
    toast,
    setShelfRows(rows) { shelfRows = rows; },
    get capturing() { return !entered || dragging || isOver() || typing(document.activeElement); },
    dispose() {
      life.abort(); ember.stop(); reading.setActive(false); reading.hush();
      clearTimeout(hintTimer); clearTimeout(importTimer);
      document.documentElement.classList.remove('hearth-still');
      root.remove();
    },
  };
}
