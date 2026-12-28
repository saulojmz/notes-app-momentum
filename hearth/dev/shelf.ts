// ?n=40 &view=shelf|home|close &hover=<index> &room=1 &fire=0.9 &seed=1 ; window.shelf / window.hover(i) / window.advance(s) for scripting
import * as THREE from 'three';
import { mockCtx } from '../src/core/mockctx';
import type { BookRecord } from '../src/core/contracts';
import { createShelf } from '../src/shelf';
import { loadBindingFonts } from '../src/shelf/binding';
import { CASE_X0, CASE_X1, ROW_Y } from '../src/shelf/layout';

const q = new URLSearchParams(location.search), num = (k: string, d: number) => Number(q.get(k) ?? d);
const BOOKS: [string, string, number, number][] = [
  ['The Winter Reader', 'Margaret Ellery Vance', 240, 0.66], ['The Wind in the Willows', 'Kenneth Grahame', 302, 0.68], ['Walden', 'Henry David Thoreau', 358, 0.64],
  ['Middlemarch', 'George Eliot', 880, 0.65], ['A Christmas Carol', 'Charles Dickens', 112, 0.7], ['The Art of Computer Programming, Vol. 1', 'Donald E. Knuth', 672, 0.7], ['Moby-Dick; or, The Whale', 'Herman Melville', 654, 0.66],
  ['Thinking, Fast and Slow', 'Daniel Kahneman', 512, 0.66], ['On the Origin of Species', 'Charles Darwin', 502, 0.65], ['Winter Hours', 'Mary Oliver', 128, 0.68], ['Gödel, Escher, Bach', 'Douglas Hofstadter', 824, 0.7],
  ['Frankenstein', 'Mary Shelley', 280, 0.64], ['The Structure of Scientific Revolutions', 'Thomas S. Kuhn', 264, 0.66], ['Pride and Prejudice', 'Jane Austen', 432, 0.64], ['A Field Guide to Getting Lost', 'Rebecca Solnit', 209, 0.67],
  ['The Odyssey', 'Homer', 560, 0.68], ['Calculus', 'Michael Spivak', 680, 0.77], ['Dubliners', 'James Joyce', 207, 0.64], ['Meditations', 'Marcus Aurelius', 256, 0.62], ['The Elements of Style', 'Strunk & White', 95, 0.62],
  ['War and Peace', 'Leo Tolstoy', 1296, 0.66], ['Leaves of Grass', 'Walt Whitman', 416, 0.7], ['Jane Eyre', 'Charlotte Brontë', 624, 0.65], ['Lecture notes on statistical mechanics', '', 74, 0.77], ['The Secret Garden', 'Frances Hodgson Burnett', 331, 0.7],
  ['How to Solve It', 'G. Pólya', 288, 0.65], ['Siddhartha', 'Hermann Hesse', 152, 0.63], ['An Atlas of Clouds', 'Unknown', 190, 1.33], ['The Rings of Saturn', 'W. G. Sebald', 296, 0.65], ['Crime and Punishment', 'Fyodor Dostoevsky', 671, 0.65],
];
const PALETTE = [['#5a1a1c', '#d8b46a'], ['#1f3a2e', '#d9bd78'], ['#22304d', '#e3d3a5'], ['#6b3f1d', '#ecd9a8'], ['#c9b58d', '#3a2418'], ['#2a2a2e', '#d6b36a'], ['#7d3b2a', '#f0dcb0'], ['#3f5a5e', '#efe3c6'], ['#8a6a2c', '#22170e'], ['#4b2a4a', '#dcbf86'], ['#a34a2c', '#f6e7c8'], ['#55603a', '#efe0b4'], ['#dcd2bb', '#6b2420'], ['#1b1b22', '#c9c2b4'], ['#355070', '#f2e2bd']];
let s = num('seed', 7); const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

