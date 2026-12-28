import * as THREE from 'three';
import { M, Shape, sat } from './shape';

const N = 80, ROWS = 8;

/** A bent sheet as the occlusion solver sees it: `cols` points along the sheet for each of ROWS rows, gutter frame. */
export interface Occluder { pts: Float32Array; cols: number }
export const OCC_ROWS = ROWS;

/** Key light as an angular window in the cross-section; smooth edges = a big soft source. */
const keyCdf = (c: number, lo: number, hi: number) => { const t = sat((c - lo) / (hi - lo)); return t * t * (3 - 2 * t); };

/**
 * Soft shadows and ambient occlusion on the resting pages.
 *
 * Every occluder is a sheet rooted in the gutter, so from any point on a page it hides one continuous fan of sky,
 * from the gutter side up to its highest visible point. That turns the usual shadow map plus SSAO into one max()
 * per sample, with exact contact hardening and no noise.
 */
export class Occlusion {
  readonly left: THREE.DataTexture;
  readonly right: THREE.DataTexture;
  private data: [Uint8Array, Uint8Array];
  constructor() {
    const mk = () => {
      const t = new THREE.DataTexture(new Uint8Array(N * ROWS * 4).fill(255), N, ROWS);
      t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
      return t;
    };
    this.left = mk(); this.right = mk();
    this.data = [this.left.image.data as Uint8Array, this.right.image.data as Uint8Array];
  }

  update(shape: Shape, sheets: Occluder[], count: number) {
    this.side(1, shape, sheets, count); this.side(-1, shape, sheets, count);
    this.left.needsUpdate = this.right.needsUpdate = true;
  }

  private side(side: 1 | -1, shape: Shape, sheets: Occluder[], count: number) {
    const own = side > 0 ? shape.right : shape.left, far = side > 0 ? shape.left : shape.right;
    const out = this.data[side > 0 ? 1 : 0], w = shape.d.w;
    // Work in the receiving half's own frame, x outward from the gutter.
    const cb = Math.cos(shape.beta), sb = Math.sin(shape.beta), dip = shape.dip;
    // Light leans in from the left of the reader; mirrored for the left page, swung with the cover while it opens.
    const centre = Math.PI / 2 + 0.16 * side - (side < 0 ? shape.beta : 0);
    const klo = Math.cos(Math.min(Math.PI, centre + 0.75)), khi = Math.cos(Math.max(0, centre - 0.75));
    for (let i = 0; i < N; i++) {
      const s = ((i + 0.5) / N) * w, f = (s / w) * M, k = Math.min(M - 1, f | 0), g = f - k;
      const rx = own.x[k] + (own.x[k + 1] - own.x[k]) * g, rz = own.z[k] + (own.z[k + 1] - own.z[k]) * g;
      // Own page rising toward the fore edge.
      let hi = 1;
      for (let j = k + 2; j <= M; j += 3) { const dx = own.x[j] - rx, dz = own.z[j] - rz; if (dz > 0) hi = Math.min(hi, dx / Math.sqrt(dx * dx + dz * dz)); }
      // Facing page, folded by beta about the gutter.
      let lo0 = -1;
      for (let j = 1; j <= M; j += 3) {
        const fx = far.x[j], fz = far.z[j] + dip;
        const px = -fx * cb + fz * sb, pz = fx * sb + fz * cb - dip;
        const dx = px - rx, dz = pz - rz;
        if (dz > -1e-5) lo0 = Math.max(lo0, dx / Math.sqrt(dx * dx + dz * dz + 1e-12));
      }
      const rest = this.pack(lo0, hi, klo, khi);
      for (let r = 0; r < ROWS; r++) {
        let lo = lo0;
        for (let n = 0; n < count; n++) {
          const o = sheets[n], base = r * o.cols * 2;
          for (let j = 1; j < o.cols; j++) {
            let px = o.pts[base + j * 2] * side; let pz = o.pts[base + j * 2 + 1];
            if (side < 0 && sb > 1e-4) { const X = -px, Z = pz + dip; const lx = X * cb - Z * sb; pz = X * sb + Z * cb - dip; px = -lx; }
            const dx = px - rx, dz = pz - rz;
            if (dz > 2e-5) lo = Math.max(lo, dx / Math.sqrt(dx * dx + dz * dz));
          }
        }
        const v = lo === lo0 ? rest : this.pack(lo, hi, klo, khi);
        const q = (r * N + i) * 4;
        out[q] = v >> 8; out[q + 1] = v & 255; out[q + 2] = rest >> 8; out[q + 3] = rest & 255;
      }
    }
  }

  private pack(lo: number, hi: number, klo: number, khi: number): number {
    const ao = Math.max(0, (hi - lo) / 2);
    const total = 1;
    const key = Math.max(0, keyCdf(hi, klo, khi) - keyCdf(lo, klo, khi)) / total;
    return (Math.round(sat(ao) * 255) << 8) | Math.round(sat(key) * 255);
  }

  dispose() { this.left.dispose(); this.right.dispose(); }
}
