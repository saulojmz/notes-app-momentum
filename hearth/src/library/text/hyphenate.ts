/** Liang's algorithm over the TeX en-US patterns. Data: line 1 notice, line 2 patterns, line 3 exceptions. */
export class Hyphenator {
  private patterns = new Map<string, number[]>();
  private exceptions = new Map<string, number[]>();
  private cache = new Map<string, number[]>();
  private maxLen = 0;

  constructor(data: string) {
    const [, pats, exc] = data.split('\n');
    for (const p of pats.split(' ')) {
      const key = p.replace(/\d/g, '');
      const pts = new Array<number>(key.length + 1).fill(0);
      let k = 0;
      for (const c of p) if (c >= '0' && c <= '9') pts[k] = +c; else k++;
      this.patterns.set(key, pts);
      this.maxLen = Math.max(this.maxLen, key.length);
    }
    for (const e of exc.split(' ')) {
      const pos: number[] = [];
      let n = 0;
      for (const c of e) if (c === '-') pos.push(n); else n++;
      this.exceptions.set(e.replace(/-/g, ''), pos);
    }
  }

  /** Character offsets at which `word` (letters only) may be divided. */
  points(word: string): number[] {
    if (word.length < 6) return [];
    const w = word.toLowerCase();
    let r = this.cache.get(w);
    if (r) return r;
    r = this.exceptions.get(w);
    if (!r) {
      const s = `.${w}.`;
      const v = new Uint8Array(s.length + 1);
      for (let i = 0; i < s.length; i++)
        for (let l = 1; l <= this.maxLen && i + l <= s.length; l++) {
          const p = this.patterns.get(s.slice(i, i + l));
          if (p) for (let k = 0; k < p.length; k++) if (p[k] > v[i + k]) v[i + k] = p[k];
        }
      r = [];
      for (let i = 2; i <= w.length - 3; i++) if (v[i + 1] & 1) r.push(i);
    }
    this.cache.set(w, r);
    return r;
  }
}
