// ?full=1 real room + fire + post; ?real=1 uses the finished room; otherwise stand-ins. ?view=home|window|tea|hearth  ?q=tier  ?bare=1 hides everything but the ambience
import * as THREE from 'three';
import { mockCtx } from '../src/core/mockctx';
import { createAmbience } from '../src/ambience';
import type { QualityTier, Room } from '../src/core/contracts';

const q = new URLSearchParams(location.search), ctx = mockCtx();
ctx.quality = (q.get('q') as QualityTier) ?? 'high'; ctx.reducedMotion = q.has('calm');
ctx.renderer.toneMappingExposure = +(q.get('ev') ?? 1.6);
const views: Record<string, [number[], number[], number]> = {
  home: [[0.35, 1.38, 4.35], [0.05, 1.12, 0], 38], window: [[0.35, 1.38, 4.35], [-2.45, 1.6, -0.25], 19], close: [[-2.0, 1.5, 1.3], [-2.5, 1.35, -0.25], 38],
  tea: [[0.6, 0.95, 2.5], [1.42, 0.62, 1.0], 17], hearth: [[0.35, 1.38, 4.35], [-0.5, 0.75, 0.5], 24],
};
const [p, t, f] = views[q.get('view') ?? 'home']; ctx.camera.position.fromArray(p); ctx.camera.lookAt(...(t as [number, number, number])); ctx.camera.fov = f; ctx.camera.updateProjectionMatrix();

const mat = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
const box = (lo: number[], hi: number[], m: THREE.Material) => { const b = new THREE.Mesh(new THREE.BoxGeometry(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), m); b.position.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); ctx.roomScene.add(b); return b; };
let room = { teaPosition: new THREE.Vector3(1.40, 0.53, 1.0), candleWicks: [new THREE.Vector3(1.66, 0.74, 0.74)] } as Room;

function standIns() {
  const wall = mat(0x6b5a48), paint = mat(0x8d8577), stone = mat(0x3a332d), oak = mat(0x4a3220);
  for (const [a, b] of [[[-3.2, 0, -0.3], [-2.95, 2.7, 0]], [[-2.95, 0, -0.3], [-1.95, 0.95, 0]], [[-2.95, 2.25, -0.3], [-1.95, 2.7, 0]], [[-1.95, 0, -0.3], [-1.7, 2.7, 0]], [[0.2, 0, -0.3], [3.2, 2.7, 0]]]) box(a, b, wall);
  const zb = -0.27, zf = -0.21, xm = -2.45, y0 = 0.954, y1 = 2.25;
  for (const [a, b] of [[[-2.95, y0], [-2.895, y1]], [[-2.005, y0], [-1.95, y1]], [[-2.95, y1 - 0.055], [-1.95, y1]], [[-2.95, y0], [-1.95, y0 + 0.07]], [[xm - 0.035, y0], [xm + 0.035, y1]]]) box([...a, zb], [...b, zf], paint);
  for (const [l, r] of [[-2.895, xm - 0.035], [xm + 0.035, -2.005]]) {
    const c = (l + r) / 2; box([c - 0.011, y0, zb + 0.012], [c + 0.011, y1, zf - 0.008], paint);
    for (const k of [1, 2]) { const y = y0 + 0.07 + (y1 - 0.125 - y0) * k / 3; box([l, y - 0.011, zb + 0.012], [r, y + 0.011, zf - 0.008], paint); }
  }
  box([-1.75, 0.9, 0], [0.25, 2.7, 0.45], stone); box([-1.75, 0, 0], [-1.25, 0.9, 0.45], stone); box([-0.25, 0, 0], [0.25, 0.9, 0.45], stone); box([-1.3, 0, -0.15], [-0.2, 0.9, -0.1], mat(0x0a0807));
  box([-3.2, -0.05, 0], [3.2, 0, 5.2], oak); box([0.4, 0, 0], [2.3, 2.45, 0.05], mat(0x24170e));
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.28, 0.03, 48), oak); table.position.set(1.52, 0.455, 0.86); ctx.roomScene.add(table);
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.028, 0.06, 40, 1, true), new THREE.MeshStandardMaterial({ color: 0xd8cbb8, side: THREE.DoubleSide, roughness: 0.3 })); cup.position.set(1.40, 0.505, 1.0); ctx.roomScene.add(cup);
  const tea = new THREE.Mesh(new THREE.CircleGeometry(0.036, 40), mat(0x5a2408, 0.1)); tea.rotation.x = -Math.PI / 2; tea.position.set(1.40, 0.525, 1.0); ctx.roomScene.add(tea);
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.012), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 3, 1) })); flame.scale.y = 2; flame.position.copy(room.candleWicks[0]); ctx.roomScene.add(flame);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.6, 0.6) })); core.scale.set(1.5, 1, 0.6); core.position.set(-0.75, 0.36, 0.12); ctx.roomScene.add(core);
  const fire = new THREE.PointLight(new THREE.Color(1, 0.5, 0.2), 2.4, 0, 2); fire.position.set(-0.75, 0.5, 0.75); ctx.roomScene.add(fire);
  const lamp = new THREE.PointLight(new THREE.Color(1, 0.6, 0.3), 0.18); lamp.position.copy(room.candleWicks[0]); ctx.roomScene.add(lamp, new THREE.HemisphereLight(0x8090b0, 0x302010, 0.03));
}

