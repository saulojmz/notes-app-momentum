import * as THREE from 'three';
import { loadBytes } from '../core/assets';
import { loadImage } from './atlas';
import type { DecorSize, PropSlot } from './layout';

interface Part { position: Float32Array; normal: Float32Array; uv: Float32Array; index: Uint16Array | Uint32Array; brass: number }
export interface DecorSet { sizes: DecorSize[]; parts: Part[]; map: THREE.Texture; normalMap: THREE.Texture; arm: THREE.Texture; dispose(): void }

interface Meta { items: ({ offset: number; verts: number; tris: number; scale: number } & DecorSize)[] }

export async function loadDecor(anisotropy: number): Promise<DecorSet> {
  const [bytes, d, n, a] = await Promise.all([loadBytes('shelf/decor.bin'), loadImage('shelf/decor_d.webp'), loadImage('shelf/decor_n.webp'), loadImage('shelf/decor_arm.webp')]);
  const head = new DataView(bytes).getUint32(0, true), base = 4 + head;
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, head))) as Meta;
  const parts = meta.items.map<Part>((m) => {
    let o = base + m.offset;
    const p = new Int16Array(bytes, o, m.verts * 3); o += m.verts * 6;
    const uv = new Uint16Array(bytes, o, m.verts * 2); o += m.verts * 4;
    const index = new Uint16Array(bytes, o, m.tris * 3); o += m.tris * 6;
    const nr = new Int8Array(bytes, o, m.verts * 3);
    return { position: Float32Array.from(p, (v) => v * m.scale), uv: Float32Array.from(uv, (v) => v / 65535), index, normal: Float32Array.from(nr, (v) => v / 127), brass: 0 };
  });
  const tex = (img: ImageBitmap | HTMLImageElement, srgb = false) => {
    // Via canvas: ImageBitmap uploads ignore flipY.
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d')!.drawImage(img, 0, 0);
    const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = anisotropy; return t;
  };
  const map = tex(d, true), normalMap = tex(n), arm = tex(a);
  return { sizes: meta.items, parts, map, normalMap, arm, dispose() { map.dispose(); normalMap.dispose(); arm.dispose(); } };
}

/** Bent brass wire easel; `slot.width` is its spread, `slot.height` the thickness of the book it holds. */
function stand(slot: PropSlot): Part[] {
  const t = slot.height, r = 0.0014, out: Part[] = [];
  const wire = (pts: [number, number, number][]) => {
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.12), pts.length * 7, r, 7, false);
    out.push(fromGeometry(g));
  };
  const back = (y: number) => -t - y * 0.1206 - r * 1.2;
  for (const s of [-1, 1]) {
    const x = (s * slot.width) / 2;
    wire([[x, 0.019, 0.0032], [x, 0.0085, 0.0042], [x, 0.0042, 0.0018], [x, 0.0046, -0.006], [x, 0.0042, -t * 0.6], [x, 0.0046, -t - 0.003], [x, 0.03, back(0.03)], [x * 0.8, 0.10, back(0.10)], [x * 0.42, 0.142, back(0.142)], [0, 0.148, back(0.148)]]);
    wire([[x, 0.0046, -t - 0.002], [x, 0.0020, -t - 0.02], [x * 0.9, 0.0016, -t - 0.075]]);
    const ball = new THREE.SphereGeometry(0.0026, 10, 8); ball.translate(x, 0.0195, 0.0032); out.push(fromGeometry(ball));
  }
  wire([[-slot.width / 2, 0.0040, -0.002], [0, 0.0040, -0.002], [slot.width / 2, 0.0040, -0.002]]);
  return out;
}
function fromGeometry(g: THREE.BufferGeometry): Part {
  const p = { position: g.attributes.position.array as Float32Array, normal: g.attributes.normal.array as Float32Array, uv: g.attributes.uv.array as Float32Array, index: g.index!.array as Uint16Array, brass: 1 };
  g.dispose();
  return p;
}

/** Merges everything that stands between the books into one geometry; there are at most a few dozen thousand vertices. */
export function buildProps(slots: PropSlot[], decor: DecorSet): THREE.BufferGeometry {
  const list: { part: Part; m: THREE.Matrix4 }[] = [];
  for (const s of slots) {
    const m = new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.x, s.y, s.z);
    for (const part of s.kind === 'stand' ? stand(s) : [decor.parts[s.index]]) list.push({ part, m });
  }
  const nv = list.reduce((n, l) => n + l.part.position.length / 3, 0), ni = list.reduce((n, l) => n + l.part.index.length, 0);
  const position = new Float32Array(nv * 3), normal = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), brass = new Float32Array(nv), index = new Uint32Array(ni);
  const v = new THREE.Vector3();
  let vo = 0, io = 0;
  for (const { part, m } of list) {
    const n = part.position.length / 3;
    for (let i = 0; i < n; i++) {
      v.fromArray(part.position, i * 3).applyMatrix4(m).toArray(position, (vo + i) * 3);
      v.fromArray(part.normal, i * 3).transformDirection(m).toArray(normal, (vo + i) * 3);
    }
    uv.set(part.uv, vo * 2); brass.fill(part.brass, vo, vo + n);
    for (let i = 0; i < part.index.length; i++) index[io + i] = part.index[i] + vo;
    vo += n; io += part.index.length;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('aBrass', new THREE.BufferAttribute(brass, 1));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}
