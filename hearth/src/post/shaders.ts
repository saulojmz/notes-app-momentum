const HEAD = /* glsl */ `precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUv;
layout(location = 0) out vec4 outColor;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

export const VERT = /* glsl */ `in vec3 position;
out vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

/** Half-res 1/z. Reciprocal depth is linear in screen space on any plane, which is what makes the AO filters halo-free. */
export const INV_DEPTH = HEAD + /* glsl */ `
uniform sampler2D tDepth;
uniform vec2 uNearFar;
void main() {
  ivec2 size = textureSize(tDepth, 0);
  float d = texelFetch(tDepth, ivec2(vUv * vec2(size)), 0).r;
  float n = uNearFar.x, f = uNearFar.y;
  outColor = vec4(d >= 1.0 ? 0.0 : mix(1.0 / n, 1.0 / f, d), 0.0, 0.0, 1.0);
}
`;

/** Ground-truth AO (Jimenez et al. 2016), half-res. Output: r = visibility, g = 1/z. */
export const GTAO = HEAD + /* glsl */ `
uniform sampler2D tInvZ;
uniform vec2 uTan;      // tan(fov/2) * (aspect, 1)
uniform float uRadius;  // metres
const float PI = 3.14159265;

vec3 viewPos(ivec2 p, vec2 size) {
  float iz = texelFetch(tInvZ, p, 0).r;
  vec2 ndc = (vec2(p) + 0.5) / size * 2.0 - 1.0;
  return vec3(ndc * uTan, -1.0) / max(iz, 1e-3);
}
vec3 nearer(vec3 a, vec3 b) { return abs(a.z) < abs(b.z) ? a : b; }

void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  ivec2 isz = textureSize(tInvZ, 0);
  vec2 size = vec2(isz);
  float iz = texelFetch(tInvZ, ip, 0).r;
  if (iz < 0.04) { outColor = vec4(1.0, iz, 0.0, 1.0); return; }
  vec3 P = viewPos(ip, size);
  ivec2 hi = isz - 1;
  // At the frame border a clamped neighbour would give a zero vector, so step inwards on both sides instead.
  ivec2 bp = clamp(ip, ivec2(1), hi - 1);
  vec3 Pn = viewPos(bp, size);
  vec3 dx = nearer(viewPos(bp + ivec2(1, 0), size) - Pn, Pn - viewPos(bp - ivec2(1, 0), size));
  vec3 dy = nearer(viewPos(bp + ivec2(0, 1), size) - Pn, Pn - viewPos(bp - ivec2(0, 1), size));
  vec3 N = normalize(cross(dx, dy));
  vec3 V = normalize(-P);
  if (dot(N, V) < 0.0) N = -N;

  float rpx = uRadius * iz * 0.5 * size.y / uTan.y;
  rpx = min(rpx, size.y * 0.16);
  if (rpx < 1.5) { outColor = vec4(1.0, iz, 0.0, 1.0); return; }

  // 4x4 interleaved pattern: the 2x4-tap separable denoise integrates every one of its 16 states.
  ivec2 t = ip & 3;
  float n1 = float((((t.x + t.y) & 3) << 2) + t.x) / 16.0;
  float n2 = float((t.y - t.x) & 3) / 4.0 + 0.125;

  float vis = 0.0;
  for (int s = 0; s < SLICES; s++) {
    float phi = PI * (float(s) + n1) / float(SLICES);
    vec3 dir = vec3(cos(phi), sin(phi), 0.0);
    vec3 ortho = dir - dot(dir, V) * V;
    vec3 axis = normalize(cross(ortho, V));
    vec3 pn = N - axis * dot(N, axis);
    float pl = length(pn);
    float cn = clamp(dot(pn, V) / max(pl, 1e-4), 0.0, 1.0);
    float n = sign(dot(ortho, pn)) * acos(cn);
    float lowA = cos(n + PI * 0.5), lowB = cos(n - PI * 0.5);
    float hA = lowA, hB = lowB;
    for (int j = 0; j < STEPS; j++) {
      float r = (float(j) + n2) / float(STEPS);
      vec2 o = dir.xy * (r * r * rpx + 1.0);
      ivec2 io = ivec2(round(o));
      ivec2 qa = ip + io, qb = ip - io;
      // Off-screen samples carry no information, so they must not occlude.
      if (all(greaterThanEqual(qa, ivec2(0))) && all(lessThanEqual(qa, hi))) {
        vec3 d = viewPos(qa, size) - P; float l = length(d);
        float w = clamp((1.0 - l / uRadius) * 1.6, 0.0, 1.0);
        hA = max(hA, mix(lowA, dot(d, V) / max(l, 1e-5), w));
      }
      if (all(greaterThanEqual(qb, ivec2(0))) && all(lessThanEqual(qb, hi))) {
        vec3 d = viewPos(qb, size) - P; float l = length(d);
        float w = clamp((1.0 - l / uRadius) * 1.6, 0.0, 1.0);
        hB = max(hB, mix(lowB, dot(d, V) / max(l, 1e-5), w));
      }
    }
    float a = acos(clamp(hA, -1.0, 1.0)), b = -acos(clamp(hB, -1.0, 1.0));
    float sn = sin(n);
    vis += pl * ((cn + 2.0 * a * sn - cos(2.0 * a - n)) + (cn + 2.0 * b * sn - cos(2.0 * b - n))) * 0.25;
  }
  vis /= float(SLICES);
  outColor = vec4(vis >= 0.0 ? min(vis, 1.0) : 1.0, iz, 0.0, 1.0);
}
`;

