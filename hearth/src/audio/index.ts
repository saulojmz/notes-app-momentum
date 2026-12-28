import type { AudioSystem, FireState } from '../core/contracts';
import { gustAt } from '../ambience/gust';
import { emptyBank, fillBank } from './bank';
import { mulberry } from './dsp';
import { Engine, type Channel, type Effect } from './engine';

const idle = (fn: () => void) => { window.setTimeout(fn, 0); };

export function createAudio(): AudioSystem {
  const rng = mulberry((Math.random() * 4294967296) >>> 0);
  const bank = emptyBank();
  const volumes: Record<Channel, number> = { master: 0.8, fire: 0.7, wind: 0.35, music: 0 };
  let ctx: AudioContext | null = null;
  let engine: Engine | null = null;
  let muted = false;
  let disposed = false;
  let sleepTimer = 0;
  let lastEffect: Partial<Record<Effect, number>> = {};

  // Synthesis starts before the first gesture so the fire is ready the moment the user enters,
  // in slices short enough not to disturb loading or animation.
  const work = fillBank(bank, rng);
  const slice = () => {
    if (disposed) return;
    const end = performance.now() + 5;
    do { if (work.next().done) return; } while (performance.now() < end);
    idle(slice);
  };
  idle(slice);

  const audible = () => !muted && !document.hidden;

  const applyMaster = () => {
    if (!ctx || !engine) return;
    window.clearTimeout(sleepTimer);
    if (audible()) {
      if (ctx.state !== 'running') void ctx.resume().catch(() => {});
      engine.setMaster(volumes.master, ctx.currentTime, 0.18);
    } else {
      engine.setMaster(0, ctx.currentTime, 0.05);
      // A suspended context costs no CPU; wait for the fade first.
      sleepTimer = window.setTimeout(() => { if (ctx && !audible()) void ctx.suspend().catch(() => {}); }, 320);
    }
  };
  document.addEventListener('visibilitychange', applyMaster);

  return {
    async unlock() {
      if (disposed) return;
      if (!ctx) {
        try {
          const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
          if (!Ctor) return;
          ctx = new Ctor({ latencyHint: 'interactive' });
          engine = new Engine(ctx, bank, rng);
          for (const ch of ['fire', 'wind', 'music'] as const) engine.setVolume(ch, volumes[ch], ctx.currentTime);
          engine.setMaster(audible() ? volumes.master : 0, ctx.currentTime, 0.7);
          // iOS and Bluetooth route changes interrupt the context behind our back.
          ctx.onstatechange = () => { if (ctx && (ctx.state as string) === 'interrupted') void ctx.resume().catch(() => {}); };
        } catch { ctx = null; engine = null; return; }
      }
      if (audible() && ctx.state !== 'running') {
        // Without a real gesture resume() may stay pending forever; never hold up the caller for it.
        await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => window.setTimeout(r, 400))]);
      }
    },
    setVolume(channel, v) {
      volumes[channel] = v;
      if (!ctx || !engine) return;
      if (channel === 'master') applyMaster(); else engine.setVolume(channel, v, ctx.currentTime);
    },
    setMuted(m) { if (m !== muted) { muted = m; applyMaster(); } },
    update(_dt: number, fire: FireState, focus: number) {
      if (!ctx || !engine || ctx.state !== 'running') return;
      engine.update(ctx.currentTime, fire, focus, gustAt(performance.now() / 1000));
    },
    play(e, strength = 0.7) {
      if (!ctx || !engine || ctx.state !== 'running' || !audible()) return;
      const t = ctx.currentTime, gap = e === 'hover' ? 0.07 : 0.028;
      if (t - (lastEffect[e] ?? -1) < gap) return;
      lastEffect[e] = t;
      engine.play(e, strength, t);
    },
    dispose() {
      disposed = true;
      window.clearTimeout(sleepTimer);
      document.removeEventListener('visibilitychange', applyMaster);
      if (ctx) { ctx.onstatechange = null; void ctx.close().catch(() => {}); }
      ctx = null; engine = null; lastEffect = {};
    },
  };
}
