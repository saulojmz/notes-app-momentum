/**
 * Where every book stands. Pure and deterministic: a function of the library (in the order books were added), hashes of
 * their ids, and optionally the previous row assignment, which keeps everything else still when a book is removed.
 */
import * as THREE from 'three';
import type { BookDims, BookRecord } from '../core/contracts';
import { bookDims } from '../core/dims';
import { hash01 } from './binding';

export const CASE_X0 = 0.46, CASE_X1 = 2.24;
export const ROW_Y = [0.94, 1.31, 1.68, 2.05];
export const ROW_CLEAR = 0.335;
export const SPINE_Z = 0.31;
const INNER = CASE_X1 - CASE_X0, MARGIN = 0.003, GAP = 0.0007;
/** Eye-level rows first. */
const EYE = [1, 2];
/** Relative fullness the rows are kept at while there is room to choose. */
const ROW_WEIGHT = [0.82, 1, 0.96, 0.74];
/** Up to this many books live on the two eye-level rows only. */
const COSY = 12;

export type Role = 'spine' | 'lean' | 'face' | 'stack' | 'top';

export interface Placement {
  id: string;
  page: number;
  row: number;
  role: Role;
  dims: BookDims;
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  /** Clearance from the front cover (local +Z) and back cover (−Z) to whatever is beside it, at the tail and at the head. */
  gapF: [number, number];
  gapB: [number, number];
  /** World height of the tops of those neighbours; above them the sides are open. */
  topF: number;
  topB: number;
  /** Clearance beyond the head of the book. */
  gapHead: number;
  /** Something lies on it, so it may slide but not tip. */
  covered: boolean;
  left: string | null;
  right: string | null;
}

export interface PropSlot { kind: 'stand' | 'decor' | 'bookend'; row: number; page: number; x: number; y: number; z: number; yaw: number; width: number; height: number; index: number; }

export interface Layout { placements: Map<string, Placement>; props: PropSlot[]; pages: number; rowOf: Map<string, number>; }

/** Size of each decorative object (see decor.ts); `rows` lists its favourite rows, best first. */
export interface DecorSize { width: number; depth: number; height: number; row: number; onStack: boolean }

type Item = { rec: BookRecord; d: BookDims };
type Block =
  | { t: 'run'; items: Item[]; w: number; lean: number; dir: 1 | -1 }
  | { t: 'face'; item: Item; w: number }
  | { t: 'stack'; items: Item[]; w: number; decor: number }
  | { t: 'decor'; index: number; w: number };

const UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
const LYING = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const FACE_TILT = 0.15;
const sum = <T>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);

/** Horizontal reach of a leaning book: how far its foot stands from the neighbour, and its whole footprint. */
function leanOf(it: Item, neighbour: Item) {
  const a = 0.12 + hash01(it.rec.id, 31) * 0.09, { height: h, thickness: t } = it.d, hn = neighbour.d.height;
  const foot = h * Math.cos(a) <= hn ? h * Math.sin(a) : hn * Math.tan(a);
  return { angle: a, foot, width: foot + t * Math.cos(a) };
}

const runWidth = (items: Item[]) => sum(items, (i) => i.d.thickness + GAP);

function assignRows(items: Item[], sticky?: Map<string, number>) {
  // rows[page][row]
  const pages: { rows: Item[][]; load: number[]; tops: Item[][] }[] = [];
  const page = () => { const p = { rows: [[], [], [], []] as Item[][], load: [0, 0, 0, 0], tops: [[], [], [], []] as Item[][] }; pages.push(p); return p; };
  let p = page();
  const cap = INNER - MARGIN * 2;
  const total = sum(items, (i) => i.d.thickness + GAP);
  const cosy = items.length <= COSY;
  items.forEach((it, n) => {
    const w = it.d.thickness + GAP;
    const kept = pages.length === 1 && total < cap * 3.9 ? sticky?.get(it.rec.id) : undefined;
    if (kept !== undefined && p.load[kept] + w <= cap) { p.rows[kept].push(it); p.load[kept] += w; return; }
    const open = n < COSY && (cosy || pages.length === 1) ? EYE : [0, 1, 2, 3];
    const pick = (rows: number[]) => {
      let best = -1, score = Infinity;
      for (const r of rows) {
        if (p.load[r] + w > cap) continue;
        const s = (p.load[r] + (n < COSY ? hash01(it.rec.id, 41 + r) * 0.03 : 0)) / ROW_WEIGHT[r];
        if (s < score) { score = s; best = r; }
      }
      return best;
    };
    let r = pick(open);
    if (r < 0) r = pick([0, 1, 2, 3]);
    if (r < 0) {
      // Every row is full: lay it across the tops, as one does, before starting another page.
      const fits = [1, 0, 2, 3].filter((k) => it.d.thickness < 0.052 && it.d.width < 0.24 && (p.tops[k].length + 1) * 0.29 < cap - 0.1 && Math.max(...p.rows[k].map((q) => q.d.height)) + it.d.thickness < ROW_CLEAR - 0.004);
      if (fits.length) { const k = fits.reduce((a, b) => (p.tops[b].length < p.tops[a].length ? b : a)); p.tops[k].push(it); return; }
      p = page(); r = pick([0, 1, 2, 3]);
    }
    p.rows[r].push(it); p.load[r] += w;
  });
  return pages;
}

