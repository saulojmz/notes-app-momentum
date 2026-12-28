import type { BookRecord, BookSource, TocEntry } from '../../core/contracts';
import { RenderQueue } from '../queue';
import { abortError } from '../pdf/engine';
import { PAGE_H, TEXT_ASPECT, type Typesetter } from './typeset';

export class TextSource implements BookSource {
  readonly aspect = TEXT_ASPECT;
  private queue = new RenderQueue(1);
  private set: Typesetter | null;
  constructor(set: Typesetter, private getRecord: () => BookRecord, private cover: (h: number) => Promise<ImageBitmap>) { this.set = set; this.pageCount = set.pageCount; }

  readonly pageCount: number;
  get record() { return this.getRecord(); }

  renderPage(index: number, pxHeight: number, signal?: AbortSignal): Promise<ImageBitmap> {
    if (index < 0 || index >= this.pageCount) return Promise.reject(new RangeError(`No page ${index}`));
    return this.queue.add(async () => {
      const h = Math.max(1, Math.min(4096, Math.round(pxHeight)));
      if (index === 0) return this.cover(h);
      // One page is a few milliseconds of canvas work: let the frame out between pages.
      await new Promise(r => setTimeout(r, 0));
      if (signal?.aborted || !this.set) throw abortError();
      const cv = document.createElement('canvas');
      cv.height = h; cv.width = Math.round(h * TEXT_ASPECT);
      const c = cv.getContext('2d', { alpha: false })!;
      c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, h);
      c.scale(h / PAGE_H, h / PAGE_H);
      this.set.draw(c, index);
      const b = await createImageBitmap(cv);
      cv.width = cv.height = 0;
      if (signal?.aborted) { b.close(); throw abortError(); }
      return b;
    }, signal);
  }

  async toc(): Promise<TocEntry[]> { return this.set?.toc ?? []; }
  async pageText(index: number) { return index > 0 ? this.set?.text(index) ?? '' : ''; }
  dispose() { this.queue.close(); this.set = null; }
}
