import * as THREE from 'three';
import { CASE } from './binding';

/** Values of the `aPart.x` attribute. */
export const PART = { board: 0, spine: 1, pages: 2, headband: 3, lining: 4 } as const;

/**
 * One hardback, stretched per instance in the vertex shader: every vertex is a fixed offset in metres plus a multiple
 * of the book's own dimensions, so boards, bevels and grooves keep their real thickness on any size of book.
 *   x = position.x + aCoef.x·width + aCoef.w·thickness,  y = position.y + aCoef.y·height,  z = position.z + aCoef.z·thickness
 */
export function createBookGeometry(): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], coef: number[] = [], part: number[] = [], idx: number[] = [];
  type P = { ox: number; oz: number; cw: number; cz: number; ct: number; nx: number; nz: number; part: number; ix: number; iz: number; icw: number; icz: number; ict: number };
  const push = (ox: number, oy: number, oz: number, cw: number, ch: number, cz: number, ct: number, nx: number, ny: number, nz: number, p: number, along = 0) => {
    pos.push(ox, oy, oz); coef.push(cw, ch, cz, ct);
    const l = Math.hypot(nx, ny, nz) || 1;
    nor.push(nx / l, ny / l, nz / l); part.push(p, along);
    return pos.length / 3 - 1;
  };

  // Outline of the case seen from above: front fore edge → front board → hinge → spine → hinge → back board → fore edge.
  const outline: P[] = [];
  const { board: B, bulge, hingeAt, hingeWidth: hw, hingeDepth: hd } = CASE;
  const r = 0.0007;
  const half = (s: 1 | -1): P[] => {
    const out: P[] = [];
    const fore = (ox: number, dz: number, nx: number, nz: number) => out.push({ ox, oz: s * dz, cw: 0.5, cz: s * 0.5, ct: 0, nx, nz: s * nz, part: PART.board, ix: 0, iz: s * -B, icw: 0.5, icz: s * 0.5, ict: 0 });
    fore(0, -B, 1, 0); fore(0, -r, 1, 0); fore(-r * 0.3, -r * 0.3, 1, 1); fore(-r, 0, 0, 1);
    const inHinge = (u: number, nx: number, d: number) => out.push({ ox: hingeAt + u * hw, oz: s * -d, cw: -0.5, cz: s * 0.5, ct: bulge, nx, nz: s, part: PART.board, ix: hingeAt + u * hw, iz: s * -B, icw: -0.5, icz: s * 0.5, ict: bulge });
    inHinge(0.62, 0, 0);
    for (let i = 0; i <= 6; i++) { const u = 0.5 - i / 6; inHinge(u, -Math.sin(u * 2 * Math.PI) * 0.53, hd * (0.5 + 0.5 * Math.cos(u * 2 * Math.PI))); }
    return out;
  };
  outline.push(...half(1));
  const N = 16;
  for (let i = 0; i <= N; i++) {
    const a = Math.PI / 2 - (i / N) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    outline.push({ ox: 0, oz: 0, cw: -0.5, cz: s * 0.5, ct: bulge * (1 - c), nx: -c / bulge, nz: s / 0.5, part: PART.spine, ix: 0.0022, iz: 0, icw: -0.5, icz: s * 0.44, ict: bulge * (1 - c) });
  }
  outline.push(...half(-1).reverse());

  const ring = (y: number, ch: number, inset: number, kind: 'side' | 'cap' | 'in', inner: boolean, ny = 0) => {
    const start = pos.length / 3;
    for (const p of outline) {
      const l = Math.hypot(p.nx, p.nz), nx = p.nx / l, nz = p.nz / l;
      const n: [number, number, number] = kind === 'cap' ? [0, ny, 0] : kind === 'in' ? [-nx, 0, -nz] : [nx, 0, nz];
      if (inner) push(p.ix, y, p.iz, p.icw, ch, p.icz, p.ict, ...n, kind === 'cap' ? p.part : PART.lining);
      else push(p.ox - nx * inset, y, p.oz - nz * inset, p.cw, ch, p.cz, p.ct, ...n, p.part);
    }
    return start;
  };
  const stitch = (a: number, b: number) => {
    for (let i = 0; i < outline.length - 1; i++) idx.push(a + i, a + i + 1, b + i, b + i, a + i + 1, b + i + 1);
  };
  const e = 0.0006;
  const rings = [
    [ring(0.012, -0.5, 0, 'in', true), ring(0.0004, -0.5, 0, 'in', true)],
    [ring(0.0004, -0.5, 0, 'cap', true, -1), ring(0, -0.5, e, 'cap', false, -1), ring(e, -0.5, 0, 'side', false), ring(-e, 0.5, 0, 'side', false), ring(0, 0.5, e, 'cap', false, 1), ring(-0.0004, 0.5, 0, 'cap', true, 1)],
    [ring(-0.0004, 0.5, 0, 'in', true), ring(-0.012, 0.5, 0, 'in', true)],
  ];
  for (const g of rings) for (let i = 0; i < g.length - 1; i++) stitch(g[i], g[i + 1]);

  // Page block: rounded at the spine, concave at the fore edge.
  const M = 8, sq = CASE.square;
  const block = (k: number) => {
    const z = (k / M) * 2 - 1, zc = z * 0.5, oz = -z * (B + 0.0002), back = Math.asin(Math.max(-1, Math.min(1, z)));
    return { zc, oz, sx: { o: 0.0032, w: -0.5, t: bulge * (1 - Math.cos(back)) }, fx: { o: -sq, w: 0.5, t: -0.07 * (1 - z * z) }, dz: z };
  };
  for (const s of [1, -1]) {
    const start = pos.length / 3;
    for (let k = 0; k <= M; k++) {
      const b = block(k);
      push(b.sx.o, -s * sq, b.oz, b.sx.w, s * 0.5, b.zc, b.sx.t, 0, s, 0, PART.pages);
      push(b.fx.o, -s * sq, b.oz, b.fx.w, s * 0.5, b.zc, b.fx.t, 0, s, 0, PART.pages);
    }
    for (let k = 0; k < M; k++) { const a = start + k * 2; s > 0 ? idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) : idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  {
    const start = pos.length / 3;
    for (let k = 0; k <= M; k++) {
      const b = block(k);
      for (const s of [-1, 1]) push(b.fx.o, -s * sq, b.oz, b.fx.w, s * 0.5, b.zc, b.fx.t, 1, 0, -b.dz * 0.28, PART.pages, 1);
    }
    for (let k = 0; k < M; k++) { const a = start + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  // Headbands: a small stitched roll over the back of the block at head and tail.
  for (const s of [1, -1]) {
    const start = pos.length / 3, seg = 4;
    for (let k = 0; k <= M; k++) {
      const b = block(k);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * Math.PI;
        push(b.sx.o - 0.0004 + 0.0011 * (1 - Math.cos(a)), s * (-sq + 0.0013 * Math.sin(a)), b.oz * 1.3, b.sx.w, s * 0.5, b.zc, b.sx.t, -Math.cos(a), s * Math.sin(a), 0, PART.headband);
      }
    }
    const w = seg + 1;
    for (let k = 0; k < M; k++) for (let j = 0; j < seg; j++) {
      const a = start + k * w + j;
      s > 0 ? idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1) : idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }

  // Orient every triangle to agree with its shading normals at a typical size.
  const d = [0.18, 0.26, 0.035], at = (i: number, c: number) => pos[i * 3 + c] + coef[i * 4 + c] * d[c] + (c === 0 ? coef[i * 4 + 3] * d[2] : 0);
  for (let t = 0; t < idx.length; t += 3) {
    const [a, b, c] = [idx[t], idx[t + 1], idx[t + 2]];
    const u = [0, 1, 2].map((k) => at(b, k) - at(a, k)), v = [0, 1, 2].map((k) => at(c, k) - at(a, k));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let dot = 0;
    for (let k = 0; k < 3; k++) dot += n[k] * (nor[a * 3 + k] + nor[b * 3 + k] + nor[c * 3 + k]);
    if (dot < 0) { idx[t + 1] = c; idx[t + 2] = b; }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aCoef', new THREE.Float32BufferAttribute(coef, 4));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
  g.setIndex(idx);
  return g;
}
