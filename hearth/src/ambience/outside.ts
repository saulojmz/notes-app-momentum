import * as THREE from 'three';
import type { Ctx, QualityTier } from '../core/contracts';
import { assetUrl } from '../core/assets';
import { gustAt } from './gust';

/** Opening in the back wall; the pane sits just behind the glazing bars. */
const PANE = { x0: -2.95, x1: -1.95, y0: 0.95, y1: 2.25, z: -0.262 };
/** Number of flakes per layer repeats after this many cells, which lets offsets wrap without a jump. */
const PERIOD = 64;

/** Distance beyond the glass, cell size, flake radius and fall speed in metres, how exposed to wind, occupancy. */
const LAYERS = [
  { d: 0.45, cell: 0.15, r: 0.0045, v: 0.62, wind: 0.45, fill: 0.42 },
  { d: 1.0, cell: 0.17, r: 0.0054, v: 0.74, wind: 0.65, fill: 0.62 },
  { d: 2.0, cell: 0.21, r: 0.0063, v: 0.84, wind: 0.85, fill: 0.75 },
  { d: 3.8, cell: 0.27, r: 0.0075, v: 0.92, wind: 1.0, fill: 0.85 },
  { d: 6.8, cell: 0.34, r: 0.0096, v: 0.98, wind: 1.1, fill: 0.92 },
  { d: 11, cell: 0.42, r: 0.0128, v: 1.02, wind: 1.2, fill: 0.95 },
  { d: 17, cell: 0.56, r: 0.0188, v: 1.06, wind: 1.3, fill: 0.85 },
  { d: 25, cell: 0.76, r: 0.0263, v: 1.1, wind: 1.35, fill: 0.85 },
];
/** Which layers each tier keeps; always some near and some far. */
const TIERS: Record<QualityTier, number[]> = { low: [1, 3, 5], medium: [0, 1, 3, 5, 7], high: [0, 1, 2, 3, 4, 5, 7], ultra: [0, 1, 2, 3, 4, 5, 6, 7] };

const vertex = /* glsl */`
varying vec3 vW;
void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

const fragment = /* glsl */`
precision highp float;
varying vec3 vW;
uniform sampler2D uFar, uNear;
uniform vec4 uLayerA[LAYERS]; // distance, cell, radius, occupancy
uniform vec4 uLayerB[LAYERS]; // wrapped wind x, wrapped fall y, lean, seed
uniform float uPhase, uGust, uReady, uGain, uSway;
uniform vec3 uWarm;

// Eye and frustum the view was path-traced from (tools/ambience/outside.py).
const vec3 EYE = vec3(0.35, 1.38, 4.35);
const vec2 T0 = vec2(-0.80, -0.15), T1 = vec2(-0.40, 0.30);
const vec2 LAMP = vec2(-0.638, 0.030);
const float FAR = 26.0, NEAR = 8.3;

float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec4 h42(vec2 p) { vec4 q = fract(vec4(p.xyxy) * vec4(0.1031, 0.1030, 0.0973, 0.1099)); q += dot(q, q.wzxy + 33.33); return fract((q.xxyz + q.yzzw) * q.zywx); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }

vec2 bakedUv(vec2 p, float d) { return ((p - EYE.xy) / (EYE.z + d) - T0) / (T1 - T0); }

// One flake at most per cell and it never leaves its cell, so a layer is a single lookup.
float flakes(vec2 p, vec4 a, vec4 b, float px) {
  float c = a.y;
  p.x -= b.x;
  p.x -= p.y * b.z;
  float col = floor(p.x / c), hc = h12(vec2(mod(col, ${PERIOD}.0), b.w));
  // Quarter-step speeds keep every column in phase when the offset wraps.
  p.y += b.y * (1.0 + floor(hc * 4.0) * 0.25) + hc * c * 7.0;
  vec2 id = vec2(col, floor(p.y / c)), f = p - (id + 0.5) * c;
  vec4 h = h42(mod(id, ${PERIOD}.0) + b.w * 17.0);
  if (h.w > a.w) return 0.0;
  vec2 o = (h.xy - 0.5) * c * 0.56;
  o.x += sin(uPhase * (1.0 + floor(h.z * 3.0)) + h.x * 6.283) * c * 0.13;
  float r = a.z * (0.6 + 0.8 * h.z * h.z + 0.2 * h.x);
  // Never thinner than a pixel; dimmer instead, or distant flakes would sparkle.
  float re = min(max(r, px * 1.15), c * 0.16), k = min(1.0, (r * r) / (re * re));
  vec2 e = f - o; e.x += e.y * b.z; e.y *= 0.82;
  float s = length(e) / re;
  return k * exp(-s * s * 1.5) * smoothstep(2.0, 1.3, s) * 1.25 * (0.65 + 0.5 * h.y);
}

