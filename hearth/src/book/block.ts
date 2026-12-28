import * as THREE from 'three';
import { CASE } from '../shelf/binding';
import { edgeMaterial, type Shared } from './paper';
import { M, type Shape, mix, smooth } from './shape';

const NS = 20, NF = 14;

/** The cut edges of one half of the page block: head, tail and fanned fore edge. The top is covered by a page. */
export class PageBlock {
  readonly mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute; private nor: THREE.BufferAttribute; private leaf: THREE.BufferAttribute;
  private version = -1;
  private jitter = new Float32Array(NF + 1);

  constructor(private side: 1 | -1, shared: Shared, tint: THREE.Color, seed: number) {
    const cap = (NS + 1) * (NF + 1), total = cap * 2 + (NF + 1) * 2 * 2;
    const g = new THREE.BufferGeometry(), dyn = (n: number) => new THREE.BufferAttribute(new Float32Array(total * n), n).setUsage(THREE.DynamicDrawUsage);
    this.pos = dyn(3); this.nor = dyn(3); this.leaf = dyn(2);
    const idx: number[] = [];
    for (let c = 0; c < 2; c++) for (let i = 0; i < NS; i++) for (let j = 0; j < NF; j++) {
      const a = c * cap + i * (NF + 1) + j, b = a + NF + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    for (let c = 0; c < 2; c++) for (let v = 0; v < cap; v++) this.nor.setXYZ(c * cap + v, 0, c ? 1 : -1, 0);
    for (let w = 0; w < 2; w++) for (let j = 0; j < NF; j++) { const a = cap * 2 + w * (NF + 1) * 2 + j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('leaf', this.leaf); g.setIndex(idx);
    const mat = edgeMaterial(shared);
    mat.uniforms.uEdgeTint.value = tint;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    let s = seed * 1000 + side * 7.3;
    for (let j = 1; j < NF; j++) { s = Math.sin(s * 12.9898 + j) * 43758.5453; this.jitter[j] = s - Math.floor(s) - 0.5; }
  }

  update(shape: Shape) {
    if (shape.version === this.version) return;
    this.version = shape.version;
    const { w, h, block, T } = shape.d, side = this.side;
    const t = side > 0 ? shape.tr : shape.tl, rest = side > 0 ? shape.right : shape.left;
    this.mesh.visible = t > 1e-5;
    if (!this.mesh.visible) return;
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uThick.value = t;
    const open = smooth(0, 0.5, 1 - shape.beta / Math.PI), closed = 1 - open;
    const fold = side < 0 ? shape.beta : 0, cb = Math.cos(fold), sb = Math.sin(fold), dip = shape.dip;
    const slide = side > 0 ? shape.hingeR : shape.hingeL, other = block - t, topX = rest.x[M];
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array, L = this.leaf.array as Float32Array;
    const put = (i: number, x: number, y: number, z: number) => {
      const Z = z + dip, X = side * x;
      P[i * 3] = X * cb + Z * sb; P[i * 3 + 1] = y; P[i * 3 + 2] = -X * sb + Z * cb - dip;
    };
    const fan = Math.min(1, t / 0.006) * open;
    const ends = (f: number, j: number, out: { a: number; b: number }) => {
      // Depth inside the closed book, −1…1, for the rounded back and hollow fore edge.
      const zn = ((other + f * t) / block) * 2 - 1;
      out.a = slide * f + CASE.bulge * T * (1 - Math.sqrt(Math.max(0, 1 - zn * zn))) * closed;
      out.b = mix(topX, w + slide, Math.pow(f, 0.92)) - 0.07 * T * (1 - zn * zn) * closed + this.jitter[j] * 0.0007 * fan;
    };
    const e = { a: 0, b: 0 }, cap = (NS + 1) * (NF + 1);
    for (let j = 0; j <= NF; j++) {
      const f = j / NF; ends(f, j, e);
      for (let i = 0; i <= NS; i++) {
        const q = Math.pow(i / NS, 1.7), s = q * w;
        const x = e.a + (rest.sample(rest.x, s, w) / topX) * (e.b - e.a);
        const z = mix(rest.sample(rest.z, s, w) - 0.00012, -t, f);
        for (let c = 0; c < 2; c++) {
          const k = c * cap + i * (NF + 1) + j;
          put(k, x, (c ? 1 : -1) * h / 2, z); L[k * 2] = f * t; L[k * 2 + 1] = s;
        }
      }
    }
    const zTop = rest.z[M] - 0.00012;
    for (let j = 0; j <= NF; j++) {
      const f = j / NF; ends(f, j, e); const x = e.b, z = mix(zTop, -t, f);
      ends(Math.min(1, f + 0.08), Math.min(NF, j + 1), e); const x1 = e.b; ends(Math.max(0, f - 0.08), Math.max(0, j - 1), e);
      const dx = x1 - e.b, dz = -(zTop + t) * (Math.min(1, f + 0.08) - Math.max(0, f - 0.08)), l = Math.hypot(dx, dz) || 1;
      const nx = side * (-dz / l), nz = dx / l;
      for (let v = 0; v < 2; v++) {
        const k = cap * 2 + j * 2 + v;
        put(k, x, (v ? 1 : -1) * h / 2, z);
        N[k * 3] = nx * cb + nz * sb; N[k * 3 + 1] = 0; N[k * 3 + 2] = -nx * sb + nz * cb;
        L[k * 2] = f * t; L[k * 2 + 1] = v * h;
      }
      // Second wall: the back of the block, seen while the book opens.
      ends(f, j, e);
      for (let v = 0; v < 2; v++) {
        const k = cap * 2 + (NF + 1) * 2 + j * 2 + v;
        put(k, e.a, (v ? 1 : -1) * h / 2, mix(-dip, -t, f));
        N[k * 3] = -side * cb; N[k * 3 + 1] = 0; N[k * 3 + 2] = side * sb;
        L[k * 2] = f * t; L[k * 2 + 1] = v * h;
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = this.leaf.needsUpdate = true;
  }

  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
