import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import type { BookRecord, BookSource, TocEntry } from '../../core/contracts';
import { RenderQueue } from '../queue';
import { abortError, closePdf } from './engine';

const MAX_H = 4096, MAX_W = 6144;

/** Yields to the display between slices of a page, but keeps going in a hidden tab where frames never come. */
const breathe = (next: () => void) => { setTimeout(next, 0); };

/**
 * Draws one page onto a white leaf of width/height `aspect`. Pages within a few percent are stretched to fit (no hairline bars);
 * others are centred on white. `bleed` is for covers: it crops up to a tenth and fills what is left with the cover's own edge colour.
 */
export async function drawPage(page: PDFPageProxy, pxHeight: number, aspect: number, o: { bleed?: boolean; signal?: AbortSignal; onTask?: (t: RenderTask) => void } = {}): Promise<HTMLCanvasElement> {
  let h = Math.max(1, Math.min(MAX_H, Math.round(pxHeight))), w = Math.max(1, Math.round(h * aspect));
  if (w > MAX_W) { w = MAX_W; h = Math.round(w / aspect); }
  const base = page.getViewport({ scale: 1 });
  const own = base.width / base.height, off = own / aspect;
  let sx: number, sy: number;
  if (Math.abs(off - 1) < (o.bleed ? 0.06 : 0.02)) { sx = w / base.width; sy = h / base.height; }
  else {
    const fit = Math.min(w / base.width, h / base.height), fill = Math.max(w / base.width, h / base.height);
    sx = sy = o.bleed ? Math.min(fill, fit * 1.1) : fit;
  }
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const viewport = page.getViewport({ scale: sy });
  const kx = sx / sy;
  const task = page.render({
    canvas, viewport, background: '#fff', intent: 'display',
    transform: [kx, 0, 0, 1, (w - base.width * sx) / 2, (h - base.height * sy) / 2],
  });
  o.onTask?.(task);
  task.onContinue = breathe;
  const stop = () => task.cancel();
  if (o.signal?.aborted) stop(); else o.signal?.addEventListener('abort', stop, { once: true });
  try { await task.promise; }
  catch (e: any) { canvas.width = canvas.height = 0; if (e?.name === 'RenderingCancelledException' || o.signal?.aborted) throw abortError(); throw e; }
  finally { o.signal?.removeEventListener('abort', stop); }
  if (o.bleed) fillMargins(canvas, Math.round((w - base.width * sx) / 2), Math.round((h - base.height * sy) / 2));
  return canvas;
}

function fillMargins(cv: HTMLCanvasElement, mx: number, my: number) {
  if (mx < 1 && my < 1) return;
  const c = cv.getContext('2d')!, { width: w, height: h } = cv;
  const strip = (sx: number, sy: number, sw: number, sh: number, ...d: [number, number, number, number]) => { c.imageSmoothingEnabled = true; c.drawImage(cv, sx, sy, sw, sh, ...d); };
  // Smear the outermost rows outward: flat covers continue seamlessly, busy ones blur into a border.
  if (my >= 1) { strip(0, my + 1, w, 1, 0, 0, w, my + 1); strip(0, h - my - 2, w, 1, 0, h - my - 1, w, my + 1); }
  if (mx >= 1) { strip(mx + 1, 0, 1, h, 0, 0, mx + 1, h); strip(w - mx - 2, 0, 1, h, w - mx - 1, 0, mx + 1, h); }
}

export async function toBitmap(canvas: HTMLCanvasElement): Promise<ImageBitmap> {
  const b = await createImageBitmap(canvas);
  canvas.width = canvas.height = 0;           // Safari keeps canvas memory until it is told otherwise
  return b;
}

/** Median width/height over a spread of interior pages, rotation included. */
export async function interiorAspect(doc: PDFDocumentProxy): Promise<number> {
  const n = doc.numPages, picks = new Set<number>();
  if (n === 1) picks.add(1); else for (let i = 0; i < 13; i++) picks.add(2 + Math.round((i / 12) * (n - 2)));
  const a: number[] = [];
  for (const p of picks) try { const pg = await doc.getPage(p); const v = pg.getViewport({ scale: 1 }); if (v.width > 0 && v.height > 0) a.push(v.width / v.height); pg.cleanup(); } catch { /* one bad page doesn't decide the format */ }
  a.sort((x, y) => x - y);
  const m = a.length ? a[a.length >> 1] : 0.68;
  return Math.min(2.4, Math.max(0.3, m));
}

