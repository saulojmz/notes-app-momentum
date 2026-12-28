/**
 * Cross-section maths for the open book.
 *
 * Gutter frame: x to the right, y up, z toward the reader, origin on the gutter line at the level of the flat pages.
 * Both page surfaces always lie at z ≈ 0; the boards sink to −tl / −tr as pages move across, which is how a
 * hardback behaves in the hands. The left half lives in its own frame that folds about the gutter by `beta`
 * (0 = open flat, π = closed on top of the right half).
 *
 * Every sheet is a chain of tangent angles integrated along its length, so paper bends but never stretches.
 * Angle 0 lies flat to the right, π flat to the left; everything in between is above the page stacks.
 */
import { TUNE } from './tunables';

export const M = 64;
export const EPS = 0.00014;

export interface CaseDims { W: number; H: number; T: number; board: number; square: number; crest: number; w: number; h: number; block: number }

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const smooth = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Rest curve of one page side, measured from the gutter outward; the left side is the mirror image. */
export class RestCurve {
  readonly x = new Float32Array(M + 1);
  readonly z = new Float32Array(M + 1);
  readonly th = new Float32Array(M + 1);
  solve(w: number, dip: number, swell: number, thick: number) {
    // A pastedown or the last leaf on a board has no stack to sink into.
    const give = 0.38 * smooth(0, 0.006, thick);
    const a0 = dip > 1e-5 ? 1.05 : 0;
    const lambda = a0 ? Math.min(w * 0.45, (dip * (1 - give)) / (0.305 * a0)) : 1;
    // A tight radius at the sewing plus a long, soft shoulder: the shape a well-read hardback settles into.
    const wide = w * 0.36, soft = a0 ? (dip * give * 3) / wide : 0;
    const angle = (s: number) => {
      const u = 1 - s / lambda, v = 1 - s / wide, t = s / w;
      return (u > 0 ? a0 * u * u : 0) + (v > 0 ? soft * v * v : 0) - swell * t * Math.sqrt(t);
    };
    const ds = w / M;
    let x = 0, z = -dip;
    for (let i = 0; i <= M; i++) {
      const s = i * ds;
      this.th[i] = angle(s);
      this.x[i] = x; this.z[i] = z;
      if (i < M) {
        // Sub-steps: the gutter radius is only a few millimetres.
        for (let k = 0; k < 4; k++) {
          const a = angle(s + ((k + 0.5) / 4) * ds);
          x += (Math.cos(a) * ds) / 4; z += (Math.sin(a) * ds) / 4;
        }
      }
    }
  }
  sample(arr: Float32Array, s: number, w: number): number {
    const f = clamp((s / w) * M, 0, M), i = Math.min(M - 1, f | 0);
    return arr[i] + (arr[i + 1] - arr[i]) * (f - i);
  }
}

export class Shape {
  readonly left = new RestCurve();
  readonly right = new RestCurve();
  tl = 0; tr = 0; beta = 0; dip = 0;
  /** How far the bottom of each stack has slid outward from the gutter. */
  hingeL = 0; hingeR = 0;
  /** Bumped whenever the rest geometry changes. */
  version = 0;
  private key = '';
  constructor(readonly d: CaseDims) {}

  set(progress: number, beta: number) {
    const { block, w } = this.d;
    const tl = block * sat(progress), tr = block - tl;
    const key = `${tl.toFixed(6)}|${beta.toFixed(4)}`;
    if (key === this.key) return;
    this.key = key; this.version++;
    this.tl = tl; this.tr = tr; this.beta = beta;
    const open = smooth(0, 1, 1 - beta / Math.PI);
    this.dip = (0.0022 + 0.24 * Math.min(tl, tr)) * open;
    // Opened leaves slide over each other, so each stack leans outward and shows its cut edge to the reader.
    this.hingeL = tl * TUNE.fan * open; this.hingeR = tr * TUNE.fan * open;
    const sw = (t: number) => Math.min(0.075, (t * 0.42 * 2.5) / w) * open;
    this.left.solve(w, this.dip, sw(tl), tl);
    this.right.solve(w, this.dip, sw(tr), tr);
  }
}

export interface Curl { /** Direction of the pull, radians from +x. */ phi: number; /** Paper beyond this distance along phi is on the roll. */ start: number; kappa: number; max: number }

/** Position on the turning path. Forward sheets run 0 → 1; backward ones are the mirror image of the same path. */
export class SheetPose {
  q = 0;
  /** +1 peels from the right, −1 from the left. */
  dir: 1 | -1 = 1;
  phi = 0;
  curlAmount = 0.5;
  /** Top edge leads (+) or bottom edge leads (−) through the swing. */
  twist = 0.1;
  lift = 0;
  /** 0 = the leaf swings on its hinge, 1 = the corner folds over first and follows the hand diagonally. */
  peel = 0;

  private tx = [new Float32Array(M + 1), new Float32Array(M + 1)];
  private tz = [new Float32Array(M + 1), new Float32Array(M + 1)];
  private ta = [new Float32Array(M + 1), new Float32Array(M + 1)];
  private curl: Curl = { phi: 0, start: 1, kappa: 0, max: 2.9 };
  readonly p = new Float32Array(3);
  private w = 1; private h = 1;

