import type { BookDims, BookRecord } from './contracts';

/** Physical size of a book from its page aspect and length. Used by both shelf and reader. */
export function bookDims(b: Pick<BookRecord, 'aspect' | 'pageCount' | 'id'>): BookDims {
  let h = 0;
  for (let i = 0; i < b.id.length; i++) h = (h * 31 + b.id.charCodeAt(i)) >>> 0;
  const jitter = ((h % 1000) / 1000 - 0.5) * 0.024;
  const aspect = Math.min(Math.max(b.aspect, 0.5), 1.5);
  let height = 0.262 + jitter;
  let width = height * aspect;
  if (width > 0.27) { width = 0.27; height = width / aspect; }
  const thickness = Math.min(0.075, Math.max(0.018, 0.012 + b.pageCount * 0.00009));
  return { width, height, thickness };
}
