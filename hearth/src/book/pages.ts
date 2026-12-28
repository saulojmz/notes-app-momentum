import * as THREE from 'three';
import type { BookSource, QualityTier } from '../core/contracts';

const LEVELS = [700, 900, 1200, 1500, 1800, 2200, 2700, 3300, 4096];
const LOW = LEVELS[0];
const BUDGET_MB: Record<QualityTier, number> = { low: 200, medium: 280, high: 400, ultra: 600 };
const CAP: Record<QualityTier, number> = { low: 4096, medium: 4096, high: 4096, ultra: 4096 };

/** Neighbouring pages wait at the sharpness they will be read at, so a turn never lands on soft text. */
const NEAR: Record<QualityTier, number> = { low: 2200, medium: 2700, high: 3300, ultra: 3300 };

export interface PageTex { tex: THREE.Texture; level: number; aspect: number; used: number; bytes: number; born: number; w: number; h: number }
interface Entry { low: PageTex | null; full: PageTex | null }
interface Want { page: number; level: number; prio: number }
interface Job { page: number; level: number; ctrl: AbortController }

/** Page textures: prioritised rendering, one GPU upload per frame, storage reuse and an LRU budget in bytes. */
export class PageCache {
  private entries = new Map<number, Entry>();
  private wants: Want[] = [];
  private jobs: Job[] = [];
  private ready: { page: number; level: number; bmp: ImageBitmap }[] = [];
  private pool = new Map<string, PageTex[]>();
  private failed = new Map<string, number>();
  private bytes = 0;
  private tick = 0;
  private gone = false;
  private fullLevel = 1200;
  version = 0;
  /** When a page last began to fade in, app time. */
  lastBorn = -1;
  private turning = false;

  constructor(private source: BookSource, private renderer: THREE.WebGLRenderer, private quality: QualityTier) {}

  setQuality(q: QualityTier) { this.quality = q; }

  /** The page shader averages 4×4 taps per pixel, so it needs a raster larger than the screen: 2× on ordinary displays, 1.5× where pixels are already tiny. */
  setTarget(devicePx: number) {
    const cap = Math.min(CAP[this.quality], this.renderer.capabilities.maxTextureSize);
    const need = Math.min(devicePx * (devicePx < 1400 ? 2 : 1.5) * 0.98, cap);
    this.fullLevel = LEVELS.find(l => l >= need) ?? LEVELS[LEVELS.length - 1];
  }
  get level() { return this.fullLevel; }

  get(page: number | null): PageTex | null {
    if (page === null) return null;
    const e = this.entries.get(page);
    const t = e?.full ?? e?.low ?? null;
    if (t) t.used = ++this.tick;
    return t;
  }

  /**
   * `visible` pages are needed now, `near` soon, `passing` only flash by in a riffle.
   * Lists are in priority order; anything not listed is cancelled.
   */
  want(visible: number[], near: number[], passing: number[]) {
    const w: Want[] = [];
    const ok = (p: number) => p >= 1 && p < this.source.pageCount;
    visible.filter(ok).forEach((p, i) => { w.push({ page: p, level: LOW, prio: i }); w.push({ page: p, level: this.fullLevel, prio: 100 + i }); });
    passing.filter(ok).forEach((p, i) => w.push({ page: p, level: LOW, prio: 20 + i }));
    // Only ask for neighbours that fit beside the open spread; otherwise eviction and re-rendering chase each other forever.
    const cost = (level: number) => level * level * this.source.aspect * 4 * 1.34;
    let room = BUDGET_MB[this.quality] * 1048576 * 0.88 - visible.length * cost(this.fullLevel) - (visible.length + near.length + passing.length) * cost(LOW);
    near.filter(ok).forEach((p, i) => {
      w.push({ page: p, level: LOW, prio: 200 + i });
      const top = Math.min(this.fullLevel, NEAR[this.quality]);
      const level = [...LEVELS].reverse().find(l => l > LOW && l <= top && cost(l) <= room);
      if (level) { room -= cost(level); w.push({ page: p, level, prio: 240 + i }); }
    });
    w.sort((a, b) => a.prio - b.prio);
    this.wants = w;
    for (const j of this.jobs) if (!w.some(x => x.page === j.page && x.level === j.level)) j.ctrl.abort();
    this.pump();
  }

  private satisfied(w: Want): boolean {
    const e = this.entries.get(w.page);
    if (e?.full && e.full.level >= w.level) return true;
    if (w.level === LOW && (e?.low || e?.full)) return true;
    return this.ready.some(r => r.page === w.page && r.level >= w.level) || (this.failed.get(`${w.page}:${w.level}`) ?? 0) > 1;
  }