let live: Room | null = null;
if (q.has('real') || q.has('full')) {
  const { createRoom } = await import('../src/room'); live = room = createRoom(ctx); await room.ready;
  if (!q.has('full')) { const core = new THREE.Mesh(new THREE.SphereGeometry(0.17, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 2.6, 0.6) })); core.scale.set(1.5, 1, 0.6); core.position.set(-0.75, 0.36, 0.12); ctx.roomScene.add(core); }
} else standIns();
const amb = createAmbience(ctx); amb.attach(room);
let pipe: import('../src/core/contracts').Pipeline | null = null, fire: import('../src/core/contracts').Fire | null = null;
if (q.has('full')) {
  ctx.renderer.toneMapping = THREE.NoToneMapping;
  fire = (await import('../src/fire')).createFire(ctx); await fire.ready; fire.setCandles(room.candleWicks);
  pipe = (await import('../src/post')).createPipeline(ctx); pipe.setReveal(1); pipe.setFocus(+(q.get('focus') ?? 0));
}
if (q.has('bare')) ctx.roomScene.traverse((o) => { if ((o as THREE.Mesh).isMesh && !['outside', 'steam'].includes(o.name)) o.visible = false; });

const step = (dt: number) => { ctx.time += dt; if (fire) fire.update(dt); else ctx.fire.intensity = 1 + 0.1 * Math.sin(ctx.time * 3.1) + 0.06 * Math.sin(ctx.time * 7.7); live?.update(dt); amb.update(dt); };
const draw = () => { if (pipe) { pipe.render(1 / 60); pipe.render(1 / 60); } else ctx.renderer.render(ctx.roomScene, ctx.camera); };
Object.assign(window, { ctx, amb, step, draw, advance: (s: number) => { for (let i = 0; i < s * 30; i++) step(1 / 30); draw(); } });
await new Promise((r) => setTimeout(r, 1500));
(window as any).advance(4);
if (q.has('run')) { let last = performance.now(); const loop = () => { requestAnimationFrame(loop); const n = performance.now(); step(Math.min(0.1, (n - last) / 1000)); last = n; draw(); }; loop(); }
(window as any).__ready = true;
// Counts non-finite pixels: one NaN would spread through bloom and black out the frame.
(window as any).audit = () => {
  const w = 480, h = 270, rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, samples: 4 }), px = new Float32Array(w * h * 4), out: Record<string, unknown> = {};
  for (const k of Object.keys(views)) {
    const [a, b, c] = views[k]; ctx.camera.position.fromArray(a); ctx.camera.lookAt(...(b as [number, number, number])); ctx.camera.fov = c; ctx.camera.updateProjectionMatrix();
    let bad = 0, max = 0;
    for (let i = 0; i < 6; i++) { for (let j = 0; j < 20; j++) step(1 / 30); ctx.renderer.setRenderTarget(rt); ctx.renderer.render(ctx.roomScene, ctx.camera); ctx.renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); for (const v of px) { if (!Number.isFinite(v)) bad++; else if (v > max) max = v; } }
    out[k] = { bad, max: +max.toFixed(3) };
  }
  ctx.renderer.setRenderTarget(null); return out;
};
