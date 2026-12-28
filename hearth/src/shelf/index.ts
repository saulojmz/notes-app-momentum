import * as THREE from 'three';
import type { BookPose, BookRecord, Ctx, QualityTier, Shelf } from '../core/contracts';
import { CoverAtlas, SpineAtlas, loadSurfaces } from './atlas';
import { SURFACE_INDEX, bindingStyle, hash01, loadBindingFonts } from './binding';
import { createBookGeometry } from './geometry';
import { CASE_X0, CASE_X1, ROW_CLEAR, ROW_Y, computeLayout, type Layout, type Placement } from './layout';
import { INSTANCE_TEXELS, SHELF_LIGHT, createBookDepthMaterial, createBookMaterial, createCatcherMaterial, createPropMaterial, createShelfUniforms } from './material';
import { buildProps, loadDecor, type DecorSet } from './props';
import { createCatcher } from './catcher';

export { SHELF_LIGHT } from './material';

/** The contract plus paging, for libraries that outgrow the four rows (roughly 200 average books). */
export interface PagedShelf extends Shelf {
  readonly pageCount: number;
  readonly page: number;
  setPage(page: number): void;
  onPage(cb: (page: number, pageCount: number) => void): () => void;
  /** What the instance buffer really shows on the current page, for tests: scale is 0 when hidden. */
  inspect(): { id: string; scale: number; position: [number, number, number] }[];
}

interface Body {
  rec: BookRecord;
  place: Placement;
  /** Index in the instanced mesh, −1 while on another page. */
  slot: number;
  pos: THREE.Vector3; quat: THREE.Quaternion;
  fromPos: THREE.Vector3; fromQuat: THREE.Quaternion;
  /** 'slide' = small shuffle along the shelf, 'hop' = out and round, 'arrive' = new book, 'rise' = page change. */
  move: 'none' | 'slide' | 'hop' | 'arrive' | 'rise';
  t: number; delay: number;
  /** Hover pull 0..1 and its velocity; `drag` is how much a neighbour's pull tugs at this one. */
  pull: number; pullV: number; drag: number; dragV: number; dragTo: number;
  glint: number;
  taken: boolean; shown: boolean;
  matrix: THREE.Matrix4;
}

const MAX_DRAW = 320;
const PULL = 0.043, HOP = 0.95, ARRIVE = 1.15, SLIDE = 0.55, RISE = 0.42;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
const VIEWER = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.08, 0.16, 0.05));