const LIGATURES = /[\ufb00-\ufb06]/g;

export class PdfSource implements BookSource {
  private queue: RenderQueue;
  private texts = new Map<number, Promise<string>>();
  private outline: Promise<TocEntry[]> | null = null;
  private rendered = 0;
  private disposed = false;
  private cleaning: Promise<unknown> | null = null;

  /** `offset` is 1 when a made-up cover sits in front of the file's own first page. */
  constructor(private doc: PDFDocumentProxy, private getRecord: () => BookRecord, private offset: 0 | 1, private cover: (h: number) => Promise<ImageBitmap>) {
    this.queue = new RenderQueue(2, () => this.tidy());
  }

  get record() { return this.getRecord(); }
  get pageCount() { return this.doc.numPages + this.offset; }
  get aspect() { return this.record.aspect; }

  renderPage(index: number, pxHeight: number, signal?: AbortSignal): Promise<ImageBitmap> {
    if (index < 0 || index >= this.pageCount) return Promise.reject(new RangeError(`No page ${index}`));
    return this.queue.add(async () => {
      if (index === 0 && this.offset) return this.cover(Math.min(MAX_H, pxHeight));
      await this.cleaning;
      const page = await this.doc.getPage(index + 1 - this.offset);
      if (signal?.aborted || this.disposed) throw abortError();
      try {
        const cv = await drawPage(page, pxHeight, this.aspect, { bleed: index === 0, signal });
        const bmp = await toBitmap(cv);
        if (signal?.aborted || this.disposed) { bmp.close(); throw abortError(); }
        return bmp;
      } finally { page.cleanup(); this.rendered++; }
    }, signal);
  }

  /** Long books keep every font they ever touched unless told to let go. */
  private tidy() {
    if (this.rendered < 60 || this.disposed) return;
    this.rendered = 0;
    this.cleaning = this.doc.cleanup().catch(() => {}).finally(() => { this.cleaning = null; });
  }

  toc(): Promise<TocEntry[]> {
    return (this.outline ??= this.readOutline().catch(() => []));
  }

  private async readOutline(): Promise<TocEntry[]> {
    type Node = { title: string; dest: string | unknown[] | null; items: Node[] };
    const root = (await this.doc.getOutline()) as Node[] | null;
    const out: TocEntry[] = [], refs = new Map<string, number>();
    const walk = async (nodes: Node[], depth: number) => {
      for (const n of nodes) {
        if (out.length >= 3000) return;
        let page = -1;
        try {
          const d = typeof n.dest === 'string' ? await this.doc.getDestination(n.dest) : n.dest;
          const r = d?.[0] as any;
          if (typeof r === 'number') page = r;
          else if (r && typeof r === 'object') { const k = `${r.num}R${r.gen}`; page = refs.get(k) ?? (await this.doc.getPageIndex(r)); refs.set(k, page); }
        } catch { /* dangling destination */ }
        const title = n.title.replace(/[\u0000-\u001f\s]+/g, ' ').trim();
        const known = page >= 0 && page < this.doc.numPages;
        if (known && title) out.push({ title, page: page + this.offset, depth });
        if (n.items?.length) await walk(n.items, known && title ? depth + 1 : depth);
      }
    };
    if (root) await walk(root, 0);
    return out;
  }

  pageText(index: number): Promise<string> {
    if (index < this.offset || index >= this.pageCount || this.disposed) return Promise.resolve('');
    let t = this.texts.get(index);
    if (!t) {
      t = (async () => {
        const page = await this.doc.getPage(index + 1 - this.offset);
        const { items } = await page.getTextContent();
        let s = '';
        for (const it of items) if ('str' in it) s += it.str + (it.hasEOL ? '\n' : '');
        return s.replace(LIGATURES, c => c.normalize('NFKC')).replace(/\u00ad/g, '').replace(/([a-z])-\n(?=[a-z])/g, '$1').replace(/\s+/g, ' ').trim();
      })().catch(() => { this.texts.delete(index); return ''; });
      this.texts.set(index, t);
    }
    return t;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.queue.close();
    this.texts.clear();
    void closePdf(this.doc);
  }
}
