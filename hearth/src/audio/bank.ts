import {
  addBurst, addRing, addSweep, clamp01, filter, logRange, loopCurve, loopNoise, mix, normalise, normaliseRms, range,
  resonate, samples, scale, smooth, tidy, type Rng, type Samples,
} from './dsp';

export const SR = 44100;
/** The beds have nothing above 8 kHz; half rate halves their memory. */
export const BED_SR = 22050;
const BED_SIZE = 1 << 18;

export type Stereo = [Samples, Samples];
export interface Clip { channels: Samples[]; sr: number; }

export interface Bank {
  roar?: Clip; flutter?: Clip; air?: Clip; wind?: Clip; room?: Clip;
  ticks: Clip[]; snaps: Clip[]; pops: Clip[]; tears: Clip[]; hisses: Clip[];
  lift: Clip[]; turn: Clip[]; open: Clip[]; close: Clip[]; slide: Clip[]; hover: Clip[]; poke: Clip[]; thud: Clip[];
}

const mono = (x: Samples, sr = SR): Clip => ({ channels: [x], sr });

/* ---------- fire ---------- */

/**
 * One fibre bursting. Measured on real fireplaces: a 1–3 ms pressure burst of a few cycles at 1.5–6 kHz,
 * 5–20 ms of reflections off the firebox brick, sometimes smaller cracks right behind it, and on the
 * big ones a single low heave of the log. Isolated flat-spectrum clicks are what make fakes sound like vinyl.
 */
function crack(out: Samples, r: Rng, at: number, amp: number, size: number): void {
  const fc = mix(3900, 1650, size) * logRange(r, 0.68, 1.5);
  const tau = mix(0.0005, 0.0017, size) * logRange(r, 0.7, 1.5);
  const partials = 3 + Math.floor(r() * 4);
  for (let i = 0; i < partials; i++) {
    const f = fc * logRange(r, 0.62, 1.9);
    addRing(out, SR, at + r() * tau * 0.5, f, tau * range(r, 0.5, 1.3), amp * range(r, 0.3, 0.75), r() * 6.28, range(r, 0.00005, 0.0003));
  }
  addBurst(out, r, SR, at, tau * 1.4, amp * range(r, 1.2, 2.4), fc * 0.5, fc * 3, 0.0001);
  // Firebox: brick close behind the logs, then a dense short tail.
  const depth = range(r, 0.8, 1.25);
  for (const [ms, g] of [[0.9, 0.3], [1.7, 0.24], [2.9, 0.19], [4.6, 0.12], [7.1, 0.08]] as const) {
    addBurst(out, r, SR, at + ms * depth * 0.001, tau * 1.5, amp * g * range(r, 0.6, 1.5), fc * 0.4, fc * 2.2, 0.0002);
  }
  addBurst(out, r, SR, at + 0.0006, mix(0.0045, 0.01, size) * range(r, 0.8, 1.3), amp * range(r, 0.2, 0.42), 900, mix(9000, 5500, size), 0.0008);
  // The log itself.
  const body = mix(0.05, 0.17, size);
  for (let i = 0; i < 3; i++) addRing(out, SR, at + 0.0002, logRange(r, 420, 1350), range(r, 0.003, 0.0085), amp * body * range(r, 0.3, 1), 0, 0.0006);
  if (size > 0.55) addRing(out, SR, at + 0.0004, logRange(r, 125, 300), range(r, 0.005, 0.011), amp * (size - 0.4) * range(r, 0.6, 1.5), 0, 0.001);
}

function makeCrack(r: Rng, size: number): Clip {
  const x = samples(mix(0.045, 0.12, size), SR);
  crack(x, r, 0.0015, 1, size);
  if (r() < 0.5) {
    let t = 0.0015, g = range(r, 0.3, 0.75);
    for (let n = 1 + Math.floor(r() * 3.2); n > 0; n--) {
      t += logRange(r, 0.003, 0.018);
      if (t > x.length / SR - 0.02) break;
      crack(x, r, t, g, size * range(r, 0.2, 0.7));
      g *= range(r, 0.4, 0.85);
    }
  }
  return mono(normalise(tidy(x, SR, 0.0002, 0.01)));
}

