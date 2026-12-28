/** The loading bar: a length of kindling that burns from left to right. */
export interface Ember { node: HTMLCanvasElement; set(p: number): void; still: boolean; stop(): void; }

const W = 280, H = 72, BASE = 56;
const RAMP: [number, number, number, number][] = [
  [0, 44, 27, 20], [0.28, 98, 32, 16], [0.55, 204, 78, 24], [0.8, 255, 164, 66], [1, 255, 238, 198],
];

function ramp(t: number): string {
  t = Math.min(1, Math.max(0, t));
  let i = 1;
  while (i < RAMP.length - 1 && t > RAMP[i][0]) i++;
  const a = RAMP[i - 1], b = RAMP[i], k = (t - a[0]) / (b[0] - a[0]);
  return `rgb(${a[1] + (b[1] - a[1]) * k | 0},${a[2] + (b[2] - a[2]) * k | 0},${a[3] + (b[3] - a[3]) * k | 0})`;
}

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
const smooth = (x: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; };

export function createEmber(): Ember {
  const node = document.createElement('canvas');
  node.className = 'ember';
  node.setAttribute('aria-hidden', 'true');
  const dpr = Math.min(devicePixelRatio || 1, 2);
  node.width = W * dpr; node.height = H * dpr;
  const g = node.getContext('2d')!;
  let target = 0, shown = 0, raf = 0, last = 0, t = 0;
  const sparks = Array.from({ length: 7 }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0 }));

  const flame = (x: number, y: number, h: number, w: number, lean: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(x + lean, y - h);
    g.bezierCurveTo(x + lean * 0.4 + w * 0.35, y - h * 0.55, x + w, y - h * 0.42, x + w * 0.62, y - h * 0.08);
    g.quadraticCurveTo(x, y + h * 0.1, x - w * 0.62, y - h * 0.08);
    g.bezierCurveTo(x - w, y - h * 0.42, x + lean * 0.4 - w * 0.3, y - h * 0.5, x + lean, y - h);
    g.fill();
  };

  const draw = () => {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const tip = 6 + shown * (W - 12);
    const done = shown > 0.995;
    for (let x = 6; x < W - 6; x += 1) {
      const y = BASE + (smooth(x * 0.045) - 0.5) * 5 + (smooth(x * 0.21) - 0.5) * 1.6;
      const th = 2.2 + smooth(x * 0.12 + 9) * 1.8;
      if (x <= tip) {
        const smoulder = 0.16 + 0.34 * smooth(x * 0.09 + t * 0.5) * (0.6 + 0.4 * smooth(t * 1.7 + x * 0.02));
        const heat = done ? smoulder + 0.2 : Math.max(smoulder, Math.exp(-(tip - x) / 26));
        g.fillStyle = ramp(heat);
      } else g.fillStyle = x % 37 < 1 ? '#251812' : '#4a3527';
      g.fillRect(x, y - th / 2, 1.15, th);
    }
    if (shown > 0.004) {
      const y = BASE + (smooth(tip * 0.045) - 0.5) * 5 - 1;
      const f = 0.82 + 0.36 * smooth(t * 5.2);
      const lean = (smooth(t * 2.3 + 4) - 0.5) * 9;
      const x = Math.min(tip, W - 14);
      flame(x, y, 32 * f, 7.5, lean, '#b23c12');
      flame(x, y, 25 * f, 5.4, lean * 0.7, '#f08a2c');
      flame(x, y, 15 * f, 3.2, lean * 0.35, '#ffe3a4');
      for (const s of sparks) if (s.life > 0) {
        g.fillStyle = ramp(0.45 + s.life * 0.5);
        g.fillRect(s.x, s.y, 1.3, 1.3);
      }
    }
  };

  const api: Ember = {
    node, still: false,
    set(p) { target = Math.max(target, Math.min(1, p)); if (api.still) { shown = target; draw(); } },
    stop() { cancelAnimationFrame(raf); },
  };
  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (api.still) return;
    t += dt;
    shown += (target - shown) * (1 - Math.exp(-dt * 5));
    if (target === 1 && shown > 0.992) shown = 1;
    const tip = 6 + shown * (W - 12);
    for (const s of sparks) {
      if (s.life > 0) { s.life -= dt * 0.9; s.x += s.vx * dt; s.y += s.vy * dt; s.vx += (Math.random() - 0.5) * 60 * dt; }
      else if (shown > 0.01 && Math.random() < dt * 0.55) { s.x = tip; s.y = BASE - 14; s.vx = (Math.random() - 0.5) * 16; s.vy = -20 - Math.random() * 22; s.life = 0.6 + Math.random() * 0.4; }
    }
    draw();
  };
  draw();
  raf = requestAnimationFrame(tick);
  return api;
}