export function createShelf(ctx: Ctx): PagedShelf {
  const { renderer } = ctx;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const group = new THREE.Group();
  group.name = 'shelf';
  ctx.roomScene.add(group);

  const uniforms = createShelfUniforms();
  const data = new Float32Array(MAX_DRAW * INSTANCE_TEXELS * 4);
  const dataTex = new THREE.DataTexture(data, INSTANCE_TEXELS, MAX_DRAW, THREE.RGBAFormat, THREE.FloatType);
  uniforms.uBooks.value = dataTex;
  const spines = new SpineAtlas(ctx.quality === 'low' ? 320 : 512, aniso);
  const covers = new CoverAtlas(aniso, ctx.quality === 'low');
  uniforms.uSpines.value = spines.texture; uniforms.uCovers.value = covers.texture; uniforms.uSpineTexel.value = spines.texel;

  const geometry = createBookGeometry(), material = createBookMaterial(uniforms), depthMaterial = createBookDepthMaterial(uniforms);
  const mesh = new THREE.InstancedMesh(geometry, material, MAX_DRAW);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false; mesh.count = 0; mesh.name = 'shelf-books';
  group.add(mesh);

  /* ---------- the lamp's shadow map ---------- */
  const shadowSize = ctx.quality === 'low' ? 512 : 1024;
  const shadowRT = new THREE.WebGLRenderTarget(shadowSize, shadowSize, { depthBuffer: true });
  shadowRT.depthTexture = new THREE.DepthTexture(shadowSize, shadowSize, THREE.UnsignedIntType);
  shadowRT.depthTexture.compareFunction = THREE.LessEqualCompare;
  shadowRT.depthTexture.minFilter = shadowRT.depthTexture.magFilter = THREE.LinearFilter;
  uniforms.uLampShadow.value = shadowRT.depthTexture;
  // The picture light is a strip nearly as wide as the case, so its shadows fall parallel.
  const lampCam = new THREE.OrthographicCamera(-0.98, 0.98, 0.86, -0.86, 0.1, 2.6);
  lampCam.position.copy(SHELF_LIGHT.shadowFrom); lampCam.lookAt(SHELF_LIGHT.lampTarget); lampCam.updateMatrixWorld();
  uniforms.uLampMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(lampCam.projectionMatrix).multiply(lampCam.matrixWorldInverse);
  const shadowScene = new THREE.Scene();
  shadowScene.matrixWorldAutoUpdate = true;
  const shadowBooks = new THREE.InstancedMesh(geometry, depthMaterial, 1);
  shadowBooks.instanceMatrix = mesh.instanceMatrix; shadowBooks.frustumCulled = false; shadowBooks.count = 0;
  const occluder = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const shadowProps = new THREE.Mesh(new THREE.BufferGeometry(), occluder);
  shadowProps.frustumCulled = false; shadowProps.visible = false;
  const boxes: THREE.BoxGeometry[] = [];
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0); boxes.push(g);
    const m = new THREE.Mesh(g, occluder); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); shadowScene.add(m);
  };
  for (const y of ROW_Y) box(0.40, 2.30, y - 0.035, y - 0.001, 0, 0.355);
  box(0.40, 2.30, ROW_Y[3] + ROW_CLEAR, 2.45, 0, 0.355);
  box(0.40, CASE_X0, 0.9, 2.45, 0, 0.355); box(CASE_X1, 2.30, 0.9, 2.45, 0, 0.355);
  shadowScene.add(shadowBooks, shadowProps);
  let shadowDirty = true;
  const renderShadow = () => {
    const target = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setRenderTarget(shadowRT);
    renderer.render(shadowScene, lampCam);
    renderer.setRenderTarget(target);
    renderer.autoClear = auto;
    shadowDirty = false;
  };

  const catcher = createCatcher(uniforms);
  group.add(catcher.mesh);

  /* ---------- assets ---------- */
  let decor: DecorSet | null = null, props: THREE.Mesh | null = null, surface: THREE.DataArrayTexture | null = null, disposed = false;
  const ready = Promise.all([
    loadBindingFonts(),
    loadSurfaces(aniso).then((t) => { surface = t; uniforms.uSurface.value = t; }),
    loadDecor(aniso).then((d) => {
      decor = d;
      props = new THREE.Mesh(new THREE.BufferGeometry(), createPropMaterial(uniforms, d));
      props.frustumCulled = false; props.visible = false; props.name = 'shelf-ornaments';
      group.add(props);
    }).catch((e) => console.warn('[shelf] ornaments unavailable', e)),
  ]).then(() => { if (disposed) release(); });

  /* ---------- state ---------- */
  const bodies = new Map<string, Body>();
  let layout: Layout | null = null, page = 0, order: Body[] = [], first = true, job = 0, animating = true;
  let hovered: string | null = null, focused: string | null = null;
  const pendingArrivals = new Set<string>();
  const pageListeners = new Set<(p: number, n: number) => void>();
  const activeId = () => hovered ?? focused;

  const tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion(), tmpS = new THREE.Vector3(), tmpV = new THREE.Vector3(), pivot = new THREE.Vector3();
  const color = new THREE.Color();
  const pack = (hex: string) => { color.set(hex).convertLinearToSRGB(); return Math.round(color.r * 255) * 65536 + Math.round(color.g * 255) * 256 + Math.round(color.b * 255); };
  /** Real cloth never reaches the purity or brightness of a screen colour. */
  const dye = (hex: string, o: number, w: number, foil = false) => {
    color.set(hex);
    const l = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b, sat = foil ? 1 : 0.9, k = foil ? 1 : Math.min(1, 0.52 / Math.max(l, 1e-3));
    data[o] = Math.max(0.006, (l + (color.r - l) * sat) * k); data[o + 1] = Math.max(0.005, (l + (color.g - l) * sat) * k); data[o + 2] = Math.max(0.005, (l + (color.b - l) * sat) * k); data[o + 3] = w;
  };

  function writeInstance(b: Body) {
    const s = bindingStyle(b.rec, b.place.dims), p = b.place, d = p.dims;
    let o = b.slot * INSTANCE_TEXELS * 4;
    const put = (x: number, y: number, z: number, w: number) => { data[o] = x; data[o + 1] = y; data[o + 2] = z; data[o + 3] = w; o += 4; };
    put(d.width, d.height, d.thickness, SURFACE_INDEX[s.surface]);
    dye(s.accent, o, s.foil ? 1 : 0); o += 4;
    dye(s.ink, o, s.label && s.labelFoil ? 1 : 0, s.foil); o += 4;
    dye(s.label ?? s.accent, o, s.seed); o += 4;
    dye(s.labelInk, o, 0, s.labelFoil); o += 4;
    put(...spines.rect(p.id)); put(...covers.rect(p.id, p.role === 'face'));
    put(p.gapF[0], p.gapF[1], p.gapB[0], p.gapB[1]);
    put(p.gapHead, p.topF, p.topB, 0);
    put(pack(s.band[0]), pack(s.band[1]), pack(s.pageEdge), 0);
  }

  function pose(b: Body) {
    const { place } = b, h = b.pull, d = b.drag;
    let scale = b.taken || !b.shown ? 0 : 1;
    tmpP.copy(b.pos); tmpQ.copy(b.quat);
    if (h !== 0 || d !== 0) {
      if (place.role === 'face') {
        tmpP.z += 0.034 * h; tmpP.y += 0.010 * h;
        tmpQ.premultiply(tmpQ2.setFromAxisAngle(X, 0.09 * h));
      } else if (place.role === 'stack' || place.role === 'top') {
        tmpP.z += (PULL + 0.012) * h; tmpQ.premultiply(tmpQ2.setFromAxisAngle(Y, 0.07 * h));
      } else {
        const a = (place.covered ? 0 : 0.065 * h) + 0.006 * d;
        // Tipped out by the head: it rocks over the front edge of its tail.
        pivot.set(tmpP.x, tmpP.y - place.dims.height / 2, tmpP.z + place.dims.width / 2);
        tmpP.sub(pivot).applyQuaternion(tmpQ2.setFromAxisAngle(X, a)).add(pivot);
        tmpQ.premultiply(tmpQ2);
        tmpP.z += PULL * h + 0.006 * d;
      }
    }
    if (b.move === 'arrive' && scale) scale = Math.max(0.001, 1 - Math.pow(1 - smooth(0, 0.24, b.t / ARRIVE), 3));
    b.matrix.compose(tmpP, tmpQ, tmpS.setScalar(scale));
    if (b.slot >= 0) b.matrix.toArray(mesh.instanceMatrix.array, b.slot * 16);
  }

  /** Assigns instances to the visible page and uploads their data. */
  function rebuildPage(previous: number) {
    if (!layout) return;
    page = Math.min(Math.max(0, page), layout.pages - 1);
    order = [];
    for (const b of bodies.values()) { b.slot = -1; if (b.place.page === page && order.length < MAX_DRAW) { b.slot = order.length; order.push(b); } }
    for (const b of order) { writeInstance(b); pose(b); }
    dataTex.needsUpdate = true; mesh.instanceMatrix.needsUpdate = true;
    mesh.count = shadowBooks.count = order.length;
    const slots = layout.props.filter((p) => p.page === page);
    if (props && decor) {
      props.geometry.dispose();
      props.geometry = shadowProps.geometry = buildProps(slots, decor);
      props.visible = shadowProps.visible = slots.length > 0;
    }
    grounded();
    shadowDirty = true; animating = true;
    if (previous !== page) for (const cb of pageListeners) cb(page, layout.pages);
  }

  /** Contact shadows only under books that are actually standing there. */
  function grounded() {
    if (layout) catcher.update(order.filter((b) => !b.taken).map((b) => b.place), layout.props.filter((p) => p.page === page));
  }

  function setPage(p: number) {
    if (!layout) return;
    const next = Math.min(Math.max(0, Math.round(p)), layout.pages - 1), prev = page;
    if (next === prev) return;
    page = next; hovered = null;
    for (const b of bodies.values()) if (b.place.page === page) {
      settle(b);
      if (!ctx.reducedMotion) { b.move = 'rise'; b.t = 0; b.delay = ((b.place.position.x - CASE_X0) / (CASE_X1 - CASE_X0)) * 0.3 + b.place.row * 0.03; b.shown = false; b.pos.z -= 0.06; }
    }
    rebuildPage(prev);
  }
  function settle(b: Body) {
    b.move = 'none'; b.t = 0; b.delay = 0; b.shown = true;
    b.pos.copy(b.place.position); b.quat.copy(b.place.quaternion);
  }
  function reveal(id: string) { const b = bodies.get(id); if (b && b.place.page !== page) setPage(b.place.page); return b; }

  function startMove(b: Body, move: Body['move'], delay = 0) {
    if (ctx.reducedMotion) { settle(b); if (move === 'arrive') b.glint = 0.001; return; }
    b.fromPos.copy(b.pos); b.fromQuat.copy(b.quat);
    b.move = move; b.t = 0; b.delay = delay; animating = true;
  }

  async function setBooks(books: BookRecord[]): Promise<void> {
    const mine = ++job;
    await ready;
    if (disposed || mine !== job) return;
    const next = computeLayout(books, decor?.sizes ?? [], first ? undefined : layout?.state);
    const visible = new Set<number>([Math.min(page, next.pages - 1)]);
    if (first) {
      // Open on the page holding whatever was read last.
      const last = books.reduce<BookRecord | null>((m, b) => ((b.lastOpenedAt ?? 0) > (m?.lastOpenedAt ?? 0) ? b : m), null);
      page = (last && next.placements.get(last.id)?.page) || 0;
      visible.add(page);
    }
    const wanted = books.map((rec) => ({ rec, dims: next.placements.get(rec.id)!.dims }));
    // Books on the visible page claim cover tiles first.
    const ranked = [...books].sort((a, b) => +visible.has(next.placements.get(b.id)!.page) - +visible.has(next.placements.get(a.id)!.page));
    await Promise.all([spines.sync(wanted), covers.sync(ranked.map((rec) => ({ rec, large: next.placements.get(rec.id)!.role === 'face' })))]);
    if (disposed || mine !== job) return;

    layout = next;
    for (const id of [...bodies.keys()]) if (!next.placements.has(id)) { bodies.delete(id); if (hovered === id) hovered = null; if (focused === id) focused = null; }
    for (const rec of books) {
      const place = next.placements.get(rec.id)!, old = bodies.get(rec.id);
      if (!old) {
        const b: Body = { rec, place, slot: -1, pos: place.position.clone(), quat: place.quaternion.clone(), fromPos: new THREE.Vector3(), fromQuat: new THREE.Quaternion(), move: 'none', t: 0, delay: 0, pull: 0, pullV: 0, drag: 0, dragV: 0, dragTo: 0, glint: 0, taken: false, shown: true, matrix: new THREE.Matrix4() };
        bodies.set(rec.id, b);
        if (!first) { arrive(b); pendingArrivals.delete(rec.id); }
        continue;
      }
      const was = old.place;
      old.rec = rec; old.place = place;
      if (old.taken) { settle(old); continue; }
      const upright = (r: string) => r === 'spine' || r === 'lean', turned = was.role !== place.role && !(upright(was.role) && upright(place.role));
      const far = turned || was.row !== place.row || was.page !== place.page || was.position.distanceTo(place.position) > 0.35;
      if (old.move === 'arrive') continue;
      if (old.pos.distanceToSquared(place.position) > 1e-8 || old.quat.angleTo(place.quaternion) > 1e-4) startMove(old, far ? 'hop' : 'slide', far ? hash01(rec.id, 7) * 0.12 : 0);
    }
    const wasFirst = first;
    first = false;
    rebuildPage(wasFirst ? -1 : page);
    for (const id of pendingArrivals) { const b = bodies.get(id); if (b) { if (!b.taken) arrive(b); pendingArrivals.delete(id); } }
  }

  function arrive(b: Body) {
    if (b.move === 'arrive' && b.t < 0.3) return;
    if (b.place.page !== page && layout) setPage(b.place.page);
    b.pos.copy(b.place.position); b.quat.copy(b.place.quaternion); b.glint = 0; b.pull = b.pullV = 0;
    startMove(b, 'arrive');
  }

  /* ---------- motion ---------- */
  function step(b: Body, dt: number): boolean {
    let busy = false;
    if (b.move !== 'none') {
      busy = true;
      if (b.delay > 0) b.delay -= dt;
      else {
        b.shown = true; b.t += dt;
        const A = b.place;
        if (b.move === 'slide') {
          const k = smooth(0, SLIDE, b.t);
          b.pos.lerpVectors(b.fromPos, A.position, k); b.quat.slerpQuaternions(b.fromQuat, A.quaternion, k);
          if (b.t >= SLIDE) settle(b);
        } else if (b.move === 'rise') {
          const u = Math.min(1, b.t / RISE), k = 1 + 2.1 * Math.pow(u - 1, 3) + 1.1 * Math.pow(u - 1, 2);
          b.pos.copy(A.position); b.pos.z -= 0.06 * (1 - k);
          if (u >= 1) settle(b);
        } else if (b.move === 'hop') {
          const u = b.t / HOP, out = smooth(0, 0.32, u) * (1 - smooth(0.66, 1, u)), k = smooth(0.18, 0.8, u);
          b.pos.lerpVectors(b.fromPos, A.position, k); b.pos.z += out * (A.dims.width + 0.06); b.quat.slerpQuaternions(b.fromQuat, A.quaternion, k);
          if (u >= 1) { settle(b); b.pullV = -0.8; }
        } else {
          // Appears cover-first in front of its place, turns spine-out, and is pushed home.
          const u = b.t / ARRIVE, face = A.role === 'face', turn = smooth(0.26, 0.60, u), push = Math.pow(smooth(0.50, 0.84, u), 1.6);
          b.pos.copy(A.position);
          b.pos.z += (1 - push) * (face ? 0.17 : A.dims.width + 0.15);
          b.pos.y += (1 - smooth(0.05, 0.5, u)) * 0.085 + (1 - push) * 0.012;
          b.quat.slerpQuaternions(VIEWER, A.quaternion, turn);
          if (u > 0.78 && b.glint === 0) { b.glint = 0.001; nudge(b, 1.6); }
          if (u >= 1) settle(b);
        }
      }
    }
    if (b.glint > 0) { busy = true; b.glint += dt / 0.95; if (b.glint >= 1) b.glint = 0; if (b.slot >= 0) { data[(b.slot * INSTANCE_TEXELS + 8) * 4 + 3] = b.glint; dataTex.needsUpdate = true; } }

    const to = b.place.id === activeId() && b.move === 'none' && !b.taken ? 1 : 0;
    if (ctx.reducedMotion) {
      if (b.pull !== to) { b.pull += Math.sign(to - b.pull) * Math.min(Math.abs(to - b.pull), dt * 9); busy = true; }
      b.drag = b.dragV = 0;
      return busy;
    }
    if (b.pull !== to || b.pullV !== 0) {
      b.pullV += ((to - b.pull) * 190 - b.pullV * 19) * dt; b.pull += b.pullV * dt; busy = true;
      if (Math.abs(b.pull - to) < 5e-4 && Math.abs(b.pullV) < 5e-3) { b.pull = to; b.pullV = 0; }
    }
    if (b.drag !== b.dragTo || b.dragV !== 0) {
      b.dragV += ((b.dragTo - b.drag) * 150 - b.dragV * 15) * dt; b.drag += b.dragV * dt; busy = true;
      if (Math.abs(b.drag - b.dragTo) < 1e-3 && Math.abs(b.dragV) < 1e-2) { b.drag = b.dragTo; b.dragV = 0; }
    }
    return busy;
  }
  /** Impulse on the books either side, as when one is pushed home between them. */
  function nudge(b: Body, v: number) {
    for (const id of [b.place.left, b.place.right]) { const o = id ? bodies.get(id) : undefined; if (o) o.dragV -= v * 3; }
  }
  /** Friction: a pulled book draws its neighbours a few millimetres with it, the next ones less. */
  function retarget() {
    for (const b of order) b.dragTo = 0;
    const id = activeId(), b = id ? bodies.get(id) : undefined;
    if (b && (b.place.role === 'spine' || b.place.role === 'lean')) for (const side of ['left', 'right'] as const) {
      let o: Body | undefined = b;
      for (const k of [1, 0.35]) { const n: string | null = o.place[side]; o = n ? bodies.get(n) : undefined; if (!o || o.taken) break; o.dragTo = k; }
    }
    animating = true;
  }

  /* ---------- picking ---------- */
  const ray = new THREE.Ray(), local = new THREE.Ray(), bounds = new THREE.Box3(), hit = new THREE.Vector3(), inv = new THREE.Quaternion();
  function pick(ndc: THREE.Vector2): string | null {
    ray.origin.setFromMatrixPosition(ctx.camera.matrixWorld);
    ray.direction.set(ndc.x, ndc.y, 0.5).unproject(ctx.camera).sub(ray.origin).normalize();
    let best: string | null = null, dist = Infinity;
    for (const b of order) {
      if (b.taken || !b.shown) continue;
      const p = b.place, d = p.dims;
      inv.copy(p.quaternion).invert();
      local.origin.copy(ray.origin).sub(p.position).applyQuaternion(inv);
      local.direction.copy(ray.direction).applyQuaternion(inv);
      bounds.min.set(-d.width / 2, -d.height / 2, -d.thickness / 2); bounds.max.set(d.width / 2, d.height / 2, d.thickness / 2);
      // The proxy already covers the pulled-out position, so hovering cannot flicker at the edges.
      tmpV.set(0, 0, p.role === 'face' ? 0.034 : PULL).applyQuaternion(inv);
      bounds.expandByPoint(hit.copy(bounds.min).add(tmpV)); bounds.expandByPoint(hit.copy(bounds.max).add(tmpV));
      if (!local.intersectBox(bounds, hit)) continue;
      const t = hit.distanceTo(local.origin) - (p.id === hovered ? 0.004 : 0);
      if (t < dist) { dist = t; best = p.id; }
    }
    return best;
  }

  const currentPose = (b: Body): BookPose => {
    const out = { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), dims: { ...b.place.dims } };
    pose(b);
    out.position.copy(tmpP); out.quaternion.copy(tmpQ);
    return out;
  };

  function release() {
    surface?.dispose(); decor?.dispose();
    if (props) { props.geometry.dispose(); (props.material as THREE.Material).dispose(); }
  }

  const shelf: PagedShelf = {
    get active() { return activeId(); },
    get page() { return page; },
    get pageCount() { return layout?.pages ?? 1; },
    setPage,
    onPage(cb) { pageListeners.add(cb); return () => pageListeners.delete(cb); },
    setBooks,
    inspect() {
      const m = new THREE.Matrix4();
      return order.map((b) => { mesh.getMatrixAt(b.slot, m); const e = m.elements; return { id: b.rec.id, scale: Math.hypot(e[0], e[1], e[2]), position: [e[12], e[13], e[14]] }; });
    },
    pointer(ndc) {
      const id = ndc ? pick(ndc) : null;
      if (id !== hovered) { hovered = id; retarget(); }
      return id;
    },
    focusBook(id) {
      if (id === focused) return;
      focused = id && bodies.has(id) ? id : null;
      if (focused) reveal(focused);
      retarget();
    },
    take(id) {
      const b = reveal(id);
      if (!b || b.taken) return null;
      if (b.move !== 'none' && b.move !== 'slide') settle(b);
      const out = currentPose(b);
      b.taken = true; b.pull = b.pullV = 0; b.drag = b.dragV = 0;
      settle(b);
      if (hovered === id) hovered = null;
      if (focused === id) focused = null;
      grounded(); retarget();
      return out;
    },
    slotPose(id) {
      const b = reveal(id);
      return b ? { position: b.place.position.clone(), quaternion: b.place.quaternion.clone(), dims: { ...b.place.dims } } : null;
    },
    put(id) {
      const b = bodies.get(id);
      if (!b || !b.taken) return;
      b.taken = false; settle(b); grounded();
      if (!ctx.reducedMotion) nudge(b, 0.9);
      animating = true;
    },
    celebrate(id) {
      const b = bodies.get(id);
      if (!b) pendingArrivals.add(id); else if (!b.taken) arrive(b);
    },
    labelAnchor(id) {
      const b = bodies.get(id);
      if (!b || b.slot < 0) return null;
      const d = b.place.dims, r = b.place.role;
      if (r === 'face') tmpV.set(0, d.height / 2, d.thickness / 2);
      else if (r === 'stack' || r === 'top') tmpV.set(-d.width / 2, 0, d.thickness / 2);
      else tmpV.set(-d.width / 2, d.height / 2, 0);
      tmpV.applyMatrix4(b.taken ? pivotMatrix.compose(b.place.position, b.place.quaternion, tmpS.setScalar(1)) : b.matrix).project(ctx.camera);
      if (tmpV.z > 1 || tmpV.z < -1) return null;
      return { x: (tmpV.x * 0.5 + 0.5) * ctx.viewport.width, y: (0.5 - tmpV.y * 0.5) * ctx.viewport.height };
    },
    update(dt) {
      const { fire } = ctx, L = SHELF_LIGHT;
      uniforms.uFirePos.value.copy(fire.position).add(L.fireOffset);
      uniforms.uFireCol.value.copy(L.fireColor).multiply(fire.color).multiplyScalar(L.fireGain * fire.intensity);
      if (material.envMap !== ctx.envMap) {
        material.envMap = ctx.envMap; material.envMapIntensity = L.envIntensity; material.needsUpdate = true;
        if (props) { const m = props.material as THREE.MeshStandardMaterial; m.envMap = ctx.envMap; m.envMapIntensity = L.envIntensity * 1.6; m.needsUpdate = true; }
      }
      if (animating) {
        const h = Math.min(dt, 0.05), n = Math.max(1, Math.ceil(h / 0.0167));
        let busy = false;
        for (const b of order) {
          let moved = false;
          for (let i = 0; i < n; i++) moved = step(b, h / n) || moved;
          // Unconditional: taking, returning or settling a book changes its matrix without any motion.
          pose(b);
          busy = busy || moved;
        }
        mesh.instanceMatrix.needsUpdate = true;
        shadowDirty = true; animating = busy;
      }
      // Even for an empty case: the depth texture only becomes a valid shadow sampler once it has been drawn to.
      if (shadowDirty) renderShadow();
    },
    setQuality(_q: QualityTier) { /* one draw call and one cached 1024 shadow map: nothing worth scaling live */ },
    dispose() {
      disposed = true;
      group.removeFromParent();
      geometry.dispose(); material.dispose(); depthMaterial.dispose(); occluder.dispose(); mesh.dispose(); dataTex.dispose();
      boxes.forEach((b) => b.dispose()); shadowRT.depthTexture?.dispose(); shadowRT.dispose();
      spines.dispose(); covers.dispose(); catcher.dispose(); release();
      bodies.clear(); order = []; pageListeners.clear();
    },
  };
  const pivotMatrix = new THREE.Matrix4();
  return shelf;
}
