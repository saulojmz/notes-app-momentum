import * as THREE from 'three';
import type { Ctx, Fire, QualityTier } from '../core/contracts';
import { makeCandles } from './candles';
import { Flames } from './flames';
import { bakeNoise3D } from './noise3d';
import { BOX_MAX, BOX_MIN, FIRE_X, flameSize, noise1, SourceField } from './sources';
import { Sparks } from './sparks';
import { loadStack, type Stack } from './stack';

export function createFire(ctx: Ctx): Fire {
  const root = new THREE.Group();
  root.name = 'fire';
  root.position.x = FIRE_X;
  ctx.roomScene.add(root);

  const noise = bakeNoise3D(ctx.renderer);
  const sources = new SourceField();
  const flames = new Flames(noise.texture, sources.texture, ctx.quality);
  const sparks = new Sparks(noise.texture);
  root.add(flames.mesh, sparks.mesh);

  const hit = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.78, 0.5).translate(0, 0.51, 0.2), new THREE.MeshBasicMaterial());
  // Raycaster ignores `visible` but the renderer honours it.
  hit.visible = false;
  hit.name = 'fire-hit';
  root.add(hit);

  let stack: Stack | null = null, disposed = false;
  const ready = loadStack(noise.texture, ctx.renderer.capabilities.getMaxAnisotropy()).then((s) => {
    if (disposed) { s.dispose(); return; }
    stack = s;
    root.add(s.group);
    flames.setOccluders(s.occluders);
    apply();
  });

  const candleTime = { value: 0 }, candleCalm = { value: 0 };
  let candles: ReturnType<typeof makeCandles> | null = null;
  // Start well inside the noise so the first frame is already a developed fire.
  let t = 40, flare = 0, stoke = ctx.fire.stoke, ember = 1;
  const pos = new THREE.Vector3();
  const frustum = new THREE.Frustum(), viewProj = new THREE.Matrix4();
  const visible = () => frustum.setFromProjectionMatrix(viewProj.multiplyMatrices(ctx.camera.projectionMatrix, ctx.camera.matrixWorldInverse)).intersectsObject(flames.mesh);

  function apply(): void {
    const calm = ctx.reducedMotion;
    sources.update(t, stoke, flare, calm);
    const level = sources.level, f = ctx.fire;
    // Published light: compressed so the room breathes instead of pumping.
    const base = 0.30 + 0.70 * Math.pow(Math.max(stoke, 0), 0.75);
    const rel = level / flameSize(stoke);
    const shimmer = calm ? 0 : (noise1(t * 6.3, 3) - 0.5) * 0.045;
    const breath = THREE.MathUtils.clamp(1 + (rel - 1.02) * 0.95 + shimmer, 0.72, 1.32);
    f.intensity = base * breath;
    const hot = THREE.MathUtils.clamp((breath - 1) * 0.5 + (stoke - 1) * 0.08, -0.2, 0.2);
    f.color.setRGB(1.0 - hot * 0.05, 0.95 + hot * 0.22, 0.9 + hot * 0.5);
    const k = calm ? 0.35 : 1, c = sources.centroid;
    pos.set(FIRE_X + c.x * 1.1 * k, 0.42 + (c.y - 0.42) * 0.8 * k, 0.2 + (c.z - 0.17) * k);
    f.position.copy(pos);
    flames.update(0, 1, 1.3 + 0.17 * breath);
    if (stack) {
      const u = stack.uniforms, e = u.uEmit.value;
      const g = 0.2;
      u.uTime.value = t;
      u.uTint.value.copy(f.color);
      e[0].set(1, 0.47, 0.155, g * sources.emitters[0]);
      e[1].set(1, 0.44, 0.135, g * 1.25 * sources.emitters[1]);
      e[2].set(1, 0.44, 0.135, g * 1.25 * sources.emitters[2]);
      e[3].set(1, 0.24, 0.045, g * 0.30 * ember);
      u.uEmber.value = ember;
    }
    sparks.update(t, calm ? 0.25 : 0.35 + 0.55 * stoke);
    candleTime.value = t;
    candleCalm.value = calm ? 1 : 0;
  }
  apply();

  return {
    ready,
    hitTarget: hit,
    setCandles(wicks) {
      if (candles) { ctx.roomScene.remove(candles); candles.geometry.dispose(); candles.material.dispose(); candles = null; }
      if (!wicks.length) return;
      candles = makeCandles(wicks, candleTime, candleCalm);
      ctx.roomScene.add(candles);
    },
    prepass() {
      flames.mesh.updateWorldMatrix(true, false);
      if (visible()) flames.prepass(ctx.renderer, ctx.camera);
    },
    poke() { flare = 1; sparks.poke(t); },
    setQuality(q: QualityTier) { flames.setQuality(q); },
    update(dt) {
      dt = Math.min(dt, 0.1);
      t += dt;
      flare *= Math.exp(-dt * 1.5);
      if (flare < 0.002) flare = 0;
      stoke += (ctx.fire.stoke - stoke) * (1 - Math.exp(-dt * 1.6));
      // Embers have thermal mass: they follow the fire by seconds, not frames.
      const want = 0.80 + 0.20 * stoke + flare * 0.12 + (sources.level - 1) * 0.06;
      ember += (want - ember) * (1 - Math.exp(-dt * 0.9));
      flames.update(dt, ctx.reducedMotion ? 0.5 : 0.74 + 0.08 * stoke, 1);
      apply();
    },
    dispose() {
      disposed = true;
      ctx.roomScene.remove(root);
      if (candles) { ctx.roomScene.remove(candles); candles.geometry.dispose(); candles.material.dispose(); }
      flames.dispose();
      sparks.dispose();
      stack?.dispose();
      hit.geometry.dispose();
      (hit.material as THREE.Material).dispose();
      sources.texture.dispose();
      noise.dispose();
    },
  };
}

export { BOX_MAX as FIRE_BOX_MAX, BOX_MIN as FIRE_BOX_MIN };
