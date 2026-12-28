import * as THREE from 'three';
import { mockCtx } from '../src/core/mockctx';
import { createRoom } from '../src/room';

const VIEWS: Record<string, [number[], number[]]> = {
  home: [[0.35, 1.38, 4.35], [0.05, 1.12, 0]],
  shelf: [[1.35, 1.55, 1.75], [1.35, 1.5, 0.2]],
  hearth: [[-0.55, 0.85, 2.25], [-0.75, 0.68, 0]],
  mantel: [[-0.55, 1.65, 2.0], [-0.7, 1.55, 0]],
  window: [[-1.0, 1.4, 2.4], [-2.5, 1.45, 0]],
  chair: [[-0.2, 1.3, 3.0], [-1.5, 0.55, 1.2]],
  table: [[0.75, 0.95, 2.1], [1.45, 0.55, 0.7]],
  back: [[0, 1.5, 0.8], [0, 1.0, 5.2]],
  above: [[0.2, 2.45, 3.6], [-0.3, 0, 1.2]],
};
const q = new URLSearchParams(location.search);
const ctx = mockCtx();
const [p, t] = VIEWS[q.get('view') ?? 'home'] ?? VIEWS.home;
ctx.camera.position.fromArray(q.get('pos')?.split(',').map(Number) ?? p);
ctx.camera.lookAt(new THREE.Vector3().fromArray(q.get('at')?.split(',').map(Number) ?? t));
if (q.get('fov')) { ctx.camera.fov = Number(q.get('fov')); ctx.camera.updateProjectionMatrix(); }
if (q.get('fire')) ctx.fire.intensity = Number(q.get('fire'));

const room = createRoom(ctx);
const draw = () => { room.update(0.016); ctx.renderer.render(ctx.roomScene, ctx.camera); };
room.ready.then(() => {
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(7, 3.0, 0.8) }));
  glow.position.set(-0.75, 0.4, 0.16); glow.scale.set(0.16, 0.19, 0.09);
  ctx.roomScene.add(glow);
  for (const w of room.candleWicks) {
    const c = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 5, 1.8) }));
    c.position.copy(w); c.position.y += 0.018; c.scale.set(0.006, 0.018, 0.006); ctx.roomScene.add(c);
  }
  ctx.renderer.info.autoReset = false; ctx.renderer.info.reset();
  draw();
  const i = ctx.renderer.info;
  Object.assign(window, { __stats: { calls: i.render.calls, tris: i.render.triangles, textures: i.memory.textures, programs: i.programs?.length }, __draw: draw, __ctx: ctx, __room: room, THREE });
  (window as any).__ready = true;
}).catch((e) => { console.error(e); });
