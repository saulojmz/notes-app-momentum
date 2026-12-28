import * as THREE from 'three';
import { assetUrl } from '../core/assets';
import { TUNE } from './tunables';

export interface Face {
  map: THREE.Texture | null;
  /** 0 → blank paper, 1 → fully printed. */
  ink: number;
  /** Paper uv → image uv: scale.xy, offset.xy. */
  rect: THREE.Vector4;
  marble: boolean;
}
export const blankFace = (): Face => ({ map: null, ink: 0, rect: new THREE.Vector4(1, 1, 0, 0), marble: false });

const white = (() => { const t = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); t.needsUpdate = true; return t; })();

/** Uniforms shared by every paper surface; one write per frame lights the whole block. */
export function sharedUniforms() {
  return {
    uKeyDir: { value: new THREE.Vector3(0, 0.4, 0.9) },
    uUp: { value: new THREE.Vector3(0, 1, 0) },
    uFace: { value: new THREE.Vector3(0, 0, 1) },
    uFirePos: { value: new THREE.Vector3() },
    uFireCol: { value: new THREE.Vector3() },
    uLevel: { value: 1 },
    uBreath: { value: 1 },
    uKeyShare: { value: TUNE.keyShare },
    uTint: { value: new THREE.Vector3(1, 1, 1) },
    uInkGamma: { value: TUNE.inkGamma },
    uAcuity: { value: TUNE.acuity },
    uCast: { value: TUNE.castShadow },
    uShow: { value: TUNE.showThrough },
    uTrans: { value: TUNE.translucency },
    uFireDirect: { value: TUNE.fireDirect },
    uFibre: { value: new THREE.Vector2(TUNE.fibreNormal, TUNE.fibreAlbedo) },
    uPaper: { value: white as THREE.Texture },
    uMarble: { value: white as THREE.Texture },
    uMarbleA: { value: new THREE.Color() }, uMarbleB: { value: new THREE.Color() },
    uMarbleC: { value: new THREE.Color() }, uMarbleD: { value: new THREE.Color() },
    uOccL: { value: null as THREE.Texture | null },
    uOccR: { value: null as THREE.Texture | null },
    uVisible: { value: 1 },
    uSize: { value: new THREE.Vector2(0.18, 0.25) },
  };
}
export type Shared = ReturnType<typeof sharedUniforms>;

const VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main() {
  vUv = uv;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vP = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const LIGHT = /* glsl */ `
uniform vec3 uKeyDir, uUp, uFace, uFirePos, uFireCol, uTint;
uniform float uLevel, uBreath, uKeyShare, uTrans, uFireDirect, uVisible;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
/** Normalised so a flat, open page facing the reader receives exactly 1. */
vec3 pageLight(vec3 N, float ao, float key) {
  float n0 = max(dot(uFace, uKeyDir), 0.2);
  float d = (max(dot(N, uKeyDir) + 0.12, 0.0) / (n0 + 0.12));
  float hemi = 0.55 + 0.45 * dot(N, uFace);
  // Light that leaks into creases has bounced between sheets, so occlusion warms as it darkens.
  vec3 amb = pow(vec3(ao), vec3(0.80, 1.0, 1.34)) * hemi * mix(vec3(1.06, 0.95, 0.80), vec3(1.0), smoothstep(0.35, 0.95, hemi));
  return uLevel * (uKeyShare * min(pow(d, 1.6), 1.12) * pow(vec3(key), vec3(0.90, 1.0, 1.16)) + (1.0 - uKeyShare) * amb * vec3(uBreath, mix(1.0, uBreath, 0.6), mix(1.0, uBreath, 0.25)));
}
`;

const FRAG = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
uniform sampler2D uMapF, uMapB, uPaper, uMarble, uOccL, uOccR;
uniform vec4 uRectF, uRectB;
uniform vec2 uInk, uKind, uFibre, uSize, uCrowd;
uniform vec3 uMarbleA, uMarbleB, uMarbleC, uMarbleD;
uniform float uInkGamma, uAcuity, uShow, uCast, uAlpha, uSide, uLift, uFly;
${LIGHT}
vec3 printed(sampler2D m, vec4 rect, vec2 uv, float ink, float bias) {
  vec2 q = uv * rect.xy + rect.zw;
  vec3 c = texture2D(m, q, bias).rgb;
  vec2 e = step(vec2(0.0), q) * step(q, vec2(1.0));
  return mix(vec3(1.0), pow(c, vec3(uInkGamma)), ink * e.x * e.y);
}
/**
 * Text-grade resampling. Trilinear filtering blends in a half-size copy of the page and averages in linear light,
 * which leaves small type soft and thin. This integrates the full-size raster over the pixel's own footprint, as a
 * PDF viewer's rasteriser would, in perceptual space so strokes keep their weight, then restores the last bit of
 * acuity lost to bilinear taps.
 */
vec3 crisp(sampler2D m, vec4 rect, vec2 uv, float ink) {
  vec2 q = uv * rect.xy + rect.zw, dx = dFdx(q), dy = dFdy(q);
  if (ink <= 0.0) return vec3(1.0);
  const vec3 ENC = vec3(1.0 / 2.2);
  vec2 gx = dx * 0.25, gy = dy * 0.25;
  vec3 box = vec3(0.0);
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++)
    box += pow(textureGrad(m, q + dx * (float(i) - 1.5) * 0.25 + dy * (float(j) - 1.5) * 0.25, gx, gy).rgb, ENC);
  box *= 0.0625;
  vec3 ring = pow(textureGrad(m, q + dx, dx * 0.7, dy * 0.7).rgb, ENC) + pow(textureGrad(m, q - dx, dx * 0.7, dy * 0.7).rgb, ENC)
            + pow(textureGrad(m, q + dy, dx * 0.7, dy * 0.7).rgb, ENC) + pow(textureGrad(m, q - dy, dx * 0.7, dy * 0.7).rgb, ENC);
  vec3 c = clamp(box + (box - ring * 0.25) * uAcuity, 0.0, 1.0);
  c = pow(c, vec3(2.2 * uInkGamma));
  vec2 e = step(vec2(0.0), q) * step(q, vec2(1.0));
  return mix(vec3(1.0), c, ink * e.x * e.y);
}
vec3 marble(vec2 uv) {
  vec3 m = texture2D(uMarble, uv * uSize / 0.16).rgb;
  return mix(mix(mix(uMarbleA, uMarbleB, m.r), uMarbleC, m.g), uMarbleD, m.b);
}
void main() {
  if (uVisible < 0.999 && ign(gl_FragCoord.xy) >= uVisible) discard;
  bool front = gl_FrontFacing;
  vec2 uvF = vUv, uvB = vec2(1.0 - vUv.x, vUv.y);
  vec3 N = normalize(vN) * (front ? 1.0 : -1.0);
  vec2 puv = vUv * uSize / 0.085 + (front ? 0.0 : 0.37);
  vec3 grain = texture2D(uPaper, puv).rgb;
  vec3 T = normalize(cross(uUp, N)), B = cross(N, T);
  vec2 gn = (grain.xy - vec2(0.498, 0.502)) * 2.0 * uFibre.x;
  N = normalize(N + T * gn.x + B * gn.y);

  vec3 f, b;
  if (front) { f = crisp(uMapF, uRectF, uvF, uInk.x); b = printed(uMapB, uRectB, uvB, uInk.y, 0.0); }
  else { b = crisp(uMapB, uRectB, uvB, uInk.y); f = printed(uMapF, uRectF, uvF, uInk.x, 0.0); }
  vec3 bBlur = printed(uMapB, uRectB, uvB, uInk.y, 2.0), fBlur = printed(uMapF, uRectF, uvF, uInk.x, 2.0);
  float kind = front ? uKind.x : uKind.y;
  vec3 ink = front ? f : b;
  vec3 other = front ? bBlur : fBlur;
  float pulp = 1.0 + (grain.z - 0.5) * 2.0 * uFibre.y;
  vec3 stock = uTint * pulp;
  // Handled edges are a touch darker and warmer.
  float edge = min(1.0 - vUv.x, min(vUv.y, 1.0 - vUv.y) * uSize.y / uSize.x) * uSize.x;
  stock *= mix(vec3(0.93, 0.90, 0.84), vec3(1.0), smoothstep(0.0, 0.0035, edge) * 0.6 + 0.4);
  vec3 albedo = stock * ink * mix(vec3(1.0), other, uShow);
  if (kind > 0.5) albedo = marble(front ? uvF : uvB) * pulp;

  // Occlusion fields are indexed from the gutter outward. rg = with sheets overhead, ba = resting page.
  vec4 oL = texture2D(uOccL, vUv), oR = texture2D(uOccR, vUv);
  vec2 occ;
  if (uFly < 0.5) { vec4 o = uSide > 0.0 ? oR : oL; occ = o.ba * pow(min(o.rg / max(o.ba, vec2(0.004)), 1.0), vec2(uCast)); }
  else occ = mix(front ? oR.ba : oL.ba, vec2(1.0), uLift * smoothstep(0.0, 0.35, vUv.x));
  float crowd = front ? uCrowd.x : uCrowd.y;
  occ *= mix(1.0, crowd, smoothstep(0.02, 0.4, vUv.x) * 0.5 + 0.5);

  vec3 col = albedo * pageLight(N, occ.x, occ.y);

  vec3 toFire = uFirePos - vP; float fd = length(toFire); toFire /= fd;
  float nf = dot(N, toFire);
  vec3 fireE = uFireCol * uLift;
  col += albedo * fireE * max(nf, 0.0) * uFireDirect * occ.x;
  if (kind < 0.5) {
    vec3 through = stock * stock * f * mix(vec3(1.0), b, 0.75);
    if (!front) through = stock * stock * b * mix(vec3(1.0), f, 0.75);
    float mottled = 0.86 + 0.28 * smoothstep(0.25, 0.75, grain.z);
    col += through * vec3(1.0, 0.90, 0.62) * mottled * crowd *
      (fireE * max(-nf, 0.0) * uTrans + uLevel * uLift * 0.22 * max(-dot(N, uKeyDir), 0.0));
  }
  gl_FragColor = vec4(col, uAlpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export function paperMaterial(shared: Shared) {
  const m = new THREE.ShaderMaterial({
    name: 'paper', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
    uniforms: {
      ...shared,
      uMapF: { value: white }, uMapB: { value: white },
      uRectF: { value: new THREE.Vector4(1, 1, 0, 0) }, uRectB: { value: new THREE.Vector4(1, 1, 0, 0) },
      uInk: { value: new THREE.Vector2() }, uKind: { value: new THREE.Vector2() }, uCrowd: { value: new THREE.Vector2(1, 1) },
      uAlpha: { value: 1 }, uSide: { value: 1 }, uLift: { value: 0 }, uFly: { value: 0 },
    },
    blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
  });
  return m;
}

export function setFace(m: THREE.ShaderMaterial, which: 'F' | 'B', f: Face) {
  const u = m.uniforms;
  u[`uMap${which}`].value = f.map ?? white;
  u[`uRect${which}`].value.copy(f.rect);
  const ink = f.map ? f.ink : 0, kind = f.marble ? 1 : 0;
  if (which === 'F') { u.uInk.value.x = ink; u.uKind.value.x = kind; } else { u.uInk.value.y = ink; u.uKind.value.y = kind; }
}

/* ---------- page-block edges ---------- */
const EDGE_VERT = /* glsl */ `
attribute vec2 leaf; // x: metres through the stack, y: metres along the edge
varying vec2 vLeaf; varying vec3 vN; varying vec3 vP; varying float vDeep;
uniform float uThick;
void main() {
  vLeaf = leaf; vN = normalize(mat3(modelMatrix) * normal);
  vDeep = uThick > 1e-5 ? leaf.x / uThick : 0.0;
  vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const EDGE_FRAG = /* glsl */ `
varying vec2 vLeaf; varying vec3 vN; varying vec3 vP; varying float vDeep;
uniform sampler2D uLeaves; uniform vec3 uEdgeTint; uniform float uThick;
${LIGHT}
void main() {
  if (uVisible < 0.999 && ign(gl_FragCoord.xy) >= uVisible) discard;
  vec3 N = normalize(vN); if (dot(N, cameraPosition - vP) < 0.0) N = -N;
  float wob = texture2D(uLeaves, vec2(vLeaf.y * 1.7, 0.7)).g - 0.5;
  float t = vLeaf.x + wob * 0.00035;
  // Three frequencies: single leaves, small gatherings, signatures.
  float a = texture2D(uLeaves, vec2(t / 0.030, 0.2 + vLeaf.y * 0.15)).r;
  float b = texture2D(uLeaves, vec2(t / 0.120, 0.55)).r;
  float c = texture2D(uLeaves, vec2(t / 0.011 + 0.31, vLeaf.y * 0.4)).r;
  float line = 0.10 + 0.75 * a + 0.35 * b + 0.45 * c;
  vec3 albedo = uEdgeTint * mix(uTint, vec3(1.0), 0.35) * mix(vec3(0.60, 0.50, 0.37), vec3(1.0), clamp(line, 0.0, 1.15));
  float ao = mix(1.0, 0.5, smoothstep(0.0, 1.0, vDeep) * smoothstep(0.0, 0.004, uThick));
  vec3 col = albedo * pageLight(N, ao, mix(1.0, 0.72, vDeep));
  vec3 L = normalize(uFirePos - vP);
  col += albedo * uFireCol * max(dot(N, L), 0.0) * 0.55 * ao;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

let leaves: THREE.DataTexture | null = null;
function leafTexture() {
  if (leaves) return leaves;
  const w = 512, h = 8, d = new Uint8Array(w * h * 4);
  let s = 1234567;
  const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
  const walk = new Float32Array(w); let v = 0;
  for (let i = 0; i < w; i++) { v = v * 0.93 + (rnd() - 0.5); walk[i] = v; }
  const base = new Float32Array(w); for (let i = 0; i < w; i++) base[i] = rnd();
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const o = (j * w + i) * 4;
    d[o] = 255 * Math.min(1, Math.max(0, base[i] * 0.75 + rnd() * 0.25));
    d[o + 1] = 255 * Math.min(1, Math.max(0, 0.5 + walk[i] * 0.22)); d[o + 3] = 255;
  }
  leaves = new THREE.DataTexture(d, w, h);
  leaves.wrapS = leaves.wrapT = THREE.RepeatWrapping;
  leaves.minFilter = THREE.LinearMipmapLinearFilter; leaves.magFilter = THREE.LinearFilter;
  leaves.generateMipmaps = true; leaves.anisotropy = 8; leaves.needsUpdate = true;
  return leaves;
}

export function edgeMaterial(shared: Shared) {
  return new THREE.ShaderMaterial({
    name: 'leaves', vertexShader: EDGE_VERT, fragmentShader: EDGE_FRAG, side: THREE.DoubleSide,
    uniforms: { ...shared, uLeaves: { value: leafTexture() }, uEdgeTint: { value: new THREE.Color(0.8, 0.7, 0.55) }, uThick: { value: 0.02 } },
  });
}

/** Uploads right away, behind the loading screen, rather than in the first frame of the first book. */
export async function loadPaperTextures(shared: Shared, aniso: number, renderer: THREE.WebGLRenderer) {
  renderer.initTexture(leafTexture());
  const loader = new THREE.TextureLoader();
  await Promise.all((['paper', 'marble'] as const).map(async (n) => {
    try {
      const t = await loader.loadAsync(assetUrl(`book/${n}.webp`));
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
      renderer.initTexture(t);
      (n === 'paper' ? shared.uPaper : shared.uMarble).value = t;
    } catch (e) { console.warn('[book] texture missing', n, e); }
  }));
}
