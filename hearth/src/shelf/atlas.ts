import * as THREE from 'three';
import type { BookDims, BookRecord } from '../core/contracts';
import { assetUrl, loadBytes } from '../core/assets';
import { drawSpineMask } from './binding';

function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

export async function loadImage(path: string): Promise<ImageBitmap | HTMLImageElement> {
  const blob = new Blob([await loadBytes(path)], { type: 'image/webp' });
  return decode(blob, assetUrl(path));
}
async function decode(blob: Blob, fallback?: string): Promise<ImageBitmap | HTMLImageElement> {
  try { return await createImageBitmap(blob); } catch {
    // SVG blobs and some older engines need the element path.
    const url = URL.createObjectURL(blob);
    try { const i = new Image(); i.src = url; await i.decode(); return i; } catch (e) { if (!fallback) throw e; const i = new Image(); i.src = fallback; await i.decode(); return i; } finally { URL.revokeObjectURL(url); }
  }
}
const release = (i: ImageBitmap | HTMLImageElement) => { if ('close' in i) i.close(); };

export type Rect = [number, number, number, number];

/** Spine masks, one 512 px tall column per book, in a texture that grows with the library. */
export class SpineAtlas {
  readonly texture = new THREE.CanvasTexture(canvas(2, 2));
  readonly texel = new THREE.Vector2();
  private slots = new Map<string, { key: string; rect: Rect }>();
  private pen = { x: 0, y: 0 };
  private g!: CanvasRenderingContext2D;
  private size = [0, 0];
  private fullTile: number;
  constructor(private tile: number, anisotropy: number) {
    this.fullTile = tile;
    this.texture.anisotropy = anisotropy;
    this.texture.flipY = false;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }

  /** Draws whatever changed; everything is repacked only when the sheet is full. Yields so a big library does not freeze the page. */
  async sync(books: { rec: BookRecord; dims: BookDims }[]): Promise<void> {
    const key = (b: { rec: BookRecord; dims: BookDims }) => `${b.rec.title}\n${b.rec.author}\n${b.rec.accent}\n${b.rec.ink}\n${b.dims.thickness.toFixed(4)}\n${b.dims.height.toFixed(4)}`;
    let todo = books.filter((b) => this.slots.get(b.rec.id)?.key !== key(b));
    if (!todo.length) return;
    if (!this.reserve(todo)) {
      todo = books; this.tile = this.fullTile;
      this.restart(books);
      // Several hundred books: smaller lettering rather than another texture.
      while (!this.reserve(todo) && this.tile > 96) { this.tile = Math.round(this.tile * 0.86); this.restart(books); }
      todo = todo.filter((b) => this.slots.has(b.rec.id));
    }
    let t = performance.now();
    for (const b of todo) {
      const slot = this.slots.get(b.rec.id)!, [x, y, w, h] = slot.rect;
      slot.key = key(b);
      drawSpineMask(this.g, x, y, w, h, b.rec, b.dims);
      if (performance.now() - t > 12) { await new Promise((r) => setTimeout(r)); t = performance.now(); }
    }
    this.texture.needsUpdate = true;
  }
  private width(d: BookDims) { return Math.max(8, Math.round((this.tile * d.thickness) / d.height)); }
  private reserve(books: { rec: BookRecord; dims: BookDims }[]): boolean {
    const [W, H] = this.size;
    if (!W) return false;
    for (const b of books) {
      const w = this.width(b.dims), old = this.slots.get(b.rec.id);
      if (old && old.rect[2] === w) continue;
      if (this.pen.x + w > W) { this.pen.x = 0; this.pen.y += this.tile + 4; }
      if (this.pen.y + this.tile > H) return false;
      this.slots.set(b.rec.id, { key: '', rect: [this.pen.x, this.pen.y, w, this.tile] });
      this.pen.x += w + 4;
    }
    return true;
  }
  private restart(books: { rec: BookRecord; dims: BookDims }[]) {
    const run = books.reduce((s, b) => s + this.width(b.dims) + 4, 0) * 1.12 + 200, rowH = this.tile + 4, maxH = Math.floor(2068 / rowH) * rowH;
    let W = 1024, H = rowH;
    while ((H / rowH) * (W - 80) < run && (W < 4096 || H < maxH)) { if (H < maxH && (H < W * 0.9 || W >= 4096)) H += rowH; else W *= 2; }
    const c = canvas(W, H);
    this.g = c.getContext('2d', { alpha: false })!;
    this.g.fillStyle = 'rgb(0,0,128)'; this.g.fillRect(0, 0, W, H);
    this.texture.dispose();
    this.texture.image = c; this.size = [W, H]; this.texel.set(1 / W, 1 / H);
    this.slots.clear(); this.pen = { x: 0, y: 0 };
  }
  rect(id: string): Rect {
    const r = this.slots.get(id)?.rect, [W, H] = this.size;
    return r ? [r[0] / W, r[1] / H, r[2] / W, r[3] / H] : [0, 0, 1e-4, 1e-4];
  }
  dispose() { this.texture.dispose(); this.slots.clear(); }
}

