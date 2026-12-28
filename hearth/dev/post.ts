import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mockCtx } from '../src/core/mockctx';
import { createPipeline } from '../src/post';
import type { Fire, QualityTier, Room } from '../src/core/contracts';

// ?focus=0..1 &q=low|medium|high|ultra &debug=ao|bloom|blur|coc|room|overlay &tm=hearth|agx|aces|neutral
// &room=1 real room and fire (room=glb: real geometry, stand-in lights) &fire=1 real fire in the stand-in room &overlay=0 no book &shelf=1 shelf camera &chart=1 grey/paper patches &<tunable>=number
const Q = new URLSearchParams(location.search);
const ctx = mockCtx();
ctx.quality = (Q.get('q') as QualityTier) ?? 'high';
const { roomScene: S, overlayScene: O, camera } = ctx;
const M = (c: number, r = 0.8, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
const box = (w: number, h: number, d: number, x: number, y: number, z: number, mat: THREE.Material, r = 0) => {
  const m = new THREE.Mesh(r ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; S.add(m); return m;
};
let seed = 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let room: Room | null = null;
let fire: Fire | null = null;

function flames() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const g = c.getContext('2d')!; const id = g.createImageData(64, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 64; x++) {
    const v = 1 - y / 127, w = 0.42 * Math.sqrt(Math.max(0, Math.sin(Math.min(1, v * 1.02 + 0.08) * Math.PI * 0.86)));
    const d = Math.abs(x / 63 - 0.5 + 0.06 * Math.sin(v * 9)) / Math.max(w, 1e-3);
    const a = Math.max(0, 1 - d) ** 1.4 * Math.min(1, v * 6) * (1 - v) ** 0.35;
    id.data.set([255 * a, 255 * a, 255 * a, 255], (y * 64 + x) * 4);
  }
  g.putImageData(id, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  for (let i = 0; i < 16; i++) {
    const h = 0.18 + rnd() * 0.36, k = rnd();
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    m.color.setRGB(5.5 - 3 * k, 1.9 - 1.2 * k, 0.42 - 0.34 * k);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.14 + rnd() * 0.1, h), m);
    f.position.set(-0.75 + (rnd() - 0.5) * 0.5, 0.24 + h / 2, 0.1 + rnd() * 0.2); S.add(f);
  }
}

