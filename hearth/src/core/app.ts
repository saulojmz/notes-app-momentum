import * as THREE from 'three';
import type { BookRecord, Ctx, FireState, QualityTier, Settings, TocEntry, BookSource, UIActions, ViewName } from './contracts';
import { Director } from './director';
import { bookDims } from './dims';
import { Pacer } from './pace';
import { loadSettings, saveSettings } from './settings';
import { createRoom } from '../room';
import { createFire } from '../fire';
import { createAmbience } from '../ambience';
import { createAudio } from '../audio';
import { createLibrary } from '../library';
import { createPipeline } from '../post';
import { createReader } from '../book';
import { createShelf } from '../shelf';
import { createUI } from '../ui';

interface Desktop {
  platform: string;
  onOpenFiles?(cb: (files: { name: string; bytes: Uint8Array }[]) => void): void;
  onMenu?(cb: (command: string) => void): void;
}

/** Where a book goes when its place is gone, e.g. removed in another window. */
const NOWHERE = { position: new THREE.Vector3(1.35, 1.6, 0.2), quaternion: new THREE.Quaternion() };
const BOOKCASE = new THREE.Box3(new THREE.Vector3(0.4, 0.9, 0), new THREE.Vector3(2.3, 2.45, 0.4));

export async function startApp(canvas: HTMLCanvasElement): Promise<void> {
  const settings = loadSettings();
  const desktop: Desktop | undefined = (window as any).hearthDesktop;

  /* ---------- context ---------- */
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;
  /** Always the display's own: page text is only as sharp as the canvas. A slow GPU gives up room resolution instead. */
  const displayDpr = () => Math.min(window.devicePixelRatio || 1, 3);
  let dpr = displayDpr();
  const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.05, 40);
  const fireState: FireState = { intensity: 1, color: new THREE.Color(1, 0.95, 0.9), position: new THREE.Vector3(-0.75, 0.42, 0.2), stoke: settings.stoke };
  const ctx: Ctx = {
    renderer, camera, roomScene: new THREE.Scene(), overlayScene: new THREE.Scene(), fire: fireState, envMap: null,
    quality: settings.quality === 'auto' ? guessQuality(renderer) : settings.quality,
    reducedMotion: settings.reducedMotion, time: 0,
    viewport: { width: innerWidth, height: innerHeight, dpr },
  };
  const applySize = () => {
    dpr = displayDpr();
    ctx.viewport.width = innerWidth; ctx.viewport.height = innerHeight; ctx.viewport.dpr = dpr;
    renderer.setPixelRatio(dpr);
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / Math.max(1, innerHeight);
    camera.updateProjectionMatrix();
  };
  applySize();

  /* ---------- systems ---------- */
  const library = createLibrary();
  const audio = createAudio();
  let view: ViewName = 'home';
  let entered = false;
  let source: BookSource | null = null;
  /** Book being fetched before it can leave the shelf, and the ticket that a newer wish invalidates. */
  let fetching: string | null = null, ticket = 0;
  /** Set while the book flies home; a book picked meanwhile waits in `queued`. */
  let closing: Promise<void> | null = null, queued: string | null = null;

  const actions: UIActions = {
    enter, goto, importFiles: files => { void importFiles(files); },
    openBook: id => { void openBook(id); }, closeBook: () => { void closeBook(); },
    removeBook: id => { void library.remove(id).catch(fail); },
    renameBook: (id, title, author) => { void library.update(id, { title, author }).catch(fail); },
    next: () => reader.next(), prev: () => reader.prev(), advance, goToPage: p => reader.goTo(p),
    setZoom: z => reader.setZoom(z),
    toggleBookmark, search, hoverBook: id => { shelf.focusBook(id); keyboardFocus = id; },
    setting: (key, value) => { settings[key] = value; applySetting(key); saveSettings(settings); ui.setSettings({ ...settings }); },
  };
  const ui = createUI(actions);
  ui.setSettings({ ...settings });
  ui.setLoading(0, 'Laying the fire');

  const room = createRoom(ctx);
  const fire = createFire(ctx);
  const ambience = createAmbience(ctx);
  const shelf = createShelf(ctx);
  const reader = createReader(ctx);
  const pipeline = createPipeline(ctx);
  const director = new Director(camera);
  let keyboardFocus: string | null = null;
  pipeline.setReveal(0);

  function fail(e: unknown): void {
    console.error(e);
    ui.toast(e instanceof Error && e.message ? e.message : 'Something went wrong.', 'error');
  }

  /* ---------- settings ---------- */
  function applySetting(key: keyof Settings): void {
    switch (key) {
      case 'muted': audio.setMuted(settings.muted); break;
      case 'volume': audio.setVolume('master', settings.volume); break;
      case 'fire': audio.setVolume('fire', settings.fire); break;
      case 'wind': audio.setVolume('wind', settings.wind); break;
      case 'music': audio.setVolume('music', settings.music); break;
      case 'stoke': fireState.stoke = settings.stoke; break;
      case 'paperWarmth': reader.setPaperWarmth(settings.paperWarmth); break;
      case 'largeText': reader.setLargeText(settings.largeText); break;
      case 'reducedMotion': ctx.reducedMotion = settings.reducedMotion; break;
      case 'quality': setQuality(settings.quality === 'auto' ? guessQuality(renderer) : settings.quality); break;
    }
  }
  function setQuality(q: QualityTier): void {
    if (q === ctx.quality) return;
    ctx.quality = q;
    for (const s of [room, fire, ambience, shelf, reader]) s.setQuality?.(q);
    pipeline.setQuality(q);
    resize();
  }

  /* ---------- books on the shelf ---------- */
  let shelfKey = '';
  let shelfJob: Promise<void> = Promise.resolve();
  function syncBooks(books: BookRecord[]): Promise<void> {
    ui.setBooks(books, library.persistent);
    const key = books.map(b => `${b.id}|${b.title}|${b.author}`).join('\n');
    if (key === shelfKey) return shelfJob;
    shelfKey = key;
    shelfJob = shelfJob.catch(() => {}).then(() => shelf.setBooks(books));
    return shelfJob;
  }

  let importJob: Promise<void> = Promise.resolve();
  /** One batch at a time, so progress and arrivals never interleave. */
  function importFiles(files: File[]): Promise<void> {
    return (importJob = importJob.then(() => importBatch(files)).catch(fail));
  }
  async function importBatch(files: File[]): Promise<void> {
    if (!files.length) return;
    if (source) await closeBook();
    if (view !== 'shelf') goto('shelf');
    let last: BookRecord | null = null;
    for (const file of files) {
      const before = new Set(library.list().map(b => b.id));
      try {
        const rec = await library.importFile(file, p => ui.setImport(p));
        await syncBooks(library.list());
        last = rec;
        if (before.has(rec.id)) ui.toast(`“${rec.title}” is already on your shelf.`);
        else { shelf.celebrate(rec.id); setTimeout(() => audio.play('thud', 0.7), 650); }
      } catch (e) { fail(e); }
    }
    ui.setImport(null);
    if (last && view === 'shelf') { keyboardFocus = last.id; shelf.focusBook(last.id); }
  }

  /* ---------- navigation ---------- */
  function enter(): void {
    if (entered) return;
    entered = true;
    void audio.unlock().then(() => (['muted', 'volume', 'fire', 'wind', 'music'] as const).forEach(applySetting)).catch(() => {});
    if (ctx.reducedMotion) director.cut('home'); else director.arrive(4.2);
    revealTarget = 1;
    ui.setView('home');
  }

  let clickLock = 0, wheelAcc = 0, wheelLock = 0;
  function goto(v: 'home' | 'shelf'): void {
    if (view === 'reading') { void closeBook(v); return; }
    setView(v);
  }
  function setView(v: ViewName, seconds?: number): void {
    view = v;
    if (v !== 'reading') { ticket++; fetching = null; queued = null; }
    // The second half of a double-click, or a trackpad's tail, belongs to the view that was just left.
    clickLock = performance.now() + 350; wheelLock = performance.now() + 300; wheelAcc = 0;
    clearHover();
    if (ctx.reducedMotion) director.cut(v); else director.go(v, seconds);
    ui.setView(v);
  }
  function clearHover(): void {
    keyboardFocus = null; shelf.focusBook(null); shelf.pointer(null); ui.setHover(null, null); lastHover = null;
  }

  /** Opens a book. While it is still being fetched, a newer choice or a change of view replaces it. */
  async function openBook(id: string): Promise<void> {
    if (view === 'reading' || fetching === id) return;
    if (closing) { queued = id; return; }
    const mine = ++ticket;
    fetching = id;
    let next: BookSource | null = null, taken = false;
    try {
      next = await library.open(id);
      // Cover art and lettering must be decoded before the shelf copy disappears.
      if (mine === ticket) await reader.prepare(next);
      if (mine !== ticket) { next.dispose(); return; }
      const pose = shelf.take(id);
      if (!pose) throw new Error('That book could not be found on the shelf.');
      taken = true; fetching = null;
      const mineSource = source = next;
      audio.play('slide', 0.8);
      ui.setToc([]);
      void next.toc().then(t => { if (source === mineSource) ui.setToc(t as TocEntry[]); }).catch(() => {});
      reader.setBookmarks(next.record.bookmarks);
      setView('reading', 1.9);
      void library.update(id, { lastOpenedAt: Date.now() }).catch(() => {});
      await reader.open(next, pose, next.record.lastPage);
    } catch (e) {
      if (taken) shelf.put(id);
      next?.dispose();
      if (source === next) source = null;
      if ((view as ViewName) === 'reading') setView('shelf');
      if (mine === ticket || taken) fail(e);
    } finally { if (fetching === id) fetching = null; }
  }

  function closeBook(to: 'home' | 'shelf' = 'shelf'): Promise<void> {
    if (closing) return closing;
    const was = source;
    if (!was) return Promise.resolve();
    const id = was.record.id;
    const fly = async () => {
      setView(to, 1.9);
      await reader.close(shelf.slotPose(id) ?? { ...NOWHERE, dims: bookDims(was.record) });
    };
    closing = fly().catch(fail).finally(() => {
      shelf.put(id);
      audio.play('thud', 0.35);
      was.dispose();
      source = null; closing = null;
      ui.setReader(reader.state, null);
      const next = queued; queued = null;
      if (next) void openBook(next);
    });
    return closing;
  }

  /** Going back through an enlarged page lands at its foot, where the eye left off. */
  function turn(direction: 1 | -1): void {
    if (direction > 0) reader.next();
    else { reader.prev(); if (reader.state.zoom > 1.01) reader.pan(0, -1e6); }
  }
  function advance(direction: 1 | -1): void {
    if (reader.state.zoom <= 1.01 || !reader.pan(0, -direction * innerHeight * 0.8)) turn(direction);
  }

  function toggleBookmark(page: number): void {
    if (!source) return;
    const cur = library.list().find(b => b.id === source!.record.id)?.bookmarks ?? [];
    const next = cur.includes(page) ? cur.filter(p => p !== page) : [...cur, page].sort((a, b) => a - b);
    source.record.bookmarks = next;
    reader.setBookmarks(next);
    void library.update(source.record.id, { bookmarks: next }).catch(fail);
    ui.setReader(reader.state, source.record);
  }

  async function search(query: string): Promise<{ page: number; snippet: string }[]> {
    const src = source;
    const q = query.trim().toLowerCase();
    if (!src || q.length < 2) return [];
    const out: { page: number; snippet: string }[] = [];
    for (let i = 0; i < src.pageCount && out.length < 80; i++) {
      if (source !== src) return [];
      const text = (await src.pageText(i)).replace(/\s+/g, ' ');
      const at = text.toLowerCase().indexOf(q);
      if (at < 0) continue;
      const a = Math.max(0, at - 42), b = Math.min(text.length, at + q.length + 60);
      out.push({ page: i, snippet: `${a ? '…' : ''}${text.slice(a, b)}${b < text.length ? '…' : ''}` });
    }
    return out;
  }

  let savedPage = -1;
  reader.onState(s => {
    ui.setReader(s, source?.record ?? null);
    const page = s.right ?? s.left;
    if (source && s.phase === 'reading' && page !== null && page !== savedPage) {
      savedPage = page;
      source.record.lastPage = page;
      void library.update(source.record.id, { lastPage: page }).catch(() => {});
    }
  });
  reader.onSound((e, k) => audio.play(e, k));

  /* ---------- pointer input ---------- */
  const ndc = new THREE.Vector2(9, 9);
  const OFF = new THREE.Vector2(9, 9);
  const ray = new THREE.Raycaster();
  const hit = new THREE.Vector3();
  const pointers = new Map<number, { x: number; y: number }>();
  let inside = false, down: { x: number; y: number; id: number; consumed: boolean; moved: boolean } | null = null;
  let pinch: { dist: number; zoom: number } | null = null;
  let lastHover: string | null = null;

  const toNdc = (e: { clientX: number; clientY: number }) => ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  const pinchDist = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  canvas.addEventListener('pointerdown', e => {
    if (!entered || e.button > 0) return;
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    toNdc(e); inside = true;
    if (pointers.size === 2 && view === 'reading') {
      if (down?.consumed) reader.pointerCancel();
      down = null; pinch = { dist: pinchDist(), zoom: reader.state.zoom };
      return;
    }
    if (pointers.size > 1) return;
    down = { x: e.clientX, y: e.clientY, id: e.pointerId, consumed: view === 'reading' && reader.pointerDown(ndc), moved: false };
  });
  let lastMouse: THREE.Vector2 | null = null;
  canvas.addEventListener('pointermove', e => {
    if (!entered) return;
    const prev = pointers.get(e.pointerId);
    if (prev) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    toNdc(e); inside = true;
    director.setPointer(ndc.x, ndc.y);
    if (keyboardFocus && !down && (Math.abs(e.movementX) + Math.abs(e.movementY) > 1)) { keyboardFocus = null; shelf.focusBook(null); }
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const mid = new THREE.Vector2(((a.x + b.x) / innerWidth) - 1, 1 - (a.y + b.y) / innerHeight);
      reader.setZoom((pinch.zoom * pinchDist()) / Math.max(1, pinch.dist), mid);
      return;
    }
    if (down && e.pointerId === down.id && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
    if (view !== 'reading') return;
    if (down?.consumed || !down) reader.pointerMove(ndc);
    else if (e.pointerType !== 'mouse' && prev && reader.state.zoom > 1.01) reader.pan(e.clientX - prev.x, e.clientY - prev.y);
    if (e.pointerType === 'mouse') { if (lastMouse) reader.glide(lastMouse, ndc); (lastMouse ??= new THREE.Vector2()).copy(ndc); }
  });
  const release = (e: PointerEvent, cancelled: boolean) => {
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    if (!down || e.pointerId !== down.id) return;
    const d = down; down = null;
    toNdc(e);
    const touch = e.pointerType !== 'mouse';
    if (d.consumed) { if (cancelled) reader.pointerCancel(); else reader.pointerUp(ndc); }
    else if (!d.moved && !cancelled) click(touch);
    // A finger that has gone is not hovering over anything.
    if (touch) { inside = false; reader.pointerMove(OFF); }
  };
  canvas.addEventListener('pointerup', e => release(e, false));
  canvas.addEventListener('pointercancel', e => release(e, true));
  document.documentElement.addEventListener('pointerleave', () => { lastMouse = null; });
  canvas.addEventListener('pointerleave', () => { if (!down) { inside = false; reader.pointerMove(OFF); } });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  function overFire(): boolean {
    ray.setFromCamera(ndc, camera);
    return ray.intersectObject(fire.hitTarget, true).length > 0;
  }
  function overBookcase(): boolean {
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectBox(BOOKCASE, hit) !== null;
  }
  function click(touch: boolean): void {
    if (performance.now() < clickLock) return;
    if (view === 'reading') {
      // On a phone the space above and below the page is where one taps to bring the controls back.
      const wakes = touch && (innerWidth < innerHeight || Math.abs(ndc.y) > 0.72);
      if (reader.state.phase !== 'reading') return;
      if (reader.state.zoom < 1.01) { if (!wakes) void closeBook(); }
      else if (settings.largeText && Math.abs(ndc.x) > 0.3) turn(ndc.x > 0 ? 1 : -1);
      return;
    }
    if (overFire()) { fire.poke(); audio.play('poke', 1); return; }
    if (view === 'home') { if (overBookcase()) setView('shelf'); return; }
    const id = shelf.pointer(ndc);
    if (id) void openBook(id);
    else if (!overBookcase()) setView('home');
  }

  canvas.addEventListener('wheel', e => {
    e.preventDefault();
    if (!entered) return;
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? innerHeight : 1;
    const dx = e.deltaX * unit, dy = e.deltaY * unit;
    if (view === 'reading') {
      toNdc(e);
      const sideways = Math.abs(dx) > Math.abs(dy), pinching = e.ctrlKey || e.metaKey;
      if (!sideways || pinching) {
        // A mouse notch is about 100 units; browsers report a trackpad pinch as ctrl+wheel in much smaller ones.
        const was = reader.state.zoom, z = was * Math.exp(-Math.max(-240, Math.min(240, dy)) * (pinching ? 0.01 : 0.0018));
        reader.setZoom(z < was && z < 1.04 ? 1 : z, ndc);
        if (settings.largeText && reader.state.zoom <= 1.01) actions.setting('largeText', false);
        return;
      }
      // A sideways trackpad swipe still turns the page, once the whole book is in view.
      if (reader.state.zoom > 1.01) return;
    }
    // Trackpads emit long inertial tails; one gesture should turn one page.
    const now = performance.now();
    if (now < wheelLock) { wheelLock = Math.max(wheelLock, now + 60); return; }
    wheelAcc += Math.abs(dx) > Math.abs(dy) ? dx : dy;
    if (Math.abs(wheelAcc) < 60) return;
    const forward = wheelAcc > 0; wheelAcc = 0; wheelLock = now + 260;
    if (view === 'reading') turn(forward ? 1 : -1);
    else if (view === 'home' && !forward) setView('shelf');
    else if (view === 'shelf') {
      const p = shelf.page + (forward ? 1 : -1);
      if (p >= 0 && p < shelf.pageCount) shelf.setPage(p);
      else if (forward) setView('home');
    }
  }, { passive: false });

  const ahead = new THREE.Vector3();
  let halfId = '', halfWidth = 0;
  function labelAnchor(id: string): { x: number; y: number; half: number } | null {
    const a = shelf.labelAnchor(id);
    if (!a) return null;
    if (halfId !== id) {
      halfId = id; halfWidth = 0;
      const p = shelf.slotPose(id);
      if (p) {
        halfWidth = Math.abs(ahead.set(1, 0, 0).applyQuaternion(p.quaternion).x) * p.dims.width / 2;
        halfWidth += Math.abs(ahead.set(0, 0, 1).applyQuaternion(p.quaternion).x) * p.dims.thickness / 2;
      }
    }
    const px = innerHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.max(0.2, camera.position.z - 0.32));
    return { ...a, half: halfWidth * px };
  }
  function updateHover(): void {
    let id: string | null = null;
    if (view === 'shelf') {
      id = inside && !ui.capturing ? shelf.pointer(ndc) : shelf.pointer(null);
      id = keyboardFocus ?? id;
    }
    const rec = id ? library.list().find(b => b.id === id) ?? null : null;
    if (id !== lastHover) { lastHover = id; if (id) audio.play('hover', 0.5); }
    if (view === 'shelf') ui.setHover(rec, id ? labelAnchor(id) : null);
    let cursor = 'default';
    if (fetching) cursor = 'progress';
    else if (view === 'reading') cursor = reader.cursor;
    else if (inside && entered) cursor = id || overFire() || (view === 'home' && overBookcase()) ? 'pointer' : 'default';
    if (canvas.style.cursor !== cursor) canvas.style.cursor = cursor;
  }

  /* ---------- frame ---------- */
  let reveal = 0, revealTarget = 0, last = performance.now(), running = true, dprCheck = 0;
  function resize(): void {
    applySize();
    applySlide();
    director.refit();
    pipeline.resize();
    for (const s of [room, fire, ambience, shelf, reader]) s.resize?.();
  }
  const pacer = new Pacer();
  /**
   * A page being turned gets every refresh the display has. The room is as good at 60, and a page being read, or a window
   * that is not in use, only has firelight breathing on it: 30 keeps the fans quiet.
   */
  function frame(now: number): void {
    if (!running) return;
    requestAnimationFrame(frame);
    const reading = reader.state.phase === 'reading', turning = view === 'reading' && (!reader.idle || slide !== slideTo);
    const resting = !turning && (reading || !document.hasFocus());
    if (!pacer.due(now, resting ? 30 : turning && reading ? 240 : 60)) return;
    const dt = Math.min(0.05, Math.max(0.0001, (now - last) / 1000));
    last = now;
    step(dt, resting);
  }
  // An open contents/search drawer would cover the right-hand page, so the view slides left, and back if it must, to make room.
  const DRAWER = 400;
  let slide = 0, slideTo = 0;
  function applySlide(): void {
    if (!slide) { if (camera.view) camera.clearViewOffset(); return; }
    const free = innerWidth - DRAWER - 24, spread = Math.min(innerWidth * 0.95, innerHeight * 1.92 * (source?.record.aspect ?? 0.7));
    const k = 1 + (Math.min(1, Math.max(0.6, free / spread)) - 1) * slide, w = innerWidth * k, h = innerHeight * k;
    camera.setViewOffset(w, h, (w - innerWidth + DRAWER * slide) / 2, (h - innerHeight) / 2, innerWidth, innerHeight);
  }
  function slideForDrawer(dt: number): void {
    slideTo = view === 'reading' && innerWidth > 900 && document.querySelector('.hearth-ui.has-drawer') !== null ? 1 : 0;
    if (slide === slideTo) return;
    slide = Math.abs(slideTo - slide) < 0.003 ? slideTo : slide + (slideTo - slide) * Math.min(1, dt * (ctx.reducedMotion ? 60 : 6));
    applySlide();
  }
  function step(dt: number, capped = false): void {
    ctx.time += dt;
    renderer.info.reset();
    fire.update(dt); room.update(dt); ambience.update(dt); shelf.update(dt);
    director.update(dt, ctx.time, ctx.reducedMotion);
    slideForDrawer(dt);
    reader.update(dt);
    updateHover();
    if (reveal !== revealTarget) {
      const rate = ctx.reducedMotion ? 2 : 0.45;
      reveal = Math.min(revealTarget, reveal + dt * rate);
      pipeline.setReveal(reveal * reveal * (3 - 2 * reveal));
    }
    pipeline.setFocus(reader.state.focus);
    audio.update(dt, fireState, reader.state.focus);
    fire.prepass();
    pipeline.render(dt, capped);
    dprCheck += dt;
    if (dprCheck > 1.5 && entered) {
      dprCheck = 0;
      // Moving the window to another display changes this without a resize event.
      if (displayDpr() !== dpr) resize();
    }
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { last = performance.now(); });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); running = false; ui.toast('The graphics driver paused. Reload to relight the fire.', 'error'); });
  // Textures were released after upload, so starting over is the only way back; the page being read is kept.
  canvas.addEventListener('webglcontextrestored', () => { if (library.persistent) location.reload(); });
  window.addEventListener('pagehide', () => { if (source) void library.update(source.record.id, { lastPage: source.record.lastPage }); });

  desktop?.onMenu?.(command => {
    if (!entered) return;
    const s = reader.state, page = s.right ?? s.left;
    const reading = view === 'reading';
    switch (command) {
      case 'home': goto('home'); break;
      case 'shelf': goto('shelf'); break;
      case 'close-book': void closeBook(); break;
      case 'next-page': if (reading) reader.next(); break;
      case 'prev-page': if (reading) reader.prev(); break;
      case 'zoom-in': if (reading) reader.setZoom(s.zoom * 1.25); break;
      case 'zoom-out': if (reading) reader.setZoom(s.zoom / 1.25); break;
      case 'zoom-reset': if (reading) reader.setZoom(1); break;
      case 'toggle-bookmark': if (reading && page !== null) toggleBookmark(page); break;
      // The drawers belong to the UI, which already listens for these keys.
      case 'contents': window.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true })); break;
      case 'find': window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true })); break;
    }
  });

  /* ---------- load ---------- */
  library.onChange(books => { void syncBooks(books); });
  room.onProgress(p => ui.setLoading(p * 0.85, p < 0.5 ? 'Laying the fire' : 'Drawing the curtains'));
  const libraryReady = library.init().then(() => syncBooks(library.list()));
  await room.ready;
  ui.setLoading(0.88, 'Lighting the kindling');
  await fire.ready;
  fire.setCandles(room.candleWicks);
  ambience.attach(room);
  ui.setLoading(0.94, 'Dusting the shelves');
  await libraryReady;
  // Files opened with the app arrive the moment this registers, so the library must be up first.
  desktop?.onOpenFiles?.(files => {
    void importFiles(files.map(f => new File([f.bytes as BlobPart], f.name, { type: 'application/pdf' })));
  });
  (['stoke', 'paperWarmth', 'largeText', 'reducedMotion'] as const).forEach(applySetting);
  // Compile shaders and upload textures behind the curtain, before anyone is watching.
  director.update(0.016, 0, true);
  await pipeline.warmup();
  step(0.016); step(0.016);
  ui.setLoading(1);
  ui.setReady();
  last = performance.now();
  requestAnimationFrame(frame);

  (window as any).__hearth = { ctx, room, fire, ambience, shelf, reader, library, pipeline, director, audio, ui, actions, settings, step, get view() { return view; } };
  (window as any).__ready = true;
}

function guessQuality(renderer: THREE.WebGLRenderer): QualityTier {
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)).toLowerCase();
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return 'low';
  if (/mobile|android|iphone|ipad/i.test(navigator.userAgent) || Math.min(screen.width, screen.height) < 500) return 'medium';
  // iPads introduce themselves as Macs.
  if (/mac/i.test(navigator.platform) && navigator.maxTouchPoints > 1) return 'medium';
  if (/intel/.test(name) && !/arc/.test(name)) return /iris|xe/.test(name) ? 'medium' : 'low';
  // Graphics built into AMD and Qualcomm processors, some of which carry "RX" in their name too.
  if (/radeon\S* (rx )?(vega \d+ )?(\d+m )?graphics|adreno|mali|geforce mx/.test(name)) return 'medium';
  if (/rtx|radeon rx|apple m\d+ (max|ultra|pro)/.test(name)) return 'ultra';
  return 'high';
}
