import * as THREE from 'three';
import { litMaterial, type LightUniforms } from './case';
import type { Shared } from './paper';
import { M, type Shape, type SheetPose, mix, smooth } from './shape';

const TAB_COLORS = ['#7e1f1c', '#a8772a', '#24503f', '#27466a', '#6b3a58', '#8a4a1f'].map(c => new THREE.Color(c));
const MAX_TABS = 32, TV = 8;

function weave(): THREE.Texture {
  const n = 32, d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const rib = Math.sin((x / n) * Math.PI * 8), pick = Math.sin((y / n) * Math.PI * 16 + (((x * 4 / n) | 0) & 1) * Math.PI);
    const o = (y * n + x) * 4; d[o] = 128 + rib * 46; d[o + 1] = 128 + pick * 40; d[o + 2] = 235; d[o + 3] = 255;
  }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/** Satin place-ribbon hanging out of the tail, and cloth index tabs on bookmarked leaves. */
export class Trim {
  readonly group = new THREE.Group();
  private ribbon: THREE.Mesh; private rp: THREE.BufferAttribute;
  private tabs: THREE.Mesh; private tp: THREE.BufferAttribute; private tn: THREE.BufferAttribute; private tc: THREE.BufferAttribute;
  private tex = weave();
  private pages: number[] = [];

  constructor(lights: LightUniforms, shared: Shared) {
    const R = 14, g = new THREE.BufferGeometry();
    this.rp = new THREE.BufferAttribute(new Float32Array((R + 1) * 3 * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= R; i++) for (let j = 0; j < 3; j++) { uv.push(j, i * 0.6); if (i < R && j < 2) { const a = i * 3 + j; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); } }
    g.setAttribute('position', this.rp); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.rp.array.length), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const mat = (color: string | number, key: string, vc = false) => litMaterial(new THREE.MeshStandardMaterial({ color, roughness: 0.46, side: THREE.DoubleSide, normalMap: this.tex, vertexColors: vc }), lights, shared, key);
    this.ribbon = new THREE.Mesh(g, mat('#7a1717', 'ribbon'));
    this.ribbon.frustumCulled = false;

