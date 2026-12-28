export type C2 = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/**
 * Art is drawn once and used twice: stamped on cloth (one layer per ink, cuts reveal the cloth)
 * and printed inside the book (all inks on one white page, cuts are white).
 */
export class Press {
  constructor(private layers: Map<string, C2>, private colors: Record<string, string>, private printing: boolean, private paper = '#fff') {}

  static print(c: C2, colors: Record<string, string>, paper?: string) { return new Press(new Map([['', c]]), colors, true, paper); }

  private each(f: (c: C2) => void) { for (const c of this.layers.values()) f(c); }

  put(ink: string, f: (c: C2) => void) {
    const c = this.printing ? this.layers.get('')! : this.layers.get(ink) ?? this.layers.values().next().value!;
    c.save();
    c.fillStyle = c.strokeStyle = this.printing ? this.colors[ink] ?? this.colors.main : '#fff';
    c.lineCap = c.lineJoin = 'round';
    f(c);
    c.restore();
    if (this.printing) return;
    // Later inks displace earlier ones, exactly as they do when printed in order.
    for (const o of this.layers.values()) if (o !== c) {
      o.save();
      o.fillStyle = o.strokeStyle = '#fff'; o.lineCap = o.lineJoin = 'round'; o.globalCompositeOperation = 'destination-out';
      f(o);
      o.restore();
    }
  }

  /** Removes ink of every colour under the shape. */
  cut(f: (c: C2) => void) {
    this.each(c => {
      c.save();
      c.lineCap = c.lineJoin = 'round';
      c.fillStyle = c.strokeStyle = this.paper;
      if (!this.printing) c.globalCompositeOperation = 'destination-out';
      f(c);
      c.restore();
    });
  }

  at(x: number, y: number, s: number, rot: number, f: () => void) {
    this.each(c => { c.save(); c.translate(x, y); c.rotate(rot); c.scale(s, s); });
    f();
    this.each(c => c.restore());
  }

  clip(path: Path2D, f: () => void) {
    this.each(c => { c.save(); c.clip(path); });
    f();
    this.each(c => c.restore());
  }
}

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const circle = (c: C2, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); };
export const line = (c: C2, ...p: number[]) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); };

/** Stroke that swells in the middle and dies to a hair at both ends. */
export function swelled(c: C2, x0: number, x1: number, y: number, t: number) {
  const m = (x0 + x1) / 2;
  c.beginPath(); c.moveTo(x0, y); c.quadraticCurveTo(m, y - t, x1, y); c.quadraticCurveTo(m, y + t, x0, y); c.fill();
}

/** Tapered curved limb. */
export function limb(c: C2, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, w0: number, w1: number) {
  const n = 14, L: number[][] = [], R: number[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * y0 + 2 * u * t * cy + t * t * y1;
    let dx = 2 * u * (cx - x0) + 2 * t * (x1 - cx), dy = 2 * u * (cy - y0) + 2 * t * (y1 - cy);
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const w = (w0 + (w1 - w0) * t) / 2;
    L.push([x - dy * w, y + dx * w]); R.push([x + dy * w, y - dx * w]);
  }
  c.beginPath();
  [...L, ...R.reverse()].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath(); c.fill();
}
