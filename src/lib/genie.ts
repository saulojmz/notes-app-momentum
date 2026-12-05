/**
 * The macOS "genie" for a picture going into the trash: the image is sliced
 * into horizontal strips, the strips are squeezed sideways along a smooth
 * funnel toward the can's mouth, then the whole thing slides down the funnel.
 *
 * t = 0    plain picture where the ghost is
 * t = 0.5  fully bent into the funnel, still anchored at the top (the hover pose)
 * t = 1    gone into the can
 */

export interface GhostRect { x: number; y: number; w: number; h: number }
export interface Mouth { x: number; y: number; w: number }

const STRIPS = 56;
const smooth = (u: number) => u * u * (3 - 2 * u);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

export class Genie {
  private canvas = document.createElement('canvas');
  private ctx: CanvasRenderingContext2D;
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  private raf = 0;
  private t = 0;
  private tween: { from: number; to: number; start: number; dur: number; ease: (u: number) => number; done?: () => void } | null = null;
  private rect: GhostRect = { x: 0, y: 0, w: 0, h: 0 };
  private mouth: Mouth = { x: 0, y: 0, w: 22 };
  private img: HTMLImageElement | null;
  private fill: string;
  private radius: number;
  /** Fires once when t passes 0.85 on the way in, so the can can gulp before the picture is gone. */
  onAlmostIn: (() => void) | null = null;
  private almostFired = false;

  constructor(img: HTMLImageElement | null, fill: string, radius: number) {
    this.img = img && img.complete && img.naturalWidth > 0 ? img : null;
    this.fill = fill;
    this.radius = radius;
    this.canvas.className = 'pin-genie';
    this.ctx = this.canvas.getContext('2d')!;
    this.resize();
    document.body.appendChild(this.canvas);
  }

  get value(): number { return this.t; }

  private resize(): void {
    const w = window.innerWidth, h = window.innerHeight;
    this.canvas.width = Math.round(w * this.dpr);
    this.canvas.height = Math.round(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  update(rect: GhostRect, mouth: Mouth): void {
    this.rect = rect;
    this.mouth = mouth;
    this.schedule();
  }

  animateTo(to: number, dur: number, ease: (u: number) => number, done?: () => void): void {
    this.tween = { from: this.t, to, start: performance.now(), dur, ease, done };
    if (dur <= 0) { this.t = to; this.tween = null; this.draw(); done?.(); return; }
    this.schedule();
  }

  private schedule(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.tick(); });
  }

  private tick(): void {
    const tw = this.tween;
    if (tw) {
      const u = Math.min(1, (performance.now() - tw.start) / tw.dur);
      this.t = lerp(tw.from, tw.to, tw.ease(u));
      if (u >= 1) { this.tween = null; this.draw(); tw.done?.(); return; }
      this.schedule();
    }
    this.draw();
  }

  private draw(): void {
    const { ctx, rect: r, mouth: m, t } = this;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    if (t >= 1 || r.w <= 0 || r.h <= 0) return;
    if (t >= 0.85 && !this.almostFired) { this.almostFired = true; this.onAlmostIn?.(); }

    const yTop0 = r.y;
    const cx0 = r.x + r.w / 2;
    const yEnd = Math.max(m.y, yTop0 + 32);
    const span = yEnd - yTop0;
    const a = Math.min(1, t / 0.5);
    const b = Math.max(0, (t - 0.5) / 0.5);
    const top = lerp(yTop0, yEnd, b);
    const bottom = lerp(yTop0 + r.h, yEnd, a);
    if (bottom - top < 0.5) return;

    const widthAt = (y: number) => { const u = Math.min(1, Math.max(0, (y - yTop0) / span)); return lerp(r.w, m.w, smooth(u)); };
    const centerAt = (y: number) => { const u = Math.min(1, Math.max(0, (y - yTop0) / span)); return lerp(cx0, m.x, smooth(u)); };

    const img = this.img;
    const srcH = img ? img.naturalHeight : 1;
    const srcW = img ? img.naturalWidth : 1;
    // Keep the corners round while the picture is still a picture.
    const corner = this.radius * (1 - a);
    ctx.save();
    if (corner > 0.5) {
      ctx.beginPath();
      ctx.roundRect(r.x - 0.5, top - 0.5, r.w + 1, bottom - top + 1, corner);
      ctx.clip();
    }
    ctx.globalAlpha = 1 - Math.max(0, (t - 0.9) / 0.1) * 0.6;
    for (let i = 0; i < STRIPS; i++) {
      const f0 = i / STRIPS, f1 = (i + 1) / STRIPS;
      const y0 = lerp(top, bottom, f0), y1 = lerp(top, bottom, f1);
      const ym = (y0 + y1) / 2;
      const w = lerp(r.w, widthAt(ym), a);
      const cx = lerp(cx0, centerAt(ym), a);
      const dh = y1 - y0 + 0.8;
      if (img) ctx.drawImage(img, 0, f0 * srcH, srcW, srcH / STRIPS, cx - w / 2, y0, w, dh);
      else { ctx.fillStyle = this.fill; ctx.fillRect(cx - w / 2, y0, w, dh); }
    }
    ctx.restore();
  }

  destroy(): void {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.tween = null;
    this.canvas.remove();
  }
}