/** A split running along the grain: a burst of small cracks that accelerates, then gives up. */
function makeTear(r: Rng): Clip {
  const dur = logRange(r, 0.07, 0.42), x = samples(dur + 0.09, SR);
  const n = Math.round(mix(6, 26, r()) * (0.5 + dur * 1.6)), centre = range(r, 0.2, 0.7);
  for (let i = 0; i < n; i++) {
    const u = r(), t = Math.pow(u, range(r, 0.8, 1.3)), near = 1 - Math.abs(t - centre);
    crack(x, r, 0.002 + t * dur, Math.pow(r(), 2.4) * near + 0.04, range(r, 0, 0.45));
  }
  crack(x, r, 0.002 + centre * dur, 1, range(r, 0.3, 0.75));
  return mono(normalise(tidy(x, SR)));
}

/** Sap boiling out of an end grain: breathy, unstable, with a faint whistle and spits. */
function makeHiss(r: Rng): Clip {
  const dur = range(r, 0.7, 2.6), x = samples(dur, SR), f0 = logRange(r, 2300, 4200);
  let wob = 0, target = 0, lv = 0.5, lvT = 0.5;
  const shape = (t: number) => smooth(0, dur * 0.12 + 0.05, t) * Math.pow(1 - clamp01(t / dur), 1.3);
  addSweep(x, r, SR, 'bp', 0.8, () => { if (r() < 0.02) target = r() * 2 - 1; wob += (target - wob) * 0.01; return f0 * (1 + wob * 0.3); },
    (t) => { if (r() < 0.05) lvT = r(); lv += (lvT - lv) * 0.06; return shape(t) * (0.25 + lv * lv * 1.3); });
  const whistle = samples(dur, SR);
  addSweep(whistle, r, SR, 'bp', 22, () => f0 * 1.24 * (1 + wob * 0.1), (t) => shape(t) * lv * 0.9);
  for (let i = 0; i < x.length; i++) x[i] += whistle[i];
  for (let i = 0; i < dur * 7; i++) crack(x, r, r() * dur * 0.85, 0.35 * Math.pow(r(), 2), 0);
  return mono(normalise(filter(tidy(x, SR, 0.02, 0.05), 'lp', 7500, 0.6, SR)));
}

/** Low broad combustion noise, continuous. */
function* makeRoar(r: Rng): Generator<void, Clip> {
  const [l, rt] = yield* loopNoise(BED_SIZE, BED_SR, r, (f) => {
    if (f < 28 || f > 7000) return 0;
    const low = 1 / (1 + Math.pow(55 / f, 4)), body = 1 / Math.pow(1 + Math.pow(f / 190, 2), 0.82);
    return low * body * (1 + 0.5 * Math.exp(-Math.pow(Math.log2(f / 330), 2) * 1.6));
  });
  const slow = yield* loopCurve(BED_SIZE, BED_SR, r, 0.15, 3.2);
  for (let i = 0; i < l.length; i++) {
    const m = (l[i] + rt[i]) * 0.62, g = Math.max(0.35, 1 + slow[i] * 0.2), d = (l[i] - rt[i]) * 0.38;
    l[i] = (m + d) * g; rt[i] = (m - d) * g;
  }
  return { channels: [normaliseRms(l, 0.1), normaliseRms(rt, 0.1)], sr: BED_SR };
}