  private pump() {
    if (this.gone) return;
    for (const w of this.wants) {
      // Drawing a page takes main-thread slices as long as a frame: while paper is in the air, only what is about to be seen.
      if (this.jobs.length >= (this.turning ? 1 : 2) || (this.turning && w.prio >= 200)) return;
      if (this.satisfied(w)) continue;
      if (this.jobs.some(j => j.page === w.page && j.level === w.level)) continue;
      // The renderer is already producing a full page faster than a thumbnail plus a full page would arrive.
      const job: Job = { page: w.page, level: w.level, ctrl: new AbortController() };
      this.jobs.push(job);
      this.source.renderPage(w.page, w.level, job.ctrl.signal).then(bmp => {
        if (this.gone || job.ctrl.signal.aborted) { bmp.close?.(); return; }
        this.ready.push({ page: w.page, level: w.level, bmp });
      }, (e: unknown) => {
        if (this.gone || job.ctrl.signal.aborted || (e as Error)?.name === 'AbortError') return;
        const k = `${w.page}:${w.level}`;
        this.failed.set(k, (this.failed.get(k) ?? 0) + 1);
        console.warn('[book] page failed to render', w.page, e);
      }).finally(() => { this.jobs = this.jobs.filter(j => j !== job); this.pump(); });
    }
  }

  /** Call once per frame. While something is moving only visible pages are uploaded. */
  update(time: number, moving: boolean, turning: boolean) {
    const landed = this.turning && !turning;
    this.turning = turning;
    if (landed) this.pump();
    if (!this.ready.length) return;
    const prio = (r: { page: number; level: number }) => this.wants.find(w => w.page === r.page && w.level === r.level)?.prio ?? 1e6;
    this.ready.sort((a, b) => prio(a) - prio(b));
    let small = 3;
    for (let i = 0; i < this.ready.length;) {
      const r = this.ready[i], p = prio(r);
      if (p >= 1e6) { r.bmp.close?.(); this.ready.splice(i, 1); continue; }
      if (moving && p >= 240) { i++; continue; }
      this.ready.splice(i, 1);
      this.upload(r.page, r.level, r.bmp, time);
      if (r.level > LOW || --small <= 0) break;
    }
  }

  private upload(page: number, level: number, bmp: ImageBitmap, time: number) {
    const w = bmp.width, h = bmp.height, key = `${w}x${h}`;
    let tex = this.pool.get(key)?.pop()?.tex;
    if (tex) { (tex.source as { data: unknown }).data = bmp; tex.needsUpdate = true; }
    else {
      tex = new THREE.Texture(bmp);
      tex.colorSpace = THREE.SRGBColorSpace;
      // ImageBitmaps ignore UNPACK_FLIP_Y; the content rect flips instead.
      tex.flipY = false; tex.premultiplyAlpha = false;
      tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      tex.needsUpdate = true;
      this.bytes += w * h * 4 * 1.34;
    }
    this.renderer.initTexture(tex);
    const bytes = w * h * 4 * 1.34;
    bmp.close?.();
    const e = this.entries.get(page) ?? { low: null, full: null };
    const born = e.low || e.full ? -1 : time;
    if (born >= 0) this.lastBorn = time;
    const pt: PageTex = { tex, level, aspect: w / h, used: ++this.tick, bytes, born, w, h };
    if (level === LOW) { this.recycle(e.low); e.low = pt; } else { this.recycle(e.full); e.full = pt; }
    this.entries.set(page, e);
    this.version++;
    this.evict();
  }

  private recycle(t: PageTex | null) {
    if (!t) return;
    const key = `${t.w}x${t.h}`, list = this.pool.get(key) ?? [];
    if (list.length < 3) { list.push(t); this.pool.set(key, list); } else this.free(t);
  }
  private free(t: PageTex) { t.tex.dispose(); this.bytes -= t.bytes; }

  private evict() {
    const budget = BUDGET_MB[this.quality] * 1048576;
    if (this.bytes < budget) return;
    for (const list of this.pool.values()) for (const t of list.splice(0)) this.free(t);
    const keep = new Map<number, number>();
    for (const w of this.wants) keep.set(w.page, Math.min(keep.get(w.page) ?? 1e9, w.prio));
    const cand: { page: number; full: boolean; t: PageTex; score: number }[] = [];
    for (const [page, e] of this.entries) {
      const p = keep.get(page) ?? 1e4;
      if (e.full) cand.push({ page, full: true, t: e.full, score: p * 1e7 - e.full.used });
      if (e.low) cand.push({ page, full: false, t: e.low, score: (p + (e.full ? 0 : -50)) * 1e7 - e.low.used });
    }
    cand.sort((a, b) => b.score - a.score);
    for (const c of cand) {
      if (this.bytes < budget * 0.9 || c.score < 20 * 1e7) break;
      const e = this.entries.get(c.page)!;
      this.free(c.t);
      if (c.full) e.full = null; else e.low = null;
      if (!e.full && !e.low) this.entries.delete(c.page);
    }
  }

  get stats() { return { mb: Math.round(this.bytes / 1048576), pages: this.entries.size, jobs: this.jobs.length, level: this.fullLevel }; }

  dispose() {
    this.gone = true;
    for (const j of this.jobs) j.ctrl.abort();
    for (const r of this.ready) r.bmp.close?.();
    for (const e of this.entries.values()) { e.low?.tex.dispose(); e.full?.tex.dispose(); }
    for (const l of this.pool.values()) for (const t of l) t.tex.dispose();
    this.entries.clear(); this.pool.clear(); this.ready.length = 0; this.wants.length = 0;
  }
}
