import * as THREE from 'three';
import { paperMaterial, setFace, type Face, type Shared } from './paper';
import { OCC_ROWS, type Occluder } from './occlusion';
import { SheetPose, type Shape } from './shape';

export interface Grid { ns: number; ny: number }

let cached: { key: string; index: THREE.BufferAttribute; uv: THREE.BufferAttribute } | null = null;
function gridTopology({ ns, ny }: Grid) {
  const key = `${ns}x${ny}`;
  if (cached?.key === key) return cached;
  const uv = new Float32Array((ns + 1) * (ny + 1) * 2), idx: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= ns; i++) {
    const k = (j * (ns + 1) + i) * 2;
    uv[k] = Math.pow(i / ns, 1.45); uv[k + 1] = j / ny;
    if (i < ns && j < ny) { const a = j * (ns + 1) + i, b = a + ns + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  }
  cached = { key, index: new THREE.Uint16BufferAttribute(idx, 1), uv: new THREE.BufferAttribute(uv, 2) };
  return cached;
}

/** One leaf of paper. Bent on the CPU: a few thousand vertices, and picking, tabs and shadows all read the same curve. */
export class Sheet {
  readonly pose = new SheetPose();
  readonly mesh: THREE.Mesh;
  readonly mat: THREE.ShaderMaterial;
  readonly occ: Occluder;
  private pos: THREE.BufferAttribute; private nor: THREE.BufferAttribute;
  private uv: Float32Array;

  constructor(shared: Shared, private grid: Grid) {
    const { ns, ny } = grid, n = (ns + 1) * (ny + 1), topo = gridTopology(grid);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('normal', this.nor); g.setAttribute('uv', topo.uv); g.setIndex(topo.index);
    this.uv = topo.uv.array as Float32Array;
    this.mat = paperMaterial(shared);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.visible = false;
    const cols = Math.floor(ns / 2) + 1;
    this.occ = { pts: new Float32Array(OCC_ROWS * cols * 2), cols };
  }

  faces(front: Face, back: Face) { setFace(this.mat, 'F', front); setFace(this.mat, 'B', back); }

  /** Recomputes the bent surface from `pose`. */
  bend(shape: Shape, flying: boolean) {
    const { ns, ny } = this.grid, { w, h } = shape.d, row = ns + 1;
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array, uv = this.uv;
    this.pose.prepare(shape);
    for (let j = 0, k = 0, u = 0; j <= ny; j++) for (let i = 0; i <= ns; i++, k += 3, u += 2) {
      const p = this.pose.at(uv[u] * w, (uv[u + 1] - 0.5) * h);
      P[k] = p[0]; P[k + 1] = p[1]; P[k + 2] = p[2];
    }
    for (let j = 0, k = 0; j <= ny; j++) for (let i = 0; i <= ns; i++, k += 3) {
      const a = k - (i > 0 ? 3 : 0), b = k + (i < ns ? 3 : 0), c = k - (j > 0 ? row * 3 : 0), d = k + (j < ny ? row * 3 : 0);
      const sx = P[b] - P[a], sy = P[b + 1] - P[a + 1], sz = P[b + 2] - P[a + 2];
      const tx = P[d] - P[c], ty = P[d + 1] - P[c + 1], tz = P[d + 2] - P[c + 2];
      const x = sy * tz - sz * ty, y = sz * tx - sx * tz, z = sx * ty - sy * tx, l = Math.hypot(x, y, z) || 1;
      N[k] = x / l; N[k + 1] = y / l; N[k + 2] = z / l;
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
    if (flying) {
      const { pts, cols } = this.occ;
      for (let r = 0; r < OCC_ROWS; r++) {
        const fj = ((r + 0.5) / OCC_ROWS) * ny, j = Math.min(ny - 1, fj | 0), g = fj - j;
        for (let c = 0; c < cols; c++) {
          const a = (j * row + Math.min(ns, c * 2)) * 3, b = a + row * 3, o = (r * cols + c) * 2;
          pts[o] = P[a] + (P[b] - P[a]) * g; pts[o + 1] = P[a + 2] + (P[b + 2] - P[a + 2]) * g;
        }
      }
    }
  }

  dispose() { this.mesh.geometry.dispose(); this.mat.dispose(); }
}
