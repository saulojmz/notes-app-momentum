import * as THREE from 'three';
import type { Ctx, Pipeline, QualityTier } from '../core/contracts';
import { TIERS, type TierSpec } from './tiers';
import { defaultTunables, type PostTunables } from './tunables';
import { blueNoiseTexture, grainTexture } from './noise';
import { Governor } from './governor';
import * as S from './shaders';

export type { PostTunables } from './tunables';

export interface PostPipeline extends Pipeline {
  /** Live art-direction knobs, read every frame. */
  tunables: PostTunables;
  /** Compiles both scenes against the pipeline's own targets, so entering the room does not hitch. */
  warmup(): Promise<void>;
}

type Uniforms = Record<string, THREE.IUniform>;

const TONE: Record<PostTunables['toneMap'], number> = { hearth: 0, agx: 1, aces: 2, neutral: 3 };
const DEBUG: Record<PostTunables['debug'], number> = { none: 0, ao: 1, room: 1, bloom: 2, blur: 3, coc: 4, overlay: 5 };

const smooth = (x: number) => { const t = Math.min(Math.max(x, 0), 1); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function pass(fragmentShader: string, uniforms: Uniforms, defines: Record<string, string | number> = {}): THREE.RawShaderMaterial {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: S.VERT, fragmentShader, uniforms, defines,
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
  });
}

function target(type: THREE.TextureDataType, format: THREE.PixelFormat, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter): THREE.WebGLRenderTarget {
  return new THREE.WebGLRenderTarget(1, 1, { type, format, minFilter: filter as THREE.MinificationTextureFilter, magFilter: filter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
}

/** Everything whose size follows the room render. Two exist: full quality, and a small one used behind the open book. */
class RoomSet {
  w = 0; h = 0;
  readonly color: THREE.WebGLRenderTarget;
  readonly invZ: THREE.WebGLRenderTarget;
  readonly ao: THREE.WebGLRenderTarget;
  readonly aoTmp: THREE.WebGLRenderTarget;
  readonly resolved = target(THREE.HalfFloatType, THREE.RGBAFormat);

  constructor(samples: number, floatZ: boolean) {
    this.color = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, samples, generateMipmaps: false,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false,
      depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
    });
    this.invZ = target(floatZ ? THREE.FloatType : THREE.HalfFloatType, THREE.RedFormat, THREE.NearestFilter);
    this.ao = target(THREE.HalfFloatType, THREE.RGFormat, THREE.NearestFilter);
    this.aoTmp = this.ao.clone();
  }

  setSize(w: number, h: number, aoScale: number): void {
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.color.setSize(w, h);
    this.resolved.setSize(w, h);
    const aw = Math.max(1, Math.round(w * aoScale)), ah = Math.max(1, Math.round(h * aoScale));
    this.invZ.setSize(aw, ah); this.ao.setSize(aw, ah); this.aoTmp.setSize(aw, ah);
  }

  dispose(): void {
    this.color.depthTexture?.dispose();
    for (const t of [this.color, this.invZ, this.ao, this.aoTmp, this.resolved]) t.dispose();
  }
}

