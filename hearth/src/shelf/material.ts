/**
 * Lighting and materials of everything standing in the bookcase. The two lights (fire glow, picture light) are evaluated
 * inside these materials instead of being scene lights: they cost nothing on the room's pixels, cannot double-light the
 * baked surfaces, and can use occlusion the renderer does not know about (how deep in the case, how wide the gap).
 */
import * as THREE from 'three';
import { CASE, FOIL_METALNESS, FOIL_ROUGHNESS } from './binding';
import { CASE_X0, CASE_X1, ROW_CLEAR, ROW_Y, SPINE_Z } from './layout';

/** Tunables, linear light. */
export const SHELF_LIGHT = {
  /** The hearth is round the corner of the chimney breast; what reaches the books is its glow in the room before it. */
  fireOffset: new THREE.Vector3(-0.15, 0.80, 1.35),
  fireColor: new THREE.Color(1.0, 0.47, 0.17), fireGain: 17,
  lampPosition: new THREE.Vector3(1.35, 2.5, 0.92), shadowFrom: new THREE.Vector3(1.35, 2.68, 1.36), lampTarget: new THREE.Vector3(1.35, 1.66, 0.2),
  lampColor: new THREE.Color(1.0, 0.70, 0.42), lampGain: 5.2,
  ambientWarm: new THREE.Color(0.105, 0.056, 0.028), ambientCool: new THREE.Color(0.012, 0.015, 0.022),
  envIntensity: 0.42,
};

export const INSTANCE_TEXELS = 10;

export function createShelfUniforms() {
  return {
    uFirePos: { value: new THREE.Vector3() }, uFireCol: { value: new THREE.Color() },
    uLampPos: { value: SHELF_LIGHT.lampPosition.clone() }, uLampCol: { value: SHELF_LIGHT.lampColor.clone().multiplyScalar(SHELF_LIGHT.lampGain) },
    uLampMatrix: { value: new THREE.Matrix4() }, uLampShadow: { value: null as THREE.Texture | null },
    uAmbWarm: { value: SHELF_LIGHT.ambientWarm.clone() }, uAmbCool: { value: SHELF_LIGHT.ambientCool.clone() },
    uBooks: { value: null as THREE.Texture | null }, uSpines: { value: null as THREE.Texture | null }, uCovers: { value: null as THREE.Texture | null },
    uSurface: { value: null as THREE.Texture | null },
    uSpineTexel: { value: new THREE.Vector2(1 / 2048, 1 / 2048) },
    uTime: { value: 0 },
  };
}
export type ShelfUniforms = ReturnType<typeof createShelfUniforms>;

const f = (v: number) => v.toFixed(5);

/** Occlusion by the case itself, and the lamp's shadow map. */
const LIGHT_PARS = /* glsl */`
uniform vec3 uFirePos, uFireCol, uLampPos, uLampCol, uAmbWarm, uAmbCool;
uniform mat4 uLampMatrix;
uniform highp sampler2DShadow uLampShadow;
float shelfHeight(float y) { return y - ${f(ROW_Y[0])} - 0.37 * floor((y - ${f(ROW_Y[0] - 0.006)}) / 0.37); }
float lampShadow(vec3 wp, vec3 n) {
  vec4 c = uLampMatrix * vec4(wp + n * 0.0022, 1.0);
  c.xyz /= c.w;
  c.z -= 0.0006;
  if (c.x < 0.0 || c.y < 0.0 || c.x > 1.0 || c.y > 1.0) return 1.0;
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
  float s = 0.0;
  for (int i = 0; i < 8; i++) {
    float k = (float(i) + 0.5) / 8.0, t = float(i) * 2.399963;
    // The lamp is a horizontal strip: its penumbra is much wider sideways.
    vec2 o = r * (sqrt(k) * vec2(cos(t), sin(t)));
    s += texture(uLampShadow, vec3(c.xy + o * vec2(0.0075, 0.0038), c.z));
  }
  return s / 8.0;
}
/** Fraction of the glow that clears the front edges of the case: side panel at left, shelf board below. */
float fireInCase(vec3 wp, vec3 L) {
  float depth = max(0.0, 0.362 - wp.z), run = depth / max(L.z, 0.05);
  float x = wp.x + L.x * run - ${f(CASE_X0)}, y = shelfHeight(wp.y) + L.y * run;
  return mix(1.0, smoothstep(-0.03, 0.05, x) * smoothstep(-0.05, 0.03, y), smoothstep(0.0, 0.03, depth));
}
float caseAO(vec3 wp) {
  float d = max(0.0, ${f(SPINE_Z)} - wp.z), inside = 1.0 - smoothstep(0.33, 0.40, wp.z), h = shelfHeight(wp.y);
  float ao = mix(1.0, 0.34, smoothstep(0.0, 0.24, d));
  ao *= 1.0 - 0.5 * exp(-max(h, 0.0) / 0.011) * inside;
  ao *= 1.0 - 0.42 * exp(-max(${f(ROW_CLEAR)} - h, 0.0) / 0.055) * inside;
  ao *= 1.0 - 0.35 * (exp(-max(wp.x - ${f(CASE_X0)}, 0.0) / 0.05) + exp(-max(${f(CASE_X1)} - wp.x, 0.0) / 0.05)) * inside;
  return ao;
}
`;