export const AO_BLUR = HEAD + /* glsl */ `
uniform sampler2D tAo;
uniform ivec2 uDir;
void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  ivec2 hi = textureSize(tAo, 0) - 1;
  vec2 c = texelFetch(tAo, ip, 0).rg;
  float zp = texelFetch(tAo, min(ip + uDir, hi), 0).g - c.g;
  float zm = c.g - texelFetch(tAo, max(ip - uDir, ivec2(0)), 0).g;
  float slope = abs(zp) < abs(zm) ? zp : zm;
  float sum = c.r, wsum = 1.0;
  for (int i = -4; i <= 4; i++) {
    if (i == 0) continue;
    ivec2 q = ip + uDir * i;
    if (any(lessThan(q, ivec2(0))) || any(greaterThan(q, hi))) continue;
    vec2 s = texelFetch(tAo, q, 0).rg;
    float err = abs(s.g - (c.g + slope * float(i))) / max(c.g, 1e-3);
    float w = exp(-float(i * i) * 0.1) * clamp(1.0 - err * 45.0, 0.0, 1.0);
    sum += s.r * w; wsum += w;
  }
  outColor = vec4(sum / wsum, c.g, 0.0, 1.0);
}
`;

/** Clamp, HDR-aware edge AA, AO, circle of confusion. rgb = clean linear room, a = CoC radius (fraction of height * 100). */
export const RESOLVE = HEAD + /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tAo;
uniform vec2 uNearFar;
uniform vec3 uAo;        // intensity, power, local contrast
uniform vec2 uAoProtect;
uniform vec3 uCoc;       // home aperture, focus dioptre, reading radius
uniform float uDebugAo;

vec4 fetchc(ivec2 p) {
  vec4 c = texelFetch(tColor, clamp(p, ivec2(0), textureSize(tColor, 0) - 1), 0);
  if (!(c.r >= 0.0 && c.r < 6e4)) c.r = 0.0;
  if (!(c.g >= 0.0 && c.g < 6e4)) c.g = 0.0;
  if (!(c.b >= 0.0 && c.b < 6e4)) c.b = 0.0;
  c.rgb = min(c.rgb, vec3(48.0));
  return c;
}
// Perceptual-ish range compression so one HDR texel cannot dominate an edge.
vec3 squash(vec3 c) { return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 unsquash(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); }
float edgeLuma(vec3 c) { return sqrt(luma(c)); }

