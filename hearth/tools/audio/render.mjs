// node tools/audio/render.mjs <base-url> <outDir> [scene ...] — offline renders of the audio engine to WAV.
import { createRequire } from 'node:module';
import { writeFileSync, mkdirSync } from 'node:fs';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
const fx = ['hover', 'slide', 'open', 'lift', 'turn', 'close', 'thud', 'poke'];
const only = { fire: 0, wind: 0, music: 0 };
const SCENES = {
  fire: { seconds: 60, vol: { ...only, fire: 0.7 } },
  fire_low: { seconds: 30, stoke: 0.4, vol: { ...only, fire: 0.7 } },
  fire_high: { seconds: 30, stoke: 1.5, vol: { ...only, fire: 1, master: 1 } },
  fire_focus: { seconds: 30, focus: 1, vol: { ...only, fire: 0.7 } },
  wind: { seconds: 60, vol: { ...only, wind: 0.35 } },
  music: { seconds: 120, vol: { ...only, music: 0.5 } },
  mix: { seconds: 60, vol: {} },
  mix_read: { seconds: 40, focus: 1, events: Array.from({ length: 10 }, (_, i) => [[3 + i * 3.5, 'lift', 0.6], [3.62 + i * 3.5, 'turn', 0.35 + 0.65 * ((i * 7) % 10) / 9]]).flat() },
  stress: { seconds: 12, stoke: 1.5, vol: { master: 1, fire: 1, wind: 1, music: 1 }, events: Array.from({ length: 60 }, (_, i) => [1 + i * 0.13, fx[i % 8], 1]) },
  ...Object.fromEntries(fx.map((e) => ['fx_' + e, { seconds: e === 'poke' ? 9 : 4.4, vol: { ...only, fire: e === 'poke' ? 0.7 : 0 }, events: (e === 'poke' ? [0.3, 2.3, 4.3, 6.3] : [0.2, 1.2, 2.2, 3.2]).map((t, i) => [t, e, [0.3, 0.6, 1, 0.8][i]]) }])),
};
const [url, out, ...names] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const wav = (pcm, sr) => { const h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(sr, 24); h.writeUInt32LE(sr * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length, 40); return Buffer.concat([h, pcm]); };
const b = await pw.chromium.launch(); const p = await b.newPage();
p.on('pageerror', (e) => console.log('[pageerror]', e.stack)); p.on('console', (m) => m.type() === 'error' && console.log(m.text()));
await p.goto(url + '/dev/audio.html'); await p.waitForFunction(() => window.__ready);
for (const n of names.length ? names : Object.keys(SCENES)) {
  const t = Date.now(), s = await p.evaluate((o) => window.render(o), SCENES[n]);
  writeFileSync(`${out}/${n}.wav`, wav(Buffer.from(s, 'base64'), 44100)); console.log(n, ((Date.now() - t) / 1000).toFixed(1) + 's');
}
console.log('bank ms', await p.evaluate(() => [window.bankTime(), window.worstSlice]));
await b.close();