const LIGHTS = /* glsl */`
vec3 geometryPosition = -vViewPosition;
vec3 geometryNormal = normal;
vec3 geometryViewDir = normalize(vViewPosition);
vec3 geometryClearcoatNormal = vec3(0.0);
vec3 wN = inverseTransformDirection(normal, viewMatrix);
IncidentLight directLight;
directLight.visible = true;
{
  vec3 to = uFirePos - vWorldS; float d2 = dot(to, to); vec3 L = to * inversesqrt(d2);
  directLight.direction = normalize((viewMatrix * vec4(L, 0.0)).xyz);
  // A glow metres wide wraps a little past the terminator.
  float nl = dot(normal, directLight.direction), wrap = clamp((nl + 0.22) / (1.22 * max(nl, 0.12)), 0.0, 1.8);
  directLight.color = uFireCol * (sFire * fireInCase(vWorldS, L) * mix(1.0, wrap, step(0.0, nl)) / (1.0 + d2));
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
{
  vec3 to = uLampPos - vWorldS; to.x *= 0.35; float d2 = dot(to, to); vec3 L = to * inversesqrt(d2);
  directLight.direction = normalize((viewMatrix * vec4(L, 0.0)).xyz);
  float fall = smoothstep(1.25, 0.35, abs(vWorldS.x - uLampPos.x));
  directLight.color = uLampCol * (sLamp * fall * lampShadow(vWorldS, sGeoN) / (0.25 + 0.75 * sqrt(d2)));
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
}
vec3 iblIrradiance = vec3(0.0);
float warmth = 0.5 + 0.5 * dot(wN, vec3(-0.60, -0.28, 0.75));
vec3 irradiance = PI * mix(uAmbCool, uAmbWarm, warmth * warmth);
// Broad room reflection, so satin cloth and foil are never dead black even before the environment map arrives.
vec3 rW = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
float rk = max(0.0, dot(rW, vec3(-0.66, -0.30, 0.69)));
vec3 radiance = uAmbWarm * (0.45 + 5.0 * pow(rk, 3.0)) + uAmbCool * 1.5;
vec3 clearcoatRadiance = vec3(0.0);
`;

const AO = /* glsl */`
float sOcc = sAO * caseAO(vWorldS);
reflectedLight.indirectDiffuse *= sOcc;
reflectedLight.indirectSpecular *= computeSpecularOcclusion(saturate(dot(geometryNormal, geometryViewDir)), sOcc, material.roughness);
`;

