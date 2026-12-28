import type { BookRecord, TocEntry } from '../core/contracts';

/** Page 0 is the cover, so the last numbered page is pageCount - 1. */
export const lastPageOf = (b: { pageCount: number }) => Math.max(1, b.pageCount - 1);
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function isInProgress(b: BookRecord): boolean {
  return b.lastPage > 0 && b.lastPage < lastPageOf(b) - 1;
}

export function progressText(b: BookRecord): string {
  if (b.lastPage <= 0) return 'Not started';
  return isInProgress(b) ? `Page ${b.lastPage} of ${lastPageOf(b)}` : 'Finished';
}

export function spreadText(left: number | null, right: number | null, last: number): string {
  const l = left === 0 ? null : left;
  const r = right === 0 ? null : right;
  if (l !== null && r !== null && l !== r) return `Pages ${l}–${r} of ${last}`;
  const one = l ?? r;
  return one === null ? 'Cover' : `Page ${one} of ${last}`;
}

export function chapterIndex(toc: TocEntry[], page: number): number {
  let best = -1;
  for (let i = 0; i < toc.length; i++) if (toc[i].page <= page && (best < 0 || toc[i].page >= toc[best].page)) best = i;
  return best;
}
