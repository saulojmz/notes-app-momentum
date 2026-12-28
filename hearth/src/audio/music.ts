import { addBurst, addRing, clamp01, filter, ifft, impulse, normalise, normaliseRms, range, samples, scale, smooth, tidy, addSweep, type Rng, type Samples } from './dsp';

/**
 * Optional, off by default. Not a tune: a felt piano two rooms away that remembers a few notes, over a
 * pad you would only notice if it stopped. Phrases are improvised from a slow walk through related chords,
 * with long rests, so there is no loop to recognise.
 */
const SR = 22050;
const ROOT = 41; // F2
const MELODY = ROOT + 12;

/** Semitones above F. Bass, then chord colours the melody may rest on. */
const CHORDS: { bass: number; tones: number[]; next: number[] }[] = [
  { bass: 0, tones: [7, 12, 16, 19, 21, 26], next: [1, 2, 3, 4] },      // Fadd9/6
  { bass: 9, tones: [12, 16, 19, 21, 23, 28], next: [2, 4, 0] },        // Dm9
  { bass: 5, tones: [12, 14, 17, 21, 24, 28], next: [0, 3, 1] },        // Bbmaj9
  { bass: 7, tones: [12, 14, 17, 19, 24, 26], next: [0, 1] },           // C sus
  { bass: 4, tones: [12, 16, 19, 21, 24, 28], next: [2, 1] },           // F/A
];
const SCALE = [0, 2, 4, 7, 9];

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

/** Two slightly detuned strings, inharmonic partials, felt-soft hammer. */
function pianoNote(midi: number, r: Rng): Samples {
  const f0 = hz(midi), dur = Math.min(7, 4.2 + (72 - midi) * 0.07), x = samples(dur, SR), B = 0.00009 * Math.pow(2, (midi - 48) / 9);
  const slow = 3.4 * Math.pow(2, (55 - midi) / 24), attack = 0.007;
  for (let n = 1; n <= 14; n++) {
    const f = n * f0 * Math.sqrt(1 + B * n * n);
    if (f > 5200) break;
    const amp = Math.pow(n, -0.85) * Math.exp(-(f - f0) / 620) * Math.abs(Math.sin(n * Math.PI / 7.7) / Math.sin(Math.PI / 7.7)) ** 0.5;
    const tau = slow / (1 + 0.42 * (n - 1) + f / 2600), beat = f * range(r, 0.00012, 0.0004), p = r() * 6.28;
    addRing(x, SR, 0.004, f - beat, tau * 0.34, amp * 0.6, p, attack);
    addRing(x, SR, 0.004, f + beat, tau, amp * 0.42, p + 0.3, attack);
  }
  normalise(x);
  addBurst(x, r, SR, 0.002, 0.016, 0.42, 60, 480, 0.004);
  addRing(x, SR, 0.001, 96, 0.022, 0.06, 0, 0.004);
  filter(x, 'lp', 1500 + f0 * 2, 0.5, SR);
  return normalise(tidy(x, SR, 0.001, 1.4));
}

/** PADsynth: every harmonic smeared into a gaussian band, so an IFFT gives an endless choir-soft tone. */
function* padTone(midi: number, r: Rng): Generator<void, [Samples, Samples]> {
  const N = 1 << 17, re = new Float32Array(N), im = new Float32Array(N), f0 = hz(midi);
  for (let n = 1; n <= 9; n++) {
    const f = n * f0, amp = Math.pow(n, -1.7) * (n % 2 ? 1 : 0.6), bw = 1.1 + f * 0.0045, c = f * N / SR, w = bw * N / SR;
    for (let k = Math.max(1, Math.floor(c - w * 3)); k < c + w * 3 && k < N / 2; k++) {
      const a = amp * Math.exp(-Math.pow((k - c) / w, 2)) / Math.sqrt(w), p = r() * 6.2832, q = r() * 6.2832;
      re[k] += a * Math.cos(p); im[k] += a * Math.sin(p); re[N - k] += a * Math.cos(q); im[N - k] += a * Math.sin(q);
    }
  }
  yield* ifft(re, im);
  return [normaliseRms(re, 0.1), normaliseRms(im, 0.1)];
}

export class Music {
  enabled = false;
  private notes = new Map<number, AudioBuffer>();
  private pads: { midi: number; buffer: AudioBuffer }[] = [];
  private builder: Generator<void> | null = null;
  private hall: ConvolverNode | null = null;
  private dry: GainNode;
  private chord = 0;
  private nextChord = 0;
  private nextPhrase = 0;
  private last = 24;

  constructor(private ctx: BaseAudioContext, private rng: Rng, private out: AudioNode) {
    this.dry = ctx.createGain(); this.dry.gain.value = 0.8; this.dry.connect(out);
  }