function patch(m: THREE.MeshStandardMaterial, uniforms: ShelfUniforms, key: string, edit: (s: { vertexShader: string; fragmentShader: string }) => void) {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWorldS;\nvarying vec3 vGeoN;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 w = vec4(transformed, 1.0); vec3 gn = objectNormal;
          #ifdef USE_INSTANCING
          w = instanceMatrix * w; gn = mat3(instanceMatrix) * gn;
          #endif
          vWorldS = (modelMatrix * w).xyz; vGeoN = gn; }`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWorldS;\nvarying vec3 vGeoN;\nfloat sAO = 1.0, sFire = 1.0, sLamp = 1.0; vec3 sGeoN;\n${LIGHT_PARS}`)
      .replace('#include <clipping_planes_fragment>', 'sGeoN = normalize(vGeoN);')
      .replace('#include <lights_fragment_begin>', LIGHTS)
      .replace('#include <aomap_fragment>', AO);
    edit(s);
  };
  m.customProgramCacheKey = () => `hearth-shelf-${key}`;
  return m;
}

const BOOK_VERTEX_PARS = /* glsl */`
attribute vec4 aCoef; attribute vec2 aPart;
uniform highp sampler2D uBooks;
flat varying int vId; varying vec3 vLocal; varying vec2 vPart; flat varying vec3 vDims;
varying vec3 vUpV;
vec3 bookPoint(vec3 p, vec4 c, vec3 d) { return vec3(p.x + c.x * d.x + c.w * d.z, p.y + c.y * d.y, p.z + c.z * d.z); }
`;
const BOOK_BEGIN = /* glsl */`
vId = gl_InstanceID;
vDims = texelFetch(uBooks, ivec2(0, gl_InstanceID), 0).xyz;
vec3 transformed = bookPoint(position, aCoef, vDims);
vLocal = transformed; vPart = aPart;
vUpV = normalMatrix * mat3(instanceMatrix) * vec3(0.0, 1.0, 0.0);
`;

const BOOK_PARS = /* glsl */`
uniform highp sampler2D uBooks; uniform sampler2D uSpines, uCovers; uniform highp sampler2DArray uSurface;
uniform vec2 uSpineTexel; uniform float uTime;
flat varying int vId; varying vec3 vLocal; varying vec2 vPart; flat varying vec3 vDims; varying vec3 vUpV;
varying vec3 vObjN;
vec4 bk(int i) { return texelFetch(uBooks, ivec2(i, vId), 0); }
vec3 unpack3(float v) { return vec3(floor(v / 65536.0), floor(mod(v, 65536.0) / 256.0), mod(v, 256.0)) / 255.0; }
float h1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float n1(float x) { float i = floor(x), u = fract(x); u = u * u * (3.0 - 2.0 * u); return mix(h1(i), h1(i + 1.0), u); }
float h2(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) { vec2 i = floor(p), u = fract(p); u = u * u * (3.0 - 2.0 * u); return mix(mix(h2(i), h2(i + vec2(1, 0)), u.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), u.x), u.y); }
/** Paper edges: leaves of about 0.1 mm gathered in signatures, each octave fading out before it aliases. */
float leaves(float z, float seed) {
  float s = 0.0, w = fwidth(z);
  s += (n1(z / 0.0021 + seed * 91.0) - 0.5) * 0.55 * (1.0 - smoothstep(0.0007, 0.0021, w));
  s += (n1(z / 0.0006 + seed * 37.0) - 0.5) * 0.65 * (1.0 - smoothstep(0.0002, 0.0006, w));
  s += (n1(z / 0.00021 + seed * 17.0) - 0.5) * 0.6 * (1.0 - smoothstep(0.00007, 0.00021, w));
  return s;
}
float sRough, sMetal; vec3 sDetail; vec3 sGlint;
`;

