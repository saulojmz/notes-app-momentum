export type Rng = () => number;
export type Samples = Float32Array<ArrayBuffer>;

export function mulberry(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const range = (r: Rng, a: number, b: number) => a + (b - a) * r();
/** Log-uniform: perceptually even for frequencies and times. */
export const logRange = (r: Rng, a: number, b: number) => a * Math.pow(b / a, r());
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const dbGain = (db: number) => Math.pow(10, db / 20);

export function samples(seconds: number, sr: number): Samples { return new Float32Array(Math.ceil(seconds * sr)); }

export type FilterKind = 'lp' | 'hp' | 'bp';

/** RBJ biquad, in place. */
export function filter(x: Samples, kind: FilterKind, f: number, q: number, sr: number): Samples {
  const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
  let b0: number, b1: number, b2: number;
  if (kind === 'lp') { b1 = (1 - c) / a0; b0 = b2 = b1 / 2; }
  else if (kind === 'hp') { b1 = -(1 + c) / a0; b0 = b2 = -b1 / 2; }
  else { b0 = al / a0; b1 = 0; b2 = -b0; }
  const a1 = -2 * c / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}

/** White noise through a state-variable filter whose cutoff and level follow curves of time in seconds. */
export function addSweep(
  out: Samples, r: Rng, sr: number, kind: FilterKind, q: number,
  cutoff: (t: number) => number, level: (t: number) => number,
): void {
  let ic1 = 0, ic2 = 0, a1 = 0, a2 = 0, a3 = 0, lv = 0, lvStep = 0;
  const k = 1 / q, N = 16;
  lv = level(0);
  for (let i = 0; i < out.length; i++) {
    if (i % N === 0) {
      const t = i / sr, g = Math.tan(Math.PI * Math.min(cutoff(t), sr * 0.42) / sr);
      a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2;
      lvStep = (level(t + N / sr) - lv) / N;
    }
    const v0 = r() * 2 - 1, v3 = v0 - ic2, v1 = a1 * ic1 + a2 * v3, v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1; ic2 = 2 * v2 - ic2;
    out[i] += lv * (kind === 'lp' ? v2 : kind === 'bp' ? v1 * k : v0 - k * v1 - v2);
    lv += lvStep;
  }
}

/** Damped sinusoid with a raised-cosine attack: the building block of every knock, snap and crinkle. */
export function addRing(out: Samples, sr: number, at: number, f: number, tau: number, amp: number, phase = 0, attack = 0.0002): void {
  let i = Math.max(0, Math.round(at * sr));
  const end = Math.min(out.length, i + Math.ceil((attack + tau * 7) * sr));
  const w = 2 * Math.PI * f / sr, c = 2 * Math.cos(w), decay = Math.exp(-1 / (tau * sr)), na = Math.max(1, attack * sr);
  let s0 = Math.sin(phase), s1 = Math.sin(phase - w), env = amp;
  for (let n = 0; i < end; i++, n++) {
    const a = n < na ? 0.5 - 0.5 * Math.cos(Math.PI * n / na) : 1;
    out[i] += s0 * env * a;
    const s = c * s0 - s1; s1 = s0; s0 = s;
    if (n >= na) env *= decay;
  }
}

/** Short exponentially decaying noise, one-pole band-limited between lo and hi. */
export function addBurst(out: Samples, r: Rng, sr: number, at: number, tau: number, amp: number, lo: number, hi: number, attack = 0.0002): void {
  let i = Math.max(0, Math.round(at * sr));
  const end = Math.min(out.length, i + Math.ceil((attack + tau * 7) * sr));
  const kh = 1 - Math.exp(-2 * Math.PI * hi / sr), kl = 1 - Math.exp(-2 * Math.PI * lo / sr);
  const decay = Math.exp(-1 / (tau * sr)), na = Math.max(1, attack * sr);
  let h1 = 0, h2 = 0, l = 0, env = amp;
  for (let n = 0; i < end; i++, n++) {
    h1 += kh * (r() * 2 - 1 - h1); h2 += kh * (h1 - h2); l += kl * (h2 - l);
    out[i] += (h2 - l) * env * (n < na ? n / na : 1);
    if (n >= na) env *= decay;
  }
}

/** Adds resonances of a driven body (wood, a sheet of paper) to a dry excitation. */
export function resonate(x: Samples, sr: number, modes: [f: number, tau: number, gain: number][], dry: number): Samples {
  const out = new Float32Array(x.length);
  for (const [f, tau, gain] of modes) {
    const R = Math.exp(-1 / (tau * sr)), w = 2 * Math.PI * f / sr, a1 = 2 * R * Math.cos(w), a2 = -R * R, b = (1 - R * R) * 0.5 * gain;
    let y1 = 0, y2 = 0, x1 = 0, x2 = 0;
    for (let i = 0; i < x.length; i++) {
      const y = b * (x[i] - x2) + a1 * y1 + a2 * y2;
      x2 = x1; x1 = x[i]; y2 = y1; y1 = y; out[i] += y;
    }
  }
  for (let i = 0; i < x.length; i++) out[i] += x[i] * dry;
  return out;
}

export function peak(x: Samples): number { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); return m; }
export function rms(x: Samples): number { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / x.length); }
export function scale(x: Samples, g: number): Samples { for (let i = 0; i < x.length; i++) x[i] *= g; return x; }
export function normalise(x: Samples, to = 1): Samples { const p = peak(x); return p > 0 ? scale(x, to / p) : x; }
export function normaliseRms(x: Samples, to: number): Samples { const p = rms(x); return p > 0 ? scale(x, to / p) : x; }
/** Removes DC, then fades both ends so no buffer can click at its boundaries. */
export function tidy(x: Samples, sr: number, fadeIn = 0.0004, fadeOut = 0.012): Samples {
  filter(x, 'hp', 35, 0.7, sr);
  const a = Math.max(1, Math.floor(fadeIn * sr)), b = Math.max(1, Math.floor(fadeOut * sr)), n = x.length;
  for (let i = 0; i < a && i < n; i++) x[i] *= i / a;
  for (let i = 0; i < b && i < n; i++) x[n - 1 - i] *= i / b;
  return x;
}

