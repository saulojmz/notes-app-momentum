/**
 * Where every book stands. The arrangement is grown one book at a time, in the order books were added, by a rule that
 * never disturbs what is already there while there is room: display places have fixed positions, runs grow inward from
 * the sides of the case. So the same library always gives the same shelf, and adding a book leaves the others alone.
 * Passing the previous arrangement back in keeps the survivors in place when a book is removed.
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
/** Relative fullness the rows are kept at once all four are in use. */
const ROW_WEIGHT = [0.86, 1, 0.98, 0.78];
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

export interface PropSlot { kind: 'stand' | 'decor'; row: number; page: number; x: number; y: number; z: number; yaw: number; width: number; height: number; index: number; }

export interface Layout { placements: Map<string, Placement>; props: PropSlot[]; pages: number; state: PageState[]; }

/** Size of each decorative object (see decor.ts); `rows` lists its favourite rows, best first. */
export interface DecorSize { width: number; depth: number; height: number; row: number; onStack: boolean }

type Item = { rec: BookRecord; d: BookDims };

/** Books in the order they arrived in each place. `left` grows rightward from the left side of the case, `right` leftward. */
interface RowState { left: Item[]; right: Item[]; faces: (Item | null)[]; stack: Item[]; tops: Item[] }
export type PageState = RowState[];

/** Fixed centres (metres from the left side of the case) of the display places and ornaments of each row. */
type Display = 'face' | 'stack';
/** `recipe` is what the first few books of the row become; most small libraries are all covers. */
const PLAN: { faces: number[]; stack: number; decor: number[]; recipe: Display[] }[] = [
  { faces: [1.1], stack: 0.5, decor: [0.8, 1.3], recipe: ['face', 'stack', 'stack', 'stack'] },
  { faces: [0.44, 1.18], stack: 0.89, decor: [0.625, 1.36], recipe: ['face', 'stack', 'face', 'stack', 'stack'] },
  { faces: [1.29, 0.48, 0.87], stack: 0.18, decor: [1.08], recipe: ['face', 'face', 'face', 'stack', 'stack'] },
  { faces: [0.5], stack: 1.26, decor: [0.74, 0.99], recipe: ['face', 'stack', 'stack', 'stack'] },
];

const W = INNER - MARGIN * 2;
const UP = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
const LYING = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0)));
const AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
const FACE_TILT = 0.12, FACE_FRONT = 0.298;
const sum = <T>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);
const runWidth = (items: Item[]) => sum(items, (i) => i.d.thickness + GAP);
const stackHeight = (items: Item[]) => sum(items, (i) => i.d.thickness + 0.0003);

/** Horizontal reach of a leaning book: how far its foot stands from the neighbour, and its whole footprint. */
function leanOf(it: Item, neighbour: Item) {
  const a = 0.12 + hash01(it.rec.id, 31) * 0.09, { height: h, thickness: t } = it.d, hn = neighbour.d.height;
  const foot = h * Math.cos(a) <= hn ? h * Math.sin(a) : hn * Math.tan(a);
  return { angle: a, foot, width: foot + t * Math.cos(a) };
}

/* ---------- growing ---------- */

const newRow = (): RowState => ({ left: [], right: [], faces: [], stack: [], tops: [] });
const rowBooks = (r: RowState): Item[] => [...r.left, ...r.right, ...r.stack, ...r.tops, ...r.faces.filter((f): f is Item => !!f)];

