/** Paints a cover into a canvas: avoids blob: URLs, which strict img-src policies reject. */
export async function paintCover(canvas: HTMLCanvasElement, cover: Blob, cssHeight: number, aspect: number): Promise<void> {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const h = Math.round(cssHeight * dpr);
  const w = Math.round(h * Math.min(Math.max(aspect || 0.7, 0.5), 1.1));
  try {
    const bmp = await createImageBitmap(cover, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d')!.drawImage(bmp, 0, 0);
    bmp.close();
  } catch { /* the accent-coloured background stands in */ }
}

let observer: IntersectionObserver | null = null;
const pending = new WeakMap<Element, () => void>();

/** Big libraries only decode the covers that scroll into view. */
export function whenVisible(node: Element, fn: () => void): void {
  observer ??= new IntersectionObserver((entries) => {
    for (const e of entries) if (e.isIntersecting) {
      observer!.unobserve(e.target);
      pending.get(e.target)?.();
      pending.delete(e.target);
    }
  }, { rootMargin: '200px' });
  pending.set(node, fn);
  observer.observe(node);
}