const BOOK_SURFACE = /* glsl */`
vec4 b0 = bk(0);
{ vec4 a0 = texelFetch(uBooks, ivec2(1, vId), 0), a1 = bk(2), a2 = bk(3), a4 = bk(7), a5 = bk(8), a6 = bk(9);
  int surf = int(mod(bk(0).w, 8.0) + 0.5);
  float seed = a2.w, v = vLocal.y / vDims.y + 0.5;
  vec3 oN = normalize(vObjN), base = a0.rgb;
  sRough = 0.8; sMetal = 0.0; sDetail = vec3(0.0); sGlint = vec3(0.0);
  int part = int(vPart.x + 0.5);
  float halfT = vDims.z * 0.5, side = step(0.5, abs(oN.z)), front = step(0.0, vLocal.z);
  if (part == ${2}) {
    float lines = leaves(vLocal.z, seed), wave = n2(vec2(vLocal.x * 26.0, vLocal.z * 900.0) + seed * 20.0) - 0.5;
    vec3 paper = unpack3(a6.z); paper *= paper;
    base = paper * (0.80 + 0.36 * lines + 0.10 * wave);
    base *= mix(vec3(0.80, 0.68, 0.50), vec3(1.0), smoothstep(-0.2, 0.45, n2(vLocal.xz * 45.0 + seed * 9.0)));
    float lip = halfT - ${f(CASE.board)} - abs(vLocal.z);
    sAO *= mix(0.45, 1.0, smoothstep(0.0, 0.004, lip));
    sRough = 0.92;
  } else if (part == ${3}) {
    float k = smoothstep(-0.25, 0.25, sin(vLocal.z * 2600.0));
    vec3 c0 = unpack3(a6.x), c1 = unpack3(a6.y);
    base = mix(c0 * c0, c1 * c1, k); sRough = 0.65; sAO *= 0.75;
  } else if (part == ${4}) {
    base = vec3(0.62, 0.55, 0.42) * 0.8; sAO *= 0.4;
  } else {
    // Metric surface coordinates continue round the hinge, so the weave never stretches.
    float isSpine = step(0.5, vPart.x);
    vec2 uv = mix(vec2(front > 0.5 ? vLocal.x : -vLocal.x, vLocal.y), vec2(vLocal.z, vLocal.y), isSpine) + seed * vec2(3.7, 7.3);
    float tile = surf == 0 ? 0.062 : surf == 1 ? 0.10 : surf == 2 ? 0.085 : 0.06;
    vec3 tx = texture(uSurface, vec3(uv / tile, float(surf))).rgb;
    float amt = surf == 0 ? 1.25 : surf == 1 ? 1.15 : surf == 2 ? 1.0 : 0.6, flatness = 1.0 - smoothstep(0.35, 0.8, abs(oN.y));
    sDetail.xy = (tx.xy - 0.502) * 2.0 * amt * flatness;
    float cav = tx.z / 0.588;
    bool leather = surf > 1;
    sRough = (surf == 0 ? 0.86 : surf == 1 ? 0.80 : surf == 2 ? 0.52 : 0.43) * mix(1.0, cav, 0.35);
    // Dye never takes evenly, and hands polish the middle of a leather spine.
    float mottled = n2(uv * 55.0) * 0.6 + n2(uv * 160.0) * 0.4;
    base *= mix(0.86, 1.12, mottled) * mix(1.0, cav, leather ? 0.45 : 0.55);
    // Edge wear at head, tail and corners.
    float edge = min(vDims.y * 0.5 - abs(vLocal.y), isSpine > 0.5 ? 1.0 : vDims.x * 0.5 - vLocal.x);
    float worn = (1.0 - smoothstep(0.0, 0.0035 + 0.006 * mottled, edge)) * smoothstep(0.35, 0.75, n2(uv * 240.0) * 0.5 + mottled * 0.5);
    base = mix(base, base * 1.45 + vec3(0.050, 0.036, 0.022), worn * (leather ? 0.75 : 0.45));

    if (isSpine > 0.5) {
      vec4 r = bk(5);
      vec2 m = r.xy + vec2(clamp(vLocal.z / vDims.z + 0.5, 0.004, 0.996), 1.0 - clamp(v, 0.001, 0.999)) * r.zw;
      vec3 k = texture(uSpines, m).rgb;
      vec3 kx = texture(uSpines, m + vec2(uSpineTexel.x, 0.0)).rgb - texture(uSpines, m - vec2(uSpineTexel.x, 0.0)).rgb;
      vec3 ky = texture(uSpines, m - vec2(0.0, uSpineTexel.y)).rgb - texture(uSpines, m + vec2(0.0, uSpineTexel.y)).rgb;
      float mpt = vDims.y / (r.w / uSpineTexel.y);
      vec2 slope = vec2(kx.b, ky.b) * 0.0042 - vec2(kx.r, ky.r) * 0.00016 + vec2(kx.g, ky.g) * 0.0002;
      sDetail.xy = sDetail.xy * mix(1.0, 0.45, k.r) - slope / (2.0 * mpt);
      float onLabel = smoothstep(0.3, 0.7, k.g), foil = mix(a0.w, a1.w, onLabel);
      vec4 li = bk(4);
      base = mix(base, a2.rgb * mix(0.85, 1.1, mottled), k.g);
      if (k.g > 0.02) sRough = mix(sRough, 0.5, k.g);
      // Gilding rubs off the high points of the weave first.
      // Thin dark strokes on pale cloth lose weight when averaged in linear light; give it back.
      vec3 inkC = mix(a1.rgb, li.rgb, onLabel);
      float cover = dot(inkC, vec3(0.33)) < dot(base, vec3(0.33)) ? pow(k.r, 0.5) : smoothstep(0.0, 0.82, k.r);
      float take = cover * mix(1.0, smoothstep(0.05, 0.40, n2(uv * 420.0) * 0.55 + cav * 0.45), 0.42 * foil);
      base = mix(base, inkC, take);
      sMetal = take * foil * ${f(FOIL_METALNESS)};
      sRough = mix(sRough, mix(0.7, ${f(FOIL_ROUGHNESS)} + 0.12 * n2(uv * 90.0), foil), take);
      float sweep = a5.w;
      if (sweep > 0.0) { float q = (1.0 - v) - sweep * 1.5 + 0.25; sGlint = inkC * take * exp(-q * q * 90.0) * 2.4; }
      // The valley between two rounded spines.
      float s = abs(vLocal.z) / halfT, g = front > 0.5 ? mix(a4.x, a4.y, v) : mix(a4.z, a4.w, v), top = front > 0.5 ? a5.y : a5.z;
      float near = (1.0 - smoothstep(0.003, 0.045, g)) * (1.0 - smoothstep(top - 0.004, top + 0.012, vWorldS.y)), s4 = s * s * s * s;
      sAO *= 1.0 - 0.86 * near * s4 * s; sFire *= 1.0 - 0.80 * near * s4; sLamp *= 1.0 - 0.72 * near * s4 * s;
    } else {
      vec4 r = bk(6);
      float x0 = -vDims.x * 0.5 + ${f(CASE.bulge)} * vDims.z + ${f(CASE.hingeAt + CASE.hingeWidth * 0.6)};
      if (r.z > 0.0 && front > 0.5 && oN.z > 0.6 && vLocal.x > x0) {
        vec2 c = vec2((vLocal.x - x0) / (vDims.x * 0.5 - x0), 1.0 - v);
        vec3 art = texture(uCovers, r.xy + clamp(c, 0.0, 1.0) * r.zw).rgb;
        float lift = smoothstep(0.0, 0.0008, vLocal.x - x0);
        base = mix(base, art * mix(0.92, 0.97, mottled), lift) * mix(0.6, 1.0, smoothstep(0.0, 0.0016, abs(vLocal.x - x0)));
        base = mix(base, base * 0.9 + 0.05, worn * 0.8);
        sDetail.xy *= 0.35; sRough = mix(0.62, 0.54, mottled);
      }
      sAO *= mix(0.62, 1.0, smoothstep(0.0, 0.0032, abs(vLocal.x - (x0 - ${f(CASE.hingeWidth * 0.6)}))));
    }
  }
  // Slot between neighbours: visible sky falls with depth over gap, unless this point rises above the neighbour.
  if (part != ${1}) {
    float depth = max(0.0, ${f(SPINE_Z + 0.004)} - vWorldS.z);
    if (side > 0.5 && part != ${2}) {
      float g = vLocal.z > 0.0 ? mix(a4.x, a4.y, v) : mix(a4.z, a4.w, v), top = vLocal.z > 0.0 ? a5.y : a5.z;
      float open = smoothstep(top - 0.002, top + 0.02, vWorldS.y);
      float vis = g / sqrt(g * g + depth * depth + 1e-6), reach = g * 1.1 + 0.001;
      vis = max(vis, open * 0.65);
      sAO *= vis; sLamp *= mix(0.25 + 0.75 * vis, 1.0, open);
      sFire *= max(1.0 - smoothstep(0.55 * reach, 1.7 * reach, depth), open * 0.6);
    } else if (abs(oN.y) > 0.5) {
      float g = max(a5.x, 0.001);
      sAO *= mix(0.5, 1.0, g / sqrt(g * g + depth * depth));
    }
  }
  diffuseColor.rgb = min(base, vec3(0.86));
}
`;