    const t = new THREE.BufferGeometry(), n = MAX_TABS * TV;
    this.tp = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.tn = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.tc = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const tuv: number[] = [], ti: number[] = [];
    for (let k = 0; k < MAX_TABS; k++) {
      const b = k * TV;
      tuv.push(0, 0, 0, 1, 1, 0, 1, 1, 2, 0, 2, 1, 1.7, 0.5, 1, 0.5);
      ti.push(b, b + 2, b + 1, b + 1, b + 2, b + 3, b + 2, b + 4, b + 6, b + 2, b + 6, b + 7, b + 7, b + 6, b + 3, b + 3, b + 6, b + 5);
    }
    t.setAttribute('position', this.tp); t.setAttribute('normal', this.tn); t.setAttribute('color', this.tc);
    t.setAttribute('uv', new THREE.Float32BufferAttribute(tuv, 2)); t.setIndex(ti);
    this.tabs = new THREE.Mesh(t, mat('#ffffff', 'tabs', true));
    this.tabs.frustumCulled = false;
    this.group.add(this.ribbon, this.tabs);
  }

  setRibbon(color: THREE.ColorRepresentation) { ((this.ribbon.material as THREE.MeshStandardMaterial).color).set(color); }
  setPages(p: number[]) { this.pages = p.filter(x => x >= 1); }

  updateRibbon(shape: Shape, time: number, calm: boolean) {
    const { h } = shape.d, open = smooth(0.25, 1, 1 - shape.beta / Math.PI);
    this.ribbon.visible = open > 0.01;
    if (!this.ribbon.visible) return;
    const p = this.rp.array as Float32Array, rows = p.length / 9 - 1, len = 0.034 * open, hw = 0.0031;
    const x0 = 0.0085 + shape.hingeR * 0.3, z0 = -Math.min(shape.tr * 0.35, 0.006) - shape.dip * 0.6;
    const sway = calm ? 0 : Math.sin(time * 0.7) * 0.0006 + Math.sin(time * 1.13 + 1) * 0.0004;
    for (let i = 0; i <= rows; i++) {
      const v = i / rows, y = -h / 2 + 0.010 - v * len, b = Math.max(0, v - 0.3);
      const x = x0 + 0.0042 * b * b + sway * b * 3, z = z0 + 0.0055 * b - 0.007 * b * b * b, tw = 0.16 + 0.35 * b;
      for (let j = 0; j < 3; j++) {
        const o = (i * 3 + j) * 3, e = j - 1;
        p[o] = x + e * hw * Math.cos(tw); p[o + 1] = y + (i === rows && j === 1 ? 0.0036 * open : 0); p[o + 2] = z + e * hw * Math.sin(tw);
      }
    }
    this.rp.needsUpdate = true; this.ribbon.geometry.computeVertexNormals();
  }

  /** `flying(leaf)` returns the pose of a leaf in the air, or null if it rests in a stack of the given spreads. */
  updateTabs(shape: Shape, leaves: number, leftSpread: number, rightSpread: number, flying: (leaf: number) => SheetPose | null) {
    const { w, h } = shape.d, P = this.tp.array as Float32Array, N = this.tn.array as Float32Array, C = this.tc.array as Float32Array;
    const open = smooth(0.1, 0.6, 1 - shape.beta / Math.PI);
    // With many bookmarks, keep the ones nearest the open spread.
    const list = this.pages.length <= MAX_TABS ? this.pages : [...this.pages].sort((a, b) => Math.abs(a - 2 * leftSpread) - Math.abs(b - 2 * leftSpread)).slice(0, MAX_TABS);
    let k = 0;
    for (const page of list) {
      const leaf = (page - 1) >> 1, hash = (page * 7919) % 97;
      const y0 = h * (0.40 - 0.075 * ((page * 5 + (hash % 3)) % 11)), hh = 0.0037, out = 0.0085 * open;
      const col = TAB_COLORS[hash % TAB_COLORS.length], pose = flying(leaf), o = k * TV * 3;
      const S = [w - 0.007, w - 0.007, w + out * 0.45, w + out * 0.45, w + out, w + out, w + out * 0.7, w + out * 0.45], Y = [-hh, hh, -hh, hh, -hh, hh, 0, 0];
      const left = leaf < leftSpread;
      const t = left ? shape.tl : shape.tr, depth = left ? (leftSpread - 1 - leaf) / Math.max(1, leftSpread) : (leaf - rightSpread) / Math.max(1, leaves - rightSpread);
      const f = Math.max(0, depth), rest = left ? shape.left : shape.right;
      const ex = mix(rest.x[M], w + (left ? shape.hingeL : shape.hingeR), Math.pow(f, 0.92)), ez = mix(rest.z[M], -t, f) + (f < 0.004 ? 0.00035 : 0);
      const fold = left ? shape.beta : 0, cb = Math.cos(fold), sb = Math.sin(fold), side = left ? -1 : 1;
      for (let v = 0; v < TV; v++) {
        const q = o + v * 3;
        if (pose) {
          const p = pose.at(S[v], y0 + Y[v]); P[q] = p[0]; P[q + 1] = p[1]; P[q + 2] = p[2] + 0.0003;
          N[q] = 0; N[q + 1] = 0; N[q + 2] = 1;
        } else {
          const X = side * (ex + S[v] - w), Z = ez + shape.dip - Math.max(0, S[v] - w) * 0.12;
          P[q] = X * cb + Z * sb; P[q + 1] = y0 + Y[v]; P[q + 2] = -X * sb + Z * cb - shape.dip;
          N[q] = sb; N[q + 1] = 0; N[q + 2] = cb;
        }
        C[q] = col.r; C[q + 1] = col.g; C[q + 2] = col.b;
      }
      k++;
    }
    this.tabs.visible = k > 0 && open > 0.01;
    this.tabs.geometry.setDrawRange(0, k * 18);
    this.tp.needsUpdate = this.tn.needsUpdate = this.tc.needsUpdate = true;
  }

  dispose() {
    for (const m of [this.ribbon, this.tabs]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    this.tex.dispose();
  }
}