export function computeLayout(books: BookRecord[], decor: DecorSize[], sticky?: Map<string, number>): Layout {
  const items: Item[] = [...books].sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1)).map((rec) => ({ rec, d: bookDims(rec) }));
  const recent = items.reduce<Item | null>((m, i) => (i.rec.lastOpenedAt != null && (!m || i.rec.lastOpenedAt > (m.rec.lastOpenedAt ?? 0)) ? i : m), null) ?? items[items.length - 1] ?? null;
  const out: Layout = { placements: new Map(), props: [], pages: 1, rowOf: new Map() };
  const pages = assignRows(items, sticky);
  out.pages = pages.length;
  pages.forEach((p, page) => p.rows.forEach((row, r) => {
    for (const it of row) out.rowOf.set(it.rec.id, r);
    layAcross(row, p.tops[r], r);
    composeRow(out, page, r, row, p.tops[r], recent, decor, books.length);
  }));
  return out;
}

/** On a crowded row one or two slim books end up lying across the others, which also buys the row a little air. */
function layAcross(items: Item[], tops: Item[], row: number) {
  const W = INNER - MARGIN * 2;
  if (tops.length || items.length < 26 || W - runWidth(items) > 0.16) return;
  const slim = items.filter((i) => i.d.thickness < 0.034 && i.d.width < 0.2 && hash01(i.rec.id, 101) < 0.4).sort((a, b) => hash01(a.rec.id, 102) - hash01(b.rec.id, 102)).slice(0, 1 + (row % 2));
  for (const it of slim) { items.splice(items.indexOf(it), 1); tops.push(it); }
}