/** Flame tongues lapping: 4–20 Hz irregular puffs of 80–900 Hz noise, silent in between. */
function* makeFlutter(r: Rng): Generator<void, Clip> {
  const [l, rt] = yield* loopNoise(BED_SIZE, BED_SR, r, (f) => (f < 40 || f > 5000 ? 0 : 1 / ((1 + Math.pow(90 / f, 3)) * Math.pow(1 + Math.pow(f / 270, 2), 1.25))));
  const fast = yield* loopCurve(BED_SIZE, BED_SR, r, 1.5, 8);
  yield;
  const fast2 = yield* loopCurve(BED_SIZE, BED_SR, r, 1.5, 10);
  const slow = yield* loopCurve(BED_SIZE, BED_SR, r, 0.1, 0.9);
  for (let i = 0; i < l.length; i++) {
    const s = Math.max(0, 0.55 + slow[i] * 0.55);
    const a = 1.6 * Math.tanh(Math.max(0, fast[i] * 0.6 + 0.35) / 1.6), b = 1.6 * Math.tanh(Math.max(0, fast[i] * 0.4 + fast2[i] * 0.45 + 0.35) / 1.6);
    const m = (l[i] + rt[i]) * 0.5;
    l[i] = (m * 0.65 + l[i] * 0.5) * a * Math.sqrt(a) * s; rt[i] = (m * 0.65 + rt[i] * 0.5) * b * Math.sqrt(b) * s;
  }
  return { channels: [normaliseRms(l, 0.1), normaliseRms(rt, 0.1)], sr: BED_SR };
}

/** Draught up the flue plus the glowing coals' fine sizzle. */
function* makeAir(r: Rng): Generator<void, Clip> {
  const [l, rt] = yield* loopNoise(BED_SIZE >> 1, BED_SR, r, (f) => (f < 300 ? 0 : 1 / ((1 + Math.pow(700 / f, 3)) * Math.pow(1 + Math.pow(f / 1500, 2), 0.7) * (1 + Math.pow(f / 7500, 6)))));
  const slow = yield* loopCurve(BED_SIZE >> 1, BED_SR, r, 0.2, 6);
  for (let i = 0; i < l.length; i++) { const g = Math.max(0.2, 1 + slow[i] * 0.28); l[i] *= g; rt[i] *= g; }
  return { channels: [normaliseRms(l, 0.1), normaliseRms(rt, 0.1)], sr: BED_SR };
}

function* makeWind(r: Rng): Generator<void, Clip> {
  const [l, rt] = yield* loopNoise(BED_SIZE, BED_SR, r, (f) => (f < 45 || f > 4000 ? 0 : 1 / ((1 + Math.pow(110 / f, 3)) * (1 + Math.pow(f / 320, 1.7)))));
  for (let i = 0; i < l.length; i++) { const m = (l[i] + rt[i]) * 0.5; l[i] = m * 0.7 + l[i] * 0.6; rt[i] = m * 0.7 + rt[i] * 0.6; }
  return { channels: [normaliseRms(l, 0.1), normaliseRms(rt, 0.1)], sr: BED_SR };
}

/** Furnished 6 m room: early wood/plaster reflections, then a warm 0.4 s tail that loses its treble first. */
function makeRoom(r: Rng): Clip {
  const dur = 0.55, chans = [0, 1].map(() => {
    const x = samples(dur, SR);
    addSweep(x, r, SR, 'lp', 0.6, (t) => 5200 * Math.exp(-t * 7) + 500, (t) => smooth(0.004, 0.03, t) * Math.exp(-t * 17) * 0.35);
    for (let i = 0; i < 14; i++) {
      const t = logRange(r, 0.005, 0.06), g = 0.55 * Math.exp(-t * 26) * (r() < 0.5 ? -1 : 1);
      addBurst(x, r, SR, t, 0.00035, g, 120, 5500, 0.0001);
    }
    return tidy(x, SR, 0.0001, 0.05);
  });
  const e = Math.sqrt(chans[0].reduce((s, v) => s + v * v, 0));
  for (const c of chans) scale(c, 1 / e);
  return { channels: chans, sr: SR };
}

/* ---------- paper, cloth, wood ---------- */

const sheet = (r: Rng): [number, number, number][] =>
  Array.from({ length: 9 }, () => [logRange(r, 260, 4200), range(r, 0.0012, 0.005), range(r, 0.5, 1.6)] as [number, number, number]);

