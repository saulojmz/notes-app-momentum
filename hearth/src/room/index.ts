import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Ctx, Room } from '../core/contracts';
import { loadBytes } from '../core/assets';
import { bakedMaterial, FIRE_REST, type BakedParams, type LightmapPair, type RoomUniforms } from './material';
import { createWindow } from './window';

interface PropInfo { metal: number; alpha: boolean; metalTex?: boolean; }
interface Meta { wicks: number[][]; lamp: number[]; tea: number[]; props: Record<string, PropInfo>; }

type Look = Omit<BakedParams, 'lm' | 'map' | 'nr' | 'metalMap'> & { bare?: boolean; tex?: string };
const LOOKS: Record<string, Look> = {
  stone: { normalScale: 1.15, spec: 0.7 },
  dressed: { normalScale: 0.9, roughness: 0.95, spec: 0.6 },
  brick: { normalScale: 0.9, spec: 0.22 },
  plaster: { normalScale: 0.7, spec: 0.6 },
  oak: { roughness: 0.82, normalScale: 0.7 },
  beam: { normalScale: 0.9 },
  paint: { roughness: 0.8, normalScale: 0.35, spec: 0.55 },
  velvet: { fuzz: 0.6, spec: 0.5, doubleSided: true },
  wool: { fuzz: 0.25, spec: 0.4, doubleSided: true },
  rug: { fuzz: 0.12, normalScale: 0.8, spec: 0.4 },
  brass: { bare: true, metalness: 1, roughness: 0.27, doubleSided: true },
  iron: { bare: true, metalness: 0.9, roughness: 0.5 },
  fancy_picture_frame_02: { roughness: 0.72 },
  tea: { bare: true, roughness: 0.06 },
  Armchair_01: { fuzz: 0.15, roughBias: -0.05 },
  potted_plant_02_leaves: { doubleSided: true },
};

