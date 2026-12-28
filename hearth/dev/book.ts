/**
 * Reader harness. ?page=12 start page · ?pages=240 length · ?aspect=0.72 · ?hold=0.6 freeze the opening timeline
 * ?turn=0.35&corner=1 freeze a turn · ?zoom=2 · ?marks=3,20,41 · ?warm=0.45 · ?auto=0 no realtime loop · ?pdf=1 (+ window.__openPdf(File))
 * window.__step(seconds) advances deterministically and draws once.
 */
import * as THREE from 'three';
import { mockCtx } from '../src/core/mockctx';
import { bookDims } from '../src/core/dims';
import type { BookPose, BookRecord, BookSource } from '../src/core/contracts';
import { createReader } from '../src/book';

const Q = new URLSearchParams(location.search), num = (k: string, d: number) => (Q.has(k) ? Number(Q.get(k)) : d);
const ctx = mockCtx();
ctx.renderer.toneMapping = THREE.NoToneMapping;
ctx.quality = (Q.get('q') as any) ?? 'high';
ctx.reducedMotion = Q.has('calm');
ctx.camera.position.set(0.6, 1.16, 2.95); ctx.camera.lookAt(0.6, 1.02, 0); ctx.camera.updateMatrixWorld();

const WORDS = 'the fire had burned down to a low and steady glow and the room was quiet except for the small sounds of the house settling in the cold what is the argument and how good is the evidence she asked turning the page with care because a claim is only as strong as the reasons that hold it up there are always other causes that could explain the same result and an honest reader looks for them before agreeing'.split(' ');
function rng(seed: number) { let s = seed * 7919 + 17; return () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296); }

async function coverBlob(title: string, author: string, aspect: number, bg: string): Promise<Blob> {
  const h = 1024, w = Math.round(h * aspect), c = new OffscreenCanvas(w, h), g = c.getContext('2d')!;
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#e4c37f'; g.lineWidth = 5; g.strokeRect(40, 40, w - 80, h - 80); g.lineWidth = 1.5; g.strokeRect(54, 54, w - 108, h - 108);
  g.fillStyle = '#e4c37f'; g.textAlign = 'center';
  g.font = '64px Georgia'; title.split('|').forEach((l, i) => g.fillText(l, w / 2, 250 + i * 80));
  for (let i = 0; i < 9; i++) { g.save(); g.translate(w / 2, 610); g.rotate((i / 9) * 6.283); g.beginPath(); g.ellipse(0, -78, 20, 62, 0, 0, 7); g.lineWidth = 3; g.stroke(); g.restore(); }
  g.font = 'italic 34px Georgia'; g.fillText(author, w / 2, h - 110);
  return c.convertToBlob({ type: 'image/png' });
}

async function mockSource(pageCount: number, aspect: number): Promise<BookSource> {
  const record: BookRecord = {
    id: Q.get('id') ?? 'mock-3', kind: 'text', title: 'The Winter Reader: Essays', author: 'Margaret Ellery Vance', pageCount, aspect, addedAt: 0, lastOpenedAt: null, lastPage: 0,
    cover: await coverBlob('The|Winter|Reader', 'Margaret Ellery Vance', aspect, '#4d1a18'), accent: Q.get('accent') ?? '#4d1a18', ink: '#e4c37f', bookmarks: [],
  };
  return {
    record, pageCount, aspect,
    async renderPage(i, H, signal) {
      await new Promise(r => setTimeout(r, num('lag', 25)));
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
      const a = Q.has('mixed') && i % 5 === 3 ? 1.4 : aspect, W = Math.round(H * a), c = new OffscreenCanvas(W, H), g = c.getContext('2d')!, k = H / 1000, r = rng(i);
      g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#111';
      const m = 92 * k, width = W - m * 2; let y = 118 * k;
      g.textAlign = 'center'; g.font = `italic ${15 * k}px Georgia`; g.fillText(i % 2 ? 'Asking Good Questions' : 'The Winter Reader', W / 2, 62 * k); g.fillText(String(i), W / 2, H - 46 * k);
      g.textAlign = 'left';
      if (i % 8 === 1) { g.font = `${40 * k}px Georgia`; g.fillText(`Chapter ${1 + (i >> 3)}`, m, y + 40 * k); y += 110 * k; }
      if (i % 7 === 4) { const gr = g.createLinearGradient(0, y, 0, y + 260 * k); gr.addColorStop(0, '#5b7c99'); gr.addColorStop(1, '#c98d54'); g.fillStyle = gr; g.fillRect(m, y, width, 260 * k); g.fillStyle = '#111'; y += 300 * k; }
      const size = 18.5 * k; g.font = `${size}px Georgia`;
      let line = '', w = Math.floor(r() * WORDS.length);
      while (y < H - 100 * k) {
        const word = WORDS[w++ % WORDS.length], next = line ? `${line} ${word}` : word;
        if (g.measureText(next).width > width) {
          const parts = line.split(' '), gap = (width - g.measureText(parts.join('')).width) / (parts.length - 1); let x = m;
          for (const p of parts) { g.fillText(p, x, y); x += g.measureText(p).width + gap; }
          y += size * 1.52; line = word; if (r() < 0.12) { g.fillText(`${line}.`, m, y); y += size * 1.52; line = ''; }
        } else line = next;
      }
      return c.transferToImageBitmap();
    },
    async toc() { return []; }, async pageText() { return ''; }, dispose() {},
  };
}

