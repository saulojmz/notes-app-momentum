/**
 * Wind strength 0..1 as a pure function of wall-clock seconds. The snow and the wind
 * sound both sample it with performance.now()/1000, so they agree without knowing each other.
 */
function hash(i: number): number {
  let h = Math.imul(i ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function noise(t: number, seed: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const s = f * f * f * (f * (f * 6 - 15) + 10);
  const a = hash(i + seed);
  return a + (hash(i + 1 + seed) - a) * s;
}

export function gustAt(seconds: number): number {
  const slow = noise(seconds * 0.075, 11);
  const mid = noise(seconds * 0.21, 977);
  const flutter = noise(seconds * 0.9, 5003);
  const g = slow * 0.62 + mid * 0.38;
  // Mostly calm with distinct swells rather than a constant wobble.
  const swell = Math.min(1, Math.max(0, (g - 0.34) / 0.44));
  return Math.min(1, 0.12 + swell * swell * (3 - 2 * swell) * 0.8 + (flutter - 0.5) * 0.14 * (0.4 + swell));
}