/** Paper crackles as it bends because small facets buckle: dense, tiny, irregular clicks tracking speed. */
function crinkle(out: Samples, r: Rng, dur: number, rate: (t: number) => number, amp: (t: number) => number): void {
  for (let t = 0; t < dur;) {
    const q = rate(t);
    if (q < 1) { t += 0.004; continue; }
    t += -Math.log(1 - r()) / q;
    // Fewer buckles means slower bending, so sparse ones are also faint; stray loud ticks sound like dirt.
    const a = amp(t) * Math.min(1, Math.sqrt(q / 260)) * Math.pow(r(), 3.2), f = logRange(r, 1100, 5200);
    addRing(out, SR, t, f, range(r, 0.0003, 0.0013), a, r() * 6.28, 0.0001);
    addRing(out, SR, t, f * range(r, 0.3, 0.6), range(r, 0.0006, 0.002), a * 0.5, 0, 0.0002);
  }
}

/** Two takes with a shared core so the sound sits in front of you but is not a point. */
function wide(make: () => Samples, spread: number): Stereo {
  const a = make(), b = make(), l = new Float32Array(a.length), r = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) { l[i] = a[i] + b[i] * spread; r[i] = a[i] - b[i] * spread; }
  return [l, r];
}

function finish(s: Stereo, fadeIn = 0.001, fadeOut = 0.05): Clip {
  let p = 0;
  for (const c of s) { tidy(c, SR, fadeIn, fadeOut); for (let i = 0; i < c.length; i++) p = Math.max(p, Math.abs(c[i])); }
  for (const c of s) scale(c, 1 / p);
  return { channels: s, sr: SR };
}

/** Fingertip catching the corner, then the sheet peeling up and starting to travel. */
function makeLift(r: Rng): Clip {
  const dur = range(r, 0.34, 0.46), grip = range(r, 0.07, 0.11), modes = sheet(r), f = range(r, 1500, 2300);
  return finish(wide(() => {
    const x = samples(dur * 1.25 + 0.04, SR);
    let stick = 0.5;
    addSweep(x, r, SR, 'bp', 0.75, (t) => f * (1 + t * 1.6), (t) => {
      if (r() < 0.22) stick = 0.35 + r() * 0.65;
      return (smooth(0, grip, t) * (1 - smooth(grip, grip + 0.09, t)) * 0.55 * stick) + smooth(grip, dur * 0.62, t) * Math.pow(1 - clamp01((t - dur * 0.5) / (dur * 0.62)), 1.8) * 0.4;
    });
    addSweep(x, r, SR, 'bp', 0.6, (t) => 330 + 700 * t, (t) => smooth(grip, dur * 0.6, t) * Math.pow(1 - clamp01((t - dur * 0.55) / (dur * 0.7)), 1.6) * 0.42);
    crinkle(x, r, dur, (t) => 40 + 300 * smooth(grip, dur * 0.5, t) * (1 - smooth(dur * 0.5, dur, t)), () => 0.42);
    return filter(resonate(x, SR, modes, 0.55), 'lp', 6800, 0.6, SR);
  }, 0.4), 0.006);
}

/**
 * Played as the page lands, so the arrival is at ~55 ms: last of the sweep, a soft slap of sheet on
 * block with the puff of air under it, then the page sliding into place.
 */