// Distance to the nearest glazing bar, and position within the pane; the sash layout mirrors build_room.py.
vec4 pane(vec2 p) {
  const float x0 = -2.95, x1 = -1.95, y0 = 0.954, y1 = 2.25, xm = -2.45;
  float l = p.x < xm ? x0 + 0.055 : xm + 0.035, r = p.x < xm ? xm - 0.035 : x1 - 0.055, c = 0.5 * (l + r);
  if (p.x < c) r = c - 0.011; else l = c + 0.011;
  float b = y0 + 0.07, sp = (y1 - 0.125 - y0) / 3.0, k = clamp(floor((p.y - b) / sp), 0.0, 2.0);
  float lo = b + sp * k + (k > 0.0 ? 0.011 : 0.0), hi = k < 2.0 ? b + sp * (k + 1.0) - 0.011 : y1 - 0.055;
  return vec4(p.x - l, r - p.x, p.y - lo, hi - p.y);
}

void main() {
  vec3 ro = cameraPosition, rd = vW - ro;
  vec4 e = pane(vW.xy);
  float side = min(e.x, e.y), seed = floor(vW.x * 4.4) * 7.0 + floor(vW.y * 2.4) * 3.0;

  // Breath-fog and frost creep in from the lower corners.
  float n1 = vn(vW.xy * 26.0 + seed), n2 = vn(vW.xy * 74.0 - seed), n3 = vn(vW.xy * 190.0);
  float corner = exp(-max(side, 0.0) * 15.0) * exp(-max(e.z, 0.0) * 9.0) + 0.55 * exp(-max(e.z, 0.0) * 26.0) + 0.16 * exp(-max(e.w, 0.0) * 34.0) + 0.22 * exp(-max(side, 0.0) * 44.0);
  float fog = smoothstep(0.14, 1.15, corner * (0.72 + 0.6 * n1));
  float blur = fog * 4.5;

  vec2 pf = ro.xy + rd.xy * ((-FAR - ro.z) / rd.z), pn = ro.xy + rd.xy * ((-NEAR - ro.z) / rd.z);
  vec2 uf = bakedUv(pf, FAR);
  vec3 col = texture2D(uFar, uf, blur).rgb; col *= col;
  // Standing at the window you can look below the painted frame: plain snow continues there.
  col = mix(vec3(0.060, 0.094, 0.170) * (0.85 + 0.3 * vn(pf * vec2(0.35, 1.1))), col, smoothstep(-0.01, 0.07, uf.y));
  float lamp = smoothstep(0.25, 0.8, col.r - col.b * 1.2);
  col *= 1.0 + lamp * 1.5;
  vec2 tp = (pf - EYE.xy) / (EYE.z + FAR);
  col += vec3(1.0, 0.42, 0.13) * (0.020 * exp(-dot(tp - LAMP, tp - LAMP) * 900.0));

  vec2 un = bakedUv(pn, NEAR);
  un.x += uSway * (0.0016 + 0.0034 * uGust) * max(0.0, un.y + 0.1) * (sin(uPhase * 3.0 + un.x * 4.0) + 0.5 * sin(uPhase * 8.0 + un.y * 9.0));
  vec4 fir = texture2D(uNear, un, blur * 0.7); fir.rgb *= fir.rgb; fir *= smoothstep(0.0, 0.03, un.y);

  float f0 = 0.0, f1 = 0.0, w1 = 0.0;
  for (int i = LAYERS - 1; i >= 0; i--) {
    vec4 a = uLayerA[i];
    float t = (-a.x - 0.262 - ro.z) / rd.z; vec2 p = ro.xy + rd.xy * t;
    float px = max(length(dFdx(p)), length(dFdy(p))) * (1.0 + blur * 0.8);
    float s = flakes(p, a, uLayerB[i], px);
    if (a.x > NEAR) f0 += s * (1.0 - f0); else { f1 += s * (1.0 - f1); w1 += s * exp(-a.x * 0.9); }
  }
  vec3 snow = vec3(0.175, 0.230, 0.345);
  col = mix(col, snow * 0.85, min(f0, 1.0) * 0.62);
  col = col * (1.0 - fir.a) + fir.rgb;
  // Flakes close to the house catch the firelight that escapes through the glass.
  col = mix(col, snow * 1.2, min(f1, 1.0) * 0.85) + uWarm * w1 * 0.16;

  // Snow drifted onto each bar outside.
  float sag = 0.0035 + 0.0125 * exp(-max(side, 0.0) * 34.0) + (vW.y < 1.4 ? 0.007 : 0.0) + 0.004 * (vn(vec2(vW.x * 38.0, seed)) - 0.3);
  float ledge = smoothstep(sag + 0.0016, sag - 0.0016, e.z);
  col = mix(col, vec3(0.085, 0.120, 0.205) * (0.75 + 0.35 * smoothstep(0.0, sag, e.z)), ledge);

  // Frost: feathery ridges over the fog, brighter where thick.
  float warp = vn(vW.xy * 40.0 + n1 * 2.5), ridge = 1.0 - abs(2.0 * vn(vec2(vW.x * 130.0 + warp * 7.0, vW.y * 90.0 + n1 * 9.0)) - 1.0);
  float fern = smoothstep(0.55, 1.0, ridge) * 0.65 + 0.35 * n3;
  float ice = smoothstep(0.40, 1.2, corner * (0.6 + 0.8 * n2)) * (0.35 + 0.9 * fern);
  vec3 iceLit = vec3(0.062, 0.092, 0.150) + uWarm * 0.018;
  col = mix(col, iceLit, clamp(fog * 0.34, 0.0, 1.0));
  col = mix(col, iceLit * 1.75, clamp(ice, 0.0, 0.85));

  col = mix(vec3(0.018, 0.034, 0.075), col, uReady) * uGain;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Outside {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private layers: typeof LAYERS = [];
  private windX = 0;
  private fall = 0;
  private phase = 0;
  private ready = 0;
  private loaded = 0;
  private disposed = false;
  private uniforms = {
    uFar: { value: null as THREE.Texture | null }, uNear: { value: null as THREE.Texture | null },
    uLayerA: { value: [] as THREE.Vector4[] }, uLayerB: { value: [] as THREE.Vector4[] },
    uPhase: { value: 0 }, uGust: { value: 0 }, uReady: { value: 0 }, uGain: { value: 1.35 }, uSway: { value: 1 },
    uWarm: { value: new THREE.Color() },
  };

  constructor(private ctx: Ctx) {
    const { x0, x1, y0, y1, z } = PANE;
    const material = new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms, defines: { LAYERS: 1 } });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, y1 - y0), material);
    this.mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, z);
    this.mesh.name = 'outside';
    this.fall = Math.random() * 40; this.windX = Math.random() * 40;
    this.setQuality(ctx.quality);
    const loader = new THREE.TextureLoader();
    const load = (file: string, slot: { value: THREE.Texture | null }) => loader.load(assetUrl(`ambience/${file}`), (t) => {
      if (this.disposed) { t.dispose(); return; }
      // Stored square-root encoded linear light, not sRGB; the shader squares it.
      t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = false;
      t.wrapS = THREE.MirroredRepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = 4;
      slot.value = t; this.loaded++;
    }, undefined, () => console.warn(`Window view: ${file} did not load`));
    load('outside.webp', this.uniforms.uFar); load('firs.webp', this.uniforms.uNear);
  }

  setQuality(q: QualityTier): void {
    this.layers = TIERS[q].map((i) => LAYERS[i]);
    this.uniforms.uLayerA.value = this.layers.map((l) => new THREE.Vector4(l.d, l.cell, l.r, l.fill));
    this.uniforms.uLayerB.value = this.layers.map((_, i) => new THREE.Vector4(0, 0, 0, 3 + i * 5));
    this.mesh.material.defines.LAYERS = this.layers.length;
    this.mesh.material.needsUpdate = true;
  }

  update(dt: number): void {
    const u = this.uniforms, calm = this.ctx.reducedMotion, slow = calm ? 0.4 : 1;
    const gust = calm ? 0.15 : gustAt(performance.now() / 1000);
    const wind = 0.05 + 1.15 * gust;
    this.windX += wind * dt * slow; this.fall += dt * slow;
    this.phase = (this.phase + dt * 0.42 * slow) % (Math.PI * 2);
    if (this.loaded === 2) this.ready = Math.min(1, this.ready + dt * 1.4);
    u.uPhase.value = this.phase; u.uGust.value = gust; u.uReady.value = this.ready; u.uSway.value = calm ? 0.3 : 1;
    u.uWarm.value.setRGB(1, 0.46, 0.17).multiplyScalar(this.ctx.fire.intensity);
    for (let i = 0; i < this.layers.length; i++) {
      const l = this.layers[i], b = u.uLayerB.value[i];
      b.x = (this.windX * l.wind) % (PERIOD * l.cell);
      b.y = (this.fall * l.v) % (4 * PERIOD * l.cell);
      b.z = -wind * l.wind / l.v * 0.32;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent();
    this.uniforms.uFar.value?.dispose(); this.uniforms.uNear.value?.dispose();
  }
}
