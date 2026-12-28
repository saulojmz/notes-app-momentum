import * as THREE from 'three';
import { BLUE_NOISE_64 } from './bluenoise';

export function blueNoiseTexture(): THREE.DataTexture {
  const bin = atob(BLUE_NOISE_64);
  const data = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) data[i] = bin.charCodeAt(i);
  const t = new THREE.DataTexture(data, 64, 64, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** Soft clumpy grain: blurred gaussian noise in two octaves, tileable. Reads as emulsion rather than as sensor noise. */
export function grainTexture(): THREE.DataTexture {
  const n = 128;
  let seed = 0x2f6e2b1;
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const layer = (sigma: number) => {
    let a = new Float32Array(n * n).map(() => rnd() + rnd() + rnd() - 1.5);
    const r = Math.ceil(sigma * 3);
    for (const [sx, sy] of [[1, 0], [0, 1]]) {
      const b = new Float32Array(n * n);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        let s = 0;
        for (let k = -r; k <= r; k++) s += a[((y + k * sy + n) % n) * n + ((x + k * sx + n) % n)] * Math.exp(-(k * k) / (2 * sigma * sigma));
        b[y * n + x] = s;
      }
      a = b;
    }
    let v = 0;
    for (const x of a) v += x * x;
    const k = 1 / Math.sqrt(v / a.length);
    return a.map(x => x * k);
  };
  const fine = layer(0.6), coarse = layer(1.5);
  const data = new Uint8Array(n * n);
  for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, 127.5 + 42 * (fine[i] * 0.85 + coarse[i] * 0.5)));
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}
