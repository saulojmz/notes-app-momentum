/**
 * Chooses which display refreshes are worth drawing. Skipping whole refreshes keeps the cadence even;
 * drawing "whenever enough time has passed" would beat against the display and judder.
 */
export class Pacer {
  /** Running estimate of the display's refresh period, seconds. */
  private period = 1 / 60;
  private last = -1;
  private ticks = 0;

  /** Call on every refresh. `fps` is the rate to aim for; returns true when this refresh should be drawn. */
  due(now: number, fps: number): boolean {
    const d = (now - this.last) / 1000;
    this.last = now;
    // Quick to believe short intervals, slow to believe long ones: those are usually just a busy frame.
    if (d > 0.002 && d < 0.05) this.period += (d - this.period) * (d < this.period ? 0.06 : 0.02);
    if (++this.ticks < Math.floor(1 / (fps * this.period) + 0.2)) return false;
    this.ticks = 0;
    return true;
  }
}
