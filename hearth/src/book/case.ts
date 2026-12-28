import * as THREE from 'three';
import type { BookDims, BookRecord } from '../core/contracts';
import { assetUrl } from '../core/assets';
import { CASE, FOIL_METALNESS, FOIL_ROUGHNESS, SURFACE_INDEX, bindingStyle, drawSpineMask, loadBindingFonts, type BindingStyle } from '../shelf/binding';
import { PART, createBookGeometry } from '../shelf/geometry';
import { SHELF_LIGHT } from '../shelf/material';
import type { Shared } from './paper';
import { type CaseDims, type Shape, mix } from './shape';

/** Distance from the crest-side start of the page block to the spine crest, beyond the bulge itself. */
const BACK = 0.0032;
const f = (v: number) => v.toFixed(5);

export function caseDims(d: BookDims): CaseDims {
  const crest = BACK + CASE.bulge * d.thickness;
  return {
    W: d.width, H: d.height, T: d.thickness, board: CASE.board, square: CASE.square, crest,
    w: d.width - CASE.square - crest, h: d.height - CASE.square * 2, block: d.thickness - CASE.board * 2,
  };
}

let surface: Promise<THREE.DataArrayTexture> | null = null;
/** The shelf's scanned cloth and leather, so the binding does not change when the reader takes over. */
export function surfaceTexture(): Promise<THREE.DataArrayTexture> {
  surface ??= (async () => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = assetUrl('shelf/surface.webp'); });
    const s = img.naturalWidth, n = Math.round(img.naturalHeight / s);
    const c = document.createElement('canvas'); c.width = s; c.height = s * n;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, s, s * n).data.buffer), s, s, n);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  })();
  surface.catch(() => { surface = null; });
  return surface;
}
const flatSurface = (() => { const t = new THREE.DataArrayTexture(new Uint8Array([128, 128, 150, 255]), 1, 1, 1); t.needsUpdate = true; return t; })();

export const lightUniforms = () => ({
  uGlowPos: { value: new THREE.Vector3() }, uGlowCol: { value: new THREE.Color() },
  uLampPos: { value: SHELF_LIGHT.lampPosition.clone() }, uLampCol: { value: new THREE.Color() },
  uAmbWarm: { value: SHELF_LIGHT.ambientWarm.clone() }, uAmbCool: { value: SHELF_LIGHT.ambientCool.clone() },
  uKeyCol: { value: new THREE.Color() }, uFill: { value: 0 }, uSeat: { value: 0 },
});
export type LightUniforms = ReturnType<typeof lightUniforms>;

/** Same light recipe as the bookcase, plus the reading key that comes up as the book reaches the reader. */
const LIGHTS = /* glsl */`
vec3 geometryPosition = -vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = normalize(vViewPosition);
vec3 geometryClearcoatNormal = vec3(0.0);
vec3 wN = inverseTransformDirection(normal, viewMatrix);
IncidentLight directLight; directLight.visible = true;
{
  vec3 to = uGlowPos - vWorldS; float d2 = dot(to, to); vec3 L = to * inversesqrt(d2);
  directLight.direction = normalize((viewMatrix * vec4(L, 0.0)).xyz);
  float nl = dot(normal, directLight.direction), wrap = clamp((nl + 0.22) / (1.22 * max(nl, 0.12)), 0.0, 1.8);
  directLight.color = uGlowCol * mix(1.0, wrap, step(0.0, nl)) / (1.0 + d2);
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
{
  vec3 to = uLampPos - vWorldS; to.x *= 0.35; float d2 = dot(to, to); vec3 L = to * inversesqrt(d2);
  directLight.direction = normalize((viewMatrix * vec4(L, 0.0)).xyz);
  directLight.color = uLampCol * smoothstep(1.25, 0.35, abs(vWorldS.x - uLampPos.x)) / (0.25 + 0.75 * sqrt(d2));
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
{
  directLight.direction = normalize((viewMatrix * vec4(uKeyDir, 0.0)).xyz);
  directLight.color = uKeyCol;
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
vec3 iblIrradiance = vec3(0.0);
float warmth = 0.5 + 0.5 * dot(wN, vec3(-0.60, -0.28, 0.75));
vec3 irradiance = PI * (mix(uAmbCool, uAmbWarm, warmth * warmth) + uFill * vec3(1.0, 0.86, 0.70));
vec3 rW = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
float rk = max(0.0, dot(rW, vec3(-0.66, -0.30, 0.69)));
vec3 radiance = uAmbWarm * (0.45 + 5.0 * pow(rk, 3.0)) + uAmbCool * 1.5 + uFill * 0.35;
vec3 clearcoatRadiance = vec3(0.0);
`;