function standInRoom() {
  const wall = M(0x5b4636), oak = M(0x6a4526, 0.55), brick = M(0x3a2620, 0.95), stone = M(0x55504a, 0.7);
  box(6.4, 0.1, 5.2, 0, -0.05, 2.6, M(0x4a2f1c, 0.45));
  box(6.4, 2.7, 0.1, 0, 1.35, -0.2, wall); box(0.1, 2.7, 5.2, -3.2, 1.35, 2.6, wall); box(0.1, 2.7, 5.2, 3.2, 1.35, 2.6, wall);
  box(6.4, 0.1, 5.2, 0, 2.75, 2.6, M(0x33281f));
  for (let i = 0; i < 4; i++) box(6.4, 0.18, 0.16, 0, 2.62, 0.7 + i * 1.2, oak);
  box(0.5, 2.7, 0.6, -1.5, 1.35, 0.15, brick); box(0.5, 2.7, 0.6, 0, 1.35, 0.15, brick); box(1, 1.8, 0.6, -0.75, 1.8, 0.15, brick);
  box(1.05, 0.95, 0.04, -0.75, 0.45, -0.12, M(0x1c1412)); box(2.4, 0.12, 0.95, -0.75, 0.06, 0.475, stone, 0.02);
  box(2.1, 0.14, 0.27, -0.75, 1.29, 0.585, oak, 0.015);
  box(0.06, 2.45, 0.36, 0.43, 1.22, 0.18, oak); box(0.06, 2.45, 0.36, 2.27, 1.22, 0.18, oak); box(1.9, 0.9, 0.36, 1.35, 0.45, 0.18, oak);
  const cols = [0x5a1f1a, 0x23402f, 0x2a3350, 0x8a6a35, 0x40231a, 0x6e5f4c];
  for (const y of [0.94, 1.31, 1.68, 2.05]) {
    box(1.8, 0.03, 0.34, 1.35, y - 0.015, 0.17, oak);
    let x = 0.5;
    while (x < 1.9) { const t = 0.025 + rnd() * 0.04, h = 0.24 + rnd() * 0.06; box(t, h, 0.2, x + t / 2, y + h / 2, 0.2, M(cols[Math.floor(rnd() * 6)], 0.6), 0.004); x += t + 0.002; }
  }
  for (let i = 0; i < 4; i++) { const b = box(0.24, 0.045, 0.17, -0.1, 0.145 + i * 0.045, 0.75, M(cols[i], 0.6), 0.004); b.rotation.y = i * 0.4; }
  for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.6, 14), M(0x241a14, 1)); l.rotation.set(0, i * 0.5 - 0.4, Math.PI / 2); l.position.set(-0.75, 0.24 + i * 0.05, 0.12 + i * 0.05); S.add(l); }
  for (let i = 0; i < 7; i++) box(0.012, 0.14, 0.3, -1.08 + i * 0.11, 0.2, 0.2, M(0x0a0a0a, 0.5, 1));
  // window: cold panes behind thin mullions
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.3), new THREE.MeshBasicMaterial()); (win.material as THREE.MeshBasicMaterial).color.setRGB(0.035, 0.065, 0.14); win.position.set(-2.45, 1.6, -0.145); S.add(win);
  for (let i = 0; i < 4; i++) box(0.03, 1.3, 0.05, -2.95 + i / 3, 1.6, -0.12, oak);
  for (let i = 0; i < 5; i++) box(1, 0.03, 0.05, -2.45, 0.95 + i * 0.325, -0.12, oak);
  // candles
  for (const [x, y, z] of [[-1.55, 1.5, 0.6], [-1.4, 1.45, 0.62], [0.12, 1.5, 0.6], [2.1, 1.0, 1.4], [-1.35, 0.75, 1.95]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 12), M(0xd8c8a8)); c.position.set(x, y - 0.08, z); S.add(c);
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 8), new THREE.MeshBasicMaterial()); (f.material as THREE.MeshBasicMaterial).color.setRGB(16, 8.5, 2.6); f.scale.y = 2; f.position.set(x, y, z); S.add(f);
    const p = new THREE.PointLight(0xffa050, 0.05, 1.2); p.position.set(x, y + 0.03, z); S.add(p);
  }
  box(0.75, 0.42, 0.75, -2.05, 0.3, 1.75, M(0x4a2018, 0.7), 0.06); box(0.75, 0.8, 0.18, -2.15, 0.75, 2.05, M(0x4a2018, 0.7), 0.06);
  const key = new THREE.PointLight(0xff8a3a, 5.5, 0, 2); key.position.set(-0.75, 0.55, 0.75); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.002; key.shadow.normalBias = 0.02; S.add(key);
  const inner = new THREE.PointLight(0xff8a3a, 0.5, 1.4, 2); inner.position.copy(ctx.fire.position); S.add(inner);
  S.add(new THREE.HemisphereLight(0x40506e, 0x4a2c18, 0.28));
  if (!Q.get('fire')) flames();
}

