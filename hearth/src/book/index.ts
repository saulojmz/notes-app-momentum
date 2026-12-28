import * as THREE from 'three';
import type { BookPose, BookRecord, BookSource, Ctx, QualityTier, Reader, ReaderState } from '../core/contracts';
import { bookDims } from '../core/dims';
import { SHELF_LIGHT } from '../shelf/material';
import { BookCase, caseDims, lightUniforms, surfaceTexture } from './case';
import { PageBlock } from './block';
import { Occlusion, type Occluder } from './occlusion';
import { PageCache } from './pages';
import { blankFace, loadPaperTextures, sharedUniforms, type Face } from './paper';
import { Sheet } from './sheet';
import { EPS, Shape, mix, sat, smooth, type CaseDims } from './shape';
import { Trim } from './trim';
import { TUNE } from './tunables';

type SoundName = 'lift' | 'turn' | 'open' | 'close' | 'slide';

/** A leaf in the air, separating spread `a` (when it lies right) from spread `b` (when it lies left). */
interface Flight {
  sheet: Sheet; a: number; b: number;
  goal: 0 | 1; mode: 'auto' | 'drag' | 'peek';
  q: number; vel: number;
  from: number; v0: number; t: number; dur: number;
  front: Face; back: Face; landed: boolean; phi: number;
}

interface Book {
  source: BookSource; d: CaseDims; shape: Shape; casing: BookCase; cache: PageCache;
  blocks: [PageBlock, PageBlock]; leaves: number; maxSpread: number; root: THREE.Group; art: Promise<void>;
}

/** The reader also exposes a small extra surface; both are optional for callers. */
export interface BookReader extends Reader {
  /** Builds the binding and decodes the cover ahead of open(), so even the first frame is complete. */
  prepare(source: BookSource): Promise<void>;
  /** True while nothing on the page moves, so the app may draw less often. */
  readonly idle: boolean;
  tune: typeof TUNE;
  debug: {
    /** Holds the opening timeline at 0 (shelf) … 1 (reading); null releases it. */
    hold(progress: number | null): void;
    /** Freezes one forward turn at q; `corner` −1 bottom, 1 top, 0 none. */
    turn(q: number | null, corner?: number): void;
    stats(): Record<string, unknown>;
    timeline: number;
  };
}

/** One-page view: taps within this much of the centre line leave the page alone (they bring the controls back). */
const MIDDLE = 0.32;
const TOTAL = () => TUNE.openAt + TUNE.openSeconds;
const easeIO = (t: number) => { const u = sat(t); return u * u * u * (u * (u * 6 - 15) + 10); };
const hermite = (a: number, va: number, b: number, t: number) => {
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * va + (3 * t2 - 2 * t3) * b;
};

