import * as THREE from 'three';
import { createAudio } from '../src/audio';
import { emptyBank, fillBank, type Bank } from '../src/audio/bank';
import { mulberry } from '../src/audio/dsp';
import { Engine, type Effect } from '../src/audio/engine';
import { gustAt } from '../src/ambience/gust';
import type { FireState } from '../src/core/contracts';

const $ = (id: string) => document.getElementById(id)!;
const mkFire = (): FireState => ({ intensity: 1, color: new THREE.Color(1, 1, 1), position: new THREE.Vector3(-0.75, 0.42, 0.2), stoke: 1 });
const flicker = (t: number) => 1 + 0.11 * Math.sin(t * 2.1) + 0.08 * Math.sin(t * 5.3 + 1) + 0.05 * Math.sin(t * 11.7 + 2);

/* live */
const audio = createAudio(), fire = mkFire();
let focus = 0, last = performance.now();
$('go').onclick = () => audio.unlock();
let muted = false; $('mute').onclick = () => audio.setMuted((muted = !muted));
for (const e of ['hover', 'slide', 'open', 'lift', 'turn', 'close', 'thud', 'poke'] as Effect[]) {
  const b = document.createElement('button'); b.textContent = e; b.onclick = () => audio.play(e, 0.4 + Math.random() * 0.6); $('fx').append(b);
}
const slider = (name: string, v: number, max: number, set: (v: number) => void) => {
  const l = document.createElement('label'); l.innerHTML = `<span>${name}</span><input type=range min=0 max=${max} step=.01 value=${v}><span>${v}</span>`;
  l.querySelector('input')!.oninput = (e) => { const x = +(e.target as HTMLInputElement).value; l.lastElementChild!.textContent = x.toFixed(2); set(x); }; $('sl').append(l);
};
for (const [c, v] of [['master', 0.8], ['fire', 0.7], ['wind', 0.35], ['music', 0]] as const) slider(c, v, 1, (x) => audio.setVolume(c, x));
slider('focus', 0, 1, (x) => (focus = x)); slider('stoke', 1, 1.5, (x) => (fire.stoke = x));
(function tick() {
  requestAnimationFrame(tick); const n = performance.now(); fire.intensity = flicker(n / 1000);
  audio.update((n - last) / 1000, fire, focus); last = n; $('st').textContent = `gust ${gustAt(n / 1000).toFixed(2)}`;
})();

/* offline */
type Opts = { seconds: number; vol?: Partial<Record<'master' | 'fire' | 'wind' | 'music', number>>; focus?: number; stoke?: number; seed?: number; events?: [number, Effect, number][]; t0?: number; sr?: number };
let bankTime = 0;
let shared: Bank | null = null;
function bank(seed: number): Bank {
  if (!shared) { const t = performance.now(); shared = emptyBank(); let worst = 0; const it = fillBank(shared, mulberry(seed)); for (;;) { const a = performance.now(), d = it.next().done; worst = Math.max(worst, performance.now() - a); if (d) break; } bankTime = performance.now() - t; (window as any).worstSlice = worst; }
  return structuredClone(shared);
}
async function render(o: Opts): Promise<string> {
  const sr = o.sr ?? 44100, off = new OfflineAudioContext(2, Math.ceil(o.seconds * sr), sr), e = new Engine(off, bank(o.seed ?? 7), mulberry((o.seed ?? 7) * 31)), f = mkFire();
  const v = { master: 0.8, fire: 0.7, wind: 0.35, music: 0, ...o.vol };
  for (const c of ['fire', 'wind', 'music'] as const) e.setVolume(c, v[c], 0);
  e.setMaster(v.master, 0, 0.01); f.stoke = o.stoke ?? 1;
  const ev = [...(o.events ?? [])].sort((a, b) => a[0] - b[0]);
  for (let t = 0; t < o.seconds; t += 1 / 60) {
    f.intensity = flicker(t);
    e.update(t, f, o.focus ?? 0, gustAt((o.t0 ?? 100) + t));
    while (ev.length && ev[0][0] <= t) { const [, k, s] = ev.shift()!; e.play(k, s, t); }
  }
  const b = await off.startRendering(), L = b.getChannelData(0), R = b.getChannelData(1), pcm = new Int16Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { pcm[i * 2] = Math.max(-32768, Math.min(32767, L[i] * 32767)); pcm[i * 2 + 1] = Math.max(-32768, Math.min(32767, R[i] * 32767)); }
  const u = new Uint8Array(pcm.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
  return btoa(s);
}
Object.assign(window, { render, audio, bankTime: () => bankTime, __ready: true });