const PARS = /* glsl */`
uniform vec3 uGlowPos, uGlowCol, uLampPos, uLampCol, uAmbWarm, uAmbCool, uKeyCol, uKeyDir;
uniform float uFill, uVisible, uSeat;
varying vec3 vWorldS;
float sAO = 1.0;
`;

/** Gives any MeshStandardMaterial the book's lighting. `edit` may rewrite more of the shader. */
export function litMaterial(m: THREE.MeshStandardMaterial, lights: LightUniforms, shared: Shared, key: string,
  uniforms: Record<string, THREE.IUniform> = {}, edit?: (s: { vertexShader: string; fragmentShader: string }) => void) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, lights, { uKeyDir: shared.uKeyDir, uVisible: shared.uVisible }, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldS;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWorldS = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${PARS}`)
      .replace('#include <clipping_planes_fragment>', 'if (uVisible < 0.999 && fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) >= uVisible) discard;')
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= sAO; reflectedLight.indirectSpecular *= sAO; reflectedLight.directDiffuse *= mix(1.0, sAO, 0.6);\n'
        // In its slot the book is in the case's shade, and the face it rests on is hidden by the shelf the overlay cannot see.
        + '{ float seat = mix(1.0, 0.88 * smoothstep(-0.8, -0.3, wN.y), uSeat); reflectedLight.directDiffuse *= seat; reflectedLight.directSpecular *= seat; reflectedLight.indirectDiffuse *= seat; reflectedLight.indirectSpecular *= seat; }');
    if (edit) edit(s);
    // Thin cloth is always shaded from the side you see, whatever its winding.
    else s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('gl_FrontFacing ? 1.0 : - 1.0', 'dot(vNormal, vViewPosition) > 0.0 ? 1.0 : -1.0'));
  };
  m.customProgramCacheKey = () => `hearth-book-${key}`;
  return m;
}

const INSIDE = 5;

const SURFACE = /* glsl */`
{ int part = int(vPart + 0.5);
  float v = vLocal.y / uDims.y + 0.5, halfT = uDims.z * 0.5, front = step(0.0, vLocal.z);
  vec3 oN = normalize(vObjN), base = uAccent;
  sRough = 0.8; sMetal = 0.0; sDetail = vec2(0.0);
  if (part == ${PART.headband}) {
    float k = smoothstep(-0.25, 0.25, sin(vLocal.z * 2600.0));
    base = mix(uBandA, uBandB, k) * uBand; sRough = 0.65; sAO *= 0.75;
  } else if (part == ${PART.lining}) {
    base = vec3(0.50, 0.44, 0.34); sAO *= 0.4;
  } else {
    float isSpine = float(part == ${PART.spine});
    vec2 uv = mix(vec2(front > 0.5 ? vLocal.x : -vLocal.x, vLocal.y), vec2(vLocal.z, vLocal.y), isSpine) + uSeed * vec2(3.7, 7.3);
    float tile = uSurf == 0 ? 0.062 : uSurf == 1 ? 0.10 : uSurf == 2 ? 0.085 : 0.06;
    vec3 tx = texture(uSurface, vec3(uv / tile, float(uSurf))).rgb;
    float amt = uSurf == 0 ? 1.25 : uSurf == 1 ? 1.15 : uSurf == 2 ? 1.0 : 0.6, flatness = 1.0 - smoothstep(0.35, 0.8, abs(oN.y));
    sDetail = (tx.xy - 0.502) * 2.0 * amt * flatness;
    float cav = tx.z / 0.588; bool leather = uSurf > 1;
    sRough = (uSurf == 0 ? 0.86 : uSurf == 1 ? 0.80 : uSurf == 2 ? 0.52 : 0.43) * mix(1.0, cav, 0.35);
    float mottled = n2(uv * 55.0) * 0.6 + n2(uv * 160.0) * 0.4;
    base *= mix(0.86, 1.12, mottled) * mix(1.0, cav, leather ? 0.45 : 0.55);
    float edge = min(uDims.y * 0.5 - abs(vLocal.y), isSpine > 0.5 ? 1.0 : uDims.x * 0.5 - vLocal.x);
    float worn = (1.0 - smoothstep(0.0, 0.0035 + 0.006 * mottled, edge)) * smoothstep(0.35, 0.75, n2(uv * 240.0) * 0.5 + mottled * 0.5);
    base = mix(base, base * 1.45 + vec3(0.050, 0.036, 0.022), worn * (leather ? 0.75 : 0.45));
    if (part == ${INSIDE}) {
      // Turned-in cloth round the endpaper; the page block stands on it.
      float dx = vLocal.x - (uDims.x * 0.5 - ${f(CASE.square)}), dy = abs(vLocal.y) - (uDims.y * 0.5 - ${f(CASE.square)});
      sAO *= mix(0.42, 1.0, smoothstep(-0.0005, 0.0055, max(dx, dy)));
    } else if (isSpine > 0.5) {
      vec2 m = vec2(clamp(vLocal.z / uDims.z + 0.5, 0.004, 0.996), 1.0 - clamp(v, 0.001, 0.999));
      vec3 k = texture(uSpine, m).rgb;
      vec3 kx = texture(uSpine, m + vec2(uSpineTexel.x, 0.0)).rgb - texture(uSpine, m - vec2(uSpineTexel.x, 0.0)).rgb;
      vec3 ky = texture(uSpine, m - vec2(0.0, uSpineTexel.y)).rgb - texture(uSpine, m + vec2(0.0, uSpineTexel.y)).rgb;
      float mpt = uDims.y * uSpineTexel.y;
      vec2 slope = vec2(kx.b, ky.b) * 0.0042 - vec2(kx.r, ky.r) * 0.00016 + vec2(kx.g, ky.g) * 0.0002;
      sDetail = sDetail * mix(1.0, 0.45, k.r) - slope / (2.0 * mpt);
      float onLabel = smoothstep(0.3, 0.7, k.g), foil = mix(uFoil.x, uFoil.y, onLabel);
      base = mix(base, uLabel * mix(0.85, 1.1, mottled), k.g);
      if (k.g > 0.02) sRough = mix(sRough, 0.5, k.g);
      vec3 inkC = mix(uInkCol, uLabelInk, onLabel);
      float cover = dot(inkC, vec3(0.33)) < dot(base, vec3(0.33)) ? pow(k.r, 0.5) : smoothstep(0.0, 0.82, k.r);
      float take = cover * mix(1.0, smoothstep(0.05, 0.40, n2(uv * 420.0) * 0.55 + cav * 0.45), 0.42 * foil);
      base = mix(base, inkC, take);
      sMetal = take * foil * ${f(FOIL_METALNESS)};
      sRough = mix(sRough, mix(0.7, ${f(FOIL_ROUGHNESS)} + 0.12 * n2(uv * 90.0), foil), take);
    } else {
      float x0 = -uDims.x * 0.5 + ${f(CASE.bulge)} * uDims.z + ${f(CASE.hingeAt + CASE.hingeWidth * 0.6)};
      if (uHasArt > 0.5 && front > 0.5 && oN.z > 0.6 && vLocal.x > x0) {
        vec2 c = vec2((vLocal.x - x0) / (uDims.x * 0.5 - x0), 1.0 - v);
        vec3 art = texture(uArt, clamp(c, 0.0, 1.0)).rgb;
        float lift = smoothstep(0.0, 0.0008, vLocal.x - x0);
        base = mix(base, art * mix(0.92, 0.97, mottled), lift) * mix(0.6, 1.0, smoothstep(0.0, 0.0016, abs(vLocal.x - x0)));
        base = mix(base, base * 0.9 + 0.05, worn * 0.8);
        sDetail *= 0.35; sRough = mix(0.5, 0.42, mottled);
      }
      sAO *= mix(0.62, 1.0, smoothstep(0.0, 0.0032, abs(vLocal.x - (x0 - ${f(CASE.hingeWidth * 0.6)}))));
    }
  }
  diffuseColor.rgb = min(base, vec3(0.86));
}
`;

const CASE_PARS = /* glsl */`
uniform vec3 uDims, uAccent, uInkCol, uLabel, uLabelInk, uBandA, uBandB; uniform vec2 uFoil, uSpineTexel;
uniform float uSeed, uHasArt, uBand; uniform int uSurf;
uniform highp sampler2DArray uSurface; uniform sampler2D uSpine, uArt;
varying vec3 vLocal; varying vec3 vObjN; varying float vPart; varying vec3 vUpV;
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u); return mix(mix(h2(i), h2(i + vec2(1, 0)), u.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), u.x), u.y); }
float sRough, sMetal; vec2 sDetail;
`;

/** Boards, hinges, spine and headbands. Skinned from the shelf's own closed geometry, so the hand-off is exact. */
export class BookCase {
  readonly mesh: THREE.Mesh;
  readonly style: BindingStyle;
  private geo = new THREE.BufferGeometry();
  private pos: THREE.BufferAttribute; private nor: THREE.BufferAttribute;
  private closed: Float32Array; private closedN: Float32Array; private skin: Uint8Array;
  private u: Record<string, THREE.IUniform>;
  private owned: THREE.Texture[] = [];
  private version = -1;
  private solid: number;
  private gone = false;

  constructor(private record: BookRecord, private dims: BookDims, private d: CaseDims, lights: LightUniforms, shared: Shared, private aniso: number) {
    const st = this.style = bindingStyle(record, dims);
    const src = createBookGeometry();
    const p = src.getAttribute('position'), c = src.getAttribute('aCoef'), n = src.getAttribute('normal'), part = src.getAttribute('aPart');
    const { W, H, T } = d;
    const P: number[] = [], N: number[] = [], A: number[] = [], idx: number[] = [], stub: number[] = [];
    for (let i = 0; i < p.count; i++) {
      P.push(p.getX(i) + c.getX(i) * W + c.getW(i) * T, p.getY(i) + c.getY(i) * H, p.getZ(i) + c.getZ(i) * T);
      N.push(n.getX(i), n.getY(i), n.getZ(i)); A.push(part.getX(i));
    }
    const si = src.index!;
    // The shelf's block is replaced by a living one, and its stub linings by full inner board faces.
    const hingeIn = -W / 2 + CASE.bulge * T + CASE.hingeAt - CASE.hingeWidth / 2 - 1e-5;
    const keep = (i: number) => {
      const p0 = A[si.getX(i)];
      if (p0 === PART.pages) return false;
      return p0 !== PART.lining || [0, 1, 2].some(k => P[si.getX(i + k) * 3] < hingeIn);
    };
    const buried = (i: number) => {
      const v = [0, 1, 2].map(k => si.getX(i + k)), board = v.filter(k => P[k * 3] >= hingeIn).length;
      return (board > 0 && board < 3) || v.some(k => A[k] === PART.lining || A[k] === PART.headband);
    };
    for (let i = 0; i < si.count; i += 3) if (keep(i)) (buried(i) ? stub : idx).push(si.getX(i), si.getX(i + 1), si.getX(i + 2));
    src.dispose();
    // Inner faces of the boards.
    const x0 = -W / 2 + CASE.bulge * T + CASE.hingeAt + CASE.hingeWidth / 2, e = 0.0004;
    for (const s of [1, -1]) {
      const b = P.length / 3, z = s * (T / 2 - CASE.board + 0.0002);
      for (const [x, y] of [[x0, -H / 2 + e], [W / 2, -H / 2 + e], [W / 2, H / 2 - e], [x0, H / 2 - e]]) { P.push(x, y, z); N.push(0, 0, -s); A.push(INSIDE); }
      s < 0 ? idx.push(b, b + 1, b + 2, b, b + 2, b + 3) : idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
    }
    this.solid = idx.length; idx.push(...stub);
    this.closed = new Float32Array(P); this.closedN = new Float32Array(N);
    this.skin = new Uint8Array(P.length / 3);
    for (let i = 0; i < this.skin.length; i++) this.skin[i] = P[i * 3] >= hingeIn ? (P[i * 3 + 2] > 0 ? 1 : 2) : 0;
    this.pos = new THREE.BufferAttribute(new Float32Array(P), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(N), 3).setUsage(THREE.DynamicDrawUsage);
    this.geo.setAttribute('position', this.pos); this.geo.setAttribute('normal', this.nor);
    this.geo.setAttribute('aBook', new THREE.BufferAttribute(this.closed, 3));
    this.geo.setAttribute('aObjN', new THREE.BufferAttribute(this.closedN, 3));
    this.geo.setAttribute('aPart', new THREE.Float32BufferAttribute(A, 1));
    this.geo.setIndex(idx);

    const col = (hex: string) => new THREE.Color(hex);
    this.u = {
      uDims: { value: new THREE.Vector3(W, H, T) }, uAccent: { value: col(st.accent) }, uInkCol: { value: col(st.ink) },
      uLabel: { value: col(st.label ?? st.accent) }, uLabelInk: { value: col(st.labelInk) },
      uBandA: { value: col(st.band[0]) }, uBandB: { value: col(st.band[1]) },
      uFoil: { value: new THREE.Vector2(st.foil ? 1 : 0, st.labelFoil ? 1 : 0) }, uSpineTexel: { value: new THREE.Vector2(1, 1) },
      uSeed: { value: st.seed }, uHasArt: { value: 0 }, uBand: { value: 1 }, uSurf: { value: 0 },
      uSurface: { value: flatSurface }, uSpine: { value: null }, uArt: { value: null },
    };
    const blank = new THREE.DataTexture(new Uint8Array([0, 0, 128, 255]), 1, 1); blank.needsUpdate = true;
    this.u.uSpine.value = this.u.uArt.value = blank; this.owned.push(blank);
    const mat = litMaterial(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }), lights, shared, 'case', this.u, (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aBook, aObjN; attribute float aPart; varying vec3 vLocal, vObjN, vUpV; varying float vPart;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = aBook; vObjN = aObjN; vPart = aPart; vUpV = normalMatrix * vec3(0.0, 1.0, 0.0);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${CASE_PARS}`)
        .replace('#include <map_fragment>', SURFACE)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sRough, 0.16, 1.0);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
        .replace('#include <normal_fragment_maps>', `
          { vec3 up = normalize(vUpV), T = cross(up, normal); float l = length(T);
            if (l > 0.2) { T /= l; normal = normalize(normal + T * sDetail.x + cross(normal, T) * sDetail.y); } }`);
    });
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;

    void surfaceTexture().then(t => { if (!this.gone) { this.u.uSurface.value = t; this.u.uSurf.value = SURFACE_INDEX[st.surface]; } })
      .catch(e => console.warn('[book] binding surface unavailable', e));
  }

  /** Spine lettering and front cover art. Resolves within a microtask or two for the spine once fonts are cached. */
  async loadArt(renderer: THREE.WebGLRenderer) {
    const spine = loadBindingFonts().then(() => {
      if (this.gone) return;
      const h = 1024, w = Math.max(16, Math.round(h * this.dims.thickness / this.dims.height));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      drawSpineMask(c.getContext('2d')!, 0, 0, w, h, this.record, this.dims);
      const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 8;
      this.owned.push(t); this.u.uSpine.value = t; this.u.uSpineTexel.value.set(1 / w, 1 / h);
    });
    const art = createImageBitmap(this.record.cover).then(b => this.setArt(b, renderer));
    await Promise.allSettled([spine, art]);
  }

  setArt(b: ImageBitmap, renderer: THREE.WebGLRenderer) {
    if (this.gone) { b.close?.(); return; }
    const t = new THREE.Texture(b);
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = this.aniso;
    t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
    renderer.initTexture(t); b.close?.();
    this.owned.push(t); this.u.uArt.value = t; this.u.uHasArt.value = 1;
  }

  update(shape: Shape) {
    if (shape.version === this.version) return;
    this.version = shape.version;
    const { W, T, crest, board } = this.d, { tl, tr, beta, dip, hingeL, hingeR } = shape;
    const cb = Math.cos(beta), sb = Math.sin(beta), open = 1 - beta / Math.PI;
    const P = this.pos.array as Float32Array, N = this.nor.array as Float32Array, C = this.closed, CN = this.closedN;
    // Hinge lines on the outside of each board, in the gutter frame.
    const hx = CASE.bulge * T + CASE.hingeAt - CASE.hingeWidth / 2 - crest;
    const rx = hx + hingeR, rz = -tr - board;
    const lX = -hx - hingeL, lZ = -tl - board + dip;
    const lx = lX * cb + lZ * sb, lz = -lX * sb + lZ * cb - dip;
    const cx = lx - rx, cz = lz - rz, len = Math.hypot(cx, cz) || 1, ux = cx / len, uz = cz / len, ox = -uz, oz = ux;
    // Linings, bands and the walls of the hinge are buried once the book lies open. The walls turn exactly edge-on at
    // mid-book, where the depth of such a sliver extrapolates through the page.
    this.geo.setDrawRange(0, open > 0.9 ? this.solid : Infinity);
    this.u.uBand.value = mix(1, 0.22, open);
    const flat = mix(1, 0.55, open), hingeX = hx + crest - W / 2;
    for (let i = 0, k = 0; i < this.skin.length; i++, k += 3) {
      const X = C[k], Y = C[k + 1], Z = C[k + 2], nx = CN[k], ny = CN[k + 1], nz = CN[k + 2];
      P[k + 1] = Y; N[k + 1] = ny;
      const xg = X + W / 2 - crest;
      if (this.skin[i] === 2) { P[k] = xg + hingeR; P[k + 2] = Z + T / 2 - board - tr; N[k] = nx; N[k + 2] = nz; }
      else if (this.skin[i] === 1) {
        const a = -xg - hingeL, b = -(Z - (T / 2 - board - tl)) + dip;
        P[k] = a * cb + b * sb; P[k + 2] = -a * sb + b * cb - dip;
        N[k] = -nx * cb - nz * sb; N[k + 2] = nx * sb - nz * cb;
      } else {
        const t = Z / T + 0.5, out = (hingeX - X) * flat;
        P[k] = rx + cx * t + ox * out; P[k + 2] = rz + cz * t + oz * out;
        N[k] = nz * ux - nx * ox; N[k + 2] = nz * uz - nx * oz;
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
  }

  dispose() {
    this.gone = true;
    this.geo.dispose(); (this.mesh.material as THREE.Material).dispose();
    for (const t of this.owned) t.dispose();
  }
}