export function createPipeline(ctx: Ctx): PostPipeline {
  const { renderer } = ctx;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const floatZ = !!gl.getExtension('EXT_color_buffer_float');
  if (!floatZ) gl.getExtension('EXT_color_buffer_half_float');
  const halfSamples: number[] = Array.from((gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null) ?? []);
  const samplesFor = (n: number) => halfSamples.reduce((best, s) => (s <= n && s > best ? s : best), 0);

  const tunables = defaultTunables();
  const governor = new Governor();
  const stats = { fps: 60, suggestedDpr: ctx.viewport.dpr };

  /* ---- fullscreen triangle ---- */
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(tri);
  quad.frustumCulled = false;
  const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blit = (mat: THREE.Material, to: THREE.WebGLRenderTarget | null) => {
    quad.material = mat;
    renderer.setRenderTarget(to);
    renderer.render(quad, ortho);
  };

  /* ---- materials ---- */
  const blue = blueNoiseTexture(), grain = grainTexture();
  const u = <T>(value: T) => ({ value });
  const nearFar = u(new THREE.Vector2());
  const mInvZ = pass(S.INV_DEPTH, { tDepth: u(null), uNearFar: nearFar });
  const mAo = pass(S.GTAO, { tInvZ: u(null), uTan: u(new THREE.Vector2()), uRadius: u(0) }, { SLICES: 3, STEPS: 5 });
  const mAoBlur = pass(S.AO_BLUR, { tAo: u(null), uDir: u(new THREE.Vector2()) });
  const mResolve = pass(S.RESOLVE, {
    tColor: u(null), tDepth: u(null), tAo: u(null), uNearFar: nearFar,
    uAo: u(new THREE.Vector3()), uAoProtect: u(new THREE.Vector2()), uCoc: u(new THREE.Vector3()), uDebugAo: u(0),
  });
  const mWork = pass(S.DOWN_WORK, { tMap: u(null), uTexel: u(new THREE.Vector2()) });
  const mBright = pass(S.BLOOM_DOWN, { tMap: u(null), uTexel: u(new THREE.Vector2()), uThreshold: u(new THREE.Vector2()) }, { FIRST: 1 });
  const mDown = pass(S.BLOOM_DOWN, { tMap: u(null), uTexel: u(new THREE.Vector2()), uThreshold: u(new THREE.Vector2()) });
  const mUp = pass(S.BLOOM_UP, { tFine: u(null), tCoarse: u(null), uTexel: u(new THREE.Vector2()), uFine: u(new THREE.Vector3()), uCoarse: u(new THREE.Vector3()) });
  const mBokeh = pass(S.BOKEH, { tMap: u(null), uTaps: u<THREE.Vector2[]>([]), uTexel: u(new THREE.Vector2()), uHeight: u(0), uBoost: u(0), uCatEye: u(0) }, { TAPS: 64 });
  const mFill = pass(S.BOKEH_FILL, { tMap: u(null), uTexel: u(new THREE.Vector2()), uHeight: u(0), uSpacing: u(0) });
  const mGrade = pass(S.GRADE, {
    tRoom: u(null), tBlur: u(null), tBloom: u(null), tOverlay: u(null), tBlue: u(blue), tGrain: u(grain),
    uResolution: u(new THREE.Vector2()), uUseBlur: u(0), uUseOverlay: u(0), uRoomHeight: u(0), uFocus: u(0), uExposure: u(new THREE.Vector2(1, 1)),
    uBloom: u(0), uDim: u(new THREE.Vector3()), uVignette: u(new THREE.Vector2()), uGrade: u(new THREE.Vector3()), uCA: u(0),
    uGrain: u(new THREE.Vector3()), uNoiseOffset: u(new THREE.Vector4()), uDebug: u(0),
  }, { TONEMAP: 0 });
  const materials = [mInvZ, mAo, mAoBlur, mResolve, mWork, mBright, mDown, mUp, mBokeh, mFill, mGrade];

  /* ---- targets ---- */
  let tier: TierSpec = TIERS[ctx.quality];
  let full = new RoomSet(samplesFor(tier.roomSamples), floatZ);
  let small = new RoomSet(samplesFor(4), floatZ);
  let overlay = makeOverlay();
  const work = target(THREE.HalfFloatType, THREE.RGBAFormat);
  const blurA = target(THREE.HalfFloatType, THREE.RGBAFormat);
  const blurB = target(THREE.HalfFloatType, THREE.RGBAFormat);
  let mips: { down: THREE.WebGLRenderTarget; up: THREE.WebGLRenderTarget }[] = [];

  function makeOverlay(): THREE.WebGLRenderTarget {
    return new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, samples: samplesFor(tier.overlaySamples), generateMipmaps: false,
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, stencilBuffer: false, depthBuffer: true, resolveDepthBuffer: false,
    });
  }

  const buf = new THREE.Vector2();
  let outW = 0, outH = 0, aspect = 1;
  let focus = 0, reveal = 1;
  let taps: THREE.Vector2[] = [];
  let tapKey = '';

  function layout(): void {
    renderer.getDrawingBufferSize(buf);
    outW = Math.max(1, Math.floor(buf.x)); outH = Math.max(1, Math.floor(buf.y));
    aspect = outW / outH;
    const s = Math.min(1, Math.sqrt(tier.roomPixels / (outW * outH))) * governor.roomScale;
    // Sizes a hair below native would only add resampling softness.
    const k = s > 0.94 ? 1 : s;
    const rw = Math.max(2, Math.round(outW * k)), rh = Math.max(2, Math.round(outH * k));
    full.setSize(rw, rh, tier.aoScale);
    const wh = Math.max(2, Math.min(rh, tier.workHeight)), ww = Math.max(2, Math.round(wh * aspect));
    const sh = Math.max(2, Math.min(rh, Math.round(wh * 1.4)));
    small.setSize(Math.max(2, Math.round(sh * aspect)), sh, tier.aoScale);
    overlay.setSize(outW, outH);
    work.setSize(ww, wh); blurA.setSize(ww, wh); blurB.setSize(ww, wh);
    while (mips.length > tier.bloomMips) { const m = mips.pop()!; m.down.dispose(); m.up.dispose(); }
    while (mips.length < tier.bloomMips) mips.push({ down: target(THREE.HalfFloatType, THREE.RGBAFormat), up: target(THREE.HalfFloatType, THREE.RGBAFormat) });
    let mw = ww, mh = wh;
    for (const m of mips) {
      mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1);
      m.down.setSize(mw, mh); m.up.setSize(mw, mh);
    }
    const maxDpr = Math.min(window.devicePixelRatio || 1, 3);
    const css = (outW * outH) / Math.max(renderer.getPixelRatio() ** 2, 1e-6);
    const budget = Math.sqrt(tier.outputPixels / Math.max(css, 1));
    const top = Math.min(maxDpr, Math.max(budget, Math.min(1, maxDpr)));
    stats.suggestedDpr = Math.max(0.6, Math.round(top * governor.dprScale * 20) / 20);
    roomValid = false;
  }

  function applyTier(): void {
    const set = (m: THREE.ShaderMaterial, k: string, v: number) => { if (m.defines[k] !== v) { m.defines[k] = v; m.needsUpdate = true; } };
    set(mAo, 'SLICES', tier.aoSlices); set(mAo, 'STEPS', tier.aoSteps); set(mBokeh, 'TAPS', tier.bokehTaps);
    tapKey = '';
  }

  /** Vogel spiral bent into a softly rounded polygon, computed once per lens shape. */
  function updateTaps(): void {
    const { bokehBlades: blades, bokehPolygon: poly } = tunables;
    const key = `${tier.bokehTaps}/${blades}/${poly}`;
    if (key === tapKey) return;
    tapKey = key;
    taps = [];
    const seg = (Math.PI * 2) / Math.max(3, blades);
    for (let i = 0; i < tier.bokehTaps; i++) {
      const r = Math.sqrt((i + 0.5) / tier.bokehTaps), th = i * 2.399963;
      const local = (((th + 0.3) % seg) + seg) % seg - seg / 2;
      const edge = lerp(1, Math.cos(seg / 2) / Math.cos(local), poly);
      taps.push(new THREE.Vector2(Math.cos(th) * r * edge, Math.sin(th) * r * edge));
    }
    mBokeh.uniforms.uTaps.value = taps;
    mFill.uniforms.uSpacing.value = Math.sqrt(1 / tier.bokehTaps) * 1.15;
  }

  /* ---- scene state helpers ---- */
  const drawable = (o: THREE.Object3D): boolean => {
    if (!o.visible) return false;
    const m = o as THREE.Mesh & THREE.Points & THREE.Line & THREE.Sprite;
    if ((m.isMesh || m.isPoints || m.isLine || m.isSprite) && o.layers.test(ctx.camera.layers)) return true;
    for (let i = 0; i < o.children.length; i++) if (drawable(o.children[i])) return true;
    return false;
  };
  const savedClear = new THREE.Color();
  const black = new THREE.Color(0);
  const fwd = new THREE.Vector3();
  const lastCam = new THREE.Matrix4();
  let roomValid = false, roomAge = 0, roomWasSmall = false;

  const cameraMoved = () => {
    const a = ctx.camera.matrixWorld.elements, b = lastCam.elements;
    let d = 0;
    for (let i = 0; i < 16; i++) d = Math.max(d, Math.abs(a[i] - b[i]));
    return d > 0.004; // more than idle sway can do in one skipped frame
  };

  function renderRoom(set: RoomSet): void {
    const { camera } = ctx;
    const t = tunables;
    renderer.setRenderTarget(set.color);
    renderer.setClearColor(black, 1);
    renderer.clear(true, true, false);
    renderer.render(ctx.roomScene, camera);

    const depth = set.color.depthTexture;
    nearFar.value.set(camera.near, camera.far);
    mInvZ.uniforms.tDepth.value = depth;
    blit(mInvZ, set.invZ);

    mAo.uniforms.tInvZ.value = set.invZ.texture;
    const p = camera.projectionMatrix.elements;
    mAo.uniforms.uTan.value.set(1 / p[0], 1 / p[5]);
    mAo.uniforms.uRadius.value = t.aoRadius;
    blit(mAo, set.ao);
    mAoBlur.uniforms.tAo.value = set.ao.texture; mAoBlur.uniforms.uDir.value.set(1, 0);
    blit(mAoBlur, set.aoTmp);
    mAoBlur.uniforms.tAo.value = set.aoTmp.texture; mAoBlur.uniforms.uDir.value.set(0, 1);
    blit(mAoBlur, set.ao);

    // Both home and shelf views look at the back wall, so that is where the lens is focused.
    camera.getWorldDirection(fwd);
    const dist = fwd.z < -0.2 ? Math.min(Math.max((camera.position.z - 0.25) / -fwd.z, 0.4), 6) : 4;
    const r = mResolve.uniforms;
    r.tColor.value = set.color.texture; r.tDepth.value = depth; r.tAo.value = set.ao.texture;
    r.uAo.value.set(t.aoIntensity, t.aoPower, t.microContrast);
    r.uAoProtect.value.set(t.aoProtectLo, t.aoProtectHi);
    r.uCoc.value.set(t.homeDof * (1 - focus), 1 / dist, t.focusRadius * focus);
    r.uDebugAo.value = t.debug === 'ao' ? 1 : 0;
    blit(mResolve, set.resolved);

    /* fixed-size working image -> bloom, bokeh */
    mWork.uniforms.tMap.value = set.resolved.texture;
    mWork.uniforms.uTexel.value.set(1 / work.width, 1 / work.height);
    blit(mWork, work);
    bloom();
    if (t.homeDof > 0 || focus > 0) {
      updateTaps();
      const b = mBokeh.uniforms;
      b.tMap.value = work.texture; b.uTexel.value.set(1 / work.width, 1 / work.height);
      b.uHeight.value = work.height; b.uBoost.value = t.bokehBoost * focus; b.uCatEye.value = t.bokehCatEye;
      blit(mBokeh, blurA);
      const f = mFill.uniforms;
      f.tMap.value = blurA.texture; f.uTexel.value.copy(b.uTexel.value); f.uHeight.value = work.height;
      blit(mFill, blurB);
    }
  }

  function bloom(): void {
    const t = tunables, n = mips.length;
    mBright.uniforms.uThreshold.value.set(t.bloomThreshold, Math.max(t.bloomKnee, 1e-3));
    for (let i = 0; i < n; i++) {
      const m = i === 0 ? mBright : mDown, src = i === 0 ? work : mips[i - 1].down;
      m.uniforms.tMap.value = src.texture;
      m.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      blit(m, mips[i].down);
    }
    // Weights depend on each mip's size on screen rather than its index, so every tier glows alike.
    let total = 0;
    for (const m of mips) total += weight(m.down.height);
    for (let i = n - 2; i >= 0; i--) {
      const fine = mips[i].down, coarse = i === n - 2 ? mips[n - 1].down : mips[i + 1].up;
      mUp.uniforms.tFine.value = fine.texture;
      mUp.uniforms.tCoarse.value = coarse.texture;
      mUp.uniforms.uTexel.value.set(1 / coarse.width, 1 / coarse.height);
      tinted(mUp.uniforms.uFine.value, fine.height, weight(fine.height) / total);
      if (i === n - 2) tinted(mUp.uniforms.uCoarse.value, coarse.height, weight(coarse.height) / total);
      else mUp.uniforms.uCoarse.value.set(1, 1, 1);
      blit(mUp, mips[i].up);
    }
  }
  const weight = (h: number) => Math.pow(h / 270, -lerp(-0.6, 0.6, tunables.bloomSpread));
  const tinted = (v: THREE.Vector3, h: number, w: number) => {
    const k = tunables.halation * smooth(1 - h / 150);
    v.set(w * (1 + 0.12 * k), w * (1 - 0.18 * k), w * (1 - 0.5 * k));
  };

  function render(dt: number, capped = false): void {
    const now = performance.now();
    const reading = focus >= 0.999;
    if (governor.tick(now, reveal >= 1 && !document.hidden && !capped, reading)) layout();
    stats.fps = governor.fps;

    renderer.getDrawingBufferSize(buf);
    if (Math.floor(buf.x) !== outW || Math.floor(buf.y) !== outH) layout();
    const tone = TONE[tunables.toneMap];
    if (mGrade.defines.TONEMAP !== tone) { mGrade.defines.TONEMAP = tone; mGrade.needsUpdate = true; }

    const prevTarget = renderer.getRenderTarget(), prevAuto = renderer.autoClear, prevAlpha = renderer.getClearAlpha();
    renderer.getClearColor(savedClear);
    renderer.autoClear = false;

    const set = reading ? small : full;
    roomAge += dt;
    // Tolerance keeps a 60 Hz display on a clean every-other-frame cadence.
    const due = !reading || roomWasSmall !== reading || !roomValid || roomAge >= 1 / tunables.readingRoomFps - 0.004 || cameraMoved();
    if (due) {
      renderRoom(set);
      lastCam.copy(ctx.camera.matrixWorld);
      roomAge = 0; roomValid = true; roomWasSmall = reading;
    }

    const hasOverlay = drawable(ctx.overlayScene);
    if (hasOverlay) {
      renderer.setRenderTarget(overlay);
      renderer.setClearColor(black, 0);
      renderer.clear(true, true, false);
      renderer.render(ctx.overlayScene, ctx.camera);
    }

    grade(set, hasOverlay);

    renderer.setClearColor(savedClear, prevAlpha);
    renderer.autoClear = prevAuto;
    renderer.setRenderTarget(prevTarget);
  }

  let grainClock = 0, grainX = 0, grainY = 0, frame = 0;
  function grade(set: RoomSet, hasOverlay: boolean): void {
    const t = tunables, g = mGrade.uniforms, f = smooth(focus);
    g.tRoom.value = set.resolved.texture;
    g.tBlur.value = blurB.texture;
    g.tBloom.value = mips[0].up.texture;
    g.tOverlay.value = overlay.texture;
    g.uResolution.value.set(outW, outH);
    g.uUseBlur.value = t.homeDof > 0 || focus > 0 ? 1 : 0;
    g.uUseOverlay.value = hasOverlay ? 1 : 0;
    g.uRoomHeight.value = set.h;
    g.uFocus.value = f;
    // Fading the light rather than the picture means the embers are the first thing you see.
    const lit = Math.pow(reveal, 2.2);
    // The book leaves the shelf under the room's exposure and arrives at 1, where paper values are exact.
    g.uExposure.value.set(t.exposure * lit, lerp(t.exposure, 1, f) * lit);
    g.uBloom.value = t.bloomStrength * mips.length;
    const dim = lerp(1, t.focusDim, f), warm = t.focusWarmth * f;
    g.uDim.value.set(dim * (1 + warm * 0.35), dim, dim * (1 - warm));
    g.uVignette.value.set(lerp(t.vignette, t.focusVignette, f), t.vignette);
    g.uGrade.value.set(t.contrast, t.saturation, t.splitTone);
    g.uCA.value = t.chromaticAberration;
    g.uDebug.value = DEBUG[t.debug];
    const px = Math.max(1, outH / 1080);
    g.uGrain.value.set(t.grain, px, 0);
    frame = (frame + 1) & 1023;
    const now = performance.now();
    if (now - grainClock > (ctx.reducedMotion ? 1e9 : 41)) {
      grainClock = now;
      grainX = Math.random(); grainY = Math.random();
    }
    const still = ctx.reducedMotion ? 0 : frame;
    g.uNoiseOffset.value.set((still * 25) & 63, (still * 37) & 63, grainX, grainY);
    blit(mGrade, null);
  }

  applyTier();
  layout();

  return {
    tunables,
    stats,
    render,
    resize() { layout(); governor.hold(); },
    setQuality(q: QualityTier) {
      const next = TIERS[q];
      if (next === tier) return;
      const prev = tier;
      tier = next;
      if (samplesFor(prev.roomSamples) !== samplesFor(next.roomSamples)) { full.dispose(); full = new RoomSet(samplesFor(next.roomSamples), floatZ); }
      if (samplesFor(prev.overlaySamples) !== samplesFor(next.overlaySamples)) { overlay.dispose(); overlay = makeOverlay(); }
      governor.reset();
      applyTier();
      layout();
    },
    setFocus(v: number) { focus = Math.min(Math.max(v, 0), 1); },
    setReveal(v: number) {
      reveal = Math.min(Math.max(v, 0), 1);
      if (reveal < 1) governor.hold(2);
    },
    async warmup() {
      const prev = renderer.getRenderTarget();
      // Program variants depend on the bound target, so compiling against the canvas would warm the wrong ones.
      renderer.setRenderTarget(full.color);
      const a = renderer.compileAsync(ctx.roomScene, ctx.camera);
      renderer.setRenderTarget(overlay);
      const b = renderer.compileAsync(ctx.overlayScene, ctx.camera);
      renderer.setRenderTarget(prev);
      // Allocate the reading-mode targets now instead of on the first page.
      for (const t of [small.color, small.invZ, small.ao, small.aoTmp, small.resolved]) renderer.initRenderTarget(t);
      await Promise.all([a, b]);
    },
    dispose() {
      full.dispose(); small.dispose(); overlay.dispose();
      work.dispose(); blurA.dispose(); blurB.dispose();
      for (const m of mips) { m.down.dispose(); m.up.dispose(); }
      mips = [];
      for (const m of materials) m.dispose();
      blue.dispose(); grain.dispose(); tri.dispose();
    },
  };
}