function pageTexture(side: number) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1440;
  const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 1024, 1440); g.fillStyle = '#141210';
  g.font = '600 44px Georgia, serif'; g.fillText(side ? 'The Benefit of Asking' : 'By the Fire', 130, 190);
  g.font = '27px Georgia, serif';
  const words = 'the fire had burned down to a steady amber and the room was quiet except for the small ticking of the logs as they settled in the grate while snow went on falling past the dark window and nobody in the house thought of going up to bed'.split(' ');
  let w = side * 7;
  for (let y = 260; y < 1310; y += 41) { let line = ''; for (;;) { const n = `${line}${line ? ' ' : ''}${words[w % words.length]}`; if (g.measureText(n).width > 770) break; line = n; w++; } g.fillText(line, 130, y); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

function book() {
  const G = new THREE.Group();
  const H = 0.27, W = H * 0.711;
  for (const side of [-1, 1]) {
    const geo = new THREE.PlaneGeometry(W, H, 40, 1), p = geo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const u = (p.getX(i) + W / 2) / W, k = Math.max(0, side > 0 ? u : 1 - u); // 0 at gutter
      p.setXYZ(i, side * k * W, p.getY(i), 0.014 * Math.sqrt(k) * (1.25 - k * 0.5));
      const s = 0.8 * (0.35 + 0.65 * Math.min(1, (k * 5) ** 0.6)); col.set([s, s * 0.955, s * 0.86], i * 3);
    }
    if (side < 0) geo.index!.array.reverse();
    if (side < 0) { const uv = geo.attributes.uv; void uv; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: pageTexture(side > 0 ? 1 : 0), vertexColors: true, side: THREE.DoubleSide }));
    G.add(m);
    const cover = new THREE.Mesh(new THREE.BoxGeometry(W + 0.008, H + 0.012, 0.004), new THREE.MeshBasicMaterial({ color: 0x3a1410 })); cover.position.set(side * (W / 2 + 0.004), 0, -0.004); G.add(cover);
  }
  camera.updateMatrixWorld();
  G.position.set(0, -0.004, -0.47).applyMatrix4(camera.matrixWorld); G.quaternion.copy(camera.quaternion);
  O.add(G);
}

function chart() {
  const g = new THREE.Group();
  const v = [0.9, 0.8, 0.7, 0.5, 0.3, 0.18, 0.05, 0.02];
  v.forEach((x, i) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(0.04, 0.05), new THREE.MeshBasicMaterial()); (m.material as THREE.MeshBasicMaterial).color.setRGB(x, x, x); m.position.set((i - 3.5) * 0.04, 0, -0.5); g.add(m); });
  g.applyMatrix4(camera.matrixWorld); O.add(g);
}

// Real geometry and albedo under stand-in lights, for judging AO and grading before (or without) the baked lightmaps.
async function glbRoom() {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const { assetUrl } = await import('../src/core/assets');
  const g = await new GLTFLoader().loadAsync(assetUrl('room/room.glb'));
  const tl = new THREE.TextureLoader(), jobs: Promise<void>[] = [];
  const tex = (n: string, srgb: boolean, put: (t: THREE.Texture) => void) => jobs.push(tl.loadAsync(assetUrl(`room/tex/${n}.webp`)).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = false; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; put(t); }).catch(() => {}));
  g.scene.traverse(o => {
    const m = o as THREE.Mesh; if (!m.isMesh) return;
    const name = (m.material as THREE.Material).name, glass = /glass/.test(name);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.75, color: /iron/.test(name) ? 0x101010 : 0xffffff, transparent: glass, opacity: glass ? 0.12 : 1, side: THREE.DoubleSide });
    if (/^brass/.test(name)) { mat.color.set(0xb58a45); mat.roughness = 0.45; }
    if (!glass) { tex(`${name}_a`, true, t => { mat.map = t; mat.needsUpdate = true; }); tex(`${name}_n`, false, t => { mat.normalMap = t; mat.needsUpdate = true; }); }
    m.material = mat; m.castShadow = m.receiveShadow = !glass;
  });
  await Promise.all(jobs);
  S.add(g.scene);
  const key = new THREE.PointLight(0xff8f45, 9, 0, 2); key.position.set(-0.75, 0.6, 0.62); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.002; key.shadow.normalBias = 0.02; S.add(key);
  const fill = new THREE.PointLight(0xffa565, 5, 0, 1.6); fill.position.set(0, 1.3, 3.4); S.add(fill);
  const inner = new THREE.PointLight(0xff8a3a, 1.2, 1.6, 2); inner.position.copy(ctx.fire.position); S.add(inner);
  S.add(new THREE.HemisphereLight(0x50628c, 0x5a3a22, 0.5));
  for (const [x, y, z] of [[-1.55, 1.62, 0.6], [-1.4, 1.56, 0.62], [0.08, 1.6, 0.6]]) {
    const f = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), new THREE.MeshBasicMaterial()); (f.material as THREE.MeshBasicMaterial).color.setRGB(16, 8.5, 2.6); f.scale.y = 2.2; f.position.set(x, y, z); S.add(f);
    const p = new THREE.PointLight(0xffa050, 0.08, 1.4); p.position.set(x, y + 0.03, z + 0.05); S.add(p);
  }
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1, 1.3), new THREE.MeshBasicMaterial()); (win.material as THREE.MeshBasicMaterial).color.setRGB(0.04, 0.075, 0.16); win.position.set(-2.45, 1.6, -0.25); S.add(win);
  flames();
}

