import * as THREE from 'three';

export interface LightmapPair { fire: THREE.Texture; amb: THREE.Texture; }

/** Uniforms shared by every baked material, so one write per frame drives the whole room. */
export interface RoomUniforms {
  uFire: { value: THREE.Color };
  uFirePos: { value: THREE.Vector3 };
  uEnvScale: { value: number };
}

export interface BakedParams {
  map?: THREE.Texture | null;
  nr?: THREE.Texture | null;
  metalMap?: THREE.Texture | null;
  metalness?: number;
  roughness?: number;
  roughBias?: number;
  normalScale?: number;
  /** Fresnel-tinted fuzz for velvet and wool. */
  fuzz?: number;
  /** Dielectric specular multiplier; soot and raw stone barely reflect. */
  spec?: number;
  alphaTest?: number;
  doubleSided?: boolean;
  lm: LightmapPair;
}

/** Rest position of the baked flame centre; the bake is only exact here. */
export const FIRE_REST = new THREE.Vector3(-0.75, 0.42, 0.2);

const PARS = /* glsl */`
varying vec2 vLm;
varying vec3 vWorld;
uniform sampler2D tFire;
uniform sampler2D tAmb;
uniform vec3 uFire;
uniform vec3 uFirePos;
uniform float uEnvScale;
uniform float uRoughBias;
uniform float uFuzz;
uniform float uSpec;
// Candles left, candles right, oil lamp, picture light: position and baked strength (irradiance/pi at 1 m).
const vec4 KEYS[4] = vec4[4](vec4(-1.39, 1.70, 0.57, 0.0128), vec4(-0.10, 1.72, 0.585, 0.0193), vec4(1.66, 0.83, 0.74, 0.065), vec4(1.35, 2.36, 0.56, 0.6));
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
const vec3 FIRE_REST = vec3(${FIRE_REST.toArray().map((v) => v.toFixed(3)).join(', ')});
// Lightmaps are log2(300x+1)/log2(3601).
vec3 lmDecode(vec3 v) { return (exp2(v * 11.8142) - 1.0) * (1.0 / 300.0); }
// Intersects the reflection ray with the room box so highlights sit where the fire, lamp and window really are.
vec3 boxProject(vec3 r) {
  const vec3 lo = vec3(-3.2, 0.0, -0.1), hi = vec3(3.2, 2.7, 5.2), probe = vec3(0.3, 1.2, 1.6);
  vec3 q = max(((mix(lo, hi, step(0.0, r))) - vWorld) / (abs(r) + 1e-5) * sign(r + 1e-6), 0.0);
  return vWorld + r * min(min(q.x, q.y), q.z) - probe;
}
`;

const NORMAL = /* glsl */`
vec3 geomN = normal;
#ifdef BAKED_NR
  vec3 mapN; mapN.xy = (texture2D(normalMap, vNormalMapUv).xy * 2.0 - 1.0) * normalScale;
  mapN.z = sqrt(max(0.05, 1.0 - dot(mapN.xy, mapN.xy)));
  normal = normalize(tbn * mapN);
#endif
`;