function makeTurn(r: Rng): Clip {
  const land = range(r, 0.05, 0.065), tail = range(r, 0.22, 0.36), dur = land + tail, modes = sheet(r), bright = range(r, 0.8, 1.25);
  return finish(wide(() => {
    const x = samples(dur + 0.05, SR);
    addSweep(x, r, SR, 'bp', 0.65, (t) => (t < land ? mix(900, 2600, t / land) : 700 + 1700 * Math.exp(-(t - land) * 13)) * bright,
      (t) => (t < land ? 0.4 * Math.pow(t / land, 1.4) : 0.42 * Math.exp(-(t - land) * 17) + 0.1 * (1 - smooth(0.05, tail, t - land))));
    addBurst(x, r, SR, land, range(r, 0.006, 0.011), 1.1, 240, 2300 * bright, 0.0022);
    addSweep(x, r, SR, 'lp', 0.8, () => 260, (t) => (t < land ? 0.25 * t / land : 0.75 * Math.exp(-(t - land) * 30)));
    crinkle(x, r, dur, (t) => (t < land ? 500 : 60 + 620 * Math.exp(-(t - land) * 16)), (t) => (t < land ? 0.4 : 0.6 * Math.exp(-(t - land) * 6)));
    const y = resonate(x, SR, modes, 0.6);
    addRing(y, SR, land, range(r, 105, 160), range(r, 0.014, 0.024), 0.42, 0, 0.004);
    return filter(y, 'lp', 7600, 0.6, SR);
  }, 0.35), 0.004);
}

/** Knock of a solid but damped object. */
function knock(out: Samples, r: Rng, at: number, amp: number, base: number, damp = 1): void {
  for (const [k, tau, g] of [[1, 0.032, 1], [1.62, 0.022, 0.6], [2.7, 0.013, 0.42], [4.3, 0.008, 0.26], [6.9, 0.004, 0.16], [10.4, 0.002, 0.09]] as const) {
    addRing(out, SR, at, base * k * range(r, 0.94, 1.06), tau * damp * range(r, 0.8, 1.2), amp * g * range(r, 0.7, 1.2), 0, 0.0018);
  }
  addBurst(out, r, SR, at, 0.005 * damp, amp * 0.55, 180, 1700, 0.0012);
}

/** Stick–slip: an irregular pulse train through the resonances of the thing that is creaking. */
function creak(out: Samples, r: Rng, at: number, dur: number, amp: number, f0: number, f1: number): void {
  const x = samples(dur, SR), modes: [number, number, number][] = [
    [range(r, 330, 430), 0.006, 1.3], [range(r, 640, 860), 0.005, 1.1], [range(r, 1150, 1500), 0.0035, 0.9], [range(r, 2000, 2700), 0.002, 0.5]];
  for (let t = 0; t < dur;) {
    const u = t / dur, f = mix(f0, f1, u) * range(r, 0.78, 1.25);
    addBurst(x, r, SR, t, 0.0011, Math.sin(Math.PI * Math.pow(u, 0.7)) * range(r, 0.4, 1), 250, 3600, 0.0003);
    t += 1 / f;
  }
  const y = resonate(x, SR, modes, 0.12), o = Math.round(at * SR);
  for (let i = 0; i < y.length && o + i < out.length; i++) out[o + i] += y[i] * amp;
}

function makeOpen(r: Rng): Clip {
  const thump = range(r, 0.46, 0.56), f = range(r, 34, 48), base = range(r, 98, 122), modes = sheet(r);
  return finish(wide(() => {
    const x = samples(0.95, SR);
    addSweep(x, r, SR, 'bp', 0.6, (t) => 700 + 900 * t, (t) => 0.13 * smooth(0.02, 0.35, t) * (1 - smooth(0.45, 0.9, t)));
    crinkle(x, r, 0.85, (t) => 160 * smooth(0.12, 0.4, t) * (1 - smooth(0.5, 0.85, t)), () => 0.4);
    addBurst(x, r, SR, thump, 0.016, 0.5, 200, 1900, 0.004);
    const y = resonate(x, SR, modes, 0.6);
    creak(y, r, 0.03, 0.36, 3.4, f, f * 1.8);
    creak(y, r, thump - 0.05, 0.12, 1.4, f * 2.2, f * 1.4);
    addBurst(y, r, SR, thump, 0.02, 1.6, 45, 260, 0.006);
    addRing(y, SR, thump, base, 0.017, 0.5, 0, 0.007);
    addRing(y, SR, thump, base * 1.43, 0.014, 0.35, 0.4, 0.006);
    addRing(y, SR, thump + 0.001, base * 2.3, 0.011, 0.3, 0, 0.005);
    return filter(y, 'lp', 5200, 0.6, SR);
  }, 0.3), 0.01, 0.12);
}

