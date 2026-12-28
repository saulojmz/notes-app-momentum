import type { FireState } from '../core/contracts';
import type { Bank, Clip } from './bank';
import { clamp01, dbGain, impulse, mix, range, type Rng } from './dsp';
import { Music } from './music';

export type Channel = 'master' | 'fire' | 'wind' | 'music';
export type Effect = 'lift' | 'turn' | 'open' | 'close' | 'slide' | 'poke' | 'hover' | 'thud';

/** Peak level of each effect at strength 1, before volumes. */
const EFFECT_DB: Record<Effect, number> = { lift: -17, turn: -11, open: -10, close: -7, slide: -17.5, poke: -5, hover: -31, thud: -8 };
const EFFECT_ROOM: Record<Effect, number> = { lift: 0.05, turn: 0.09, open: 0.12, close: 0.18, slide: 0.16, poke: 0.3, hover: 0.05, thud: 0.28 };

const LOOKAHEAD = 0.35;
/** The hearth sits left of the reader: x −1.25…−0.25 seen from x ≈ 0.35. */
const HEARTH_PAN = -0.2;

/** Places on the grate that crackle independently, some behind other logs and therefore duller. */
const SITES = [
  { pan: -0.42, lp: 6200, gain: 0.8 },
  { pan: -0.27, lp: 11000, gain: 1 },
  { pan: -0.12, lp: 8500, gain: 0.95 },
  { pan: 0.03, lp: 4600, gain: 0.75 },
];

const loudness = (v: number) => Math.pow(clamp01(v), 1.7);

/**
 * The whole signal graph. Takes `now` explicitly instead of reading the context clock, so the same code
 * drives the live AudioContext and the OfflineAudioContext used to measure it.
 */
export class Engine {
  private master: GainNode;
  private vol: Record<Exclude<Channel, 'master'>, GainNode>;
  private fireTone: BiquadFilterNode;
  private fireDuck: GainNode;
  private fxBus: GainNode;
  private room: ConvolverNode;
  private roomReturn: GainNode;
  private sites: GainNode[] = [];
  private roarGain: GainNode;
  private flutterGain: GainNode;
  private airGain: GainNode;
  private windGain: GainNode;
  private windBand: BiquadFilterNode;
  private windMoan: BiquadFilterNode;
  private windMoanGain: GainNode;
  private started = { roar: false, flutter: false, air: false, wind: false, room: false };
  private buffers = new Map<Clip, AudioBuffer>();
  private lastClip = new Map<Clip[], number>();
  private level = { master: 0.8, fire: 0.7, wind: 0.35, music: 0 };
  private nextParam = 0;
  private nextCrack = 0;
  private activity = 0.6;
  private activityTarget = 0.6;
  private nextMood = 0;
  private nextHiss = 0;
  private music: Music;