export function createRoom(ctx: Ctx): Room {
  const root = new THREE.Group();
  root.name = 'room';
  const listeners = new Set<(p: number) => void>();
  const owned: { dispose(): void }[] = [];
  const uniforms: RoomUniforms = {
    uFire: { value: new THREE.Color(1, 1, 1) },
    uFirePos: { value: FIRE_REST.clone() },
    uEnvScale: { value: 1 },
  };
  const materials: THREE.MeshStandardMaterial[] = [];
  const candleWicks: THREE.Vector3[] = [];
  const teaPosition = new THREE.Vector3(1.4, 0.53, 1.0);
  // Sampler state is fixed at upload, so this follows the tier the room was loaded with.
  const anisotropy = { low: 2, medium: 4, high: 8, ultra: 8 }[ctx.quality];
  let disposed = false;
  let env: THREE.WebGLRenderTarget | null = null;
  let last = -1;

  // Baked surfaces ignore these; they exist for the books and any other dynamic object.
  const fireLight = new THREE.PointLight(0xffffff, 0, 7, 2);
  fireLight.name = 'fireLight';
  const pictureLight = new THREE.SpotLight(new THREE.Color(1, 0.64, 0.34), 5, 3, 1.15, 0.8, 1.6);
  pictureLight.name = 'pictureLight';
  pictureLight.position.set(1.35, 2.36, 0.62);
  pictureLight.target.position.set(1.35, 1.2, 0.2);
  root.add(fireLight, pictureLight, pictureLight.target);

  const total = 1;
  const progress = (p: number) => { if (p > last) { last = p; for (const cb of listeners) cb(Math.min(p / total, 1)); } };

  async function texture(path: string, srgb: boolean, lightmap = false): Promise<THREE.Texture> {
    // Decoding from bytes keeps this working where blob: and fetch() are blocked.
    let bmp = await createImageBitmap(new Blob([await loadBytes(`room/${path}`)], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (ctx.quality === 'low' && !lightmap && bmp.width > 512) {
      const small = await createImageBitmap(bmp, { resizeWidth: bmp.width >> 1, resizeHeight: bmp.height >> 1, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      bmp.close();
      bmp = small;
    }
    const t = new THREE.Texture(bmp);
    t.flipY = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    if (lightmap) {
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
    } else {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = Math.min(anisotropy, ctx.renderer.capabilities.getMaxAnisotropy());
    }
    t.needsUpdate = true;
    // The bitmap is redundant once uploaded.
    t.onUpdate = () => { bmp.close(); t.onUpdate = null; };
    owned.push(t);
    return t;
  }

  async function load(): Promise<void> {
    const glb = await loadBytes('room/room.glb', (l, t) => progress(t ? (l / t) * 0.45 : 0.1));
    const gltf = await new GLTFLoader().parseAsync(glb, '');
    const meta = gltf.scene.userData as Meta;
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => { if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh); });
    // GLTFLoader sanitises node names, but keeps material names verbatim.
    const nameOf = (m: THREE.Mesh) => (m.material as THREE.Material).name;

    const jobs: Promise<void>[] = [];
    let done = 0;
    const tex = new Map<string, THREE.Texture>();
    const want = (key: string, srgb: boolean, lm = false) => {
      if (tex.has(key)) return;
      tex.set(key, null!);
      jobs.push(texture(key, srgb, lm).then((t) => { tex.set(key, t); progress(0.45 + (++done / jobs.length) * 0.5); }));
    };
    for (const m of meshes) {
      const n = nameOf(m);
      if (LOOKS[n]?.bare || n.endsWith('_glass')) continue;
      want(`tex/${n}_a.webp`, true);
      want(`tex/${n}_n.webp`, false);
      if (meta.props[n]?.metalTex) want(`tex/${n}_m.webp`, false);
    }
    for (const a of 'AB') { want(`lm_${a}_fire.webp`, false, true); want(`lm_${a}_amb.webp`, false, true); }
    const view = createWindow(texture);
    jobs.push(view.ready);
    await Promise.all(jobs);
    if (disposed) return;

    const lm: Record<string, LightmapPair> = {};
    for (const a of 'AB') lm[a] = { fire: tex.get(`lm_${a}_fire.webp`)!, amb: tex.get(`lm_${a}_amb.webp`)! };
    tex.get('tex/rug_n.webp')?.repeat.set(5, 3.6);

    for (const m of meshes) {
      const n = nameOf(m);
      (m.material as THREE.Material).dispose();
      owned.push(m.geometry);
      m.matrixAutoUpdate = false;
      if (n.endsWith('_glass')) {
        const g = chimneyGlass(new THREE.Vector3().fromArray(meta.lamp));
        m.material = g; m.renderOrder = 6; owned.push(g); materials.push(g);
        continue;
      }
      const atlas = m.name.endsWith('B') ? 'B' : 'A';
      const info = meta.props[n];
      const look = LOOKS[n] ?? {};
      const mat = bakedMaterial({
        metalness: info?.metal ?? 0,
        alphaTest: info?.alpha ? 0.5 : 0,
        ...look,
        map: tex.get(`tex/${n}_a.webp`), nr: tex.get(`tex/${n}_n.webp`), metalMap: tex.get(`tex/${n}_m.webp`), lm: lm[atlas],
      }, uniforms);
      mat.name = n;
      m.material = mat;
      owned.push(mat); materials.push(mat);
    }
    root.add(gltf.scene, view.object);
    owned.push(view);
    root.updateMatrixWorld(true);
    for (const w of meta.wicks) candleWicks.push(new THREE.Vector3().fromArray(w));
    teaPosition.fromArray(meta.tea);

    env = captureEnvironment(ctx, root, candleWicks);
    for (const m of materials) { m.envMap = env.texture; m.needsUpdate = true; }
    ctx.envMap = env.texture;
    ctx.roomScene.add(root);
    progress(1);
  }

  const ready = load();

  return {
    ready,
    candleWicks,
    teaPosition,
    onProgress(cb) { listeners.add(cb); if (last >= 0) cb(last); },
    update() {
      const f = ctx.fire;
      uniforms.uFire.value.copy(f.color).multiplyScalar(f.intensity);
      uniforms.uFirePos.value.copy(f.position);
      uniforms.uEnvScale.value = 0.55 + 0.45 * f.intensity;
      fireLight.position.copy(f.position);
      fireLight.color.setRGB(1, 0.46, 0.155).multiply(f.color);
      fireLight.intensity = 5 * f.intensity;
    },
    dispose() {
      disposed = true;
      root.removeFromParent();
      for (const o of owned) o.dispose();
      env?.dispose();
      if (env && ctx.envMap === env.texture) ctx.envMap = null;
      listeners.clear();
    },
  };
}

/** Thin lamp glass: almost invisible head-on, bright at grazing rims, warmed from inside by the flame. */
function chimneyGlass(flame: THREE.Vector3): THREE.MeshStandardMaterial {
  const g = new THREE.MeshStandardMaterial({ color: 0x0c0a08, roughness: 0.05, transparent: true, opacity: 0.05, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
  g.onBeforeCompile = (s) => {
    s.uniforms.uFlame = { value: flame };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\nuniform vec3 uFlame;')
      .replace('#include <opaque_fragment>', `
        float rim = pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5);
        float warm = exp(-distance(vW, uFlame + vec3(0.0, 0.03, 0.0)) * 16.0);
        outgoingLight = totalSpecular + vec3(1.0, 0.52, 0.2) * warm * (0.35 + rim * 2.2) + vec3(0.05, 0.035, 0.022) * rim;
        diffuseColor.a = clamp(opacity + rim * 0.55 + warm * 0.25 + dot(totalSpecular, vec3(0.6)), 0.0, 1.0);
        #include <opaque_fragment>`);
  };
  return g;
}

/** Renders the lit room into a PMREM, with glowing proxies standing in for flames other systems draw. */
function captureEnvironment(ctx: Ctx, root: THREE.Object3D, wicks: THREE.Vector3[]): THREE.WebGLRenderTarget {
  const { renderer } = ctx;
  const scene = new THREE.Scene();
  const parent = root.parent;
  scene.add(root);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 4.2, 1.4), toneMapped: false }));
  glow.position.set(-0.75, 0.42, 0.18);
  glow.scale.set(0.2, 0.22, 0.12);
  scene.add(glow);
  const cg = new THREE.SphereGeometry(0.016, 8, 6);
  const cm = new THREE.MeshBasicMaterial({ color: new THREE.Color(26, 14, 5), toneMapped: false });
  for (const w of wicks) { const s = new THREE.Mesh(cg, cm); s.position.copy(w); s.position.y += 0.02; scene.add(s); }

  const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cube = new THREE.CubeCamera(0.05, 20, rt);
  cube.position.set(0.3, 1.2, 1.6);
  const tm = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  cube.update(renderer, scene);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const out = pmrem.fromCubemap(rt.texture);
  renderer.toneMapping = tm;
  pmrem.dispose(); rt.dispose(); cg.dispose(); cm.dispose(); glow.geometry.dispose(); (glow.material as THREE.Material).dispose();
  root.removeFromParent();
  parent?.add(root);
  return out;
}
