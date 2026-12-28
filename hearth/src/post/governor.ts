/** Watches frame pacing and decides how much resolution we can afford. Room scale gives first, page sharpness last. */
const LEVELS: readonly { room: number; dpr: number }[] = [
  { room: 1, dpr: 1 },
  { room: 0.8, dpr: 1 },
  { room: 0.66, dpr: 1 },
  { room: 0.66, dpr: 0.85 },
  { room: 0.6, dpr: 0.72 },
  { room: 0.5, dpr: 0.6 },
];
const FLOOR = LEVELS.length - 1;
const WINDOW = 1.0;
const SLOW = 50;
const FAST = 57;

export class Governor {
  fps = 60;
  level = 0;
  private last = -1;
  private sum = 0;
  private n = 0;
  private slow = 0;
  private fast = 0;
  private settle = 2;
  private retryAfter = 12;
  private before = 0;
  private from = 0;
  /** Set when lowering resolution demonstrably did not help (CPU bound, or a display capped at 30 Hz). */
  private capped = false;
  private probing = false;
  private climbing = false;

  get roomScale(): number { return LEVELS[this.level].room; }
  get dprScale(): number { return LEVELS[this.level].dpr; }

  /** Forget the current window, e.g. after a resize or while loading. */
  hold(seconds = 1.5): void { this.settle = Math.max(this.settle, seconds); this.sum = this.n = 0; }
  reset(): void { this.level = 0; this.capped = this.probing = this.climbing = false; this.retryAfter = 12; this.slow = this.fast = this.before = 0; this.hold(); }

  /** `pageOnly`: the room is already cheap (blurred behind the book), so only DPR matters. Returns true when the level changed. */
  tick(now: number, active: boolean, pageOnly: boolean): boolean {
    const dt = (now - this.last) / 1000;
    this.last = now;
    // Gaps are tab switches, shader compiles, uploads: never evidence about steady-state speed.
    if (!active || !(dt > 0) || dt > 0.25) { this.sum = this.n = 0; if (dt > 0.25) this.settle = Math.max(this.settle, 0.7); return false; }
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * (1 - Math.exp(-dt / 0.6));
    if (this.settle > 0) { this.settle -= dt; return false; }
    this.sum += dt; this.n++;
    if (this.sum < WINDOW) return false;
    const fps = this.n / this.sum;
    this.sum = this.n = 0;

    if (this.before > 0) {
      // Vsync quantises frame times, so a real saving can stay invisible for a step or two. After two fruitless steps
      // try the floor once: if even that is no faster, resolution is not the bottleneck and we give it all back.
      const helped = fps > this.before * 1.07;
      if (helped) {
        this.before = 0;
        if (this.probing) { this.probing = false; this.climbing = true; }
      } else if (this.probing || this.level === FLOOR) {
        this.level = this.from; this.capped = true; this.probing = false; this.before = 0; this.hold();
        return true;
      } else if (this.level - this.from >= 2) {
        this.level = FLOOR; this.probing = true; this.hold(0.6);
        return true;
      }
    }
    if (this.capped) return false;
    if (fps < SLOW) { this.slow++; this.fast = 0; } else if (fps > FAST) { this.fast++; this.slow = 0; } else { this.slow = 0; this.fast = 0; }

    if (this.slow >= 2 && this.level < FLOOR) {
      if (this.before === 0) { this.before = fps; this.from = this.level; }
      let next = this.level + 1;
      while (pageOnly && next < FLOOR && LEVELS[next].dpr === LEVELS[this.level].dpr) next++;
      this.level = next;
      this.slow = 0;
      if (this.climbing) this.before = 0;
      this.climbing = false;
      this.retryAfter = Math.min(this.retryAfter * 2, 240);
      this.hold();
      return true;
    }
    if (this.fast >= (this.climbing ? 2 : this.retryAfter) && this.level > 0) {
      const dpr = LEVELS[this.level].dpr;
      do this.level--; while (pageOnly && this.level > 0 && LEVELS[this.level].dpr === dpr);
      this.fast = 0;
      this.hold();
      return true;
    }
    return false;
  }
}
