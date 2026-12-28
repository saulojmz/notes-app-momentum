import * as THREE from 'three';

/** Fire-local frame: world minus (-0.75, 0, 0). Everything in src/fire works in it. */
export const FIRE_X = -0.75;
export const BOX_MIN = new THREE.Vector3(-0.42, 0.18, -0.05);
export const BOX_MAX = new THREE.Vector3(0.42, 0.98, 0.40);

interface Source { x: number; z: number; y: number; rx: number; rz: number; h: number; emitter: 0 | 1 | 2; seed: number; }

/** Where gas escapes from the stack: gaps between logs, log ends, a lick or two on the front face. */
export const SOURCES: Source[] = [
  { x: 0.03, z: 0.175, y: 0.27, rx: 0.075, rz: 0.055, h: 0.51, emitter: 0, seed: 1.3 },
  { x: -0.075, z: 0.20, y: 0.28, rx: 0.065, rz: 0.05, h: 0.42, emitter: 0, seed: 5.7 },
  { x: 0.125, z: 0.16, y: 0.27, rx: 0.06, rz: 0.05, h: 0.39, emitter: 0, seed: 9.1 },
  { x: -0.185, z: 0.24, y: 0.29, rx: 0.045, rz: 0.04, h: 0.27, emitter: 1, seed: 13.9 },
  { x: 0.225, z: 0.18, y: 0.26, rx: 0.045, rz: 0.045, h: 0.22, emitter: 2, seed: 17.3 },
  { x: -0.02, z: 0.09, y: 0.34, rx: 0.13, rz: 0.035, h: 0.28, emitter: 0, seed: 21.1 },
  { x: -0.31, z: 0.25, y: 0.23, rx: 0.03, rz: 0.04, h: 0.19, emitter: 1, seed: 25.7 },
  { x: 0.285, z: 0.26, y: 0.25, rx: 0.028, rz: 0.035, h: 0.17, emitter: 2, seed: 29.3 },
  { x: -0.075, z: 0.352, y: 0.205, rx: 0.026, rz: 0.018, h: 0.13, emitter: 1, seed: 33.1 },
];

const NX = 48, NZ = 24;

const hash = (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s); };
/** Smooth 1D value noise, 0..1. */
export function noise1(x: number, seed: number): number {
  const i = Math.floor(x), f = x - i, u = f * f * f * (f * (f * 6 - 15) + 10);
  const a = hash(i + seed * 17.17), b = hash(i + 1 + seed * 17.17);
  return a + (b - a) * u;
}

/** Flame height relative to the default fire. */
export const flameSize = (stoke: number) => 0.42 + 0.58 * Math.pow(Math.max(stoke, 0), 1.05);

/**
 * Animated flame-height map over the log stack. The same per-source gains drive the flame shader,
 * the light on the logs and the published FireState, so light and flame can never disagree.
 */
export class SourceField {
  readonly texture: THREE.DataTexture;
  readonly emitters = [0, 0, 0];
  level = 1;
  readonly centroid = new THREE.Vector3();
  private data = new Uint16Array(NX * NZ * 4);
  private weights = SOURCES.map(() => new Float32Array(NX * NZ));
  private gains = new Float32Array(SOURCES.length);
  private refLevel = 0;

  constructor() {
    SOURCES.forEach((s, k) => {
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
        const x = BOX_MIN.x + ((i + 0.5) / NX) * (BOX_MAX.x - BOX_MIN.x), z = BOX_MIN.z + ((j + 0.5) / NZ) * (BOX_MAX.z - BOX_MIN.z);
        const r2 = ((x - s.x) / s.rx) ** 2 + ((z - s.z) / s.rz) ** 2;
        this.weights[k][j * NX + i] = Math.exp(-0.75 * r2);
      }
      this.refLevel += s.h * s.rx;
    });
    this.texture = new THREE.DataTexture(this.data, NX, NZ, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.update(0, 1, 0, false);
  }

  /** stoke 0..1.5, flare 0..1 (poke). */
  update(t: number, stoke: number, flare: number, calm: boolean): void {
    const w = calm ? 0.45 : 1, slow = calm ? 0.5 : 1;
    const size = flameSize(stoke);
    const { emitters, centroid, gains } = this;
    emitters[0] = emitters[1] = emitters[2] = 0;
    centroid.set(0, 0, 0);
    let total = 0;
    for (let k = 0; k < SOURCES.length; k++) {
      const s = SOURCES[k];
      const breathe = noise1(t * 0.55 * slow, s.seed) - 0.5, flick = noise1(t * 2.3 * slow, s.seed + 50) - 0.5;
      const flares = Math.max(0, noise1(t * 0.21 * slow, s.seed + 90) - 0.72) * 1.6;
      // Low fires lose their outlying tongues first.
      const outlier = k > 2 ? THREE.MathUtils.smoothstep(stoke, 0.05, 0.8) : 1;
      const g = gains[k] = Math.max(0.12, 1 + w * (breathe * 0.62 + flick * 0.26 + flares) + flare * 0.45) * size * outlier;
      const p = s.h * s.rx * g;
      total += p;
      emitters[s.emitter] += p;
      centroid.x += s.x * p; centroid.y += (s.y + s.h * g * 0.33) * p; centroid.z += s.z * p;
    }
    centroid.divideScalar(total);
    this.level = total / this.refLevel;
    for (let e = 0; e < 3; e++) emitters[e] /= this.refLevel;
    const { data, weights } = this;
    const half = THREE.DataUtils.toHalfFloat;
    for (let c = 0; c < NX * NZ; c++) {
      let h = 0, y = 0, wy = 1e-4;
      for (let k = 0; k < SOURCES.length; k++) {
        const q = weights[k][c], g = q * gains[k] * SOURCES[k].h;
        h = Math.max(h, g) + Math.min(h, g) * 0.25;
        y += q * SOURCES[k].y; wy += q;
      }
      data[c * 4] = half(h);
      data[c * 4 + 1] = half((y + 2.2e-5) / wy);
      data[c * 4 + 2] = half(Math.min(1, wy));
      data[c * 4 + 3] = 15360;
    }
    this.texture.needsUpdate = true;
  }
}