async function cover(title: string, author: string, bg: string, ink: string, aspect: number, kind: number): Promise<Blob> {
  const h = 768, w = Math.round(h * aspect), c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d')!;
  const tone = new THREE.Color(bg);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.save();
  if (kind === 0) { for (let i = 0; i < 9; i++) { g.fillStyle = `#${tone.clone().offsetHSL(0.02 * i, 0.05, 0.05 * (i - 3)).getHexString()}`; g.beginPath(); g.moveTo(0, h * (0.45 + i * 0.065)); for (let x = 0; x <= w; x += 8) g.lineTo(x, h * (0.45 + i * 0.065) + Math.sin(x / (40 + i * 13) + i * 2) * (26 - i * 2)); g.lineTo(w, h); g.lineTo(0, h); g.fill(); } g.fillStyle = ink; g.beginPath(); g.arc(w * 0.68, h * 0.36, 44, 0, 7); g.fill(); }
  else if (kind === 1) { g.strokeStyle = ink; g.lineWidth = 3; g.strokeRect(26, 26, w - 52, h - 52); g.lineWidth = 1.2; g.strokeRect(36, 36, w - 72, h - 72); for (let i = 0; i < 24; i++) { g.save(); g.translate(w / 2, h * 0.66); g.rotate((i / 24) * Math.PI * 2); g.beginPath(); g.ellipse(0, -80, 11, 56, 0, 0, 7); g.stroke(); g.restore(); } }
  else if (kind === 2) { g.fillStyle = `#${tone.clone().offsetHSL(0.45, 0.1, 0.18).getHexString()}`; g.fillRect(0, h * 0.42, w, h * 0.58); g.fillStyle = ink; for (let i = 0; i < 40; i++) { g.globalAlpha = 0.25 + 0.5 * rnd(); g.fillRect(rnd() * w, h * (0.42 + rnd() * 0.58), 4 + rnd() * 60, 4 + rnd() * 90); } }
  else { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, `#${tone.clone().offsetHSL(0, 0, 0.14).getHexString()}`); gr.addColorStop(1, `#${tone.clone().offsetHSL(0, 0, -0.08).getHexString()}`); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = ink; g.globalAlpha = 0.9; g.beginPath(); g.moveTo(w * 0.5, h * 0.42); g.lineTo(w * 0.86, h * 0.86); g.lineTo(w * 0.14, h * 0.86); g.fill(); }
  g.restore();
  g.fillStyle = ink; g.textAlign = 'center';
  const words = title.split(':')[0].split(' '); let px = 74; const lines: string[] = [];
  g.font = `${px}px "Hearth Goudy"`; let l = '';
  for (const x of words) { const n = l ? `${l} ${x}` : x; if (l && g.measureText(n).width > w * 0.8) { lines.push(l); l = x; } else l = n; } lines.push(l);
  const m = Math.max(...lines.map((x) => g.measureText(x).width)); if (m > w * 0.84) px *= (w * 0.84) / m;
  g.font = `${px}px "Hearth Goudy"`; lines.forEach((x, i) => g.fillText(x, w / 2, 130 + i * px * 1.05));
  g.font = '30px "Hearth Goudy"'; g.fillText(author, w / 2, h - 60, w * 0.8);
  return new Promise((r) => c.toBlob((b) => r(b!), 'image/webp', 0.9));
}

async function records(n: number): Promise<BookRecord[]> {
  await loadBindingFonts();
  const out: BookRecord[] = [];
  for (let i = 0; i < n; i++) {
    const [t, a, pages, aspect] = BOOKS[i % BOOKS.length], p = PALETTE[Math.floor(rnd() * PALETTE.length)], round = Math.floor(i / BOOKS.length);
    out.push({ id: `mock-${num('seed', 7)}-${i}`, kind: 'pdf', title: round ? `${t.split(':')[0]}${round > 1 ? ` ${'I'.repeat(Math.min(3, round))}` : ''}` : t, author: a, pageCount: Math.max(40, Math.round(pages * (round ? 0.6 + rnd() * 0.6 : 1))), aspect, addedAt: 1000 + i, lastOpenedAt: i === 2 ? 5000 : null, lastPage: 0, cover: await cover(t, a, p[0], p[1], aspect, i % 4), accent: p[0], ink: p[1], bookmarks: [] });
  }
  return out;
}

