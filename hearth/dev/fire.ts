/**
 * ?view=home|close|shelf|side|top  ?bloom=0  ?q=low..ultra  ?stoke=1  ?calm=1  ?noflame=1  ?blur=1  ?run=1 (realtime) ?room=1 (real room GLB) ?post=1 (real post pipeline) ?focus=0..1
 * window.__fire.step(t): advance deterministically to absolute time t (s) and render. .strip(cols, rows, t0, dt, crop) tiles frames.
 */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import type { QualityTier } from '../src/core/contracts';
import { mockCtx } from '../src/core/mockctx';
import { createFire } from '../src/fire';

const q = new URLSearchParams(location.search);
const ctx = mockCtx();
ctx.quality = (q.get('q') as QualityTier) ?? 'high';
ctx.fire.stoke = Number(q.get('stoke') ?? 1);
ctx.reducedMotion = q.get('calm') === '1';
const cam = ctx.camera;
const views: Record<string, [number[], number[], number]> = {
  home: [[0.35, 1.38, 4.35], [0.05, 1.12, 0], 38],
  fire: [[0.0, 1.0, 3.2], [-0.75, 0.5, 0.2], 17],
  zoom: [[0.35, 1.38, 4.35], [-0.75, 0.5, 0.2], 13],
  close: [[-0.55, 0.62, 1.75], [-0.75, 0.47, 0.15], 34],
  shelf: [[1.35, 1.55, 1.75], [-0.75, 0.45, 0.15], 34],
  candle: [[-1.35, 1.66, 0.95], [-1.38, 1.655, 0.59], 30],
  side: [[-2.0, 0.8, 1.5], [-0.75, 0.42, 0.15], 30],
  top: [[-0.75, 1.5, 0.95], [-0.75, 0.25, 0.18], 34],
  logs: [[-0.68, 0.5, 1.15], [-0.75, 0.3, 0.2], 34],
};
const [p, l, fov] = views[q.get('view') ?? 'home'];
cam.position.fromArray(p); cam.fov = fov; cam.lookAt(new THREE.Vector3().fromArray(l)); cam.updateProjectionMatrix();

const scene = ctx.roomScene;
// Firebrick stand-in: courses drawn in the shader, lit by the published FireState like the real baked room.
const brick = new THREE.ShaderMaterial({
  side: THREE.DoubleSide,
  uniforms: { uF: { value: new THREE.Vector4() }, uC: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 p; varying vec3 n; void main(){ p=(modelMatrix*vec4(position,1.)).xyz; n=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
  fragmentShader: `varying vec3 p; varying vec3 n; uniform vec4 uF; uniform vec3 uC;
    float h(vec2 v){ return fract(sin(dot(v,vec2(12.98,78.2)))*43758.5); }
    void main(){ vec3 a=abs(n); vec2 u=a.y>.6?p.xz:(a.x>a.z?p.zy:p.xy); vec2 b=u/vec2(.215,.07); b.x+=mod(floor(b.y),2.)*.5; vec2 f=fract(b); vec2 i=floor(b);
      float m=smoothstep(.0,.05,f.x)*smoothstep(1.,.95,f.x)*smoothstep(0.,.12,f.y)*smoothstep(1.,.88,f.y);
      vec3 alb=mix(vec3(.10,.075,.055),vec3(.16,.075,.042)*(.55+.7*h(i)),m); bool inside=p.z<.44&&abs(p.x+.75)<.52&&p.y<.92; float soot=inside?mix(.75,.25,smoothstep(.2,.9,p.y)*exp(-pow((p.x+.75)/.35,2.))):1.;
      vec3 N=dot(n,cameraPosition-p)<0.?-n:n; vec3 d=uF.xyz-p; float r2=dot(d,d); float e=max(dot(N,d)/sqrt(r2),0.)*.8+.12;
      vec3 c=alb*soot*uC*vec3(1.,.55,.24)*uF.w*e*(inside?.28:.6)/(r2+.05)+alb*vec3(.006,.008,.014); gl_FragColor=vec4(c,1.); }`,
});
const quad = (pts: number[][]) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals();
  scene.add(new THREE.Mesh(g, brick));
};
if (q.get('room') !== '1') {
  const X = -0.75, a = 0.5, b = 0.42, y0 = 0.12, y1 = 0.9, zf = 0.45, zb = -0.1;
  quad([[X - b, y0, zb], [X + b, y0, zb], [X + b, y1, zb], [X - b, y1, zb]]);
  quad([[X - a, y0, zf], [X - b, y0, zb], [X - b, y1, zb], [X - a, y1, zf]]);
  quad([[X + a, y0, zf], [X + b, y0, zb], [X + b, y1, zb], [X + a, y1, zf]]);
  quad([[X - a, y0, zf], [X + a, y0, zf], [X + b, y0, zb], [X - b, y0, zb]]);
  quad([[X - a, y1, zf], [X + a, y1, zf], [X + b, y1, zb], [X - b, y1, zb]]);
  quad([[-1.95, 0.12, 0.95], [0.45, 0.12, 0.95], [0.45, 0.12, 0.45], [-1.95, 0.12, 0.45]]);
  quad([[-1.95, 0, 0.95], [0.45, 0, 0.95], [0.45, 0.12, 0.95], [-1.95, 0.12, 0.95]]);
  quad([[-1.75, 0.9, zf], [0.25, 0.9, zf], [0.25, 2.7, zf], [-1.75, 2.7, zf]]);
  quad([[-1.75, 0.12, zf], [X - a, 0.12, zf], [X - a, 0.9, zf], [-1.75, 0.9, zf]]);
  quad([[X + a, 0.12, zf], [0.25, 0.12, zf], [0.25, 0.9, zf], [X + a, 0.9, zf]]);
  quad([[-3.2, 0, 0], [3.2, 0, 0], [3.2, 2.7, 0], [-3.2, 2.7, 0]]);
  quad([[-3.2, 0, 5.2], [3.2, 0, 5.2], [3.2, 0, 0], [-3.2, 0, 0]]);
}

const fire = createFire(ctx);
let pipe: any = null;
const draw = (dt: number) => (pipe ? pipe.render(dt) : composer.render());
let room: { update(dt: number): void } | null = null;
const wicks = [new THREE.Vector3(-1.45, 1.6, 0.6), new THREE.Vector3(-1.32, 1.66, 0.58), new THREE.Vector3(-0.2, 1.6, 0.6)];

const rt = new THREE.WebGLRenderTarget(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(ctx.renderer, rt);
composer.addPass(new RenderPass(scene, cam));
if (q.get('bloom') !== '0') composer.addPass(new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.12, 0.55, 1.0));
// Same film curve as src/post so colour decisions carry over.
composer.addPass(new ShaderPass({
  uniforms: { tDiffuse: { value: null } },
  vertexShader: 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }',
  fragmentShader: `varying vec2 v; uniform sampler2D tDiffuse;
    vec3 curve(vec3 x){ const float P=1.,m=.2,l=.32,c=1.22,a=1.; float l0=(P-m)*l/a,S0=m+l0,S1=m+a*l0,C2=a*P/(P-S1);
      vec3 w0=1.-smoothstep(0.,m,x),w2=step(m+l0,x),w1=1.-w0-w2; return m*pow(max(x,0.)/m,vec3(c))*w0+(m+a*(x-m))*w1+(P-(P-S1)*exp(-C2*(x-S0)/P))*w2; }
    void main(){ vec3 c=max(texture2D(tDiffuse,v).rgb,0.); float p=max(c.r,max(c.g,c.b)); vec3 pc=curve(c); float tp=curve(vec3(p)).r;
      vec3 r=mix(c/max(p,1e-5)*tp,vec3(tp),smoothstep(1.5,14.,p)*.75); c=clamp(mix(pc,r,mix(.9,.35,smoothstep(.02,.35,p))),0.,1.);
      gl_FragColor=vec4(mix(1.055*pow(max(c,1e-6),vec3(1./2.4))-.055,c*12.92,lessThanEqual(c,vec3(.0031308))),1.); }`,
}));
if (q.get('blur') === '1') ctx.renderer.domElement.style.filter = 'blur(12px) brightness(.8)';