// Isolated round sprites at sub-pixel offsets and three brightnesses: the post chain must keep them round.
function dots() {
  const p: number[] = [], c: number[] = [];
  for (let i = 0; i < 60; i++) { p.push(-0.9 + (i % 12) * 0.16 + i * 0.00037, 2.1 - Math.floor(i / 12) * 0.16 - i * 0.00023, 0.6); const v = [0.35, 1.2, 5][i % 3]; c.push(v, v * 0.9, v * 0.75); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
  S.add(new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
    vertexShader: 'varying vec3 c; void main(){ c=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=3.; }',
    fragmentShader: 'varying vec3 c; void main(){ float a=smoothstep(1.,0.2,length(gl_PointCoord*2.-1.)); gl_FragColor=vec4(c,a); }' })));
}

async function main() {
  if (Q.get('shelf')) { camera.position.set(1.35, 1.55, 1.75); camera.lookAt(1.35, 1.5, 0.2); }
  camera.updateMatrixWorld();
  if (Q.get('room') === 'glb') await glbRoom();
  else if (Q.get('room')) {
    room = (await import('../src/room')).createRoom(ctx);
    await room.ready; room.update(0.016);
  } else standInRoom();
  if (Q.get('fire') !== '0' && (Q.get('fire') || room)) {
    fire = (await import('../src/fire')).createFire(ctx);
    await fire.ready;
    fire.setCandles(room?.candleWicks ?? []);
  }
  if (Q.get('dots')) dots();
  const focus = Number(Q.get('focus') ?? 0);
  if (Q.get('chart')) chart(); else if (Q.get('overlay') !== '0' && (focus > 0 || Q.get('overlay'))) book();
  const pipe = createPipeline(ctx);
  pipe.setFocus(focus);
  if (Q.get('reveal')) pipe.setReveal(Number(Q.get('reveal')));
  if (Q.get('tm')) pipe.tunables.toneMap = Q.get('tm') as never;
  if (Q.get('debug')) pipe.tunables.debug = Q.get('debug') as never;
  for (const [k, v] of Q) if (typeof (pipe.tunables as Record<string, unknown>)[k] === 'number') (pipe.tunables as Record<string, unknown>)[k] = Number(v);
  await pipe.warmup();
  Object.assign(window, { pipe, ctx, THREE });
  addEventListener('resize', () => { ctx.renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); pipe.resize(); });
  let n = 0, last = performance.now();
  const limit = Number(Q.get('frames') ?? 4);
  const tick = (now: number) => {
    const dt = Math.min((now - last) / 1000, 0.05); last = now; ctx.time += dt;
    fire?.update(dt); room?.update(dt); pipe.render(dt);
    if (++n === limit) { (window as unknown as { __ready: boolean }).__ready = true; if (!Q.get('live')) return; }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
main();