const ctx = mockCtx();
ctx.fire.intensity = num('fire', 1);
ctx.reducedMotion = q.has('reduced');
const { roomScene: scene, camera, renderer } = ctx;
camera.near = 0.05; camera.updateProjectionMatrix();
const view = (v: string) => {
  if (v === 'home') { camera.position.set(0.35, 1.38, 4.35); camera.lookAt(0.05, 1.12, 0); }
  else if (v === 'close') { camera.position.set(num('x', 1.0), num('y', 1.52), num('z', 0.95)); camera.lookAt(num('x', 1.0) + num('dx', 0), num('y', 1.52) - num('dy', 0.03), 0.3); }
  else { camera.position.set(1.35, 1.55, 1.95); camera.lookAt(1.35, 1.5, 0.2); }
  camera.updateMatrixWorld();
};
view(q.get('view') ?? 'shelf');

// Stand-in for the case: unlit oak with a painted falloff, close to the baked look.
if (!q.has('room')) {
  const g = document.createElement('canvas'); g.width = 256; g.height = 1024; const c = g.getContext('2d')!;
  c.fillStyle = '#6b4426'; c.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 900; i++) { c.fillStyle = `rgba(${rnd() < 0.5 ? '30,14,4' : '180,120,70'},${rnd() * 0.10})`; c.fillRect(rnd() * 256, 0, 1 + rnd() * 3, 1024); }
  const oak = new THREE.CanvasTexture(g); oak.colorSpace = THREE.SRGBColorSpace; oak.wrapS = oak.wrapT = THREE.RepeatWrapping;
  const wood = new THREE.MeshStandardMaterial({ map: oak, roughness: 0.6 });
  const box = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, turn = false) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), wood); if (turn) { m.geometry.dispose(); m.geometry = new THREE.BoxGeometry(y1 - y0, x1 - x0, z1 - z0); m.rotation.z = Math.PI / 2; } m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; scene.add(m); };
  box(0.4, 2.3, 0, 0.94, 0, 0.36, true); for (const y of ROW_Y.slice(1)) box(CASE_X0, CASE_X1, y - 0.035, y, 0.02, 0.355, true);
  box(0.4, 2.3, 2.385, 2.45, 0, 0.36, true); box(0.4, CASE_X0, 0.9, 2.45, 0, 0.36); box(CASE_X1, 2.3, 0.9, 2.45, 0, 0.36); box(0.4, 2.3, 0.9, 2.45, 0, 0.02);
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.7), new THREE.MeshStandardMaterial({ color: '#3a3128', roughness: 1 })); wall.position.set(0, 1.35, 0); scene.add(wall);
  const fire = new THREE.PointLight('#ff8a3a', 2.2, 0, 2); fire.position.set(-0.4, 1.2, 1.7); fire.castShadow = true; scene.add(fire);
  const lamp = new THREE.SpotLight('#ffc487', 5, 0, 1.0, 0.9, 1.6); lamp.position.set(1.35, 2.5, 0.92); lamp.target.position.set(1.35, 1.3, 0.2); lamp.castShadow = true; scene.add(lamp, lamp.target);
  scene.add(new THREE.HemisphereLight('#4b3a30', '#3a1c0c', 0.12));
} else {
  const { createRoom } = await import('../src/room' as string);
  const room = createRoom(ctx); await room.ready;
}

const shelf = createShelf(ctx), books = await records(num('n', 9));
await shelf.setBooks(books);
let last = performance.now(), manual = false;
const frame = (dt: number) => { ctx.time += dt; shelf.update(dt); renderer.render(scene, camera); };
const advance = (sec: number) => { manual = true; for (let t = 0; t < sec; t += 1 / 60) { ctx.time += 1 / 60; shelf.update(1 / 60); } frame(0); };
const loop = () => { if (!manual) { const now = performance.now(); frame(Math.min(0.05, (now - last) / 1000)); last = now; } requestAnimationFrame(loop); };
Object.assign(window as any, {
  shelf, books, ctx, view: (v: string) => { view(v); frame(0); }, advance, records, THREE, renderer,
  hover: (i: number | null) => { shelf.focusBook(i === null ? null : books[i].id); advance(1.2); },
  point: (x: number, y: number) => { const id = shelf.pointer(new THREE.Vector2(x, y)); advance(1); return id && [id, books.find((b) => b.id === id)!.title, shelf.labelAnchor(id)]; },
  stats: () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, tex: renderer.info.memory.textures, geo: renderer.info.memory.geometries, pages: shelf.pageCount }),
});
if (q.has('hover')) (window as any).hover(num('hover', 0));
frame(0.016); if (q.has('live')) loop();
(window as any).__ready = true;