function makeClose(r: Rng): Clip {
  const hit = range(r, 0.15, 0.19), base = range(r, 88, 112), modes = sheet(r);
  return finish(wide(() => {
    const x = samples(0.62, SR);
    // Air squeezed out between the pages, cut off by the cover.
    addSweep(x, r, SR, 'bp', 0.6, (t) => mix(420, 1500, clamp01(t / hit)), (t) => (t < hit ? 0.42 * Math.pow(t / hit, 1.7) : 0.3 * Math.exp(-(t - hit) * 26)));
    crinkle(x, r, 0.4, (t) => (t < hit ? 420 * t / hit : 160 * Math.exp(-(t - hit) * 14)), () => 0.4);
    addBurst(x, r, SR, hit, 0.013, 1.25, 190, 1900, 0.003);
    const y = resonate(x, SR, modes, 0.6);
    addBurst(y, r, SR, hit, 0.022, 2.6, 45, 280, 0.004);
    addRing(y, SR, hit, base, 0.02, 0.8, 0, 0.005);
    addRing(y, SR, hit, base * 1.47, 0.016, 0.5, 0.4, 0.005);
    addRing(y, SR, hit, base * 2.35, 0.012, 0.4, 0, 0.004);
    addRing(y, SR, hit + 0.002, base * 3.7, 0.009, 0.3, 0, 0.003);
    creak(y, r, hit + 0.03, 0.09, 0.7, 70, 50);
    return filter(y, 'lp', 4800, 0.6, SR);
  }, 0.3), 0.006, 0.1);
}

/** Cloth boards sliding between neighbours on oak, then coming free. */
function makeSlide(r: Rng): Clip {
  const dur = range(r, 0.42, 0.55), modes: [number, number, number][] = [
    [range(r, 190, 250), 0.007, 1.8], [range(r, 420, 560), 0.005, 1.5], [range(r, 900, 1200), 0.003, 1.1], [range(r, 1900, 2500), 0.002, 0.7]];
  return finish(wide(() => {
    const x = samples(dur + 0.14, SR);
    let grain = 0.6;
    addSweep(x, r, SR, 'bp', 0.55, (t) => 620 + 900 * Math.sin(Math.PI * clamp01(t / dur)), (t) => {
      if (r() < 0.3) grain = 0.45 + r() * 0.55;
      return Math.pow(Math.sin(Math.PI * Math.pow(clamp01(t / dur), 1.25)), 1.7) * grain;
    });
    const y = resonate(x, SR, modes, 0.4);
    knock(y, r, 0.02, 0.09, 210, 0.6);
    knock(y, r, dur * 0.9, 0.2, 240, 0.6);
    return filter(y, 'lp', 4600, 0.6, SR);
  }, 0.4), 0.008, 0.06);
}

function makeThud(r: Rng): Clip {
  const base = range(r, 118, 150);
  return finish(wide(() => {
    const x = samples(0.42, SR);
    addSweep(x, r, SR, 'bp', 0.6, () => 900, (t) => 0.13 * smooth(0, 0.05, t) * Math.exp(-Math.max(0, t - 0.05) * 22));
    knock(x, r, 0.04, 1, base);
    knock(x, r, 0.04 + range(r, 0.055, 0.08), 0.26, base * 1.35, 0.7);
    crinkle(x, r, 0.2, (t) => (t < 0.04 ? 0 : 200 * Math.exp(-(t - 0.04) * 18)), () => 0.12);
    return filter(x, 'lp', 3600, 0.6, SR);
  }, 0.25), 0.004, 0.1);
}

