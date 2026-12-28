import * as THREE from 'three';
import type { Ctx } from '../core/contracts';

const W = 0.15, H = 0.27;

const vertex = /* glsl */`
varying vec2 vUv;
varying vec3 vW;
void main() {
  vUv = uv;
  // Turns about the vertical axis only: steam always rises.
  vec3 c = modelMatrix[3].xyz, f = cameraPosition - c; f.y = 0.0; f = normalize(f);
  vec3 r = vec3(f.z, 0.0, -f.x);
  vW = c + r * position.x + vec3(0.0, position.y, 0.0) + f * 0.012;
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const fragment = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec3 vW;
uniform float uTime, uFire, uSeed, uShow;
uniform vec3 uFireColor, uLampPos;
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }

// A wisp is a thin rolled sheet: dense at its two edges, sheer between them.
float wisp(vec2 p, float t, float s, float width) {
  float y = p.y;
  // Displacement grows with height because the disturbance has had longer to act on it.
  float bend = (vn(vec2(s, y * 2.6 - t * 0.62)) - 0.5) * 0.62 * smoothstep(0.02, 0.9, y) + (vn(vec2(s + 9.0, y * 6.5 - t * 1.25)) - 0.5) * 0.24 * smoothstep(0.12, 1.0, y);
  float w = width * (0.55 + 1.35 * y) * (0.75 + 0.6 * vn(vec2(s + 20.0, y * 3.2 - t * 0.8)));
  float x = (p.x - bend) / w;
  float curl = (vn(vec2(s + 31.0, y * 4.2 - t * 0.9)) - 0.5) * 1.1;
  float sheet = exp(-x * x * 1.9) * (0.35 + 0.65 * smoothstep(0.0, 0.9, abs(x + curl)));
  float edge = exp(-pow((x + curl) * 3.4 - 1.6, 2.0)) * 0.55;
  float puff = 0.3 + 0.9 * smoothstep(0.25, 0.75, vn(vec2(s + 40.0, y * 2.0 - t * 0.55)));
  return (sheet + edge * exp(-x * x)) * puff;
}

void main() {
  vec2 p = vec2((vUv.x - 0.5) * ${(W / H).toFixed(4)} * 2.0, vUv.y);
  float t = uTime;
  float d = wisp(p - vec2(-0.045, 0.0), t, 3.0 + uSeed, 0.085) + 0.75 * wisp(p - vec2(0.055, 0.0), t * 0.92 + 7.0, 57.0 + uSeed, 0.07) + 0.4 * wisp(p, t * 0.8 + 3.0, 91.0 + uSeed, 0.16);
  d *= smoothstep(0.0, 0.16, vUv.y) * pow(max(1.0 - vUv.y, 0.0), 1.7) * smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x);
  float a = (1.0 - exp(-d * 0.33)) * uShow;
  vec3 toLamp = uLampPos - vW;
  // Lit from behind by the lamp, from the left by the fire.
  vec3 light = vec3(1.0, 0.62, 0.32) * (0.028 / (0.05 + dot(toLamp, toLamp))) + uFireColor * uFire * 0.085 + vec3(0.010, 0.012, 0.018);
  gl_FragColor = vec4(light * a * 1.45, a * 0.2);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Steam {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private time = 0;
  private uniforms = {
    uTime: { value: 0 }, uFire: { value: 1 }, uSeed: { value: Math.random() * 20 }, uShow: { value: 0 },
    uFireColor: { value: new THREE.Color() }, uLampPos: { value: new THREE.Vector3(1.66, 0.75, 0.74) },
  };

  constructor(private ctx: Ctx) {
    const g = new THREE.PlaneGeometry(W, H); g.translate(0, H / 2, 0);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      vertexShader: vertex, fragmentShader: fragment, uniforms: this.uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.visible = false; this.mesh.renderOrder = 21; this.mesh.name = 'steam'; this.mesh.frustumCulled = false;
  }

  place(tea: THREE.Vector3, lamp: THREE.Vector3): void {
    this.mesh.position.copy(tea); this.mesh.updateMatrixWorld();
    this.uniforms.uLampPos.value.copy(lamp); this.mesh.visible = true;
  }

  update(dt: number): void {
    const u = this.uniforms, { fire, reducedMotion } = this.ctx;
    this.time += dt * (reducedMotion ? 0.35 : 1);
    u.uTime.value = this.time; u.uFire.value = fire.intensity; u.uFireColor.value.setRGB(1, 0.5, 0.2).multiply(fire.color);
    if (this.mesh.visible) u.uShow.value = Math.min(1, u.uShow.value + dt * 0.5);
  }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
}