const LIGHTS = /* glsl */`
material.specularColor *= mix(uSpec, 1.0, metalnessFactor);
material.specularF90 *= mix(uSpec, 1.0, metalnessFactor);
vec3 geometryPosition = -vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = normalize(vViewPosition);
vec3 geometryClearcoatNormal = vec3(0.0);

// Half a code value of noise turns 8-bit contour lines on dark plaster into imperceptible grain.
float ign = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
vec3 lmF = lmDecode(max(texture2D(tFire, vLm).rgb + ign, 0.0));
vec3 lmA = lmDecode(max(texture2D(tAmb, vLm).rgb - ign, 0.0));

// Fire: scanned relief catches the light because we re-weight the baked irradiance by N.L of the shading normal.
vec3 toRest = FIRE_REST - vWorld;
vec3 toFire = uFirePos - vWorld;
float d2 = dot(toFire, toFire), r2 = dot(toRest, toRest);
vec3 Lw = toFire * inversesqrt(d2);
vec3 Lv = (viewMatrix * vec4(Lw, 0.0)).xyz;
float gl = dot(geomN, Lv), nl = dot(normal, Lv);
float open = 0.9 * max(dot(inverseTransformDirection(geomN, viewMatrix), toRest * inversesqrt(r2)), 0.0) / (r2 + 0.05);
float vis = clamp(dot(lmF, LUMA) / (open + 0.004) - 0.12, 0.0, 1.0);
float wrap = mix(0.9, 0.22, vis);
float relief = clamp((max(nl, 0.0) + wrap) / (max(gl, 0.0) + wrap), 0.25, 2.2);
float sway = mix(1.0, clamp((r2 + 0.03) / (d2 + 0.03), 0.7, 1.4), vis);
vec3 fireE = lmF * uFire * relief * sway;

// Ambient: same re-weighting against the four practical lamps, capped by what the bake says actually arrives.
// The remainder is bounce with no single direction, so it leans on a high frontal key.
float keyG = 0.0, keyN = 0.0;
vec3 keyL = vec3(0.0);
vec3 Ng = inverseTransformDirection(geomN, viewMatrix), Nw = inverseTransformDirection(normal, viewMatrix);
for (int i = 0; i < 4; i++) {
  vec3 k = KEYS[i].xyz - vWorld;
  float k2 = dot(k, k) + 0.002;
  k *= inversesqrt(k2);
  float w = KEYS[i].w / k2 * (i == 3 ? max(dot(k, vec3(0.0, 0.958, 0.287)), 0.0) : 1.0);
  keyG += w * max(dot(Ng, k), 0.0);
  float wn = w * max(dot(Nw, k) * 0.92 + 0.08, 0.0);
  keyN += wn;
  keyL += wn * k;
}
float lumA = dot(lmA, LUMA);
float share = 0.88 * min(keyG, lumA) / (lumA + 1e-4);
float side = clamp((dot(Nw, vec3(0.18, 0.62, 0.76)) + 1.15) / (dot(Ng, vec3(0.18, 0.62, 0.76)) + 1.15), 0.4, 1.7);
float reliefA = mix(side, clamp(keyN / (keyG + 1e-4), 0.12, 2.6), share);
vec3 ambE = lmA * reliefA;
vec3 bakedE = fireE + ambE;

vec3 irradiance = bakedE * PI;
vec3 iblIrradiance = vec3(0.0);
vec3 radiance = vec3(0.0);
vec3 clearcoatRadiance = vec3(0.0);

// Fire glint: a glowing volume, not a point, so aim at the closest part of it and widen the lobe.
// Its strength comes from the baked irradiance, which carries the shadows and the exposure shoulder with it.
{
  vec3 R = reflect(-geometryViewDir, normal);
  vec3 F = toFire; vec3 Rw = inverseTransformDirection(R, viewMatrix);
  vec3 c2r = dot(F, Rw) * Rw - F;
  vec3 P = F + c2r * clamp(0.17 * inversesqrt(max(dot(c2r, c2r), 1e-5)), 0.0, 1.0);
  float pd2 = dot(P, P);
  IncidentLight L; L.visible = true; L.direction = (viewMatrix * vec4(P * inversesqrt(pd2), 0.0)).xyz;
  float a = pow2(material.roughness); float aw = min(1.0, a + 0.17 / (2.0 * sqrt(pd2)));
  float energy = (a * a) / (aw * aw);
  float NoL = saturate(dot(normal, L.direction));
  reflectedLight.directSpecular += NoL * BRDF_GGX(L.direction, geometryViewDir, normal, material) * energy * lmF * uFire * (PI * vis * smoothstep(0.0, 0.3, gl) / max(gl, 0.18));
  if (share > 0.01) {
    vec3 K = normalize((viewMatrix * vec4(keyL, 0.0)).xyz);
    reflectedLight.directSpecular += saturate(dot(normal, K)) * BRDF_GGX(K, geometryViewDir, normal, material) * lmA * (0.7 * PI * share / max(dot(geomN, K), 0.2));
  }
}
`;

const ENV = /* glsl */`
#ifdef USE_ENVMAP
{
  vec3 rv = reflect(-geometryViewDir, normal);
  rv = normalize(mix(rv, normal, material.roughness * material.roughness));
  vec3 rw = boxProject(inverseTransformDirection(rv, viewMatrix));
  vec3 e = textureCubeUV(envMap, rw, material.roughness).rgb * envMapIntensity * uEnvScale;
  // The probe sees the open room; scale by how much light actually reaches this texel.
  vec3 pe = textureCubeUV(envMap, inverseTransformDirection(normal, viewMatrix), 1.0).rgb;
  float occ = clamp(dot(bakedE, LUMA) / (dot(pe, LUMA) + 0.004), 0.0, 1.0);
  radiance += e * mix(occ, sqrt(occ), 0.5 * (1.0 - material.roughness));
}
#endif
if (uFuzz > 0.0) {
  float rim = pow(1.0 - saturate(dot(normal, geometryViewDir)), 3.0);
  reflectedLight.indirectDiffuse += bakedE * mix(vec3(0.25), sqrt(diffuseColor.rgb), 0.7) * rim * uFuzz;
}
`;

export function bakedMaterial(p: BakedParams, u: RoomUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    map: p.map ?? null,
    normalMap: p.nr ?? null,
    metalnessMap: p.metalMap ?? null,
    metalness: p.metalMap ? 1 : p.metalness ?? 0,
    roughness: p.roughness ?? 1,
    vertexColors: true,
    alphaTest: p.alphaTest ?? 0,
    side: p.doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  m.normalScale.setScalar(p.normalScale ?? 1);
  if (p.nr) Object.assign(((m as any).defines ??= {}), { BAKED_NR: '' });
  const own = { tFire: { value: p.lm.fire }, tAmb: { value: p.lm.amb }, uRoughBias: { value: p.roughBias ?? 0 }, uFuzz: { value: p.fuzz ?? 0 }, uSpec: { value: p.spec ?? 1 } };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, own);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 uv1;\nvarying vec2 vLm;\nvarying vec3 vWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvLm = uv1;\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <clipping_planes_pars_fragment>', PARS)
      .replace('#include <color_fragment>', 'diffuseColor.rgb *= 2.0 * vColor.rgb * vColor.rgb;')
      .replace('#include <roughnessmap_fragment>', p.nr
        ? 'float roughnessFactor = clamp(roughness * texture2D(normalMap, vNormalMapUv).b + uRoughBias, 0.08, 1.0);'
        : 'float roughnessFactor = roughness;')
      .replace('#include <normal_fragment_maps>', NORMAL)
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <lights_fragment_maps>', ENV);
  };
  m.customProgramCacheKey = () => `room-baked-${p.nr ? 1 : 0}`;
  return m;
}
