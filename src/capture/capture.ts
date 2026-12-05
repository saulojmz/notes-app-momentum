/** The screenshot overlay: a frozen frame, a veil, and one rectangle. */

declare global {
  interface Window {
    capture: {
      onImage: (cb: (dataUrl: string) => void) => void;
      done: (rect: { x: number; y: number; w: number; h: number }) => void;
      cancel: () => void;
    };
  }
}

const shot = document.getElementById('shot') as HTMLImageElement;
const veil = document.getElementById('veil') as HTMLCanvasElement;
const hint = document.getElementById('hint') as HTMLDivElement;
const ctx = veil.getContext('2d')!;
const dpr = window.devicePixelRatio || 1;

let start: { x: number; y: number } | null = null;
let rect: { x: number; y: number; w: number; h: number } | null = null;
let finished = false;

function resize(): void {
  veil.width = Math.round(window.innerWidth * dpr);
  veil.height = Math.round(window.innerHeight * dpr);
  veil.style.width = `${window.innerWidth}px`;
  veil.style.height = `${window.innerHeight}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw();
}

function draw(): void {
  const w = window.innerWidth, h = window.innerHeight;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fillRect(0, 0, w, h);
  if (!rect) return;
  ctx.clearRect(rect.x, rect.y, rect.w, rect.h);
  ctx.strokeStyle = '#9dc1ff';
  ctx.lineWidth = 1;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.w - 1, rect.h - 1);
  const label = `${Math.round(rect.w)} × ${Math.round(rect.h)}`;
  ctx.font = '12px ui-monospace, Menlo, Consolas, monospace';
  const tw = ctx.measureText(label).width + 12;
  const lx = Math.min(w - tw - 4, Math.max(4, rect.x + rect.w - tw));
  const ly = rect.y + rect.h + 6 + 20 > h ? rect.y - 26 : rect.y + rect.h + 6;
  ctx.fillStyle = 'rgba(20, 20, 21, 0.92)';
  ctx.fillRect(lx, Math.max(4, ly), tw, 20);
  ctx.fillStyle = '#ededed';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, lx + 6, Math.max(4, ly) + 10);
}

function norm(a: { x: number; y: number }, b: { x: number; y: number }) {
  const x = Math.max(0, Math.min(a.x, b.x)), y = Math.max(0, Math.min(a.y, b.y));
  const x2 = Math.min(window.innerWidth, Math.max(a.x, b.x)), y2 = Math.min(window.innerHeight, Math.max(a.y, b.y));
  return { x, y, w: x2 - x, h: y2 - y };
}

window.capture.onImage((url) => { shot.src = url; });
window.addEventListener('resize', resize);
window.addEventListener('contextmenu', (e) => { e.preventDefault(); window.capture.cancel(); });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { finished = true; window.capture.cancel(); }
  if (e.key === 'Enter' && rect && rect.w >= 4 && rect.h >= 4) { finished = true; window.capture.done(rect); }
});
window.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || finished) return;
  start = { x: e.clientX, y: e.clientY };
  rect = { ...start, w: 0, h: 0 };
  hint.style.opacity = '0';
  draw();
});
window.addEventListener('mousemove', (e) => {
  if (!start) return;
  rect = norm(start, { x: e.clientX, y: e.clientY });
  draw();
});
window.addEventListener('mouseup', (e) => {
  if (!start || finished) return;
  rect = norm(start, { x: e.clientX, y: e.clientY });
  start = null;
  if (rect.w >= 4 && rect.h >= 4) { finished = true; window.capture.done(rect); }
  else { rect = null; hint.style.opacity = '1'; draw(); }
});
resize();

export {};