export function createReader(ctx: Ctx): BookReader {
  const { renderer, camera, overlayScene, fire } = ctx;
  const shared = sharedUniforms();
  const lights = lightUniforms();
  const occlusion = new Occlusion();
  shared.uOccL.value = occlusion.left; shared.uOccR.value = occlusion.right;
  const aniso = renderer.capabilities.getMaxAnisotropy();
  void loadPaperTextures(shared, aniso, renderer);
  void surfaceTexture().then(t => renderer.initTexture(t)).catch(() => {});

  const rig = new THREE.Group();
  rig.visible = false;
  overlayScene.add(rig);

  const grid = ctx.quality === 'low' ? { ns: 40, ny: 14 } : { ns: 56, ny: 20 };
  const statics = [new Sheet(shared, grid), new Sheet(shared, grid)];
  const ghosts = [new Sheet(shared, grid), new Sheet(shared, grid)];
  const pool: Sheet[] = Array.from({ length: 10 }, () => new Sheet(shared, grid));
  const free = [...pool];
  const leftFaces: [Face, Face] = [blankFace(), blankFace()], rightFaces: [Face, Face] = [blankFace(), blankFace()];
  const occluders: Occluder[] = [];
  const trim = new Trim(lights, shared);

  let book: Book | null = null;
  let prepared: Book | null = null;
  const flights: Flight[] = [];
  let spread = 0, target = 0, sinceLaunch = 9, riffleLeft = 0, riffling = false;
  let clock = 0, heading: 0 | 1 | -1 = 0, held: number | null = null;
  let fromPose: BookPose | null = null;
  let done: (() => void) | null = null;
  let startSpread = 0;
  let zoom = 1, zoomTo = 1, settle = 0, zoomSettle = 0;
  /** Large text: one page at a time, scaled to a comfortable measure and scrolled. `wantLarge` is the preference, `large` whether it is in force. */
  let wantLarge = false, large = false;
  const pan = new THREE.Vector2(), panTo = new THREE.Vector2();
  /** In tall windows the camera frames one page at a time: `side` is the page looked at, `shift` −1…1 how far the view has got. */
  let single = false, side: 1 | -1 = 1, shift = 0, shiftVel = 0;
  let warmth = 0.45, bookmarks: number[] = [];
  let staticVersion = -1, occDirty = true, wantKey = '';
  let ghostFade = 0, fade = 1, fadeTo = 1;
  let distance = 0.45;
  let frozen: { q: number; corner: number } | null = null;
  let keepAlive: (() => void)[] = [];
  const played = { open: false, close: false, slide: false };

  const state: ReaderState = { phase: 'closed', left: null, right: null, pageCount: 0, zoom: 1, focus: 0 };
  const stateCbs = new Set<(s: ReaderState) => void>();
  const soundCbs = new Set<(e: SoundName, k: number) => void>();
  const emit = () => { const s = { ...state }; for (const cb of stateCbs) cb(s); };
  const sound = (e: SoundName, k: number) => { for (const cb of soundCbs) cb(e, k); };
  let cursor = 'default';

  /* ---------- scratch ---------- */
  const camQ = new THREE.Quaternion(), camP = new THREE.Vector3(), camInv = new THREE.Quaternion();
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), qa = new THREE.Quaternion(), eul = new THREE.Euler();
  const v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), vc = new THREE.Vector3(), centre = new THREE.Vector3();
  const inv = new THREE.Matrix4(), ro = new THREE.Vector3(), rd = new THREE.Vector3();
  const lum = new THREE.Color();

  /* ---------- pages ---------- */
  const leftPage = (s: number) => (s >= 1 ? 2 * s : null);
  const rightPage = (s: number) => { const p = 2 * s + 1; return book && p < book.source.pageCount ? p : null; };
  const spreadOf = (page: number) => Math.min(book?.maxSpread ?? 0, Math.max(0, page >> 1));

  function setPages(s: number) {
    const l = leftPage(s), r = rightPage(s);
    const left = l !== null && book && l < book.source.pageCount ? l : null;
    const a = single && side > 0 ? null : left, b = single && side < 0 ? null : r;
    if (state.left === a && state.right === b) return;
    state.left = a; state.right = b; emit();
  }
  /** The first spread has no left-hand page and the last may have no right-hand one. */
  const fitSide = (s: number, want: 1 | -1): 1 | -1 => (s === 0 ? 1 : rightPage(s) === null ? -1 : want);
  /** Would going this way only move the eye to the facing page? */
  const facing = (d: 1 | -1) => single && side !== d && fitSide(target, d) === d;
  function look(to: 1 | -1) { side = to; if (state.phase === 'reading') setPages(target); }

  function fillFace(f: Face, page: number | null, endpaper: boolean) {
    f.marble = endpaper; f.map = null; f.ink = 0;
    if (page === null || !book) return;
    const t = book.cache.get(page);
    if (!t) return;
    f.map = t.tex; f.ink = t.born < 0 ? 1 : smooth(0, 0.22, ctx.time - t.born);
    const pageAspect = book.d.w / book.d.h, r = t.aspect / pageAspect;
    // Boards overhang the block, so the leaf is never exactly the PDF's shape; small differences are absorbed.
    if (Math.abs(Math.log(r)) < 0.06) f.rect.set(1, -1, 0, 1);
    else if (r > 1) f.rect.set(1, -r, 0, 0.5 + 0.5 * r);
    else f.rect.set(1 / r, -1, 0.5 - 0.5 / r, 1);
  }

  /* ---------- building ---------- */
  function build(source: BookSource): Book {
    const dims = bookDims(source.record), d = caseDims(dims), shape = new Shape(d);
    const casing = new BookCase(source.record, dims, d, lights, shared, aniso);
    const edge = new THREE.Color(casing.style.pageEdge).lerp(new THREE.Color(1, 0.95, 0.85), 0.35);
    const blocks: [PageBlock, PageBlock] = [new PageBlock(-1, shared, edge, casing.style.seed), new PageBlock(1, shared, edge, casing.style.seed)];
    const pc = source.pageCount, leaves = Math.max(1, Math.ceil((pc - 1) / 2));
    const root = new THREE.Group();
    root.add(casing.mesh, blocks[0].mesh, blocks[1].mesh);
    return {
      source, d, shape, casing, blocks, leaves, maxSpread: 2 * leaves < pc ? leaves : leaves - 1, root,
      cache: new PageCache(source, renderer, ctx.quality), art: casing.loadArt(renderer),
    };
  }

  function marbleColours(accent: string) {
    const a = new THREE.Color(accent), hsl = { h: 0, s: 0, l: 0 }; a.getHSL(hsl);
    // Tonal rather than showy: the endpaper sits right next to page one.
    const sat1 = Math.min(0.5, hsl.s * 0.8 + 0.06);
    shared.uMarbleA.value.setHSL(hsl.h, sat1, 0.10);
    shared.uMarbleB.value.setHSL((hsl.h + 0.05) % 1, sat1 * 0.75, 0.205);
    shared.uMarbleC.value.setHSL((hsl.h + 0.04) % 1, sat1 * 0.85, 0.15);
    shared.uMarbleD.value.set('#67501f');
  }

  function drop(b: Book) {
    b.root.removeFromParent();
    b.casing.dispose(); b.blocks[0].dispose(); b.blocks[1].dispose(); b.cache.dispose();
  }

  function mount(b: Book) {
    book = b;
    for (const s of [...statics, ...ghosts, ...pool]) b.root.add(s.mesh);
    b.root.add(trim.group);
    rig.add(b.root);
    marbleColours(b.casing.style.accent);
    trim.setRibbon(b.casing.style.band[0]);
    trim.setPages(bookmarks);
    shared.uSize.value.set(b.d.w, b.d.h);
    staticVersion = -1; wantKey = ''; occDirty = true;
  }

  function clearFlights() {
    for (const f of flights) { f.sheet.mesh.visible = false; free.push(f.sheet); }
    flights.length = 0; drag = null;
  }

  /* ---------- turning ---------- */
  function current(): number {
    for (let i = flights.length - 1; i >= 0; i--) if (flights[i].goal === 1) return flights[i].b;
    return flights.length ? flights[0].a : spread;
  }

  function send(f: Flight, goal: 0 | 1, dur: number, v?: number) {
    f.goal = goal; f.mode = 'auto'; f.from = f.q; f.v0 = v ?? f.vel; f.t = 0; f.dur = dur;
  }

  function spawn(a: number, b: number, dir: 1 | -1): Flight | null {
    const sheet = free.pop();
    if (!sheet || !book) return null;
    const q = dir > 0 ? 0 : 1, lean = (Math.random() - 0.35) * 0.32;
    const f: Flight = { sheet, a, b, goal: dir > 0 ? 1 : 0, mode: 'auto', q, vel: 0, from: q, v0: 0, t: 0, dur: 1, front: blankFace(), back: blankFace(), landed: false, phi: 0 };
    // Fingers usually take the upper corner on the right and the page swings very slightly askew.
    Object.assign(sheet.pose, { dir, phi: lean, twist: lean * 0.9, curlAmount: 0.46 + Math.random() * 0.12, q, peel: 0 });
    dir > 0 ? flights.push(f) : flights.unshift(f);
    sheet.mesh.visible = true; sheet.mat.uniforms.uAlpha.value = 1; sheet.mat.uniforms.uFly.value = 1;
    return f;
  }

  function launch() {
    if (!book || drag || frozen) return;
    const cur = current();
    if (target === cur) { riffleLeft = 0; if (!flights.length) riffling = false; return; }
    const fwd = target > cur, left = Math.abs(target - cur);
    const dur = riffling ? TUNE.riffleSeconds : left > 1 || flights.length ? TUNE.quickTurnSeconds : TUNE.turnSeconds;
    // A leaf already in the air that heads the other way simply changes its mind.
    const back = fwd ? flights.find(f => f.goal === 0) : [...flights].reverse().find(f => f.goal === 1);
    if (back) {
      const peek = back.mode === 'peek';
      send(back, fwd ? 1 : 0, peek ? dur : 0.2 + 0.5 * Math.abs((fwd ? 1 : 0) - back.q), peek ? (fwd ? 0.5 : -0.5) : undefined);
      back.landed = false; sinceLaunch = 0;
      if (peek) sound('lift', 0.7);
      return;
    }
    if (sinceLaunch < (riffling ? TUNE.riffleGap : TUNE.turnGap)) return;
    if (flights.length >= (riffling ? TUNE.riffleSheets + 1 : TUNE.maxInFlight)) return;
    const step = riffleLeft > 0 ? Math.max(1, Math.ceil(left / riffleLeft)) : 1;
    if (riffleLeft > 0) riffleLeft--;
    const to = fwd ? cur + step : cur - step;
    const f = spawn(Math.min(cur, to), Math.max(cur, to), fwd ? 1 : -1);
    if (!f) return;
    send(f, fwd ? 1 : 0, dur * (0.95 + Math.random() * 0.1), fwd ? 0.45 : -0.45);
    sinceLaunch = 0;
    sound('lift', riffling ? 0.35 : 0.75);
  }

  function navigate(to: number) {
    if (!book) return;
    to = Math.max(0, Math.min(book.maxSpread, to));
    if (to === target) return;
    if (ctx.reducedMotion && state.phase === 'reading') { crossfade(to); return; }
    target = to;
    const n = Math.abs(target - current());
    riffling = n > 3; riffleLeft = riffling ? Math.min(n, TUNE.riffleSheets) : 0;
    if (state.phase === 'reading') setPages(target);
  }

  function crossfade(to: number) {
    if (!book) return;
    clearFlights();
    for (let i = 0; i < 2; i++) {
      const g = ghosts[i], s = statics[i];
      g.pose.dir = 1; g.pose.q = s.pose.q; g.pose.lift = EPS * 2; g.pose.curlAmount = 0; g.bend(book.shape, false);
      const l = blankFace(), r = blankFace();
      if (i === 0) { fillFace(r, leftPage(spread), spread === 0); } else fillFace(l, rightPage(spread), spread >= book.leaves);
      g.faces(l, r);
      Object.assign(g.mat.uniforms.uSide, { value: i ? 1 : -1 }); g.mat.uniforms.uFly.value = 0;
      g.mesh.visible = true; g.mesh.renderOrder = 5;
    }
    ghostFade = 1; spread = target = to; shift = single ? side : 0; shiftVel = 0; setPages(to); sound('turn', 0.4);
    staticVersion = -1; occDirty = true;
  }

  /* ---------- pointer ---------- */
  interface Drag { side: 1 | -1; s: number; y: number; ndc: THREE.Vector2; down: THREE.Vector2; at: number; flight: Flight | null; moved: boolean; x: number; py: number; /** One-page view: `shift` when the finger started sliding across the spread. */ slide: number | null }
  let drag: Drag | null = null;
  const hover = new THREE.Vector2(9, 9);

  function pick(ndc: THREE.Vector2): { x: number; y: number } | null {
    if (!book) return null;
    ray(ndc);
    if (Math.abs(rd.z) < 1e-6) return null;
    const t = -ro.z / rd.z;
    return t > 0 ? { x: ro.x + rd.x * t, y: ro.y + rd.y * t } : null;
  }
  /** Pointer ray in the gutter frame → ro, rd. */
  function ray(ndc: THREE.Vector2) {
    book!.root.updateWorldMatrix(true, false);
    inv.copy(book!.root.matrixWorld).invert();
    ro.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv);
    rd.set(ndc.x, ndc.y, 0.5).unproject(camera).applyMatrix4(inv).sub(ro);
  }
  const canTurn = (side: 1 | -1) => !!book && (side > 0 ? target < book.maxSpread : target > 0);
  const reach = () => (book ? book.d.w + book.d.square + Math.max(book.shape.hingeL, book.shape.hingeR) + 0.004 : 0);

  function startDrag(d: Drag): boolean {
    if (!book || !canTurn(d.side) || target !== current()) return false;
    const peek = d.side > 0 ? flights.find(f => f.mode === 'peek' && f.goal === 0) : flights.find(f => f.mode === 'peek' && f.goal === 1);
    if (!peek && (flights.length >= TUNE.maxInFlight || flights.some(f => (d.side > 0 ? f.goal === 0 : f.goal === 1)))) return false;
    const cur = current(), f = peek ?? spawn(d.side > 0 ? cur : cur - 1, d.side > 0 ? cur + 1 : cur, d.side);
    if (!f) return false;
    f.mode = 'drag'; f.vel = 0; d.flight = f;
    // Until released it counts as staying where it came from.
    f.goal = d.side > 0 ? 0 : 1;
    f.sheet.pose.curlAmount = 0.92;
    sound('lift', 0.8);
    return true;
  }

  function followPointer(d: Drag, dt: number) {
    const f = d.flight!, b = book!, pose = f.sheet.pose, { w, h } = b.d;
    ray(d.ndc);
    const flat = -ro.z / rd.z, px = (ro.x + rd.x * flat) * d.side, py = ro.y + rd.y * flat;
    const travelled = Math.max(0, d.s - px), dy = py - d.y;
    const corner = d.y / (h / 2), done = d.side > 0 ? f.q : 1 - f.q;
    let phi = Math.atan2(-dy, travelled + 0.07 * w) * 1.1 + corner * 0.40 * (1 - smooth(0.05, 0.45, done));
    phi = Math.max(-0.88, Math.min(0.88, phi));
    const k = 1 - Math.exp(-dt * 16);
    f.phi += (phi - f.phi) * k;
    pose.peel += (smooth(0.12, 0.6, Math.abs(phi)) * (Math.sign(phi) === Math.sign(corner) ? 1 : 0) - pose.peel) * k;
    pose.phi = f.phi; pose.twist += (corner * 0.34 - dy / h * 0.3 - pose.twist) * k;
    let lo = 0, hi = 1;
    for (let i = 0; i < 13; i++) {
      const m = (lo + hi) / 2;
      pose.q = d.side > 0 ? m : 1 - m; pose.prepare(b.shape);
      const p = pose.at(d.s, d.y), t = (p[2] - ro.z) / rd.z;
      (p[0] - (ro.x + rd.x * t)) * d.side > 0 ? (lo = m) : (hi = m);
    }
    const want = d.side > 0 ? (lo + hi) / 2 : 1 - (lo + hi) / 2;
    const next = f.q + (want - f.q) * (1 - Math.exp(-dt * 34));
    if (dt > 0) f.vel += ((next - f.q) / dt - f.vel) * (1 - Math.exp(-dt * 18));
    f.q = pose.q = next;
  }

  function endDrag(cancelled = false) {
    const d = drag!; drag = null;
    const f = d.flight;
    if (!f) return;
    const go = d.side > 0 ? f.q + f.vel * 0.2 : 1 - f.q - f.vel * 0.2;
    // With one page filling the window the finger runs out of glass before the leaf is half-way over.
    const swept = single && (d.down.x - d.ndc.x) * d.side > 0.4 && f.vel * d.side > -0.4;
    const commit = !cancelled && (go > 0.42 || swept);
    const goal = (d.side > 0 ? (commit ? 1 : 0) : commit ? 0 : 1) as 0 | 1;
    send(f, goal, 0.2 + 0.52 * Math.abs(goal - f.q), Math.max(-6, Math.min(6, f.vel)));
    f.landed = !commit;
    if (commit) { target = d.side > 0 ? f.b : f.a; side = fitSide(target, d.side > 0 ? -1 : 1); setPages(target); }
  }

  function updatePeek() {
    if (!book || drag || frozen || state.phase !== 'reading' || zoomTo > 1.01 || ctx.reducedMotion) return;
    const p = pick(hover), { w, h } = book.d;
    const side: 1 | -1 = p && p.x > 0 ? 1 : -1;
    const on = !!p && Math.abs(p.x) > w * 0.80 && Math.abs(p.x) < reach() && Math.abs(p.y) < h / 2 + 0.004 && Math.abs(p.y) > h * 0.27 && canTurn(side);
    const cur = flights.find(f => f.mode === 'peek');
    if (cur && (!on || (cur.goal === 0) !== side > 0)) { send(cur, cur.goal, 0.28); return; }
    if (on && !cur && !flights.length && target === spread) {
      const f = spawn(side > 0 ? spread : spread - 1, side > 0 ? spread + 1 : spread, side);
      if (f) { f.mode = 'peek'; f.goal = side > 0 ? 0 : 1; f.sheet.pose.curlAmount = 1.15; f.sheet.pose.phi = f.phi = Math.sign(p!.y) * 0.62; f.sheet.pose.twist = 0; }
    }
  }

  /* ---------- view ---------- */
  /** Middle of one page with its board, measured from the gutter. */
  const pageCentre = () => (book ? (book.d.W + book.d.block * 0.2) / 2 : 0);
  function halfView() { const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance; return { x: t * camera.aspect, y: t }; }
  /** The page an enlarged spread is lined up on, and how far the cursor has pushed towards the other one. */
  let lens: 1 | -1 = -1, push = 0;
  /** While one page still fits across the window whole lines stay in view, so the eye never needs sideways scrolling. */
  const fits = (z: number) => !!book && book.d.w * z <= 2 * halfView().x * 0.97;
  const align = (z: number) => { panTo.x = single ? 0 : -lens * pageCentre() * z; };
  const limit = new THREE.Vector2();
  function panLimit(z: number) {
    if (!book) return limit.set(0, 0);
    const v = halfView(), X = (single ? pageCentre() * 1.03 : book.d.w + book.d.square + book.d.block * 0.2) * z, Y = (book.d.H / 2) * z;
    return limit.set(Math.max(0, X - v.x * 0.97), Math.max(0, Y - v.y * 0.95));
  }
  function clampPan(p: THREE.Vector2, z: number) {
    const { x: mx, y: my } = panLimit(z);
    p.x = Math.max(-mx, Math.min(mx, p.x)); p.y = Math.max(-my, Math.min(my, p.y));
  }

  function place() {
    const b = book!;
    camera.updateMatrixWorld();
    camera.matrixWorld.decompose(camP, camQ, v3); camInv.copy(camQ).invert();
    const { W, H, block, crest } = b.d, tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const wide = 2 * (W + block * 0.2);
    const byHeight = Math.max(H / (2 * tan * TUNE.fillHeight), camera.near * 4), byWidth = wide / (2 * tan * camera.aspect * TUNE.fillWidth);
    // Only worth it when a page alone comes out clearly larger, i.e. in upright windows.
    const alone = large || (camera.aspect < 1 && byWidth > 1.25 * Math.max(byHeight, byWidth / 2));
    if (alone !== single) {
      single = alone; shiftVel = 0;
      if (single) side = fitSide(target, state.left !== null ? -1 : 1);
      if (state.phase === 'reading') { setPages(target); clampPan(panTo, zoomTo); }
    }
    distance = Math.max(byHeight, single ? byWidth / 2 : byWidth);

    const fly = easeIO(clock / TUNE.flySeconds), opened = easeIO((clock - TUNE.openAt) / TUNE.openSeconds);
    let done = 0;
    for (const f of flights) done += (f.b - f.a) * f.q;
    const base = flights.length ? flights[0].a : spread;
    b.shape.set((base + done) / b.leaves, Math.PI * (1 - opened));

    // Reading pose, in camera space.
    eul.set(-TUNE.tilt, 0, 0); q1.setFromEuler(eul);
    v0.set(pan.x - pageCentre() * shift * zoom, pan.y, -distance);
    if (opened < 1 && fromPose) {
      eul.set(-TUNE.tilt * 0.5, mix(0.34, 0.12, smooth(0.6, 1, clock / TUNE.flySeconds)), 0); q0.setFromEuler(eul);
      const near = Math.max(distance * 1.1, W / (2 * tan * camera.aspect * 0.8));
      v3.set(0, 0, -near).applyQuaternion(camQ).add(camP);
      // Slide straight out of the row, then swing round to the reader.
      v1.set(-1, 0, 0).applyQuaternion(fromPose.quaternion).multiplyScalar(W * 1.5).add(fromPose.position);
      v2.set(0.10, 0.015, -near * 1.25).applyQuaternion(camQ).add(camP);
      const t = fly, u = 1 - t;
      centre.set(0, 0, 0).addScaledVector(fromPose.position, u * u * u).addScaledVector(v1, 3 * u * u * t).addScaledVector(v2, 3 * u * t * t).addScaledVector(v3, t * t * t);
      qa.copy(camQ).multiply(q0);
      q0.copy(fromPose.quaternion).slerp(qa, easeIO((clock / TUNE.flySeconds - 0.2) / 0.8));
      q0.premultiply(camInv).slerp(q1, opened);
      vc.set(W / 2 - crest, 0, (b.shape.tl - b.shape.tr) / 2).applyQuaternion(q0);
      centre.sub(camP).applyQuaternion(camInv).sub(vc);
      v0.lerp(centre, 1 - opened);
      b.root.quaternion.copy(q0);
    } else b.root.quaternion.copy(q1);
    rig.quaternion.copy(camQ);
    rig.position.copy(v0).applyQuaternion(camQ).add(camP);
    rig.scale.set(zoom, zoom, 1);
    rig.updateMatrixWorld(true);
  }

  function light() {
    const b = book!, up = smooth(0.3, 1.25, clock), I = fire.intensity;
    camera.matrixWorld.decompose(camP, camQ, v3);
    shared.uFace.value.set(0, 0, 1).applyQuaternion(b.root.quaternion).applyQuaternion(camQ).normalize();
    if (up < 1) shared.uFace.value.lerp(v1.set(0, 0, 1).applyQuaternion(camQ), 1 - up).normalize();
    shared.uKeyDir.value.set(-0.24, 0.44, 0.86).applyQuaternion(camQ).normalize();
    shared.uUp.value.set(0, 1, 0).applyQuaternion(b.root.quaternion).applyQuaternion(camQ);
    shared.uFirePos.value.copy(fire.position);
    shared.uLevel.value = TUNE.paperLevel * mix(TUNE.roomLevel, 1, up);
    shared.uBreath.value = 1 + TUNE.flicker * 4 * (I - 1);
    lum.copy(fire.color);
    shared.uFireCol.value.set(1.0 * lum.r, 0.60 * lum.g, 0.17 * lum.b).multiplyScalar(0.85 * I * Math.min(1.3, 0.4 + 0.6 * fire.stoke));
    shared.uTint.value.set(1, mix(0.985, 0.835, warmth), mix(0.95, 0.57, warmth));
    shared.uKeyShare.value = TUNE.keyShare; shared.uInkGamma.value = TUNE.inkGamma; shared.uAcuity.value = TUNE.acuity; shared.uShow.value = TUNE.showThrough;
    shared.uCast.value = TUNE.castShadow; shared.uTrans.value = TUNE.translucency; shared.uFireDirect.value = TUNE.fireDirect; shared.uFibre.value.set(TUNE.fibreNormal, TUNE.fibreAlbedo);
    shared.uVisible.value = fade;

    lights.uGlowPos.value.copy(fire.position).add(SHELF_LIGHT.fireOffset);
    lights.uGlowCol.value.copy(SHELF_LIGHT.fireColor).multiply(fire.color).multiplyScalar(SHELF_LIGHT.fireGain * I * mix(1, 0.5, up));
    lights.uLampCol.value.copy(SHELF_LIGHT.lampColor).multiplyScalar(SHELF_LIGHT.lampGain);
    lights.uAmbWarm.value.copy(SHELF_LIGHT.ambientWarm).multiplyScalar(I);
    lights.uKeyCol.value.setRGB(1.0, 0.87, 0.70).multiplyScalar(1.75 * up);
    lights.uFill.value = 0.075 * up;
    lights.uSeat.value = 1 - smooth(0.02, 0.2, easeIO(clock / TUNE.flySeconds));
  }

  /* ---------- frame ---------- */
  function stepFlights(dt: number) {
    const b = book!;
    for (const f of flights) {
      if (f.mode === 'drag' || frozen) continue;
      const before = f.q;
      if (f.mode === 'peek') { const want = f.goal === 0 ? 0.052 : 0.948; f.q += (want - f.q) * (1 - Math.exp(-dt * 9)); }
      else {
        f.t = Math.min(1, f.t + dt / f.dur);
        f.q = sat(hermite(f.from, f.v0 * f.dur, f.goal, f.t));
        if (f.t >= 1) f.q = f.goal;
      }
      if (dt > 0) f.vel = (f.q - before) / dt;
    }
    if (drag?.flight) followPointer(drag, dt);
    // Neighbours keep their order: a leaf never overtakes the one in front of it.
    const gap = (q: number) => 0.004 + 0.30 * q * (1 - q);
    for (let i = 1; i < flights.length; i++) if (flights[i].goal === 1 || flights[i].mode === 'drag') flights[i].q = Math.min(flights[i].q, Math.max(0, flights[i - 1].q - gap(flights[i - 1].q)));
    for (let i = flights.length - 2; i >= 0; i--) if (flights[i].goal === 0) flights[i].q = Math.max(flights[i].q, Math.min(1, flights[i + 1].q + gap(flights[i + 1].q)));
    for (const f of flights) {
      const p = f.goal === 1 ? f.q : 1 - f.q;
      if (!f.landed && f.mode === 'auto' && p > 0.93) { f.landed = true; sound('turn', riffling ? 0.45 : 0.8); }
    }
    while (flights.length && flights[0].goal === 1 && flights[0].mode === 'auto' && flights[0].t >= 1 && flights[0].q >= 0.9999) { const f = flights.shift()!; spread = f.b; retire(f); }
    while (flights.length) {
      const f = flights[flights.length - 1];
      if (!(f.goal === 0 && f.mode === 'auto' && f.t >= 1 && f.q <= 0.0001)) break;
      flights.pop(); spread = f.a; retire(f);
    }
    void b;
  }
  function retire(f: Flight) { f.sheet.mesh.visible = false; free.push(f.sheet); occDirty = true; }

  function request() {
    const b = book!;
    const l = flights.length ? flights[0].a : spread, r = flights.length ? flights[flights.length - 1].b : spread;
    const goal = target;
    const key = `${l}|${r}|${goal}|${b.cache.level}|${flights.length}|${state.phase === 'reading'}`;
    if (key === wantKey) return;
    wantKey = key;
    const vis: number[] = [], near: number[] = [], pass: number[] = [];
    const add = (list: number[], s: number) => { for (const p of [2 * s + 1, 2 * s]) if (!vis.includes(p) && !near.includes(p) && !list.includes(p)) list.push(p); };
    add(vis, goal);
    if (l !== goal && !riffling) add(vis, l);
    if (r !== goal && !riffling) add(vis, r);
    for (const f of flights) for (const p of [2 * f.b, 2 * f.a + 1]) if (!vis.includes(p) && !pass.includes(p)) pass.push(p);
    const dir = r > l && flights[0]?.goal === 0 ? -1 : 1;
    for (const o of [dir, -dir, 2 * dir, -2 * dir]) add(near, goal + o);
    b.cache.want(vis, near, pass);
  }

  function draw() {
    const b = book!, sh = b.shape;
    b.casing.update(sh); b.blocks[0].update(sh); b.blocks[1].update(sh);
    const l = flights.length ? flights[0].a : spread, r = flights.length ? flights[flights.length - 1].b : spread;
    const changed = sh.version !== staticVersion;
    if (changed) {
      staticVersion = sh.version;
      for (let i = 0; i < 2; i++) {
        const s = statics[i];
        s.pose.dir = 1; s.pose.q = i ? 0 : 1; s.pose.curlAmount = 0; s.pose.twist = 0; s.pose.lift = 0;
        s.bend(sh, false); s.mesh.visible = true;
        s.mat.uniforms.uSide.value = i ? 1 : -1; s.mat.uniforms.uFly.value = 0;
      }
    }
    fillFace(leftFaces[0], l >= 1 ? 2 * l - 1 : null, false); fillFace(leftFaces[1], leftPage(l), l === 0);
    fillFace(rightFaces[0], rightPage(r), r >= b.leaves); fillFace(rightFaces[1], r < b.leaves ? 2 * r + 2 : null, false);
    statics[0].faces(leftFaces[0], leftFaces[1]); statics[1].faces(rightFaces[0], rightFaces[1]);

    const m = flights.length;
    occluders.length = 0;
    for (let i = 0; i < m; i++) {
      const f = flights[i], u = f.sheet.mat.uniforms;
      f.sheet.pose.q = f.q;
      f.sheet.pose.lift = mix(m - i, i + 1, f.q) * EPS;
      f.sheet.bend(sh, true);
      occluders.push(f.sheet.occ);
      fillFace(f.front, 2 * f.a + 1, false); fillFace(f.back, 2 * f.b, false);
      f.sheet.faces(f.front, f.back);
      u.uLift.value = Math.pow(Math.sin(Math.PI * sat(f.q)), 1.2) * smooth(0.02, 0.2, Math.min(f.q, 1 - f.q));
      const ahead = i > 0 ? flights[i - 1].q - f.q : 1, behind = i < m - 1 ? f.q - flights[i + 1].q : 1;
      u.uCrowd.value.set(mix(0.62, 1, smooth(0, 0.4, ahead)), mix(0.62, 1, smooth(0, 0.4, behind)));
    }
    if (m || changed || occDirty) { occlusion.update(sh, occluders, m); occDirty = m > 0; }
    trim.updateRibbon(sh, ctx.time, ctx.reducedMotion);
    trim.updateTabs(sh, b.leaves, l, r, leaf => { const f = flights.find(x => leaf >= x.a && leaf < x.b); return f ? f.sheet.pose : null; });
  }

  function update(dt: number) {
    if (!book) return;
    sinceLaunch += dt;
    if (held !== null) clock = held * TOTAL();
    else if (heading > 0) clock = Math.min(TOTAL(), clock + dt);
    else if (heading < 0 && !flights.length) clock = Math.max(0, clock - dt * TUNE.closeSpeed);
    if (fade !== fadeTo) fade = fadeTo > fade ? Math.min(1, fade + dt / 0.32) : Math.max(0, fade - dt / 0.26);

    if (heading > 0 && held === null) {
      if (!played.open && clock > TUNE.openAt + 0.08) { played.open = true; sound('open', 0.9); }
      const phase = clock < TUNE.openAt ? 'flying-in' : clock < TOTAL() ? 'opening' : 'reading';
      if (phase === 'opening' && startSpread !== target && clock > TUNE.openAt + TUNE.openSeconds * 0.62) navigate(startSpread);
      if (phase !== state.phase) {
        state.phase = phase; emit();
        if (phase === 'reading') { heading = 0; if (wantLarge) enlarge(true); setPages(target); done?.(); done = null; }
      }
    } else if (heading < 0) {
      if (!played.close && clock < TUNE.openAt + 0.1) { played.close = true; sound('close', 0.9); }
      if (!played.slide && clock < 0.3) { played.slide = true; sound('slide', 0.7); }
      const phase = clock > TUNE.openAt ? 'closing' : 'flying-out';
      if (phase !== state.phase) { state.phase = phase; emit(); }
    }
    const focus = ctx.reducedMotion ? smooth(0, 1, fade) : smooth(0.12, 1.2, clock);
    if (Math.abs(focus - state.focus) > 1e-4) state.focus = focus;
    if ((heading < 0 && clock <= 0) || (fadeTo === 0 && fade === 0)) { finish(); return; }

    const zk = 1 - Math.exp(-dt * 14);
    if (Math.abs(zoom - zoomTo) + pan.distanceTo(panTo) > 1e-5) { zoom += (zoomTo - zoom) * zk; pan.lerp(panTo, zk); if (Math.abs(zoom - zoomTo) < 1e-3) zoom = zoomTo; settle = 0; }
    else settle += dt;
    // Sharpness follows the zoom alone: a page gliding under the cursor must already be crisp.
    zoomSettle = Math.abs(zoom - zoomTo) > zoomTo * 0.02 ? 0 : zoomSettle + dt;

    if (drag?.slide == null) {
      const to = single ? side : 0;
      if (ctx.reducedMotion) { shift = to; shiftVel = 0; }
      else if (shift !== to || shiftVel) {
        const w = 8.5;
        shiftVel += ((to - shift) * w * w - 2 * w * shiftVel) * dt; shift += shiftVel * dt;
        if (Math.abs(to - shift) < 1e-3 && Math.abs(shiftVel) < 1e-2) { shift = to; shiftVel = 0; }
      }
    }
    launch();
    if (state.phase === 'reading') updatePeek();
    stepFlights(dt);
    place();
    light();
    if ((settle > 0.14 || zoomSettle > 0.1) || wantKey === '') {
      const px = (book.d.h * zoomTo / distance) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) * ctx.viewport.height * ctx.viewport.dpr;
      book.cache.setTarget(px);
    }
    request();
    book.cache.update(ctx.time, flights.length > 0 || heading !== 0, flights.length > 0 && state.phase === 'reading');
    draw();
    if (ghostFade > 0) {
      ghostFade = Math.max(0, ghostFade - dt / 0.22);
      for (const g of ghosts) { g.mat.uniforms.uAlpha.value = smooth(0, 1, ghostFade); g.mesh.visible = ghostFade > 0; }
    }
    updateCursor();
  }

  function finish() {
    const b = book;
    rig.visible = false; heading = 0; fade = fadeTo = 1;
    clearFlights();
    if (b) { for (const s of [...statics, ...ghosts, ...pool]) { s.mesh.removeFromParent(); s.mesh.visible = false; } trim.group.removeFromParent(); drop(b); }
    book = null;
    Object.assign(state, { phase: 'closed', left: null, right: null, zoom: 1, focus: 0 });
    zoom = zoomTo = 1; pan.set(0, 0); panTo.set(0, 0); cursor = 'default';
    done?.(); done = null; emit();
  }

  function updateCursor() {
    if (!book || state.phase !== 'reading') { cursor = 'default'; return; }
    if (zoomTo > 1.01) { cursor = 'default'; return; }
    if (drag?.flight) { cursor = 'grabbing'; return; }
    const p = pick(hover);
    if (!p || Math.abs(p.y) > book.d.H / 2 || Math.abs(p.x) > reach()) { cursor = 'default'; return; }
    const side = (single ? hover.x : p.x) > 0 ? 1 : -1;
    cursor = !(canTurn(side) || facing(side)) || (single && Math.abs(hover.x) < MIDDLE) ? 'default' : Math.abs(p.x) > book.d.w * 0.8 ? 'grab' : 'pointer';
  }

  const clonePose = (p: BookPose): BookPose => ({ position: p.position.clone(), quaternion: p.quaternion.clone(), dims: { ...p.dims } });

  const api: BookReader = {
    tune: TUNE,
    get cursor() { return cursor; },
    get idle() {
      return !book || (!flights.length && !drag && heading === 0 && held === null && target === spread && shift === (single ? side : 0) && ghostFade === 0 && fade === fadeTo
        && Math.abs(zoom - zoomTo) + pan.distanceTo(panTo) <= 1e-5 && ctx.time - book.cache.lastBorn > 0.3);
    },
    state,
    async prepare(source) {
      if (prepared?.source === source) return prepared.art;
      if (prepared) drop(prepared);
      prepared = build(source);
      await prepared.art;
    },
    open(source, from, startPage = 0) {
      if (book) finish();
      const b = prepared?.source === source ? prepared : build(source);
      if (prepared && prepared !== b) drop(prepared);
      prepared = null;
      mount(b);
      fromPose = clonePose(from);
      startSpread = spreadOf(startPage);
      single = large = false; shift = shiftVel = 0; side = 1;
      spread = target = 0; clock = 0; heading = 1; held = null;
      played.open = played.close = played.slide = false;
      zoom = zoomTo = 1; pan.set(0, 0); panTo.set(0, 0);
      fade = fadeTo = 1;
      if (ctx.reducedMotion) { spread = target = startSpread; clock = TOTAL() - 1e-4; fade = 0; }
      Object.assign(state, { phase: 'flying-in', left: null, right: null, pageCount: source.pageCount, zoom: 1, focus: 0 });
      rig.visible = true;
      place(); side = fitSide(startSpread, startPage & 1 ? 1 : -1); shift = single ? side : 0; place(); light(); b.cache.setTarget(1200); 
      // Fetch the destination first; the pages riffled on the way are only glimpsed.
      b.cache.want([2 * startSpread + 1, 2 * startSpread], [1, 2 * startSpread + 3, 2 * startSpread + 2], []);
      wantKey = `0|0|0|${b.cache.level}|0|false`;
      draw(); emit();
      return new Promise<void>(res => { done = res; });
    },
    close(to) {
      if (!book) return Promise.resolve();
      done?.(); done = null;
      fromPose = clonePose(to);
      if (drag) endDrag();
      zoomTo = 1; panTo.set(0, 0); state.zoom = 1; large = false;
      target = current(); riffling = false;
      for (const f of flights) send(f, f.goal, 0.16 + 0.1 * Math.abs(f.goal - f.q));
      heading = -1; state.phase = 'closing';
      if (ctx.reducedMotion) { heading = 0; fadeTo = 0; }
      emit();
      return new Promise<void>(res => { done = res; });
    },
    next() { if (book && state.phase !== 'closing' && state.phase !== 'flying-out') queue(1); },
    prev() { if (book && state.phase !== 'closing' && state.phase !== 'flying-out') queue(-1); },
    goTo(page) {
      if (!book || heading < 0 || drag) return;
      const to = spreadOf(page);
      side = fitSide(to, page & 1 ? 1 : -1);
      if (state.phase !== 'reading') { startSpread = to; return; }
      navigate(to); setPages(target);
    },
    setZoom(z, ndc) {
      if (!book || state.phase !== 'reading') return;
      const next = Math.max(1, Math.min(TUNE.maxZoom, z)), v = halfView();
      if (next <= 1.01 && large) { enlarge(false); return; }
      const cx = ndc ? ndc.x * v.x : 0, cy = ndc ? ndc.y * v.y : 0, r = next / zoomTo;
      panTo.set(cx - (cx - panTo.x) * r, cy - (cy - panTo.y) * r);
      if (zoomTo <= 1.01) { lens = ndc && ndc.x > 0 ? 1 : -1; push = 0; }
      if (next > 1.01 && fits(next)) align(next);
      zoomTo = next; clampPan(panTo, next);
      if (next > 1.01) for (const f of flights) if (f.mode === 'peek') send(f, f.goal, 0.2);
      if (Math.abs(state.zoom - next) > 1e-4) { state.zoom = next; emit(); }
    },
    pan(dx, dy) {
      if (!book || zoomTo <= 1) return false;
      const was = panTo.y;
      const v = halfView();
      panTo.x += (dx / ctx.viewport.width) * 2 * v.x; panTo.y -= (dy / ctx.viewport.height) * 2 * v.y;
      clampPan(panTo, zoomTo);
      return Math.abs(panTo.y - was) > 1e-6;
    },
    glide(from, to) {
      if (!book || state.phase !== 'reading' || zoomTo <= 1.01) return;
      const m = panLimit(zoomTo), EDGE = 0.8;
      const part = (moved: number, left: number) => (left <= 0 ? 1 : Math.min(1, moved / left));
      const dx = to.x - from.x, dy = to.y - from.y;
      if (dy < 0) panTo.y += (m.y - panTo.y) * part(-dy, from.y + EDGE); else if (dy > 0) panTo.y -= (panTo.y + m.y) * part(dy, EDGE - from.y);
      if (fits(zoomTo)) {
        // A deliberate move to the far side looks at the other page; drifting sideways while reading down does not.
        push = Math.abs(to.x) < 0.5 || push * dx < 0 ? 0 : push + dx;
        if (!single && Math.abs(push) > 0.14 && push * to.x > 0) { lens = push > 0 ? 1 : -1; push = 0; align(zoomTo); }
      } else if (dx > 0) panTo.x -= (panTo.x + m.x) * part(dx, EDGE - from.x); else if (dx < 0) panTo.x += (m.x - panTo.x) * part(-dx, from.x + EDGE);
      clampPan(panTo, zoomTo);
    },
    setLargeText(on) {
      wantLarge = on;
      if (book && state.phase === 'reading' && large !== on) enlarge(on);
    },
    pointerDown(ndc) {
      if (!book || state.phase !== 'reading' || zoomTo > 1.01) return false;
      hover.copy(ndc);
      const p = pick(ndc);
      if (!p || Math.abs(p.y) > book.d.H / 2 + 0.004 || Math.abs(p.x) > reach()) return false;
      const side = p.x > 0 ? 1 : -1, { w, h } = book.d;
      drag = { side, s: Math.max(w * 0.4, Math.min(w, Math.abs(p.x))), y: Math.max(-h / 2, Math.min(h / 2, p.y)), ndc: ndc.clone(), down: ndc.clone(), at: ctx.time, flight: null, moved: false, x: p.x, py: p.y, slide: null };
      return true;
    },
    pointerMove(ndc) {
      hover.copy(ndc);
      if (!drag) return false;
      drag.ndc.copy(ndc);
      const mx = (ndc.x - drag.down.x) * camera.aspect, my = ndc.y - drag.down.y;
      if (Math.hypot(mx, my) > 0.014) drag.moved = true;
      if (!drag.moved || drag.flight) return true;
      const d = mx < 0 ? 1 : -1, across = Math.abs(mx) > Math.abs(my);
      if (drag.slide === null && across && facing(d)) drag.slide = shift;
      if (drag.slide !== null) {
        shift = Math.max(-1.08, Math.min(1.08, drag.slide - (ndc.x - drag.down.x) * halfView().x / (pageCentre() * zoom))); shiftVel = 0;
        return true;
      }
      // A leaf only lifts when pulled towards the gutter; the other way it is a swipe, settled on release.
      if (across && d !== drag.side) return true;
      if (!ctx.reducedMotion) startDrag(drag);
      return true;
    },
    pointerUp(ndc) {
      if (!drag) return false;
      const d = drag; d.ndc.copy(ndc);
      if (d.flight) { endDrag(); return true; }
      drag = null;
      const mx = (ndc.x - d.down.x) * camera.aspect, way = mx < 0 ? 1 : -1;
      if (d.slide !== null) {
        const flick = ctx.time - d.at < 0.3 && Math.abs(ndc.x - d.down.x) > 0.12;
        if (facing(way) && (flick || Math.abs(shift - d.slide) > 0.5)) look(way);
      } else if (!d.moved) { if (!single) queue(d.side); else if (Math.abs(ndc.x) >= MIDDLE) queue(ndc.x > 0 ? 1 : -1); }
      else if (Math.abs(ndc.x - d.down.x) > 0.12) queue(way);
      return true;
    },
    pointerCancel() {
      if (drag?.flight) endDrag(true);
      drag = null;
    },
    setBookmarks(p) { bookmarks = [...p]; trim.setPages(bookmarks); },
    setPaperWarmth(v) { warmth = sat(v); },
    onState(cb) { stateCbs.add(cb); return () => stateCbs.delete(cb); },
    onSound(cb) { soundCbs.add(cb); return () => soundCbs.delete(cb); },
    update,
    setQuality(q: QualityTier) { book?.cache.setQuality(q); },
    resize() { settle = 0; if (book) { place(); if (large) enlarge(true); else clampPan(panTo, zoomTo); } },
    dispose() {
      if (book) finish();
      if (prepared) drop(prepared);
      for (const s of [...statics, ...ghosts, ...pool]) s.dispose();
      trim.dispose(); occlusion.dispose(); shared.uPaper.value.dispose(); shared.uMarble.value.dispose();
      rig.removeFromParent(); for (const f of keepAlive) f();
    },
    debug: {
      get timeline() { return clock / TOTAL(); },
      hold(p) { held = p; if (p === null && heading === 0 && clock < TOTAL()) heading = 1; },
      turn(q, corner = 0) {
        frozen = null; clearFlights(); target = spread;
        if (q === null || !book) return;
        const f = spawn(spread, spread + 1, 1); if (!f) return;
        f.q = q; frozen = { q, corner };
        if (corner) { f.sheet.pose.curlAmount = 0.92; f.sheet.pose.phi = corner * 0.5; f.sheet.pose.twist = corner * 0.34; }
        else { f.sheet.pose.phi = 0.06; f.sheet.pose.twist = 0.08; f.sheet.pose.curlAmount = 0.5; }
      },
      stats: () => ({ ...book?.cache.stats, spread, target, flights: flights.map(f => +f.q.toFixed(3)), clock, distance, zoom, panX: panTo.x, panY: panTo.y, limitX: panLimit(zoomTo).x, limitY: panLimit(zoomTo).y, free: free.length }),
    },
  };

  function enlarge(on: boolean) {
    large = on; place();
    // A page about two thirds of the window wide gives ~65 characters at 18-20 px on a laptop, the measure books aim for.
    const across = (2 * pageCentre()) / (2 * halfView().x);
    zoomTo = on ? Math.max(1.02, Math.min(TUNE.maxZoom, Math.min(TUNE.largeWidth, 1080 / ctx.viewport.width + 0.08) / across)) : 1;
    panTo.set(0, on ? -1e3 : 0); clampPan(panTo, zoomTo);
    if (ctx.reducedMotion) { zoom = zoomTo; pan.copy(panTo); }
    for (const f of flights) if (f.mode === 'peek') send(f, f.goal, 0.2);
    state.zoom = zoomTo; setPages(target); emit();
  }

  function queue(d: 1 | -1) {
    if (state.phase !== 'reading') { startSpread = Math.max(0, Math.min(book!.maxSpread, startSpread + d)); side = fitSide(startSpread, d > 0 ? -1 : 1); return; }
    if (drag?.flight) return;
    const to = target + d, turns = !facing(d);
    if (turns && (to < 0 || to > book!.maxSpread)) return;
    if (turns) { side = fitSide(to, d > 0 ? -1 : 1); navigate(to); } else look(d);
    // Zoomed in, the next page starts at its top.
    if (zoomTo > 1.01) { panTo.y = -1e3; lens = d > 0 ? -1 : 1; push = 0; if (fits(zoomTo)) align(zoomTo); else panTo.x = d > 0 ? 1e3 : -1e3; clampPan(panTo, zoomTo); }
  }

  warm();
  return api;

  /** Compiles every program against the pipeline's kind of target while the loading screen is still up. */
  function warm() {
    const rec: BookRecord = { id: 'warm', kind: 'text', title: 'Hearth', author: '', pageCount: 9, aspect: 0.7, addedAt: 0, lastOpenedAt: null, lastPage: 0, cover: new Blob(), accent: '#5a1f1c', ink: '#dcb667', bookmarks: [] };
    const dims = bookDims(rec), d = caseDims(dims), casing = new BookCase(rec, dims, d, lights, shared, aniso), blk = new PageBlock(1, shared, new THREE.Color(), 0);
    const g = new THREE.Group(); g.add(casing.mesh, blk.mesh, statics[0].mesh, trim.group);
    statics[0].mesh.visible = true;
    const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), prev = renderer.getRenderTarget();
    try { renderer.setRenderTarget(rt); renderer.compile(g, camera, overlayScene); } catch (e) { console.warn('[book] warm-up skipped', e); }
    renderer.setRenderTarget(prev); rt.dispose();
    statics[0].mesh.visible = false; statics[0].mesh.removeFromParent(); trim.group.removeFromParent();
    // Kept alive: disposing the last user of a program would throw the compiled program away.
    keepAlive = [() => casing.dispose(), () => blk.dispose()];
  }
}