/** Space taken by the displays of a row, in metres from the left side. */
function displays(row: RowState, r: number): { x0: number; x1: number }[] {
  const out: { x0: number; x1: number }[] = [];
  row.faces.forEach((f, i) => { if (f) out.push({ x0: PLAN[r].faces[i] - f.d.width / 2, x1: PLAN[r].faces[i] + f.d.width / 2 }); });
  if (row.stack.length) { const h = Math.max(...row.stack.map((i) => i.d.height)) / 2 + 0.006; out.push({ x0: PLAN[r].stack - h, x1: PLAN[r].stack + h }); }
  return out;
}
/** Air left at the inner end of a run before it meets a display or the other run. */
function room(row: RowState, r: number, side: 'left' | 'right'): number {
  const l = runWidth(row.left), rr = runWidth(row.right), d = displays(row, r);
  if (side === 'left') return Math.min(W - rr, ...d.map((x) => x.x0 - 0.015)) - l;
  return W - rr - Math.max(l, ...d.map((x) => x.x1 + 0.015));
}
const clearOf = (x0: number, x1: number, row: RowState, r: number) => x0 > runWidth(row.left) + 0.012 && x1 < W - runWidth(row.right) - 0.012 && displays(row, r).every((d) => x1 < d.x0 - 0.012 || x0 > d.x1 + 0.012);

function tryRun(row: RowState, r: number, it: Item): boolean {
  const w = it.d.thickness + GAP, a = room(row, r, 'left'), b = room(row, r, 'right');
  if (Math.max(a, b) < w) return false;
  // One run gets going before the other starts.
  const side = b >= w && (row.right.length < 5 || a < w || (row.left.length >= 4 && b > a)) ? 'right' : 'left';
  row[side].push(it);
  return true;
}
function tryPlace(row: RowState, r: number, it: Item): boolean {
  const role = PLAN[r].recipe[rowBooks(row).length];
  if (role === 'face') {
    const i = PLAN[r].faces.findIndex((_, k) => !row.faces[k]), x = PLAN[r].faces[i];
    if (i >= 0 && clearOf(x - it.d.width / 2, x + it.d.width / 2, row, r)) { row.faces[i] = it; return true; }
  }
  if (role && row.stack.length < 3) {
    const top = row.stack[row.stack.length - 1], h = it.d.height / 2 + 0.006, c = PLAN[r].stack;
    const others = { ...row, stack: [] };
    if (stackHeight(row.stack) + it.d.thickness < 0.19 && (!top || (it.d.height < top.d.height + 0.018 && it.d.width < top.d.width + 0.03)) && clearOf(c - h, c + h, others, r)) { row.stack.push(it); return true; }
  }
  // In a long row the odd slim book ends up lying across the others.
  if (row.right.length >= 9 && it.d.thickness < 0.034 && hash01(it.rec.id, 101) < 0.14 && tryTop(row, r, it, 1)) return true;
  return tryRun(row, r, it);
}

interface TopSpan { x0: number; x1: number; y: number }
/** A place across the tops of a run, counted inward from the side of the case. */
function topSpan(row: RowState, side: 'left' | 'right', from: number, it: Item): TopSpan | null {
  const run = row[side], want = from + it.d.height;
  let x = 0, y = 0;
  for (const b of run) {
    const b0 = x; x += b.d.thickness + GAP;
    if (x > from && b0 < want) y = Math.max(y, b.d.height);
    if (x >= want) break;
  }
  if (x < want || y + it.d.thickness > ROW_CLEAR - 0.004) return null;
  return side === 'left' ? { x0: from, x1: want, y } : { x0: W - want, x1: W - from, y };
}
/** Tops alternate between the runs; each keeps the place it was first given because runs only grow at the inner end. */
function topPlaces(row: RowState): (TopSpan | null)[] {
  const used = { left: 0.07, right: 0.05 };
  return row.tops.map((it) => {
    for (const side of used.right <= used.left ? (['right', 'left'] as const) : (['left', 'right'] as const)) {
      const at = topSpan(row, side, used[side] + hash01(it.rec.id, 95) * 0.05, it);
      if (at) { used[side] = (side === 'left' ? at.x1 : W - at.x0) + 0.03; return at; }
    }
    return null;
  });
}
function tryTop(row: RowState, _r: number, it: Item, max: number): boolean {
  if (row.tops.length >= max || it.d.thickness > 0.052 || it.d.width > 0.24) return false;
  row.tops.push(it);
  const ok = topPlaces(row).every(Boolean);
  if (!ok) row.tops.pop();
  return ok;
}
/** Turns displays back into spines, one at a time, until the newcomer and everything taken down fit in the runs. */
function makeRoom(row: RowState, r: number, it: Item): boolean {
  const t: RowState = { left: [...row.left], right: [...row.right], faces: [...row.faces], stack: [...row.stack], tops: row.tops };
  const loose = [it];
  for (;;) {
    if (t.stack.length) loose.push(...t.stack.splice(0));
    else {
      const i = [2, 1, 0].find((k) => t.faces[k]);
      if (i === undefined) return false;
      loose.push(t.faces[i]!); t.faces[i] = null;
    }
    const left = [...t.left], right = [...t.right];
    if (loose.every((b) => tryRun(t, r, b))) { Object.assign(row, t); return true; }
    t.left = left; t.right = right;
  }
}

