import * as THREE from 'three';
import type { Ctx, QualityTier } from '../core/contracts';

const COUNT: Record<QualityTier, number> = { low: 90, medium: 170, high: 280, ultra: 380 };
/** Air between the hearth and the reader. */
const MIN = new THREE.Vector3(-2.3, 0.16, 0.62), SIZE = new THREE.Vector3(4.3, 2.2, 3.1);

const vertex = /* glsl */`
attribute vec4 aSeed;
uniform float uTime, uPx, uFire, uDrift;
uniform vec3 uFirePos, uFireColor, uLampPos, uLampColor, uMin, uSize;
varying vec3 vC;
varying float vSoft;
void main() {
  vec3 s = aSeed.xyz * 6.2832, base = aSeed.xyz * uSize;
  float t = uTime * uDrift;
  // Rises over the hearth, sinks at the back of the room: the slow loop a fire makes of a room's air.
  float lift = mix(0.022, -0.012, smoothstep(0.6, 2.4, base.z));
  base += vec3(0.008 * (aSeed.w - 0.5), lift, -0.010) * t;
  vec3 p = mod(base, uSize);
  vec3 edge = smoothstep(vec3(0.0), vec3(0.18), p / uSize) * smoothstep(vec3(0.0), vec3(0.18), 1.0 - p / uSize);
  p += uMin;
  p.x += 0.055 * sin(t * 0.21 + s.y + p.y * 2.1) + 0.022 * sin(t * 0.53 + s.z);
  p.y += 0.035 * sin(t * 0.17 + s.x + p.x * 1.7);
  p.z += 0.050 * sin(t * 0.19 + s.x + p.y * 1.3);

  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float dist = -mv.z;
  vec3 v = normalize(p - cameraPosition), tf = uFirePos - p, tl = uLampPos - p;
  float df = dot(tf, tf), dl = dot(tl, tl);
  // Dust scatters forward: motes between you and the flames light up, ones beside you do not.
  float pf = 0.05 + 0.95 * pow(max(dot(v, tf / sqrt(df)), 0.0), 6.0), pl = 0.05 + 0.95 * pow(max(dot(v, tl / sqrt(dl)), 0.0), 6.0);
  // The hearth only throws light forward, through its opening.
  float mouth = smoothstep(-0.05, 0.55, -tf.z / sqrt(df));
  vC = uFireColor * (uFire * pf * mouth * 0.85 / (0.35 + df)) + uLampColor * (pl * 0.12 / (0.05 + dl));
  // Flat flakes tumbling: each catches the light now and then.
  float tumble = 0.5 + 0.5 * sin(t * (0.5 + aSeed.w * 0.9) + s.z * 3.0);
  vC *= edge.x * edge.y * edge.z * (0.12 + 0.88 * tumble * tumble * tumble);

  float r = mix(0.0007, 0.0019, aSeed.w * aSeed.w * aSeed.w);
  // Circle of confusion for a reader focused on the hearth, about 4.6 m away.
  float coc = 0.0042 * abs(1.0 - dist / 4.6);
  float px = 2.0 * (r + coc) * uPx / dist, size = clamp(px, 1.6, 26.0), sharp = 2.0 * r * uPx / dist;
  vC *= clamp((sharp * sharp) / (size * size), 0.0, 1.0) * smoothstep(0.45, 0.95, dist);
  vSoft = smoothstep(2.0, 9.0, size);
  gl_PointSize = size;
}`;

const fragment = /* glsl */`
varying vec3 vC;
varying float vSoft;
void main() {
  float d = length(gl_PointCoord * 2.0 - 1.0);
  float a = mix(exp(-d * d * 3.2), smoothstep(1.0, 0.72, d) * 0.55, vSoft) * smoothstep(1.0, 0.85, d);
  gl_FragColor = vec4(vC * a * 10.0, 0.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Dust {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private time = Math.random() * 200;
  private uniforms = {
    uTime: { value: 0 }, uPx: { value: 1 }, uFire: { value: 1 }, uDrift: { value: 1 },
    uFirePos: { value: new THREE.Vector3() }, uFireColor: { value: new THREE.Color() },
    uLampPos: { value: new THREE.Vector3(1.66, 0.75, 0.74) }, uLampColor: { value: new THREE.Color(1, 0.62, 0.28) },
    uMin: { value: MIN }, uSize: { value: SIZE },
  };

  constructor(private ctx: Ctx) {
    const n = COUNT.ultra, seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms, transparent: true, depthWrite: false, toneMapped: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 20; this.points.name = 'dust';
    this.setQuality(ctx.quality);
  }

  setLamp(p: THREE.Vector3): void { this.uniforms.uLampPos.value.copy(p); }
  setQuality(q: QualityTier): void { this.points.geometry.setDrawRange(0, COUNT[q]); }

  update(dt: number): void {
    const { ctx, uniforms: u } = this;
    this.time += dt;
    u.uTime.value = this.time; u.uDrift.value = ctx.reducedMotion ? 0.35 : 1;
    u.uFire.value = ctx.fire.intensity; u.uFirePos.value.copy(ctx.fire.position);
    u.uFireColor.value.setRGB(1, 0.52, 0.2).multiply(ctx.fire.color);
    u.uPx.value = ctx.viewport.height * ctx.viewport.dpr * 0.5 * ctx.camera.projectionMatrix.elements[5];
  }

  dispose(): void { this.points.geometry.dispose(); this.points.material.dispose(); this.points.removeFromParent(); }
}