  private *build(): Generator<void> {
    const r = this.rng, wet = [0, 1].map(() => {
      const x = samples(2.8, SR);
      addSweep(x, r, SR, 'lp', 0.6, (t) => 3400 * Math.exp(-t * 1.6) + 350, (t) => smooth(0.008, 0.07, t) * Math.exp(-t * 2.5));
      return tidy(x, SR, 0.001, 0.4);
    });
    const e = Math.sqrt(wet[0].reduce((s, v) => s + v * v, 0));
    for (const c of wet) scale(c, 1 / e);
    this.hall = this.ctx.createConvolver(); this.hall.normalize = false; this.hall.buffer = impulse(this.ctx, wet, SR);
    const g = this.ctx.createGain(); g.gain.value = 0.62; this.hall.connect(g); g.connect(this.out);
    this.dry.connect(this.hall);
    yield;
    for (const m of [41, 50, 60]) {
      const ch = yield* padTone(m, r), b = this.ctx.createBuffer(2, ch[0].length, SR);
      ch.forEach((c, i) => b.copyToChannel(c, i)); this.pads.push({ midi: m, buffer: b });
      yield;
    }
    for (let m = ROOT; m <= ROOT + 45; m += 3) {
      const x = pianoNote(m, r), b = this.ctx.createBuffer(1, x.length, SR);
      b.copyToChannel(x, 0); this.notes.set(m, b);
      yield;
    }
  }

  private note(midi: number, at: number, vel: number): void {
    const near = ROOT + Math.round((midi - ROOT) / 3) * 3, b = this.notes.get(near);
    if (!b) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), f = this.ctx.createBiquadFilter(), p = this.ctx.createStereoPanner();
    s.buffer = b; s.playbackRate.value = Math.pow(2, (midi - near) / 12);
    g.gain.value = vel * 0.2; f.type = 'lowpass'; f.frequency.value = 650 + vel * 2600; f.Q.value = 0.3; p.pan.value = 0.18 + (midi - 65) * 0.012;
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.dry);
    s.onended = () => p.disconnect();
    s.start(at);
  }

  private pad(midi: number, at: number, dur: number, vel: number): void {
    let best = this.pads[0];
    for (const p of this.pads) if (Math.abs(p.midi - midi) < Math.abs(best.midi - midi)) best = p;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = best.buffer; s.loop = true; s.playbackRate.value = Math.pow(2, (midi - best.midi) / 12);
    g.gain.value = 0; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vel, at + dur * 0.42); g.gain.linearRampToValueAtTime(vel * 0.7, at + dur * 0.62); g.gain.linearRampToValueAtTime(0, at + dur);
    s.connect(g); g.connect(this.dry); s.onended = () => g.disconnect();
    s.start(at, this.rng() * s.buffer.duration * 0.9); s.stop(at + dur + 0.05);
  }

  update(now: number): void {
    if (!this.enabled) { this.nextChord = this.nextPhrase = 0; return; }
    this.builder ??= this.build();
    if (!this.builder.next().done) return;
    const r = this.rng;
    if (this.nextChord < now) {
      if (this.nextChord) { const n = CHORDS[this.chord].next; this.chord = n[Math.floor(Math.pow(r(), 1.3) * n.length)]; }
      const c = CHORDS[this.chord], len = range(r, 15, 23), over = 6;
      this.pad(ROOT + c.bass - (c.bass > 5 ? 12 : 0) + 12, now + 0.05, len + over, 0.1);
      this.pad(ROOT + c.tones[1], now + 0.4, len + over, 0.065);
      if (r() < 0.75) this.pad(ROOT + c.tones[r() < 0.5 ? 2 : 3], now + range(r, 1, 4), len + over - 2, 0.04);
      this.nextChord = now + len;
      if (!this.nextPhrase) this.nextPhrase = now + range(r, 2.5, 5);
    }
    if (this.nextPhrase && now >= this.nextPhrase) this.nextPhrase = this.phrase(now + 0.05);
  }

  private phrase(t: number): number {
    const r = this.rng, c = CHORDS[this.chord], n = 1 + Math.floor(Math.pow(r(), 0.9) * 5), pace = range(r, 0.62, 1.15), up = r() < 0.4 ? 1 : -1;
    if (r() < 0.55) this.note(ROOT + c.bass, t, range(r, 0.17, 0.27));
    let p = c.tones[1 + Math.floor(r() * (c.tones.length - 1))];
    if (Math.abs(p - this.last) > 9) p += p > this.last ? -12 : 0;
    for (let i = 0; i < n; i++) {
      const end = i === n - 1, arc = 1 - Math.abs((i + 1) / (n + 1) - 0.45);
      if (end) p = c.tones.reduce((a, b) => (Math.abs(b - p) < Math.abs(a - p) ? b : a));
      this.note(MELODY + p, t, clamp01(range(r, 0.3, 0.5) * arc + 0.12));
      if (end && r() < 0.3) {
        const under = c.tones.filter((x) => p - x >= 3 && p - x <= 9);
        if (under.length) this.note(MELODY + under[Math.floor(r() * under.length)], t + range(r, 0.02, 0.06), 0.24);
      }
      t += pace * (r() < 0.25 ? 2 : 1) * range(r, 0.93, 1.1) * (i > n - 3 ? 1.18 : 1);
      // Step to a neighbouring pentatonic degree, mostly in the phrase's direction.
      const dir = r() < 0.72 ? up : -up;
      do { p += dir; } while (!SCALE.includes(((p % 12) + 12) % 12));
      if (r() < 0.22) do { p += dir; } while (!SCALE.includes(((p % 12) + 12) % 12));
      if (p > 29) p -= 12; else if (p < 5) p += 12;
    }
    this.last = p;
    return t + (r() < 0.2 ? range(r, 16, 28) : range(r, 5.5, 13));
  }
}