function composeRow(out: Layout, page: number, row: number, items: Item[], tops: Item[], recent: Item | null, decor: DecorSize[], total: number) {
  const W = INNER - MARGIN * 2;
  const wants = decor.map((d, index) => ({ ...d, index })).filter((d) => d.row === row);
  let free = W - runWidth(items);
  let rest = items.slice();
  const faces: Item[] = [], stacks: Item[][] = [];
  const takeOut = (it: Item) => { rest = rest.filter((x) => x !== it); };

  // Covers on display: the most recently opened first, then a stable few by hash.
  const n = items.length;
  const maxFaces = n <= 2 ? 1 : n <= 6 ? 2 : total > 70 ? 1 : row === 1 || row === 2 ? 2 : 1;
  const byWhim = items.slice().sort((a, b) => (a === recent ? -1 : b === recent ? 1 : hash01(a.rec.id, 51) - hash01(b.rec.id, 51)));
  for (const it of byWhim) {
    const cost = it.d.width + 0.05 - it.d.thickness;
    if (faces.length >= maxFaces || free - cost < (it === recent ? 0.02 : n > 14 ? 0.3 : 0.12)) break;
    if (it !== recent && total > 120) break;
    faces.push(it); takeOut(it); free -= cost;
  }
  // Small flat stacks once there are enough books; a lone survivor always lies down rather than balancing on its tail.
  const pile = (k: number, salt: number) => {
    const order = rest.slice().sort((a, b) => hash01(a.rec.id, salt) - hash01(b.rec.id, salt)).slice(0, k);
    const w = Math.max(...order.map((i) => i.d.height)), h = sum(order, (i) => i.d.thickness);
    const cost = w + 0.02 - runWidth(order);
    if (h > 0.2 || free - cost < 0.1) return;
    order.sort((a, b) => b.d.height * b.d.width - a.d.height * a.d.width || (a.rec.id < b.rec.id ? -1 : 1));
    stacks.push(order); order.forEach(takeOut); free -= cost;
  };
  if (rest.length === 1 || rest.length === 2) pile(rest.length, 61);
  else if (rest.length >= 6 && free > 0.4) { pile(row % 2 ? 3 : 2, 61); if (rest.length >= 12 && free > 0.75) pile(3, 62); }

  // Uprights form one to three runs; membership is by hash so that adding a book never moves another between runs.
  let runs: Item[][] = [];
  if (rest.length) {
    const R = rest.length < 7 || free < 0.16 ? 1 : rest.length < 18 || free < 0.4 ? 2 : 3;
    runs = Array.from({ length: R }, () => []);
    for (const it of rest) runs[Math.min(R - 1, Math.floor(hash01(it.rec.id, 71) * R))].push(it);
    for (let i = runs.length - 1; i >= 0; i--) if (runs[i].length < 3 && runs.length > 1) { const [small] = runs.splice(i, 1); runs[Math.max(0, i - 1)].push(...small); }
  }

  const displays: Block[] = [];
  const nf = faces.length, ns = stacks.length;
  for (let i = 0; i < Math.max(nf, ns); i++) {
    if (faces[i]) displays.push({ t: 'face', item: faces[i], w: faces[i].d.width });
    if (stacks[i]) displays.push({ t: 'stack', items: stacks[i], w: Math.max(...stacks[i].map((x) => x.d.height)), decor: -1 });
  }
  let blocks: Block[] = [];
  const runBlocks = runs.map<Block>((r) => ({ t: 'run', items: r, w: runWidth(r), lean: 0, dir: 1 }));
  if (row % 2 === 0 && displays.length > 1) blocks.push(displays.shift()!);
  while (runBlocks.length || displays.length) {
    if (runBlocks.length) blocks.push(runBlocks.shift()!);
    if (displays.length) blocks.push(displays.shift()!);
    if (displays.length > runBlocks.length) blocks.push(displays.shift()!);
  }
  if (hash01(`row${row}`, 5) < 0.5) blocks.reverse();
  free = W - sum(blocks, (b) => b.w);

  // A leaning book closes a run that has air beside it.
  blocks.forEach((b, i) => {
    if (b.t !== 'run' || b.items.length < 3) return;
    b.dir = i === blocks.length - 1 && blocks.length > 1 ? -1 : 1;
    const last = b.dir > 0 ? b.items[b.items.length - 1] : b.items[0], prev = b.dir > 0 ? b.items[b.items.length - 2] : b.items[1];
    if (last.d.thickness > 0.055 || last.d.height > prev.d.height + 0.02) return;
    const extra = leanOf(last, prev).width - last.d.thickness;
    if (free - extra > 0.1 && total < 170) { b.lean = extra; b.w += extra; free -= extra; }
  });

  // Decorative objects take what is left, and are the first thing to go.
  const spare = () => W - sum(blocks, (b) => b.w) - blocks.length * 0.03;
  for (const d of wants) {
    if (spare() < d.width + (n ? 0.16 : 0.1)) continue;
    const host = d.onStack ? blocks.find((b): b is Extract<Block, { t: 'stack' }> => b.t === 'stack' && b.decor < 0 && sum(b.items, (i) => i.d.thickness) + d.height < ROW_CLEAR - 0.02 && b.w > d.width + 0.06) : undefined;
    if (host) { host.decor = d.index; continue; }
    // Beside displays rather than in the middle of a run; stable by index.
    const at = blocks.length <= 1 ? (d.index % 2 ? blocks.length : 0) : 1 + (d.index % (blocks.length - 1));
    blocks.splice(at, 0, { t: 'decor', index: d.index, w: d.width });
  }

  // Shares of the remaining air. Runs like to stand against the sides of the case.
  free = W - sum(blocks, (b) => b.w);
  let shares: number[] = [];
  const roomy = free > 0.5;
  for (let i = 0; i <= blocks.length; i++) {
    const a = blocks[i - 1], b = blocks[i];
    // Things stand in loose groups with a couple of real pauses, not evenly like a shop window.
    let s = i % 2 === row % 2 ? 1 + hash01(`gap${row}`, i) * 0.6 : 0.3 + hash01(`gap${row}`, i) * 0.12;
    if (!a) s = b?.t === 'run' ? (roomy ? 0.12 : 0) : 0.75;
    else if (!b) s = a.t === 'run' ? (roomy ? 0.12 : 0) : 0.75;
    shares.push(s);
  }
  // A packed single run keeps to the left, leaving a sliver at the end.
  if (blocks.length === 1 && blocks[0].t === 'run') { shares[0] = 0; shares[1] = 1; }
  if (free > 0.62) {
    // Few things on a long shelf: gather them into one group a little off centre, or two with a pause between.
    const k = blocks.length, split = k >= 4 ? Math.round(k / 2) : -1, lean = 0.36 + hash01(`side${row}`, 3) * 0.28;
    shares = shares.map((_, i) => (i === 0 || i === k ? 0 : i === split ? 0.26 : 0.045 + hash01(`gap${row}`, i) * 0.04));
    const left = Math.max(0, free - sum(shares, (x) => x));
    shares[0] = left * lean; shares[k] = left * (1 - lean);
  }
  const S = sum(shares, (x) => x) || 1;
  const y0 = ROW_Y[row];
  let x = CASE_X0 + MARGIN;
  type Edge = { x0: number; x1: number };
  const edges: Edge[] = [];
  let runTop: { x0: number; x1: number; items: { x0: number; x1: number; h: number; id: string }[] }[] = [];
  blocks.forEach((b, bi) => {
    x += (free * shares[bi]) / S;
    edges.push({ x0: x, x1: x + b.w });
    if (b.t === 'decor') {
      const d = decor[b.index];
      out.props.push({ kind: 'decor', row, page, x: x + b.w / 2, y: y0, z: 0.215, yaw: (hash01(`yaw${b.index}`) - 0.5) * 0.5, width: d.width, height: d.height, index: b.index });
    } else if (b.t === 'face') placeFace(out, page, row, b.item, x + b.w / 2);
    else if (b.t === 'stack') {
      let y = y0;
      b.items.forEach((it, i) => {
        const j = (k: number) => hash01(it.rec.id, 80 + k) - 0.5;
        const q = new THREE.Quaternion().setFromAxisAngle(AY, j(0) * 0.09).multiply(LYING);
        const above = b.items.length - 1 - i;
        put(out, page, row, 'stack', it, new THREE.Vector3(x + b.w / 2 + j(1) * 0.012, y + it.d.thickness / 2, SPINE_Z - 0.004 - it.d.width / 2 + j(2) * 0.008), q,
          { gapF: above ? [0.001, 0.001] : [0.2, 0.2], gapB: [0, 0], gapHead: 0.1, topF: 9, topB: 9, covered: above > 0 || b.decor >= 0 });
        y += it.d.thickness + 0.0003;
      });
      if (b.decor >= 0) out.props.push({ kind: 'decor', row, page, x: x + b.w / 2 + (hash01(`on${row}`) - 0.5) * 0.05, y, z: 0.215, yaw: (hash01(`yaw${b.decor}`) - 0.5) * 0.7, width: decor[b.decor].width, height: decor[b.decor].height, index: b.decor });
    } else {
      const its: { x0: number; x1: number; h: number; id: string }[] = [];
      let cx = x;
      b.items.forEach((it, i) => {
        const leanHere = b.lean > 0 && i === (b.dir > 0 ? b.items.length - 1 : 0);
        const z = SPINE_Z - it.d.width / 2 + (hash01(it.rec.id, 91) - 0.5) * 0.005 - (hash01(it.rec.id, 92) < 0.12 ? 0.007 : 0);
        if (leanHere) {
          const prev = b.items[b.dir > 0 ? i - 1 : 1], l = leanOf(it, prev), s = b.dir;
          // Pivot is the bottom edge nearest the neighbour.
          const px = s > 0 ? cx + l.foot : cx + l.width - l.foot;
          const c = Math.cos(l.angle), sn = Math.sin(l.angle), hx = (it.d.thickness / 2) * s, hy = it.d.height / 2;
          const q = new THREE.Quaternion().setFromAxisAngle(AZ, l.angle * s).multiply(UP);
          put(out, page, row, 'lean', it, new THREE.Vector3(px + hx * c - s * hy * sn, y0 + Math.abs(hx) * sn + hy * c, z), q,
            { gapF: [0.2, 0.2], gapB: [0.2, 0.2], gapHead: ROW_CLEAR - it.d.height, topF: 9, topB: 9, covered: false });
          cx += l.width + GAP;
        } else {
          its.push({ x0: cx, x1: cx + it.d.thickness, h: it.d.height, id: it.rec.id });
          const q = new THREE.Quaternion().setFromAxisAngle(AY, (hash01(it.rec.id, 93) - 0.5) * 0.007).multiply(UP);
          put(out, page, row, 'spine', it, new THREE.Vector3(cx + it.d.thickness / 2, y0 + it.d.height / 2, z), q,
            { gapF: [0.2, 0.2], gapB: [0.2, 0.2], gapHead: ROW_CLEAR - it.d.height, topF: 9, topB: 9, covered: false });
          cx += it.d.thickness + GAP;
        }
      });
      runTop.push({ x0: x, x1: x + b.w, items: its });
      // Neighbour clearances within the run. Front covers face +X.
      b.items.forEach((it, i) => {
        const p = out.placements.get(it.rec.id)!, L = b.items[i - 1], R = b.items[i + 1];
        const touching = (o: Item): [number, number] => {
          const q = out.placements.get(o.rec.id)!, lean = p.role === 'lean' ? it : q.role === 'lean' ? o : null;
          return lean ? [leanOf(lean, lean === it ? o : it).foot, 0.001] : [0.0012, 0.0012];
        };
        if (R) { p.gapF = touching(R); p.topF = y0 + R.d.height; p.right = R.rec.id; }
        if (L) { p.gapB = touching(L); p.topB = y0 + L.d.height; p.left = L.rec.id; }
      });
    }
    x += b.w;
  });
  // Clearance between blocks.
  blocks.forEach((b, i) => {
    if (b.t !== 'run' || !b.items.length) return;
    const first = out.placements.get(b.items[0].rec.id)!, last = out.placements.get(b.items[b.items.length - 1].rec.id)!;
    const l = Math.max(0.0015, edges[i].x0 - (i ? edges[i - 1].x1 : CASE_X0)), r = Math.max(0.0015, (i < blocks.length - 1 ? edges[i + 1].x0 : CASE_X1) - edges[i].x1);
    if (first.role !== 'lean') first.gapB = [l, l];
    if (last.role !== 'lean') last.gapF = [r, r];
  });
  // Books laid across the tops of a full row.
  if (tops.length && runTop.length) {
    const under = runTop.flatMap((r) => r.items), x0 = under[0].x0, x1 = under[under.length - 1].x1;
    const slot = (x1 - x0) / Math.max(tops.length, 2);
    tops.forEach((it, i) => {
      const cx = x0 + slot * (i + 0.5 + (tops.length === 1 && row % 2 ? 1 : 0)) + (slot - it.d.height) * (hash01(it.rec.id, 95) - 0.5) * 0.8;
      const a = cx - it.d.height / 2, c = cx + it.d.height / 2;
      const below = under.filter((u) => u.x1 > a && u.x0 < c), y = y0 + Math.max(...below.map((u) => u.h)) + 0.0004;
      for (const u of below) { const p = out.placements.get(u.id)!; p.covered = true; p.gapHead = 0.004; }
      const q = new THREE.Quaternion().setFromAxisAngle(AY, (hash01(it.rec.id, 96) - 0.5) * 0.08).multiply(LYING);
      put(out, page, row, 'top', it, new THREE.Vector3(cx, y + it.d.thickness / 2, SPINE_Z - 0.012 - it.d.width / 2), q,
        { gapF: [0.03, 0.03], gapB: [0.004, 0.004], gapHead: 0.05, topF: 9, topB: 9, covered: false });
    });
  }
}

