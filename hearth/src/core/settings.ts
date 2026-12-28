import type { Settings } from './contracts';

const KEY = 'hearth.settings.v1';

export const defaultSettings: Settings = {
  muted: false, volume: 0.8, fire: 0.8, wind: 0.35, music: 0,
  stoke: 1, paperWarmth: 0.4, largeText: false, hideControls: false, quality: 'auto',
  reducedMotion: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
};

export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    const out = { ...defaultSettings };
    for (const k of Object.keys(out) as (keyof Settings)[]) {
      if (typeof saved[k] === typeof out[k]) (out as any)[k] = saved[k];
    }
    return out;
  } catch { return { ...defaultSettings }; }
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode or sandboxed frame */ }
}
