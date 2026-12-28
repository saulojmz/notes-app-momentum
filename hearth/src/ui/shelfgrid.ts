import type { BookRecord } from '../core/contracts';
import { bookDims } from '../core/dims';

const ROW_WIDTH = 1.78, GAP = 0.004;

/**
 * Rows for up/down on the keyboard. The shelf can publish its true rows via `ui.setShelfRows`;
 * until then this assumes books fill each row left to right in list order.
 */
export function guessRows(books: BookRecord[]): string[][] {
  const rows: string[][] = [[]];
  let x = 0;
  for (const b of books) {
    const w = bookDims(b).thickness + GAP;
    if (x + w > ROW_WIDTH && rows[rows.length - 1].length) { rows.push([]); x = 0; }
    rows[rows.length - 1].push(b.id);
    x += w;
  }
  return rows;
}

export function step(rows: string[][], id: string | null, dx: number, dy: number): string | null {
  const flat = rows.flat();
  if (!flat.length) return null;
  const r = id ? rows.findIndex((row) => row.includes(id)) : -1;
  if (r < 0) return flat[0];
  if (dx) return flat[Math.min(flat.length - 1, Math.max(0, flat.indexOf(id!) + dx))];
  const target = rows[r + dy];
  if (!target?.length) return id;
  const along = rows[r].indexOf(id!) / Math.max(1, rows[r].length - 1);
  return target[Math.min(target.length - 1, Math.round(rows[r].length === 1 ? 0 : along * (target.length - 1)))];
}
