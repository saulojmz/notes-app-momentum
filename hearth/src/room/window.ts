import * as THREE from 'three';

export interface WindowView { object: THREE.Object3D; ready: Promise<void>; dispose(): void; }

/** Snowy night outside, plus frosted panes. Ambience adds the falling snow between the two. */
export function createWindow(texture: (path: string, srgb: boolean, lightmap?: boolean) => Promise<THREE.Texture>): WindowView {
  const object = new THREE.Group();
  object.name = 'window';
  const plane = new THREE.PlaneGeometry(1, 1);
  const outside = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1), fog: false });
  const back = new THREE.Mesh(plane, outside);
  back.name = 'backdrop';
  back.scale.set(6.4, 4.0, 1);
  back.position.set(-3.1, 1.75, -3.2);
  const pane = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: /* glsl */`
      varying vec2 vUv;
      float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        // panes: 4 columns x 3 rows, frost creeps in from each pane's lower corners
        vec2 g = vec2(4.0, 3.0), c = fract(vUv * g), id = floor(vUv * g);
        vec2 e = min(c, 1.0 - c);
        float edge = min(e.x, e.y * mix(0.75, 1.6, c.y));
        float w = n(vUv * 26.0 + id * 7.0) * 0.6 + n(vUv * 70.0) * 0.4;
        float needles = pow(abs(n(vec2(c.x * 60.0 + c.y * 22.0, c.y * 9.0 - c.x * 6.0) + id) * 2.0 - 1.0), 0.6);
        float f = smoothstep(0.24, 0.0, edge + (w - 0.5) * 0.24) * (0.55 + 0.45 * needles);
        gl_FragColor = vec4(vec3(0.075, 0.125, 0.23) * (0.7 + 0.5 * w), clamp(f * 0.85 + 0.02, 0.0, 1.0));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const glass = new THREE.Mesh(plane, pane);
  glass.name = 'glass';
  glass.scale.set(0.9, 1.18, 1);
  glass.position.set(-2.45, 1.61, -0.24);
  glass.renderOrder = 5;
  object.add(back, glass);
  const ready = texture('backdrop.webp', true).then((t) => { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; outside.map = t; outside.map.flipY = false; outside.needsUpdate = true; });
  // flipY=false textures need V flipped on a PlaneGeometry
  const uv = plane.attributes.uv;
  const flipped = plane.clone();
  const fuv = flipped.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) fuv.setY(i, 1 - uv.getY(i));
  back.geometry = flipped;
  return { object, ready, dispose() { plane.dispose(); flipped.dispose(); outside.dispose(); pane.dispose(); } };
}