// Regression check for take/put/celebrate/setBooks: `await check()` returns the list of failures (empty = pass).
(window as any).check = async () => {
  const fails: string[] = [], all = await records(7);
  let known: BookRecord[] = [], step = '';
  const set = async (b: BookRecord[]) => { const p = shelf.setBooks(b); known = b; await p; };
  const expect = (hidden: string[]) => {
    advance(1 / 60);
    const seen = shelf.inspect();
    for (const b of known) {
      const mine = seen.filter((x) => x.id === b.id), shown = mine.filter((x) => x.scale > 0.5).length;
      if (mine.length !== 1) fails.push(`${step}: ${b.title} has ${mine.length} instances`);
      if (shown !== (hidden.includes(b.id) ? 0 : 1)) fails.push(`${step}: ${b.title} ${shown ? 'is visible' : 'is hidden'}`);
    }
  };
  /** Every visible book stands exactly in its slot and no two share one. */
  const home = () => {
    const seen = shelf.inspect().filter((x) => x.scale > 0.5);
    for (const x of seen) { const p = shelf.slotPose(x.id)!.position; if (Math.hypot(p.x - x.position[0], p.y - x.position[1], p.z - x.position[2]) > 1e-3) fails.push(`${step}: ${x.id} is not in its slot`); }
    seen.forEach((a, i) => seen.slice(i + 1).forEach((b) => { if (Math.hypot(...a.position.map((v, k) => v - b.position[k])) < 0.012) fails.push(`${step}: ${a.id} and ${b.id} overlap`); }));
  };
  for (const start of [0, 1, 5]) for (const reduced of [false, true]) {
    ctx.reducedMotion = reduced;
    const five = all.slice(0, 5), fresh = all[5], id = fresh.id;
    step = `n=${start} reduced=${reduced} setup`; await set([]); await set(five.slice(0, start)); advance(2); expect([]);
    const before = new Map(known.map((b) => [b.id, shelf.slotPose(b.id)!.position.clone()]));
    step = 'add'; const job = set([...known, fresh]); shelf.celebrate(id); shelf.focusBook(id); await job; shelf.celebrate(id); shelf.focusBook(id); advance(2.5); expect([]);
    for (const [k, p] of before) if (p.distanceTo(shelf.slotPose(k)!.position) > 1e-4) fails.push(`${step}: ${k} was moved`);
    step = 'taken'; shelf.focusBook(null); shelf.pointer(null); const pose = shelf.take(id); if (!pose) fails.push('take returned null'); expect([id]); advance(5); expect([id]);
    if (shelf.take(id)) fails.push('second take returned a pose');
    step = 'setBooks while taken'; await set([...known, all[6]]); advance(0.4); expect([id]); advance(2); expect([id]);
    step = 'celebrate while taken'; shelf.celebrate(id); advance(0.3); expect([id]); advance(2); expect([id]);
    step = 'returned'; shelf.slotPose(id); shelf.put(id); expect([]); advance(2); expect([]); home();
    step = 'take during celebrate'; shelf.celebrate(id); advance(0.4); shelf.take(id); expect([id]); advance(2); expect([id]); shelf.put(id); expect([]); advance(2); home();
    step = 'remove while taken'; shelf.take(id); await set(known.filter((b) => b !== all[1])); expect([id]); shelf.put(id); advance(2); expect([]); home();
    step = 'idle take'; shelf.take(id); expect([id]); shelf.put(id); expect([]);
  }
  // Growing one at a time never disturbs the shelf while there is room.
  ctx.reducedMotion = true; step = 'grow'; await set([]);
  const many = await records(80); let worst = 0;
  for (let i = 1; i <= many.length; i++) {
    const old = new Map(known.map((b) => [b.id, shelf.slotPose(b.id)!.position.clone()]));
    await set(many.slice(0, i)); let moved = 0;
    for (const [k, p] of old) if (p.distanceTo(shelf.slotPose(k)!.position) > 0.06) moved++;
    worst = Math.max(worst, moved); if (moved) fails.push(`grow: adding book ${i} moved ${moved}`);
  }
  advance(0.1); expect([]); home();
  ctx.reducedMotion = false; await set(books); advance(1);
  return fails.length ? fails.slice(0, 20) : ['ok'];
};