/** Fingernail-on-cloth tick, more felt than heard. */
function makeHover(r: Rng): Clip {
  const x = samples(0.06, SR);
  addRing(x, SR, 0.002, logRange(r, 620, 900), 0.0045, 1, 0, 0.0014);
  addRing(x, SR, 0.002, logRange(r, 1500, 2100), 0.002, 0.35, 0, 0.0008);
  addBurst(x, r, SR, 0.001, 0.003, 0.5, 400, 2600, 0.001);
  return mono(normalise(tidy(x, SR, 0.001, 0.02)));
}

/** Iron nudges a log: it rolls and drops, coals crumble, sparks go up. */
function makePoke(r: Rng): Clip {
  const drop = range(r, 0.2, 0.3), base = range(r, 82, 105);
  return finish(wide(() => {
    const x = samples(1.7, SR);
    addSweep(x, r, SR, 'bp', 0.6, (t) => 380 + 500 * t, (t) => 0.2 * smooth(0, 0.12, t) * (1 - smooth(drop, drop + 0.12, t)));
    knock(x, r, 0.012, 0.26, 330, 0.7);
    knock(x, r, drop, 1, base, 1.3);
    knock(x, r, drop + range(r, 0.07, 0.1), 0.45, base * 1.5);
    knock(x, r, drop + range(r, 0.17, 0.24), 0.2, base * 1.8);
    // Flare: a soft whoomph as the fresh face catches.
    addSweep(x, r, SR, 'bp', 0.5, (t) => 170 + 380 * smooth(drop, drop + 0.25, t), (t) => 0.55 * smooth(drop, drop + 0.13, t) * Math.exp(-Math.max(0, t - drop - 0.13) * 4.2));
    for (let i = 0; i < 95; i++) {
      const t = drop - Math.log(1 - r()) * 0.27;
      if (t < 1.6) crack(x, r, t, 0.5 * Math.pow(r(), 2.6) * Math.exp(-(t - drop) * 1.1) + 0.012, Math.pow(r(), 2) * 0.6);
    }
    return filter(x, 'lp', 8200, 0.6, SR);
  }, 0.35), 0.003, 0.2);
}

export function emptyBank(): Bank {
  return { ticks: [], snaps: [], pops: [], tears: [], hisses: [], lift: [], turn: [], open: [], close: [], slide: [], hover: [], poke: [], thud: [] };
}

/** Fills the bank a few milliseconds at a time, most needed first. */
export function* fillBank(b: Bank, r: Rng): Generator<void> {
  const many = function* (list: Clip[], n: number, make: (i: number) => Clip) { for (let i = 0; i < n; i++) { list.push(make(i)); yield; } };
  b.room = makeRoom(r); yield;
  b.roar = yield* makeRoar(r); yield;
  yield* many(b.snaps, 14, () => makeCrack(r, range(r, 0.2, 0.6)));
  yield* many(b.ticks, 14, () => makeCrack(r, range(r, 0, 0.2)));
  yield* many(b.turn, 3, () => makeTurn(r));
  yield* many(b.lift, 3, () => makeLift(r));
  yield* many(b.slide, 2, () => makeSlide(r));
  yield* many(b.open, 2, () => makeOpen(r));
  yield* many(b.hover, 4, () => makeHover(r));
  b.flutter = yield* makeFlutter(r); yield;
  yield* many(b.pops, 12, () => makeCrack(r, range(r, 0.65, 1)));
  yield* many(b.tears, 12, () => makeTear(r));
  yield* many(b.close, 2, () => makeClose(r));
  yield* many(b.thud, 3, () => makeThud(r));
  yield* many(b.poke, 2, () => makePoke(r));
  b.air = yield* makeAir(r); yield;
  b.wind = yield* makeWind(r); yield;
  yield* many(b.hisses, 5, () => makeHiss(r));
  yield* many(b.snaps, 14, () => makeCrack(r, range(r, 0.2, 0.6)));
  yield* many(b.turn, 5, () => makeTurn(r));
  yield* many(b.lift, 4, () => makeLift(r));
  yield* many(b.slide, 1, () => makeSlide(r));
}