function placeFace(out: Layout, page: number, row: number, it: Item, x: number) {
  const { height: h, thickness: t, width } = it.d;
  const q = new THREE.Quaternion().setFromAxisAngle(AY, (hash01(it.rec.id, 97) - 0.5) * 0.07).multiply(new THREE.Quaternion().setFromAxisAngle(AX, -FACE_TILT));
  const lift = 0.007, front = 0.268;
  const pivot = new THREE.Vector3(x, ROW_Y[row] + lift, front - t);
  const position = new THREE.Vector3(0, h / 2, t / 2).applyQuaternion(q).add(pivot);
  put(out, page, row, 'face', it, position, q, { gapF: [1, 1], gapB: [0.04, 0.02], gapHead: ROW_CLEAR - h, topF: 9, topB: 9, covered: false });
  out.props.push({ kind: 'stand', row, page, x, y: ROW_Y[row], z: front, yaw: Math.atan2(2 * (q.w * q.y), 1 - 2 * q.y * q.y), width: width * 0.5, height: t, index: 0 });
}

function put(out: Layout, page: number, row: number, role: Role, it: Item, position: THREE.Vector3, quaternion: THREE.Quaternion, rest: Pick<Placement, 'gapF' | 'gapB' | 'gapHead' | 'topF' | 'topB' | 'covered'>) {
  out.placements.set(it.rec.id, { id: it.rec.id, page, row, role, dims: it.d, position, quaternion, left: null, right: null, ...rest });
}