const bgC = document.createElement('canvas'); bgC.width = 256; bgC.height = 144;
{ const g = bgC.getContext('2d')!; g.fillStyle = '#1a0e08'; g.fillRect(0, 0, 256, 144);
  for (const [x, y, r, c] of [[40, 95, 70, 'rgba(255,150,50,.8)'], [40, 100, 26, 'rgba(255,220,150,.95)'], [200, 40, 90, 'rgba(120,70,35,.7)'], [120, 20, 60, 'rgba(90,50,28,.6)'], [230, 110, 50, 'rgba(110,40,30,.6)']] as const) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, c); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 256, 144); } }
const bg = new THREE.CanvasTexture(bgC); bg.colorSpace = THREE.SRGBColorSpace;
ctx.overlayScene.background = bg;

const reader = createReader(ctx);
reader.setPaperWarmth(num('warm', 0.45));
if (Q.has('marks')) reader.setBookmarks(Q.get('marks')!.split(',').map(Number));

let source: BookSource;
async function openSource(s: BookSource, page: number) {
  source = s;
  const dims = bookDims(s.record);
  // Shelf slot: spine toward the room.
  const pose: BookPose = { position: new THREE.Vector3(1.2, 1.31 + dims.height / 2, 0.31 - dims.width / 2), quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2), dims };
  await reader.prepare(s);
  (window as any).__pose = pose;
  void reader.open(s, pose, page);
}

const draw = () => ctx.renderer.render(ctx.overlayScene, ctx.camera);
const advance = (dt: number) => {
  ctx.time += dt;
  ctx.fire.intensity = 1 + 0.12 * Math.sin(ctx.time * 7) + 0.08 * Math.sin(ctx.time * 17.3);
  reader.update(dt);
};
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
/** Fixed 60 Hz steps, then one draw; `real` lets async page renders land. */
async function step(seconds: number, real = 0) {
  for (let t = 0; t < seconds - 1e-6; t += 1 / 60) { advance(1 / 60); if (real) await wait(real); }
  draw();
}
async function settle(ms = 2500) { const t = performance.now(); while (performance.now() - t < ms) { advance(0.001); await wait(20); } advance(0.3); draw(); }

Object.assign(window as any, { __reader: reader, __ctx: ctx, __step: step, __settle: settle, __draw: draw, THREE });

(async () => {
  if (Q.has('pdf')) {
    const mod = await import(/* @vite-ignore */ new URL('../src/library/index.ts', import.meta.url).href).catch(() => null) as any;
    (window as any).__openPdf = async (file: File) => { const lib = mod.createLibrary(); await lib.init(); const rec = await lib.importFile(file); await openSource(await lib.open(rec.id), num('page', 0)); if (Q.get('auto') === '0') await step(3.4); };
    const input = Object.assign(document.createElement('input'), { type: 'file', id: 'pdf' });
    input.style.cssText = 'position:fixed;top:8px;left:8px;z-index:2'; input.onchange = () => (window as any).__openPdf(input.files![0]); document.body.append(input);
    (window as any).__ready = true;
  } else {
    await openSource(await mockSource(num('pages', 240), num('aspect', 0.7)), num('page', 0));
    if (Q.has('hold')) { reader.debug.hold(num('hold', 1)); await step(0.1); }
    else await step(Q.get('auto') === '1' ? 0 : 3.6);
    if (Q.has('turn')) reader.debug.turn(num('turn', 0.5), num('corner', 0));
    if (Q.has('zoom')) { reader.setZoom(num('zoom', 2), new THREE.Vector2(num('zx', 0), num('zy', 0))); await step(1); }
    await settle(num('settle', 2500));
    (window as any).__ready = true;
  }
  if (Q.get('auto') === '1') { let last = performance.now(); const loop = (n: number) => { advance(Math.min(0.05, (n - last) / 1000)); last = n; draw(); requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
})();

const ndc = new THREE.Vector2(), at = (e: PointerEvent) => ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
addEventListener('pointerdown', e => reader.pointerDown(at(e)));
addEventListener('pointermove', e => { reader.pointerMove(at(e)); document.body.style.cursor = reader.cursor; });
addEventListener('pointerup', e => reader.pointerUp(at(e)));
addEventListener('wheel', e => { ndc.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); reader.setZoom(reader.state.zoom * Math.exp(-e.deltaY * 0.002), ndc); });
addEventListener('keydown', e => { if (e.key === 'ArrowRight') reader.next(); if (e.key === 'ArrowLeft') reader.prev(); });
void source!;