let now = 0;
function frame(dt: number) {
  now += dt; ctx.time = now;
  fire.update(dt); room?.update(dt);
  brick.uniforms.uF.value.set(ctx.fire.position.x, ctx.fire.position.y, ctx.fire.position.z, ctx.fire.intensity);
  brick.uniforms.uC.value.copy(ctx.fire.color);
}
const api = {
  ctx, fire,
  step(t: number) { while (now < t - 1e-6) frame(Math.min(1 / 30, t - now)); draw(1 / 30); },
  poke() { fire.poke(); },
  /** Renders cols*rows frames (cell px = window / cols,rows) into one contact sheet. */
  strip(cols: number, rows: number, t0: number, dt: number) {
    const W = Math.floor(innerWidth / cols), H = Math.floor(innerHeight / rows);
    ctx.renderer.setSize(W, H); composer.setSize(W, H); cam.aspect = W / H; cam.updateProjectionMatrix();
    const c = document.createElement('canvas'); c.width = cols * W; c.height = rows * H;
    const g = c.getContext('2d')!; const log: string[] = [];
    for (let i = 0; i < cols * rows; i++) {
      api.step(t0 + i * dt);
      g.drawImage(ctx.renderer.domElement, (i % cols) * W, Math.floor(i / cols) * H, W, H);
      log.push(ctx.fire.intensity.toFixed(3));
    }
    ctx.renderer.domElement.remove(); document.body.appendChild(c); c.style.display = 'block';
    return log.join(' ');
  },
};
(window as any).__fire = api;

async function start() {
  await fire.ready;
  if (q.get('room') === '1') {
    const mod: any = await Object.values(import.meta.glob('../src/room/index.ts'))[0]();
    const r = mod.createRoom(ctx); await r.ready; room = r; fire.setCandles(r.candleWicks);
  } else fire.setCandles(wicks);
  if (q.get('post') === '1') {
    const mod: any = await Object.values(import.meta.glob('../src/post/index.ts'))[0]();
    pipe = mod.createPipeline(ctx); pipe.setReveal?.(1); pipe.setFocus(Number(q.get('focus') ?? 0));
  }
  if (q.get('noflame') === '1') scene.traverse((o) => { if (o.name === 'fire-flames') o.visible = false; });
  api.step(Number(q.get('t') ?? 1));
  (window as any).__ready = true;
  if (q.get('run') === '1') {
    let last = performance.now();
    const loop = (n: number) => { frame(Math.min((n - last) / 1000, 0.1)); last = n; draw(1 / 60); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }
}
start();