function insert(pages: PageState[], it: Item) {
  for (let p = Math.max(0, pages.length - 1); ; p++) {
    const page = (pages[p] ??= [newRow(), newRow(), newRow(), newRow()]);
    const count = page.map((r) => rowBooks(r).length), n = sum(count, (c) => c);
    const load = (r: number) => (n < COSY ? count[r] + (r === EYE[0] ? 0 : 0.5) : sum(rowBooks(page[r]), (i) => i.d.thickness) / ROW_WEIGHT[r]);
    const rows = [...(n < COSY ? EYE : [0, 1, 2, 3])].sort((a, b) => load(a) - load(b) || a - b);
    if (rows.some((r) => tryPlace(page[r], r, it))) return;
    if (rows.some((r) => makeRoom(page[r], r, it))) return;
    if (rows.some((r) => tryTop(page[r], r, it, 5))) return;
  }
}

/** Swaps whatever was read last into a display place of its row. Done once per visit, not while the reader is watching. */
function display(pages: PageState[], id: string) {
  for (const page of pages) page.forEach((row, r) => {
    if (!row.faces[0] || row.faces.some((f) => f?.rec.id === id)) return;
    for (const list of [row.left, row.right, row.stack]) {
      const i = list.findIndex((x) => x.rec.id === id);
      if (i < 0) continue;
      const it = list[i], old = row.faces[0]!;
      list[i] = old; row.faces[0] = it;
      const d = displays(row, r), free = room(row, r, 'left') >= 0 && room(row, r, 'right') >= 0 && d.every((a, k) => d.every((b, m) => k === m || a.x1 < b.x0 || b.x1 < a.x0));
      if (!free || stackHeight(row.stack) > 0.2) { list[i] = it; row.faces[0] = old; }
      return;
    }
  });
}

export function computeLayout(books: BookRecord[], decor: DecorSize[], prev?: PageState[]): Layout {
  const items = [...books].sort((a, b) => a.addedAt - b.addedAt || (a.id < b.id ? -1 : 1)).map((rec) => ({ rec, d: bookDims(rec) }));
  const byId = new Map(items.map((i) => [i.rec.id, i])), placed = new Set<string>();
  const keep = (list: Item[]) => list.flatMap((o) => { const i = byId.get(o.rec.id); if (i) placed.add(i.rec.id); return i ? [i] : []; });
  let state: PageState[] = (prev ?? []).map((page) => page.map((r) => ({ left: keep(r.left), right: keep(r.right), stack: keep(r.stack), tops: keep(r.tops), faces: r.faces.map((f) => (f ? keep([f])[0] ?? null : null)) })));
  // A book lying across others comes down when they no longer carry it.
  for (const page of state) for (const row of page) if (row.tops.length && !topPlaces(row).every(Boolean)) for (const t of row.tops.splice(0)) placed.delete(t.rec.id);
  state = state.filter((page) => page.some((r) => rowBooks(r).length));
  for (const it of items) if (!placed.has(it.rec.id)) insert(state, it);
  if (!prev) {
    const last = items.reduce<Item | null>((m, i) => ((i.rec.lastOpenedAt ?? 0) > (m?.rec.lastOpenedAt ?? 0) ? i : m), null);
    if (last) display(state, last.rec.id);
  }
  if (!state.length) state.push([newRow(), newRow(), newRow(), newRow()]);
  const out: Layout = { placements: new Map(), props: [], pages: state.length, state };
  state.forEach((page, p) => page.forEach((row, r) => composeRow(out, p, r, row, decor)));
  return out;
}