  prepare(shape: Shape) {
    const { w, h } = shape.d;
    this.w = w; this.h = h;
    const fwd = this.dir > 0;
    const q = fwd ? this.q : 1 - this.q;
    const from = fwd ? shape.right : shape.left, to = fwd ? shape.left : shape.right;
    // While the cover is still falling open, "flat on the far side" is not yet horizontal.
    const endTilt = fwd ? shape.beta : 0, startTilt = fwd ? 0 : shape.beta;

    // Peel: the pulled edge rolls up first, then the roll relaxes as the whole leaf swings.
    const c = this.curl, r = sat(q / mix(0.34, 0.5, this.peel));
    c.phi = this.phi * (1 - smooth(mix(0.45, 0.62, this.peel), mix(0.8, 0.95, this.peel), q));
    const reach = w * Math.cos(c.phi) * 0.86 * Math.pow(r, 0.85);
    c.start = w * Math.cos(c.phi) + (h / 2) * Math.abs(Math.sin(c.phi)) - reach;
    c.kappa = (this.curlAmount * mix(5.6, mix(2.7, 3.7, this.peel), r) * (1 - smooth(mix(0.36, 0.5, this.peel), mix(0.86, 0.94, this.peel), q))) / w;

    const t0 = mix(0.05, 0.24, this.peel), t = sat((q - t0) / (1 - t0));
    const early = Math.sin(Math.PI * q) * smooth(t0, t0 + 0.21, q) * (1 - smooth(0.3, 0.72, q));
    const late = smooth(0.4, 0.72, q) * (1 - smooth(0.8, 1, q) ** 2);
    const lead = 0.24 * early - 0.38 * late;
    const tw = this.twist * Math.sin(Math.PI * q) * smooth(0.05, 0.2, Math.min(q, 1 - q));
    const ds = w / M;
    for (let row = 0; row < 2; row++) {
      const X = this.tx[row], Z = this.tz[row], A = this.ta[row];
      const ty = tw * (row ? 0.5 : -0.5);
      let x = 0, z = -shape.dip;
      for (let i = 0; i <= M; i++) {
        const v = i / M, e = sat(t + (lead + ty) * v * Math.sqrt(v));
        A[i] = (from.th[i] + startTilt) * (1 - e) + (Math.PI - to.th[i] - endTilt) * e;
        X[i] = x; Z[i] = z;
        if (i < M) {
          if (i < 12) {
            // Match the finer steps used by the rest curve near the gutter.
            const v1 = (i + 1) / M, e1 = sat(t + (lead + ty) * v1 * Math.sqrt(v1));
            const a1 = (from.th[i + 1] + startTilt) * (1 - e1) + (Math.PI - to.th[i + 1] - endTilt) * e1;
            for (let k = 0; k < 4; k++) { const a = mix(A[i], a1, (k + 0.5) / 4); x += (Math.cos(a) * ds) / 4; z += (Math.sin(a) * ds) / 4; }
          } else {
            const v1 = (i + 0.5) / M, e1 = sat(t + (lead + ty) * v1 * Math.sqrt(v1));
            const a = mix(from.th[i], from.th[i + 1], 0.5), b = mix(to.th[i], to.th[i + 1], 0.5);
            const am = (a + startTilt) * (1 - e1) + (Math.PI - b - endTilt) * e1;
            x += Math.cos(am) * ds; z += Math.sin(am) * ds;
          }
        }
      }
    }
  }

  /** Writes the bent position of paper point (s, y) into `p`. s may run past the edge (bookmark tabs). */
  at(s: number, y: number): Float32Array {
    const c = this.curl, w = this.w;
    let sx = s, sy = y, up = 0;
    if (c.kappa > 1e-4) {
      const cp = Math.cos(c.phi), sp = Math.sin(c.phi);
      const d = s * cp + y * sp - c.start;
      if (d > 0) {
        const k = c.kappa, a = Math.min(d * k, c.max), rest = d - a / k;
        const along = Math.sin(a) / k + rest * Math.cos(a);
        up = (1 - Math.cos(a)) / k + rest * Math.sin(a);
        sx += (along - d) * cp; sy += (along - d) * sp;
      }
    }
    const f = clamp((sx / w) * M, 0, M), i = Math.min(M - 1, f | 0), g = f - i;
    const v = clamp(sy / this.h + 0.5, 0, 1);
    const X0 = this.tx[0], X1 = this.tx[1], Z0 = this.tz[0], Z1 = this.tz[1], A0 = this.ta[0], A1 = this.ta[1];
    let x = mix(X0[i] + (X0[i + 1] - X0[i]) * g, X1[i] + (X1[i + 1] - X1[i]) * g, v);
    let z = mix(Z0[i] + (Z0[i + 1] - Z0[i]) * g, Z1[i] + (Z1[i + 1] - Z1[i]) * g, v);
    const a = mix(A0[i] + (A0[i + 1] - A0[i]) * g, A1[i] + (A1[i + 1] - A1[i]) * g, v);
    const over = sx - clamp(sx, 0, w), ca = Math.cos(a), sa = Math.sin(a);
    x += over * ca - up * sa;
    z += over * sa + up * ca;
    this.p[0] = this.dir > 0 ? x : -x;
    this.p[1] = sy;
    this.p[2] = z + this.lift;
    return this.p;
  }
}
