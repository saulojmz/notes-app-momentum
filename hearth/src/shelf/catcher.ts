import * as THREE from 'three';
import { CASE_X0, CASE_X1, ROW_CLEAR, ROW_Y, type Placement, type PropSlot } from './layout';
import { createCatcherMaterial, type ShelfUniforms } from './material';

const NX = 256, NZ = 48, NY = 48, STRIP = NZ + NY, H = STRIP * 4;
/** Just proud of the case's back panel. */
export const BACK_Z = 0.028;
const FRONT_Z = 0.358, WIDTH = CASE_X1 - CASE_X0;

/** Overlay on the case's boards and back panel that carries the books' contact shadows. */
export function createCatcher(uniforms: ShelfUniforms) {
  const occ = new Uint8Array(NX * H);
  const tex = new THREE.DataTexture(occ, NX, H, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  const material = createCatcherMaterial(uniforms, tex);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  ROW_Y.forEach((y, r) => {
    const quad = (p: number[][], n: number[], v0: number, v1: number) => {
      const s = pos.length / 3;
      p.forEach((q, i) => { pos.push(...q); nor.push(...n); uv.push(i % 2 ? 1 - 0.5 / NX : 0.5 / NX, (r * STRIP + (i < 2 ? v0 : v1)) / H); });
      idx.push(s, s + 1, s + 2, s + 1, s + 3, s + 2);
    };
    const yy = y + 0.0007;
    // Board: strip rows run front → back, so the winding faces up. Back panel: bottom → top.
    quad([[CASE_X0, yy, FRONT_Z], [CASE_X1, yy, FRONT_Z], [CASE_X0, yy, BACK_Z], [CASE_X1, yy, BACK_Z]], [0, 1, 0], 0.5, NZ - 0.5);
    quad([[CASE_X0, y, BACK_Z], [CASE_X1, y, BACK_Z], [CASE_X0, y + ROW_CLEAR, BACK_Z], [CASE_X1, y + ROW_CLEAR, BACK_Z]], [0, 0, 1], NZ + 0.5, STRIP - 0.5);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aOcc', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'shelf-contact'; mesh.renderOrder = -1;

  const a = new Float32Array(NX * NZ), b = new Float32Array(NX * NZ), near = new Float32Array(NX * NZ);
  const blur = (src: Float32Array, dst: Float32Array, w: number, h: number, rx: number, ry: number) => {
    const t = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -rx; k <= rx; k++) s += src[y * w + Math.min(w - 1, Math.max(0, x + k))]; t[y * w + x] = s / (rx * 2 + 1); }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let k = -ry; k <= ry; k++) s += t[Math.min(h - 1, Math.max(0, y + k)) * w + x]; dst[y * w + x] = s / (ry * 2 + 1); }
  };
  const cx = (x: number) => ((x - CASE_X0) / WIDTH) * NX, cz = (z: number) => ((FRONT_Z - z) / (FRONT_Z - BACK_Z)) * NZ;

  function update(places: Placement[], props: PropSlot[]) {
    const c = new THREE.Vector3(), q = new THREE.Vector3();
    for (let r = 0; r < 4; r++) {
      a.fill(0);
      const top = new Float32Array(NX), solid = new Float32Array(NX);
      const rect = (x0: number, x1: number, z0: number, z1: number, h: number, w: number, k = 1) => {
        const i0 = Math.max(0, Math.floor(cx(x0))), i1 = Math.min(NX - 1, Math.ceil(cx(x1)) - 1), j0 = Math.max(0, Math.floor(cz(z1))), j1 = Math.min(NZ - 1, Math.ceil(cz(z0)) - 1);
        for (let i = i0; i <= i1; i++) { if (h > top[i]) { top[i] = h; solid[i] = w; } for (let j = j0; j <= j1; j++) a[j * NX + i] = Math.max(a[j * NX + i], k); }
      };
      for (const p of places) {
        if (p.row !== r) continue;
        let x0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity, foot = Infinity;
        for (let i = 0; i < 8; i++) {
          c.set(i & 1 ? 0.5 : -0.5, i & 2 ? 0.5 : -0.5, i & 4 ? 0.5 : -0.5); q.set(p.dims.width, p.dims.height, p.dims.thickness).multiply(c).applyQuaternion(p.quaternion).add(p.position);
          x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); foot = Math.min(foot, q.y); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z);
        }
        const lifted = foot > ROW_Y[r] + 0.012;
        if (lifted) { rect(x0, x1, z0, z1, y1 - ROW_Y[r], 0.7, 0); continue; }
        rect(x0, x1, z0, z1, y1 - ROW_Y[r], p.role === 'face' ? 0.55 : 0.85, p.role === 'lean' || p.role === 'face' ? 0.8 : 1);
      }
      for (const p of props) if (p.row === r && p.kind === 'decor' && p.y < ROW_Y[r] + 0.01) rect(p.x - p.width * 0.36, p.x + p.width * 0.36, p.z - p.width * 0.3, p.z + p.width * 0.3, p.height, 0.3, 0.9);
      blur(a, near, NX, NZ, 1, 1); blur(a, b, NX, NZ, 5, 5);
      for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
        const k = j * NX + i, v = 1 - (1 - 0.78 * near[k]) * (1 - 0.72 * Math.min(1, b[k] * 1.5));
        occ[(r * STRIP + j) * NX + i] = v * 235;
      }
      const wide = new Float32Array(NX), hard = new Float32Array(NX);
      for (let i = 0; i < NX; i++) { let s = 0, t = 0, n = 0; for (let k = -9; k <= 9; k++) { const m = Math.min(NX - 1, Math.max(0, i + k)), w = 10 - Math.abs(k); s += top[m] * w; t += solid[m] * w; n += w; } wide[i] = s / n; hard[i] = t / n; }
      for (let j = 0; j < NY; j++) {
        const y = ((j + 0.5) / NY) * ROW_CLEAR;
        for (let i = 0; i < NX; i++) occ[(r * STRIP + NZ + j) * NX + i] = hard[i] * (y < wide[i] ? 1 : Math.exp(-(y - wide[i]) / 0.055)) * 220;
      }
    }
    tex.needsUpdate = true;
  }
  return { mesh, update, dispose() { g.dispose(); material.dispose(); tex.dispose(); } };
}