/* ---------- posing ---------- */

const OPEN = { gapF: [0.2, 0.2] as [number, number], gapB: [0.2, 0.2] as [number, number], topF: 9, topB: 9, covered: false };

function composeRow(out: Layout, page: number, r: number, row: RowState, decor: DecorSize[]) {
  const X0 = CASE_X0 + MARGIN, y0 = ROW_Y[r], plan = PLAN[r];
  row.faces.forEach((f, i) => { if (f) placeFace(out, page, r, f, X0 + plan.faces[i]); });

  let y = y0;
  row.stack.forEach((it, i) => {
    const j = (k: number) => hash01(it.rec.id, 80 + k) - 0.5, above = i < row.stack.length - 1;
    const q = new THREE.Quaternion().setFromAxisAngle(AY, j(0) * 0.09).multiply(LYING);
    put(out, page, r, 'stack', it, new THREE.Vector3(X0 + plan.stack + j(1) * 0.012, y + it.d.thickness / 2, SPINE_Z - 0.004 - it.d.width / 2 + j(2) * 0.008), q,
      { ...OPEN, gapF: above ? [0.001, 0.001] : [0.2, 0.2], gapB: [0, 0], gapHead: 0.1, covered: above });
    y += it.d.thickness + 0.0003;
  });

  const spots = [...plan.decor];
  decor.forEach((d, index) => {
    if (d.row !== r) return;
    const yaw = (hash01(`yaw${index}`) - 0.5) * 0.5, h = d.width / 2;
    if (d.onStack) {
      const top = row.stack[row.stack.length - 1];
      if (top ? y - y0 + d.height > ROW_CLEAR - 0.02 : !clearOf(plan.stack - h, plan.stack + h, row, r)) return;
      if (top) out.placements.get(top.rec.id)!.covered = true;
      out.props.push({ kind: 'decor', row: r, page, x: X0 + plan.stack + (hash01(`on${r}`) - 0.5) * 0.05, y, z: 0.215, yaw, width: d.width, height: d.height, index });
      return;
    }
    const at = spots.shift();
    if (at === undefined || !clearOf(at - h, at + h, row, r)) return;
    out.props.push({ kind: 'decor', row: r, page, x: X0 + at, y: y0, z: 0.215, yaw, width: d.width, height: d.height, index });
  });
  const ornaments = out.props.filter((p) => p.kind === 'decor' && p.row === r && p.page === page).map((p) => ({ x0: p.x - X0 - p.width / 2, x1: p.x - X0 + p.width / 2 }));

  for (const side of ['left', 'right'] as const) {
    const run = row[side], s = side === 'left' ? 1 : -1;
    if (!run.length) continue;
    let used = 0;
    const X = (u: number) => (s > 0 ? X0 + u : X0 + W - u), end = s > 0 ? 'gapF' : 'gapB', start = s > 0 ? 'gapB' : 'gapF', next = s > 0 ? 'right' : 'left', back = s > 0 ? 'left' : 'right';
    // Distance to whatever comes after the run, ornaments included.
    const inner = side === 'left' ? Math.min(W - runWidth(row.right), ...displays(row, r).map((d) => d.x0), ...ornaments.map((d) => d.x0)) : W - Math.max(runWidth(row.left), ...displays(row, r).map((d) => d.x1), ...ornaments.map((d) => d.x1));
    run.forEach((it, i) => {
      const prev = run[i - 1], id = it.rec.id, { thickness: t, height: h } = it.d;
      const z = SPINE_Z - it.d.width / 2 + (hash01(id, 91) - 0.5) * 0.005 - (hash01(id, 92) < 0.12 ? 0.007 : 0);
      const l = i === run.length - 1 && i >= 2 && t < 0.055 && h < prev.d.height + 0.02 && hash01(id, 32) < 0.8 ? leanOf(it, prev) : null;
      let p: Placement;
      if (l && inner - used - l.width > 0.03) {
        // The pivot is the bottom edge nearest the neighbour.
        const c = Math.cos(l.angle), sn = Math.sin(l.angle);
        p = put(out, page, r, 'lean', it, new THREE.Vector3(X(used + l.foot) + s * ((t / 2) * c - (h / 2) * sn), y0 + (t / 2) * sn + (h / 2) * c, z), new THREE.Quaternion().setFromAxisAngle(AZ, l.angle * s).multiply(UP), { ...OPEN, gapHead: ROW_CLEAR - h });
        p[start] = [l.foot, 0.001];
        out.placements.get(prev.rec.id)![end] = [l.foot, 0.001];
        used += l.width + GAP;
      } else {
        p = put(out, page, r, 'spine', it, new THREE.Vector3(X(used + t / 2), y0 + h / 2, z), new THREE.Quaternion().setFromAxisAngle(AY, (hash01(id, 93) - 0.5) * 0.007).multiply(UP), { ...OPEN, gapHead: ROW_CLEAR - h });
        used += t + GAP;
        p[start] = i ? [0.0012, 0.0012] : [MARGIN, MARGIN];
        if (prev) out.placements.get(prev.rec.id)![end] = [0.0012, 0.0012];
        const g = Math.max(0.0015, inner - used);
        p[end] = [g, g];
      }
      if (prev) {
        const o = out.placements.get(prev.rec.id)!;
        o[next] = id; p[back] = prev.rec.id;
        if (s > 0) { o.topF = y0 + h; p.topB = y0 + prev.d.height; } else { o.topB = y0 + h; p.topF = y0 + prev.d.height; }
      }
    });
  }

  topPlaces(row).forEach((at, i) => {
    if (!at) return;
    const it = row.tops[i];
    for (const [side, run] of [['left', row.left], ['right', row.right]] as const) {
      let u = 0;
      for (const b of run) { const x0 = side === 'left' ? u : W - u - b.d.thickness; u += b.d.thickness + GAP; if (x0 < at.x1 && x0 + b.d.thickness > at.x0) { const p = out.placements.get(b.rec.id)!; p.covered = true; p.gapHead = 0.004; } }
    }
    put(out, page, r, 'top', it, new THREE.Vector3(X0 + (at.x0 + at.x1) / 2, y0 + at.y + 0.0004 + it.d.thickness / 2, SPINE_Z - 0.012 - it.d.width / 2), new THREE.Quaternion().setFromAxisAngle(AY, (hash01(it.rec.id, 96) - 0.5) * 0.06).multiply(LYING),
      { ...OPEN, gapF: [0.03, 0.03], gapB: [0.004, 0.004], gapHead: 0.05 });
  });
}