export function createBookMaterial(uniforms: ShelfUniforms) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  return patch(m, uniforms, 'book', (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${BOOK_VERTEX_PARS}\nvarying vec3 vObjN;`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = objectNormal;')
      .replace('#include <begin_vertex>', BOOK_BEGIN);
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${BOOK_PARS}`)
      .replace('#include <map_fragment>', BOOK_SURFACE)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(sRough, 0.16, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = sMetal;')
      .replace('#include <normal_fragment_maps>', `
        { vec3 up = normalize(vUpV), T = cross(up, normal); float l = length(T);
          if (l > 0.2) { T /= l; normal = normalize(normal + T * sDetail.x + cross(normal, T) * sDetail.y); } }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += sGlint;');
  });
}

/** Depth-only twin of the book material for the lamp's shadow map. */
export function createBookDepthMaterial(uniforms: ShelfUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: { uBooks: uniforms.uBooks },
    vertexShader: /* glsl */`
      attribute vec4 aCoef; uniform highp sampler2D uBooks;
      void main() { vec3 d = texelFetch(uBooks, ivec2(0, gl_InstanceID), 0).xyz;
        vec3 p = vec3(position.x + aCoef.x * d.x + aCoef.w * d.z, position.y + aCoef.y * d.y, position.z + aCoef.z * d.z);
        gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0); }`,
    fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }',
    colorWrite: false, side: THREE.DoubleSide,
  });
}

/** Ornaments (atlas-textured) and brass stands (aBrass = 1). */
export function createPropMaterial(uniforms: ShelfUniforms, maps: { map: THREE.Texture; normalMap: THREE.Texture; arm: THREE.Texture }) {
  const m = new THREE.MeshStandardMaterial({ map: maps.map, normalMap: maps.normalMap, roughnessMap: maps.arm, metalnessMap: maps.arm, roughness: 1, metalness: 1 });
  return patch(m, uniforms, 'prop', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aBrass; varying float vBrass;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBrass = aBrass;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nvarying float vBrass;')
      .replace('#include <map_fragment>', '#include <map_fragment>\n// Pale marble and china would otherwise outshine the covers.\ndiffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.62, smoothstep(0.25, 0.7, diffuseColor.g)), vec3(0.70, 0.47, 0.20), vBrass);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(0.2, mix(roughnessFactor, 0.30, vBrass));')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 1.0, vBrass);\nsAO *= mix(texelRoughness.r, 1.0, vBrass);')
      .replace('#include <normal_fragment_maps>', 'vec3 flatN = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(normal, flatN, vBrass));');
  });
}

/** Darkens the baked case where books block light: contact shadow, bounce lost behind the books, and the lamp's cast shadow. */
export function createCatcherMaterial(uniforms: ShelfUniforms, occlusion: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uOcc: { value: occlusion } },
    vertexShader: /* glsl */`
      attribute vec2 aOcc; varying vec2 vOcc; varying vec3 vWorldS; varying vec3 vN;
      void main() { vOcc = aOcc; vWorldS = (modelMatrix * vec4(position, 1.0)).xyz; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`
      #include <common>
      varying vec2 vOcc; varying vec3 vWorldS; varying vec3 vN; uniform sampler2D uOcc;
      ${LIGHT_PARS}
      void main() {
        float occ = texture2D(uOcc, vOcc).r, shade = 1.0 - lampShadow(vWorldS, vN);
        float a = 1.0 - (1.0 - occ) * (1.0 - 0.42 * shade * smoothstep(0.02, 0.25, occ));
        gl_FragColor = vec4(0.004, 0.002, 0.001, a);
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
}