/** Front covers: a few large tiles for books shown face-out, a thumbnail for everyone else. */
export class CoverAtlas {
  readonly texture: THREE.CanvasTexture;
  private g: CanvasRenderingContext2D;
  private cells: { x: number; y: number; w: number; h: number; id: string | null; blob: Blob | null; used: number }[] = [];
  private byKey = new Map<string, number>();
  private tick = 0;
  private W = 2048; private H = 2048;
  constructor(anisotropy: number, compact: boolean) {
    const k = compact ? 0.5 : 1;
    this.W *= k; this.H *= k;
    const c = canvas(this.W, this.H);
    this.g = c.getContext('2d', { alpha: false })!;
    this.g.imageSmoothingQuality = 'high';
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.flipY = false;
    this.texture.anisotropy = anisotropy;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    const add = (x: number, y: number, w: number, h: number) => this.cells.push({ x: x * k, y: y * k, w: w * k, h: h * k, id: null, blob: null, used: 0 });
    for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) add(i * 408, r * 512, 408, 512);
    for (let r = 0; r < 9; r++) for (let i = 0; i < 25; i++) add(i * 81, 1024 + r * 113, 81, 113);
  }
  private static LARGE = 10;

  async sync(books: { rec: BookRecord; large: boolean }[]): Promise<void> {
    this.tick++;
    const jobs: { cell: number; blob: Blob }[] = [];
    // Claim what is already there first so nothing in use gets evicted.
    for (const b of books) { const i = this.byKey.get(key(b.rec.id, b.large)); if (i !== undefined) this.cells[i].used = this.tick; }
    for (const b of books) {
      const k = key(b.rec.id, b.large);
      let i = this.byKey.get(k);
      if (i === undefined) {
        const [lo, hi] = b.large ? [0, CoverAtlas.LARGE] : [CoverAtlas.LARGE, this.cells.length];
        let best = -1;
        for (let j = lo; j < hi; j++) if (this.cells[j].used < this.tick && (best < 0 || this.cells[j].used < this.cells[best].used)) best = j;
        if (best < 0) continue;
        i = best;
        const c = this.cells[i];
        if (c.id !== null) this.byKey.delete(c.id);
        c.id = k; c.blob = null; this.byKey.set(k, i);
      }
      const c = this.cells[i];
      c.used = this.tick;
      if (c.blob !== b.rec.cover) { c.blob = b.rec.cover; jobs.push({ cell: i, blob: b.rec.cover }); }
    }
    if (!jobs.length) return;
    let next = 0;
    const worker = async () => {
      while (next < jobs.length) {
        const j = jobs[next++], c = this.cells[j.cell];
        try {
          const img = await decode(j.blob);
          if (c.blob === j.blob) this.g.drawImage(img, c.x, c.y, c.w, c.h);
          release(img);
        } catch (e) {
          console.warn('[shelf] cover could not be decoded', e);
          if (c.id !== null) this.byKey.delete(c.id);
          c.id = null; c.blob = null; c.used = 0;
        }
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    this.texture.needsUpdate = true;
  }
  /** UV rectangle, or zero size when the book has no cover here (it shows plain cloth). */
  rect(id: string, large: boolean): Rect {
    const i = this.byKey.get(key(id, large)) ?? this.byKey.get(key(id, !large));
    if (i === undefined) return [0, 0, 0, 0];
    const c = this.cells[i];
    return [(c.x + 1.5) / this.W, (c.y + 1.5) / this.H, (c.w - 3) / this.W, (c.h - 3) / this.H];
  }
  dispose() { this.texture.dispose(); this.byKey.clear(); }
}
const key = (id: string, large: boolean) => `${large ? 'L' : 's'}:${id}`;

/** Cloth and leather relief: RG normal, B cavity; one layer per SurfaceKind. */
export async function loadSurfaces(anisotropy: number): Promise<THREE.DataArrayTexture> {
  const img = await loadImage('shelf/surface.webp'), s = img.width, n = Math.round(img.height / s);
  const c = canvas(s, s * n), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  release(img);
  const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, s, s * n).data.buffer), s, s, n);
  t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = anisotropy; t.needsUpdate = true;
  return t;
}