  constructor(private ctx: BaseAudioContext, private bank: Bank, private rng: Rng) {
    const g = (v: number, to?: AudioNode) => { const n = ctx.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    const bq = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
      const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.connect(to); return n;
    };

    // Ceiling: transparent below −2.5 dBFS, then bends so a stack of pops can never wrap or clip.
    const ceiling = ctx.createWaveShaper(), N = 2049, curve = new Float32Array(N), knee = 0.75, top = 0.97;
    for (let i = 0; i < N; i++) {
      const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x);
      curve[i] = Math.sign(x) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee)));
    }
    ceiling.curve = curve;
    ceiling.connect(ctx.destination);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -9; limiter.knee.value = 6; limiter.ratio.value = 12; limiter.attack.value = 0.002; limiter.release.value = 0.16;
    // Undo the make-up gain the spec builds into DynamicsCompressorNode: about 0.6 × the 0 dBFS reduction.
    const unmake = g(dbGain(-4.4), ceiling);
    limiter.connect(unmake);
    this.master = g(0, limiter);

    this.room = ctx.createConvolver(); this.room.normalize = false;
    this.roomReturn = g(0.5, this.master); this.room.connect(this.roomReturn);

    this.vol = { fire: g(0, this.master), wind: g(0, this.master), music: g(0, this.master) };
    this.fireDuck = g(1, this.vol.fire);
    this.fireTone = bq('lowpass', 9500, 0.4, this.fireDuck);
    const fireSend = g(0.26, this.room); this.vol.fire.connect(fireSend);

    const bedPan = ctx.createStereoPanner(); bedPan.pan.value = HEARTH_PAN * 0.8; bedPan.connect(this.fireTone);
    this.roarGain = g(0, bedPan); this.flutterGain = g(0, bedPan); this.airGain = g(0, bedPan);
    for (const s of SITES) {
      const p = ctx.createStereoPanner(); p.pan.value = s.pan; p.connect(this.fireTone);
      this.sites.push(g(s.gain * 1.75, bq('lowpass', s.lp, 0.5, p)));
    }

    // Through the glass: nothing above ~700 Hz, plus a thin resonance where the sash leaks.
    const windPan = ctx.createStereoPanner(); windPan.pan.value = -0.5; windPan.connect(this.vol.wind);
    this.windGain = g(0, windPan);
    this.windBand = bq('lowpass', 380, 0.6, this.windGain);
    this.windMoanGain = g(0, windPan);
    this.windMoan = bq('bandpass', 430, 9, this.windMoanGain);

    this.fxBus = g(1, this.master);
    this.music = new Music(ctx, rng, this.vol.music);
  }

  private buffer(c: Clip): AudioBuffer {
    let b = this.buffers.get(c);
    if (!b) {
      b = this.ctx.createBuffer(c.channels.length, c.channels[0].length, c.sr);
      c.channels.forEach((d, i) => b!.copyToChannel(d, i));
      this.buffers.set(c, b);
      c.channels = []; // the AudioBuffer holds the only copy from here on
    }
    return b;
  }

  private loop(c: Clip, rate: number, to: AudioNode, gain = 1): void {
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffer(c); s.loop = true; s.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = gain; s.connect(g); g.connect(to);
    s.start(0, this.rng() * s.buffer.duration);
  }

  /** Never the same take twice in a row. */
  private pick(list: Clip[]): Clip | undefined {
    if (list.length < 2) return list[0];
    const last = this.lastClip.get(list) ?? -1;
    let i = Math.floor(this.rng() * (list.length - 1));
    if (i >= last && last >= 0) i++;
    this.lastClip.set(list, i);
    return list[i];
  }

  private fire(clip: Clip | undefined, at: number, gain: number, rate: number, to: AudioNode): void {
    if (!clip) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.buffer(clip); s.playbackRate.value = rate; g.gain.value = gain;
    s.connect(g); g.connect(to);
    s.onended = () => { g.disconnect(); s.disconnect(); };
    s.start(at);
  }

  setVolume(ch: Channel, v: number, now: number): void {
    this.level[ch] = clamp01(v);
    if (ch !== 'master') this.vol[ch].gain.setTargetAtTime(loudness(v) * TRIM[ch], now, 0.12);
    if (ch === 'music') this.music.enabled = v > 0.001;
  }

  setMaster(v: number, now: number, tau = 0.12): void {
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(loudness(v) * TRIM.master, now, tau);
  }

  /** Beds join as soon as the bank has them; each fades in from its gain param. */
  private startBeds(now: number): void {
    const s = this.started, b = this.bank;
    if (!s.room && b.room) { s.room = true; this.room.buffer = impulse(this.ctx, b.room.channels, b.room.sr); }
    if (!s.roar && b.roar) { s.roar = true; this.loop(b.roar, 1, this.roarGain, 0.8); this.loop(b.roar, 0.713, this.roarGain, 0.6); }
    if (!s.flutter && b.flutter) { s.flutter = true; this.loop(b.flutter, 0.94, this.flutterGain, 0.8); this.loop(b.flutter, 1.273, this.flutterGain, 0.5); }
    if (!s.air && b.air) { s.air = true; this.loop(b.air, 1, this.airGain); }
    if (!s.wind && b.wind) { s.wind = true; this.loop(b.wind, 0.9, this.windBand); this.loop(b.wind, 1.17, this.windMoan); }
    if (this.nextCrack === 0) { this.nextCrack = now + 0.6; this.nextHiss = now + 6; this.nextMood = now; }
  }

  update(now: number, fire: FireState, focus: number, gust: number): void {
    this.startBeds(now);
    const heat = Math.max(0.2, fire.stoke), k = Math.max(0.3, fire.intensity);
    if (now >= this.nextParam) {
      this.nextParam = now + 0.045;
      const set = (p: AudioParam, v: number, tau: number) => p.setTargetAtTime(v, now, tau);
      const s = this.started, body = Math.pow(heat, 0.8);
      if (s.roar) set(this.roarGain.gain, 0.22 * body * Math.pow(k, 1.6), 0.16);
      if (s.flutter) set(this.flutterGain.gain, 0.21 * body * Math.pow(k, 2.4), 0.07);
      if (s.air) set(this.airGain.gain, 0.027 * body * Math.pow(k, 1.2), 0.2);
      // Reading: the fire steps back, it does not switch off.
      set(this.fireTone.frequency, 9500 * Math.pow(0.26, focus), 0.25);
      set(this.fireDuck.gain, mix(1, 0.62, focus), 0.25);
      if (s.wind) {
        const w = mix(1, 0.75, focus);
        set(this.windGain.gain, w * (0.15 + 0.82 * gust * gust), 0.5);
        set(this.windBand.frequency, 210 + 420 * gust, 0.6);
        set(this.windMoan.frequency, 330 + 190 * gust, 0.9);
        set(this.windMoanGain.gain, w * 0.6 * Math.pow(gust, 3), 0.7);
      }
    }
    this.crackle(now, heat, k);
    this.music.update(now);
  }

  private crackle(now: number, heat: number, k: number): void {
    const r = this.rng, b = this.bank, until = now + LOOKAHEAD;
    if (now >= this.nextMood) { this.activityTarget = Math.pow(r(), 1.5); this.nextMood = now + range(r, 2.5, 8); }
    this.activity += (this.activityTarget - this.activity) * 0.01;
    // After a stall (tab asleep, long decode) resume from now rather than dumping the backlog.
    if (this.nextCrack < now - 0.2) this.nextCrack = now + 0.05;
    while (this.nextCrack < until) {
      const t = this.nextCrack, site = Math.floor(r() * SITES.length);
      this.burst(t, site, 1);
      // Heat stress releases in runs: one crack often sets off neighbours in the same log.
      if (r() < 0.36) for (let n = 1 + Math.floor(Math.pow(r(), 1.8) * 6), u = t; n > 0; n--) { u += 0.018 - Math.log(1 - r()) * 0.1; this.burst(u, site, 0.6); }
      const rate = (0.8 + 3.4 * this.activity) * Math.pow(heat, 1.3) * k;
      this.nextCrack = t - Math.log(1 - r()) / rate;
    }
    if (b.hisses.length && now >= this.nextHiss) {
      this.fire(this.pick(b.hisses), now + 0.02, dbGain(range(r, -39, -31)), range(r, 0.8, 1.2), this.sites[Math.floor(r() * SITES.length)]);
      this.nextHiss = now + range(r, 9, 34) / heat;
    }
  }

  private burst(t: number, site: number, weight: number): void {
    const r = this.rng, b = this.bank, u = r(), to = this.sites[site];
    if (u < 0.52) this.fire(this.pick(b.ticks), t, weight * dbGain(range(r, -36, -20)), range(r, 0.8, 1.25), to);
    else if (u < 0.885) this.fire(this.pick(b.snaps), t, weight * dbGain(range(r, -27, -11)), range(r, 0.78, 1.25), to);
    else if (u < 0.955) this.fire(this.pick(b.tears), t, weight * dbGain(range(r, -26, -13)), range(r, 0.85, 1.2), to);
    else this.fire(this.pick(b.pops), t, weight * dbGain(range(r, -14, -4)), range(r, 0.8, 1.15), to);
  }

  play(e: Effect, strength: number, now: number): void {
    const r = this.rng, s = clamp01(strength), clip = this.pick(this.bank[e]);
    if (!clip) return;
    const gain = dbGain(EFFECT_DB[e] + mix(-13, 0, Math.sqrt(s)) + range(r, -1, 1));
    const rate = range(r, 0.94, 1.06) * (e === 'turn' || e === 'lift' ? mix(0.92, 1.05, s) : 1);
    // Gentle page turns are duller as well as quieter.
    const tone = this.ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.Q.value = 0.4;
    tone.frequency.value = e === 'poke' ? 9000 : mix(2600, 9500, Math.pow(s, 0.8));
    const pan = this.ctx.createStereoPanner(); pan.pan.value = e === 'poke' ? HEARTH_PAN : range(r, -0.08, 0.08);
    const send = this.ctx.createGain(); send.gain.value = EFFECT_ROOM[e];
    tone.connect(pan); pan.connect(e === 'poke' ? this.vol.fire : this.fxBus); pan.connect(send); send.connect(this.room);
    const src = this.ctx.createBufferSource(), g = this.ctx.createGain();
    src.buffer = this.buffer(clip); src.playbackRate.value = rate; g.gain.value = gain;
    src.connect(g); g.connect(tone);
    src.onended = () => { src.disconnect(); g.disconnect(); tone.disconnect(); pan.disconnect(); send.disconnect(); };
    src.start(now + 0.002);
    if (e === 'poke') { this.activityTarget = 1; this.activity = 1; this.nextMood = now + 5; }
  }

  get levels(): Readonly<Record<Channel, number>> { return this.level; }
}

const TRIM: Record<Channel, number> = { master: 1.45, fire: 1.35, wind: 1.1, music: 2.1 };
