import { abortError } from './pdf/engine';

interface Job { batch: number; seq: number; run: () => Promise<void>; drop: () => void; }

/**
 * Bounded render queue. Requests made together keep their order (the caller asks for visible pages first);
 * a newer batch overtakes older ones, so a fast riffle never waits for pages already gone by.
 */
export class RenderQueue {
  private jobs: Job[] = [];
  private busy = new Set<Job>();
  private active = 0;
  private batch = 0;
  private seq = 0;
  private last = -1e9;
  private closed = false;
  constructor(private limit: number, private idle?: () => void) {}

  add<T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    if (this.closed || signal?.aborted) return Promise.reject(abortError());
    const now = performance.now();
    if (now - this.last > 12) this.batch++;
    this.last = now;
    return new Promise<T>((resolve, reject) => {
      const quit = () => { const i = this.jobs.indexOf(job); if (i >= 0) this.jobs.splice(i, 1); reject(abortError()); };
      const job: Job = {
        batch: this.batch, seq: this.seq++, drop: quit,
        run: () => work().then(resolve, reject).finally(() => signal?.removeEventListener('abort', quit)),
      };
      signal?.addEventListener('abort', quit, { once: true });
      this.jobs.push(job);
      this.pump();
    });
  }

  private pump() {
    while (this.active < this.limit && this.jobs.length) {
      let k = 0;
      this.jobs.forEach((j, i) => { const b = this.jobs[k]; if (j.batch > b.batch || (j.batch === b.batch && j.seq < b.seq)) k = i; });
      const [job] = this.jobs.splice(k, 1);
      this.active++; this.busy.add(job);
      void job.run().finally(() => { this.active--; this.busy.delete(job); if (!this.active && !this.jobs.length) this.idle?.(); this.pump(); });
    }
  }

  /** Also lets go of work in progress: a closed document never answers what it was still being asked. */
  close() { this.closed = true; for (const j of [...this.jobs, ...this.busy]) j.drop(); }
}