function placeFace(out: Layout, page: number, row: number, it: Item, x: number) {
  const { height: h, thickness: t, width } = it.d, yaw = (hash01(it.rec.id, 97) - 0.5) * 0.07;
  const q = new THREE.Quaternion().setFromAxisAngle(AY, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(AX, -FACE_TILT));
  const position = new THREE.Vector3(0, h / 2, t / 2).applyQuaternion(q).add(new THREE.Vector3(x, ROW_Y[row] + 0.007, FACE_FRONT - t));
  put(out, page, row, 'face', it, position, q, { ...OPEN, gapF: [1, 1], gapB: [0.04, 0.02], gapHead: ROW_CLEAR - h });
  out.props.push({ kind: 'stand', row, page, x, y: ROW_Y[row], z: FACE_FRONT, yaw, width: width * 0.5, height: t, index: 0 });
}

function put(out: Layout, page: number, row: number, role: Role, it: Item, position: THREE.Vector3, quaternion: THREE.Quaternion, rest: Pick<Placement, 'gapF' | 'gapB' | 'gapHead' | 'topF' | 'topB' | 'covered'>): Placement {
  const p: Placement = { id: it.rec.id, page, row, role, dims: it.d, position, quaternion, left: null, right: null, ...rest, gapF: [...rest.gapF], gapB: [...rest.gapB] };
  out.placements.set(it.rec.id, p);
  return p;
}