/** In-place radix-2 inverse FFT. Yields so big transforms can be spread over several frames. */
export function* ifft(re: Samples, im: Samples): Generator<void> {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
  }
  yield;
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, ang = 2 * Math.PI / len;
    const cos = new Float64Array(half), sin = new Float64Array(half);
    for (let k = 0; k < half; k++) { cos[k] = Math.cos(ang * k); sin[k] = Math.sin(ang * k); }
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, xr = re[b] * cos[k] - im[b] * sin[k], xi = re[b] * sin[k] + im[b] * cos[k];
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
    if (len > 64) yield;
  }
}

/**
 * Seamlessly looping stereo noise with an arbitrary magnitude spectrum: random phases on the two
 * halves of a complex spectrum give two independent real signals, periodic by construction.
 */
export function* loopNoise(size: number, sr: number, r: Rng, magnitude: (hz: number) => number): Generator<void, [Samples, Samples]> {
  const re = new Float32Array(size), im = new Float32Array(size);
  for (let k = 1; k < size / 2; k++) {
    const m = magnitude(k * sr / size);
    if (m <= 0) continue;
    // Rayleigh magnitudes keep the result gaussian instead of flat-crested.
    let a = m * Math.sqrt(-Math.log(1 - r())), p = r() * 6.2831853;
    re[k] = a * Math.cos(p); im[k] = a * Math.sin(p);
    a = m * Math.sqrt(-Math.log(1 - r())); p = r() * 6.2831853;
    re[size - k] = a * Math.cos(p); im[size - k] = a * Math.sin(p);
  }
  yield;
  yield* ifft(re, im);
  return [re, im];
}

/** Periodic control curve (one loop long) with energy up to `hz`, mean 0, sd 1. */
export function* loopCurve(size: number, sr: number, r: Rng, lo: number, hi: number): Generator<void, Samples> {
  const small = 2048, rate = sr * small / size;
  const [c] = yield* loopNoise(small, rate, r, (f) => (f < lo ? 0 : 1 / (1 + Math.pow(f / hi, 4))));
  normaliseRms(c, 1);
  const out = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    const x = i / size * small, j = Math.floor(x), f = x - j, s = f * f * (3 - 2 * f);
    out[i] = c[j % small] * (1 - s) + c[(j + 1) % small] * s;
  }
  return out;
}

/** ConvolverNode, unlike buffer sources, rejects impulse responses that are not at the context's own rate. */
export function impulse(ctx: BaseAudioContext, channels: Samples[], sr: number): AudioBuffer {
  const k = sr / ctx.sampleRate, n = Math.floor(channels[0].length / k), b = ctx.createBuffer(channels.length, n, ctx.sampleRate);
  channels.forEach((c, ch) => {
    const out = b.getChannelData(ch), g = Math.sqrt(k);
    for (let i = 0; i < n; i++) { const x = i * k, j = Math.floor(x), f = x - j; out[i] = (c[j] * (1 - f) + (c[j + 1] ?? 0) * f) * g; }
  });
  return b;
}