void main() {
  ivec2 ip = ivec2(gl_FragCoord.xy);
  vec4 src = fetchc(ip);
  vec3 col = src.rgb;

  vec3 M = squash(col);
  vec3 nw = squash(fetchc(ip + ivec2(-1, 1)).rgb), ne = squash(fetchc(ip + ivec2(1, 1)).rgb);
  vec3 sw = squash(fetchc(ip + ivec2(-1, -1)).rgb), se = squash(fetchc(ip + ivec2(1, -1)).rgb);
  vec3 n = squash(fetchc(ip + ivec2(0, 1)).rgb), s = squash(fetchc(ip + ivec2(0, -1)).rgb);
  vec3 e = squash(fetchc(ip + ivec2(1, 0)).rgb), w = squash(fetchc(ip + ivec2(-1, 0)).rgb);
  vec3 ring = ((n + s + e + w) * 2.0 + nw + ne + sw + se) / 12.0;
  float lM = edgeLuma(M), lN = edgeLuma(n), lS = edgeLuma(s), lE = edgeLuma(e), lW = edgeLuma(w);
  float lNW = edgeLuma(nw), lNE = edgeLuma(ne), lSW = edgeLuma(sw), lSE = edgeLuma(se);
  float lo = min(lM, min(min(min(lN, lS), min(lE, lW)), min(min(lNW, lNE), min(lSW, lSE))));
  float hi = max(lM, max(max(max(lN, lS), max(lE, lW)), max(max(lNW, lNE), max(lSW, lSE))));
  // MSAA resolves in linear light, so its edges go jagged only where one side is far brighter than the display.
  // A round kernel mends those; anything directional would turn sparks and snowflakes into little crosses.
  float hdr = smoothstep(0.55, 0.75, hi) * smoothstep(0.15, 0.4, hi - lo);
  // Elsewhere: gentle local contrast, held inside the neighbourhood's own range so it cannot ring,
  // and backing off from strong contrast so that it never eats the soft shoulder of a tiny bright dot.
  float lR = edgeLuma(ring);
  float lT = clamp(lM + (lM - lR) * uAo.z * (1.0 - smoothstep(0.12, 0.3, hi - lo)), lo, hi);
  vec3 crisp = M * min((lT * lT) / max(lM * lM, 1e-6), 2.0);
  col = unsquash(min(mix(crisp, mix(M, ring, 0.5), hdr), vec3(0.98)));

  float dz = texelFetch(tDepth, ip, 0).r;
  float iz = dz >= 1.0 ? 0.0 : mix(1.0 / uNearFar.x, 1.0 / uNearFar.y, dz);

  // Depth-aware upsample of the half-res AO.
  vec2 as = vec2(textureSize(tAo, 0));
  vec2 ap = vUv * as - 0.5;
  ivec2 a0 = ivec2(floor(ap));
  vec2 f = ap - vec2(a0);
  float ao = 0.0, wsum = 1e-5;
  for (int i = 0; i < 4; i++) {
    ivec2 o = ivec2(i & 1, i >> 1);
    vec2 s = texelFetch(tAo, clamp(a0 + o, ivec2(0), ivec2(as) - 1), 0).rg;
    vec2 bl = mix(1.0 - f, f, vec2(o));
    float w = (bl.x * bl.y + 0.02) / (1e-3 + abs(s.g - iz) / max(iz, 1e-3));
    ao += s.r * w; wsum += w;
  }
  ao = pow(clamp(ao / wsum, 0.0, 1.0), uAo.y);
  // Multi-bounce fit for a mid-brown room keeps corners from going chalky black.
  vec3 alb = vec3(0.42, 0.32, 0.24);
  vec3 A = 2.0404 * alb - 0.3324, B = -4.7951 * alb + 0.6417, C = 2.7552 * alb + 0.6903;
  vec3 aoc = max(vec3(ao), ((ao * A + B) * ao + C) * ao);
  // Additively blended things (flames, halos) push target alpha above one, which tells us to leave them alone.
  // Scaled by brightness too, or the empty corners of a flame card would show up as a rectangle without AO.
  float sl = luma(src.rgb);
  float protect = smoothstep(uAoProtect.x, uAoProtect.y, sl);
  protect = max(protect, clamp((src.a - 1.0) * 6.0, 0.0, 1.0) * smoothstep(0.04, 0.4, sl));
  aoc = mix(vec3(1.0), aoc, uAo.x * (1.0 - protect));
  col *= aoc;
  if (uDebugAo > 0.5) col = aoc * 0.8;

  float coc = max(uCoc.x * abs(uCoc.y - iz), uCoc.z * clamp(1.12 - 0.56 * iz, 0.0, 1.0));
  outColor = vec4(col, min(coc, 0.05) * 100.0);
}
`;

/** Area-filtered reduction to the fixed-size working image. */
export const DOWN_WORK = HEAD + /* glsl */ `
uniform sampler2D tMap;
uniform vec2 uTexel; // working-image texel
void main() {
  vec4 s = vec4(0.0);
  for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++)
    s += texture(tMap, vUv + ((vec2(x, y) + 0.5) * 0.25 - 0.5) * uTexel * 1.25);
  outColor = s / 16.0;
}
`;

export const BLOOM_DOWN = HEAD + /* glsl */ `
uniform sampler2D tMap;
uniform vec2 uTexel; // source texel
uniform vec2 uThreshold;
vec3 S(float x, float y) { return texture(tMap, vUv + vec2(x, y) * uTexel).rgb; }
#ifdef FIRST
vec3 bright(vec3 c) {
  float l = max(luma(c), max(c.r, c.b) * 0.5);
  float k = clamp((l - uThreshold.x + uThreshold.y) / (2.0 * uThreshold.y), 0.0, 1.0);
  float soft = k * k * uThreshold.y;
  return min(c, vec3(24.0)) * max(soft, l - uThreshold.x) / max(l, 1e-4);
}
#else
#define bright(c) (c)
#endif
void main() {
  vec3 a = S(-2., 2.), b = S(0., 2.), c = S(2., 2.), d = S(-2., 0.), e = S(0., 0.), f = S(2., 0.);
  vec3 g = S(-2., -2.), h = S(0., -2.), i = S(2., -2.), j = S(-1., 1.), k = S(1., 1.), l = S(-1., -1.), m = S(1., -1.);
  vec3 q0 = (j + k + l + m) * 0.25, q1 = (a + b + d + e) * 0.25, q2 = (b + c + e + f) * 0.25, q3 = (d + e + g + h) * 0.25, q4 = (e + f + h + i) * 0.25;
  outColor = vec4(bright(q0) * 0.5 + (bright(q1) + bright(q2) + bright(q3) + bright(q4)) * 0.125, 1.0);
}
`;

export const BLOOM_UP = HEAD + /* glsl */ `
uniform sampler2D tFine;
uniform sampler2D tCoarse;
uniform vec2 uTexel; // coarse texel
uniform vec3 uFine;
uniform vec3 uCoarse;
void main() {
  vec3 s = texture(tCoarse, vUv).rgb * 4.0;
  s += (texture(tCoarse, vUv + vec2(uTexel.x, 0.)).rgb + texture(tCoarse, vUv - vec2(uTexel.x, 0.)).rgb
      + texture(tCoarse, vUv + vec2(0., uTexel.y)).rgb + texture(tCoarse, vUv - vec2(0., uTexel.y)).rgb) * 2.0;
  s += texture(tCoarse, vUv + uTexel).rgb + texture(tCoarse, vUv - uTexel).rgb
     + texture(tCoarse, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture(tCoarse, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
  outColor = vec4(texture(tFine, vUv).rgb * uFine + s / 16.0 * uCoarse, 1.0);
}
`;

/** Disc gather. Weighting by brightness (normalised) turns small highlights into flat discs without adding energy to big ones. */
export const BOKEH = HEAD + /* glsl */ `
uniform sampler2D tMap;
uniform vec2 uTaps[TAPS];
uniform vec2 uTexel;
uniform float uHeight; // px
uniform float uBoost;
uniform float uCatEye;
void main() {
  vec4 c = texture(tMap, vUv);
  float R = c.a * 0.01 * uHeight;
  if (R < 0.35) { outColor = c; return; }
  vec2 lens = (vUv - 0.5) * 2.0 * uCatEye;
  vec3 sum = vec3(0.0); float w = 0.0, aa = 1.5 / max(R, 1.5);
  for (int i = 0; i < TAPS; i++) {
    vec2 t = uTaps[i];
    vec4 s = texture(tMap, vUv + t * R * uTexel);
    float r = length(t) * R;
    float k = clamp(s.a * 0.01 * uHeight - r + 1.5, 0.0, 1.0);
    k *= 1.0 - smoothstep(1.0 - aa, 1.0 + aa * 0.25, length(t + lens));
    float l = luma(s.rgb);
    k *= 1.0 + uBoost * l * l / (1.0 + 0.35 * l * l);
    sum += s.rgb * k; w += k;
  }
  outColor = vec4(w > 1e-3 ? sum / w : c.rgb, c.a);
}
`;

/** Closes the gaps between gather taps. */
export const BOKEH_FILL = HEAD + /* glsl */ `
uniform sampler2D tMap;
uniform vec2 uTexel;
uniform float uHeight;
uniform float uSpacing; // tap spacing relative to R
void main() {
  vec4 c = texture(tMap, vUv);
  float r = c.a * 0.01 * uHeight * uSpacing;
  vec3 s = c.rgb * 2.0;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * 0.785398 + 0.39;
    s += texture(tMap, vUv + vec2(cos(a), sin(a)) * r * uTexel * ((i & 1) == 0 ? 1.0 : 0.6)).rgb;
  }
  outColor = vec4(s / 10.0, c.a);
}
`;

export const GRADE = HEAD + /* glsl */ `
uniform sampler2D tRoom;
uniform sampler2D tBlur;
uniform sampler2D tBloom;
uniform sampler2D tOverlay;
uniform sampler2D tBlue;
uniform sampler2D tGrain;
uniform vec2 uResolution;
uniform float uUseBlur;
uniform float uUseOverlay;
uniform float uRoomHeight;
uniform float uFocus;
uniform vec2 uExposure;  // room, overlay
uniform float uBloom;
uniform vec3 uDim;       // room multiplier incl. warmth
uniform vec2 uVignette;  // room, overlay
uniform vec3 uGrade;     // contrast, saturation, split
uniform float uCA;
uniform vec3 uGrain;     // amount, px size, -
uniform vec4 uNoiseOffset;
uniform int uDebug;

// B-spline upsample: the working image can be a quarter of the screen and bilinear would show diamonds.
vec4 bicubic(sampler2D t, vec2 uv) {
  vec2 size = vec2(textureSize(t, 0));
  vec2 p = uv * size - 0.5, f = fract(p); p -= f;
  vec2 f2 = f * f, f3 = f2 * f;
  vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
  vec2 w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3;
  vec2 g0 = w0 + w1, g1 = w2 + w3;
  vec2 h0 = (p + w1 / g0 - 0.5) / size, h1 = (p + w3 / g1 + 1.5) / size;
  return (texture(t, h0) * g0.x + texture(t, vec2(h1.x, h0.y)) * g1.x) * g0.y
       + (texture(t, vec2(h0.x, h1.y)) * g0.x + texture(t, h1) * g1.x) * g1.y;
}

vec3 toSrgb(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  return mix(1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, c * 12.92, lessThanEqual(c, vec3(0.0031308)));
}

// Uchimura's curve: soft toe, honest linear middle, long shoulder.
vec3 curve(vec3 x, float a) {
  const float P = 1.0, m = 0.20, l = 0.32, c = 1.14, b = 0.0;
  float l0 = ((P - m) * l) / a, S0 = m + l0, S1 = m + a * l0, C2 = (a * P) / (P - S1);
  vec3 w0 = 1.0 - smoothstep(0.0, m, x), w2 = step(m + l0, x), w1 = 1.0 - w0 - w2;
  vec3 T = m * pow(max(x, 0.0) / m, vec3(c)) + b, L = m + a * (x - m), S = P - (P - S1) * exp(-C2 * (x - S0) / P);
  return T * w0 + L * w1 + S * w2;
}

#if TONEMAP == 0
vec3 toneRoom(vec3 c, float contrast) {
  // Per-channel shoulder rolls fire orange -> amber -> straw like film does. A little of the ratio-preserving
  // version is kept so embers stay deep orange; green crosstalk is what keeps the path away from salmon.
  float p = max(c.r, max(c.g, c.b));
  vec3 pc = curve(c, contrast);
  float tp = curve(vec3(p), contrast).r;
  vec3 ratio = c / max(p, 1e-5) * tp;
  ratio = mix(ratio, vec3(tp), smoothstep(1.5, 14.0, p) * 0.75);
  // In the toe a per-channel curve would drag brown wood towards red, so shadows keep their hue almost entirely.
  return mix(pc, ratio, mix(0.9, 0.35, smoothstep(0.02, 0.35, p)));
}
#elif TONEMAP == 1
vec3 toneRoom(vec3 c, float contrast) {
  const mat3 i = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
  const mat3 o = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
  const mat3 to = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
  const mat3 fr = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
  vec3 v = i * (to * c);
  v = clamp((log2(max(v, 1e-10)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 x2 = v * v, x4 = x2 * x2;
  v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
  return clamp(fr * pow(max(o * v, 0.0), vec3(2.2)), 0.0, 1.0);
}
#elif TONEMAP == 2
vec3 toneRoom(vec3 c, float contrast) {
  const mat3 i = mat3(0.59719, 0.076, 0.0284, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 o = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  vec3 v = i * c;
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(o * v, 0.0, 1.0);
}
#endif

// Identity up to 0.76, then a shoulder. Page values land exactly where the paper artist put them.
vec3 tonePaper(vec3 c) {
  float p = max(c.r, max(c.g, c.b));
  if (p < 0.76) return c;
  float d = 0.24, np = 1.0 - d * d / (p + d - 0.76);
  c *= np / p;
  return mix(vec3(np), c, 1.0 / (0.15 * (p - np) + 1.0));
}
#if TONEMAP == 3
vec3 toneRoom(vec3 c, float contrast) { return tonePaper(c); }
#endif

void main() {
  vec2 q = vUv - 0.5;
  float aspect = uResolution.x / uResolution.y;
  vec2 qa = q * vec2(aspect, 1.0);
  float r2 = dot(qa, qa) / (0.25 * (aspect * aspect + 1.0)); // 1 at the corner

  vec4 ov = vec4(0.0);
  if (uUseOverlay > 0.5) {
    ov = texelFetch(tOverlay, ivec2(gl_FragCoord.xy), 0);
    if (!(ov.r + ov.g + ov.b + ov.a < 1e5)) ov = vec4(0.0);
    ov = vec4(max(ov.rgb, 0.0), clamp(ov.a, 0.0, 1.0));
  }

  vec3 disp = vec3(0.0);
  if (ov.a < 0.999) {
    vec4 room = texture(tRoom, vUv);
    float coc = room.a;
    if (uCA > 0.0) {
      vec2 o = q * r2 * uCA * 2.0;
      room.r = texture(tRoom, vUv + o).r;
      room.b = texture(tRoom, vUv - o).b;
    }
    vec3 c = room.rgb;
    if (uUseBlur > 0.5) {
      vec4 b = bicubic(tBlur, vUv);
      c = mix(c, b.rgb, smoothstep(0.5, 2.6, max(coc, b.a) * 0.01 * uRoomHeight));
    }
    c += bicubic(tBloom, vUv).rgb * uBloom;
    float vg = 1.0 / (1.0 + uVignette.x * r2 * (0.55 + 0.45 * r2) * 2.2);
    c *= uDim * vg * vg * uExposure.x;
    c = toneRoom(max(c, 0.0), uGrade.x);
    float l = luma(c);
    c = max(mix(vec3(l), c, uGrade.y), 0.0);
    // Multiplicative split-tone, so black stays black.
    vec3 tint = mix(vec3(0.90, 0.985, 1.17), vec3(1.022, 1.0, 0.955), smoothstep(0.0, 0.16, l));
    c *= mix(vec3(1.0), tint, uGrade.z);
    disp = toSrgb(c);
    float g = texture(tGrain, gl_FragCoord.xy / (uGrain.y * 128.0) + uNoiseOffset.zw).r * 2.0 - 1.0;
    float e = luma(disp);
    disp += g * uGrain.x * smoothstep(0.0, 0.16, e) * (1.0 - 0.72 * smoothstep(0.35, 0.95, e));
  }
  if (ov.a > 0.0) {
    vec3 c = ov.rgb / max(ov.a, 1e-3) * uExposure.y;
    // While the book is still out in the room it is graded like the room, so the hand-off from the shelf is invisible.
    vec3 r = c / (1.0 + uVignette.y * r2);
    r = toneRoom(r, uGrade.x);
    c = mix(r, tonePaper(c), uFocus);
    disp = mix(disp, toSrgb(c), ov.a);
  }

  if (uDebug == 1) disp = toSrgb(texture(tRoom, vUv).rgb);
  else if (uDebug == 2) disp = toSrgb(bicubic(tBloom, vUv).rgb * uBloom);
  else if (uDebug == 3) disp = toSrgb(tonePaper(bicubic(tBlur, vUv).rgb));
  else if (uDebug == 4) disp = vec3(texture(tRoom, vUv).a * 0.01 * uRoomHeight / 20.0);
  else if (uDebug == 5) disp = toSrgb(ov.rgb);

  // Triangular blue-noise dither, one 8-bit step wide.
  ivec2 np = ivec2(gl_FragCoord.xy);
  ivec2 no = ivec2(uNoiseOffset.xy);
  vec3 n = vec3(texelFetch(tBlue, (np + no) & 63, 0).r, texelFetch(tBlue, (np + no + ivec2(23, 41)) & 63, 0).r, texelFetch(tBlue, (np + no + ivec2(47, 11)) & 63, 0).r);
  n = n * (255.0 / 256.0) * 2.0 - 1.0 + 1.0 / 256.0;
  n = sign(n) * (1.0 - sqrt(1.0 - abs(n)));
  disp += n / 255.0 * clamp(disp * 255.0, 0.0, 1.0);
  outColor = vec4(clamp(disp, 0.0, 1.0), 1.0);
}
`;
