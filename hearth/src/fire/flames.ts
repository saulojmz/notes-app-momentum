import * as THREE from 'three';
import type { QualityTier } from '../core/contracts';
import { BOX_MAX, BOX_MIN } from './sources';

const STEPS: Record<QualityTier, number> = { low: 18, medium: 26, high: 36, ultra: 52 };
const DEPTH_SIZE: Record<QualityTier, number> = { low: 512, medium: 640, high: 768, ultra: 1024 };

const VERT = /* glsl */ `
varying vec3 vP; varying vec4 vClip;
void main(){ vP=position; vClip=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position=vClip; }`;

/**
 * Flames as thin burning sheets. A scalar "fuel" field phi is built from the animated height map plus
 * upward-advected curl warps; light comes from narrow bands of phi (the reaction zone, then inner soot layers).
 * Because each band is a smoothstep, its integral between two samples is known exactly, so the march is
 * free of slicing even with few, widely spaced steps.
 */
const FRAG = /* glsl */ `
precision highp sampler3D;
varying vec3 vP; varying vec4 vClip;
uniform sampler3D tNoise; uniform sampler2D tSource; uniform highp sampler2D tDepth;
uniform vec3 uEye,uFwd,uMin,uMax; uniform vec4 uCrop; uniform vec2 uNearFar; uniform vec2 uWarpT; uniform float uTime,uGain;

const vec4 LO=vec4(-.02,.08,.28,.52), HI=vec4(.17,.33,.62,1.05);

float field(vec3 p,out float up,out float base){
  float h0=max(p.y-.2,0.);
  // log-compressed height: noise features stretch and accelerate as they rise, like buoyant gas
  float a=log(1.+2.6*h0)/2.6;
  vec3 c=vec3(p.x*.9+p.z*.30,a*.80,p.z*.6-p.x*.45);
  vec3 w1=textureLod(tNoise,vec3(c.x*1.55,c.y*1.12-uWarpT.x,c.z*1.55+uTime*.03),0.).xyz;
  float amp=smoothstep(.0,.30,h0);
  vec3 q=p; q.xz+=w1.xz*vec2(.088,.05)*amp; q.y+=w1.y*.06*amp;
  vec3 d=vec3(q.x*.85-q.z*.25,a*.80,q.z*.36+q.x*.5);
  vec4 w2=textureLod(tNoise,vec3(d.x*3.7+.37,d.y*1.75-uWarpT.y,d.z*3.7+.11),0.);
  q.xz+=w2.xz*vec2(.027,.018)*(.18+.82*amp); q.y+=w2.y*.03*amp;
  vec4 s=textureLod(tSource,(q.xz-uMin.xz)/(uMax.xz-uMin.xz),0.);
  float n=textureLod(tNoise,vec3(q.x*2.3+.2,uTime*.10+a*.30,q.z*1.3+.6),0.).a;
  float H=s.x*(1.22-1.55*abs(n))+.004; H=max(H,.03);
  base=s.y; float h=q.y-s.y; up=h/H;
  float phi=1.-up;
  phi+=(w2.w*.42+w1.y*.42)*smoothstep(.12,.9,up);
  // gas needs a few centimetres to ignite and soot up: thin and dim at the root
  phi=min(phi,-.04+(6.+5.*w2.w)*h);
  phi=min(phi,1.3)-smoothstep(.13,.05,s.x)*.8-(1.-s.z)*(1.-smoothstep(.0,.085,h))*1.1;
  // never let the box faces cut a tongue
  vec3 e=min(p-uMin,uMax-p); phi-=.8*(1.-smoothstep(0.,.05,min(e.x,min(p.y-uMin.y+.05,e.z))))+1.3*smoothstep(.16,.0,uMax.y-p.y);
  return phi;
}
void main(){
  vec3 rd=normalize(vP-uEye), inv=1./rd;
  vec3 a=(uMin-uEye)*inv,b=(uMax-uEye)*inv,hi=max(a,b),lo=min(a,b);
  float t0=max(max(lo.x,lo.y),max(lo.z,0.)),t1=min(hi.x,min(hi.y,hi.z));
  vec2 ndc=vClip.xy/vClip.w;
  // Four depth taps inside the pixel give antialiased log silhouettes against the bright gas.
  vec2 duv=(ndc-uCrop.xy)*uCrop.zw, ox=dFdx(duv), oy=dFdy(duv);
  vec4 z=vec4(textureLod(tDepth,duv+ox*.375+oy*.125,0.).x,textureLod(tDepth,duv-ox*.125+oy*.375,0.).x,
              textureLod(tDepth,duv-ox*.375-oy*.125,0.).x,textureLod(tDepth,duv+ox*.125-oy*.375,0.).x);
  vec4 tz=uNearFar.x*uNearFar.y/(uNearFar.y-z*(uNearFar.y-uNearFar.x))/dot(rd,uFwd);
  tz=mix(tz,vec4(t1),step(1.,z));
  t1=min(t1,max(max(tz.x,tz.y),max(tz.z,tz.w)));
  if(t1<=t0) discard;
  float dt=(t1-t0)/float(STEPS);
  // No dither: with band integrals the leftover structure reads as filaments, a dither reads as a screen door.
  float t=t0;
  float up,base; vec3 p=uEye+rd*t;
  float prev=field(p,up,base); vec4 Fp=smoothstep(LO,HI,vec4(prev));
  vec3 L=vec3(0.); float T=1.;
  for(int i=0;i<STEPS;i++){
    float tn=min(t+dt,t1); p=uEye+rd*tn;
    float phi=field(p,up,base); vec4 F=smoothstep(LO,HI,vec4(phi));
    float d=phi-prev; vec4 band;
    if(abs(d)>1e-3) band=(F-Fp)/d*(HI-LO);
    else { vec4 u=clamp((phi-LO)/(HI-LO),0.,1.); band=6.*u*(1.-u); }
    float sg=tn-t, y=p.y-base;
    float cool=smoothstep(.25,1.15,up), foot=smoothstep(.0,.07,y);
    vec3 e=band.x*mix(vec3(1.,.20,.012),vec3(1.,.095,.003),cool)*mix(6.,3.2,cool)
          +band.y*mix(vec3(1.,.40,.05),vec3(1.,.24,.018),cool)*17.
          +band.z*mix(vec3(1.,.535,.13),vec3(1.,.39,.06),cool)*mix(26.,13.,cool)
          +band.w*vec3(1.,.605,.22)*26.;
    e*=.22+.78*foot;
    e+=band.x*vec3(.06,.12,1.)*.35*(1.-smoothstep(.0,.03,y));
    float sig=dot(band,vec4(1.6,5.5,8.,7.5))+.5*cool*step(.0,phi);
    float cov=dot(clamp((tz-t)/max(sg,1e-5),0.,1.),vec4(.25));
    float tr=exp(-sig*sg*cov);
    L+=T*e*sg*cov*(.5+.5*tr); T*=tr;
    prev=phi; Fp=F; t=tn;
    if(T<.01) break;
  }
  gl_FragColor=vec4(L*uGain,1.-T);
}`;

export class Flames {
  readonly mesh: THREE.Mesh<THREE.BoxGeometry, THREE.ShaderMaterial>;
  private rt: THREE.WebGLRenderTarget;
  private depthScene = new THREE.Scene();
  private depthCam = new THREE.Camera();
  private depthMat = new THREE.MeshBasicMaterial({ colorWrite: false });
  private depthMeshes: THREE.Mesh[] = [];
  private lastVP = new THREE.Matrix4();
  private dirty = true;
  private time = 0;

  constructor(noise: THREE.Texture, source: THREE.Texture, quality: QualityTier) {
    const size = BOX_MAX.clone().sub(BOX_MIN), centre = BOX_MAX.clone().add(BOX_MIN).multiplyScalar(0.5);
    const geo = new THREE.BoxGeometry(size.x, size.y, size.z).translate(centre.x, centre.y, centre.z);
    this.rt = this.makeTarget(quality);
    const mat = new THREE.ShaderMaterial({
      defines: { STEPS: STEPS[quality] },
      vertexShader: VERT, fragmentShader: FRAG, toneMapped: false,
      transparent: true, depthWrite: false, depthTest: true,
      // premultiplied: soot dims what is behind, emission adds; destination alpha is left alone
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: {
        tNoise: { value: noise }, tSource: { value: source }, tDepth: { value: this.rt.depthTexture },
        uEye: { value: new THREE.Vector3() }, uFwd: { value: new THREE.Vector3() }, uMin: { value: BOX_MIN }, uMax: { value: BOX_MAX },
        uCrop: { value: new THREE.Vector4() }, uNearFar: { value: new THREE.Vector2() },
        uWarpT: { value: new THREE.Vector2() }, uTime: { value: 0 }, uGain: { value: 1 },
      },
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.name = 'fire-flames';
    this.mesh.renderOrder = 10;
    // Normally a no-op: prepass() already ran for this camera before the main pass began.
    this.mesh.onBeforeRender = (r, _s, cam) => this.prepass(r, cam as THREE.PerspectiveCamera);
    this.depthScene.matrixWorldAutoUpdate = false;
    this.depthCam.matrixAutoUpdate = false;
    this.depthCam.matrixWorldAutoUpdate = false;
  }

  setOccluders(geometries: THREE.BufferGeometry[]): void {
    for (const g of geometries) {
      const m = new THREE.Mesh(g, this.depthMat);
      m.frustumCulled = false;
      this.depthMeshes.push(m);
      this.depthScene.add(m);
    }
    this.dirty = true;
  }

  setQuality(q: QualityTier): void {
    const mat = this.mesh.material;
    if (mat.defines.STEPS === STEPS[q]) return;
    mat.defines.STEPS = STEPS[q];
    mat.needsUpdate = true;
    this.disposeTarget();
    this.rt = this.makeTarget(q);
    mat.uniforms.tDepth.value = this.rt.depthTexture;
    this.dirty = true;
  }

  update(dt: number, rate: number, gain: number): void {
    this.time += dt * rate;
    const u = this.mesh.material.uniforms, t = this.time;
    u.uTime.value = t;
    // vertical scroll in noise tiles; wrapped so precision never degrades over a long evening
    u.uWarpT.value.set((t * 0.48) % 1, (t * 0.82) % 1);
    u.uGain.value = gain;
  }

  private makeTarget(q: QualityTier): THREE.WebGLRenderTarget {
    const s = DEPTH_SIZE[q];
    const rt = new THREE.WebGLRenderTarget(s, Math.round(s * 0.875), { depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    rt.depthTexture = new THREE.DepthTexture(rt.width, rt.height, THREE.UnsignedIntType);
    return rt;
  }

  private vp = new THREE.Matrix4();
  private crop = new THREE.Matrix4();
  private v = new THREE.Vector4();
  private inv = new THREE.Matrix4();

  /** Logs and grate only, tightly cropped to the fire's screen rectangle; skipped while the camera is still. */
  prepass(renderer: THREE.WebGLRenderer, cam: THREE.PerspectiveCamera): void {
    const u = this.mesh.material.uniforms, world = this.mesh.matrixWorld;
    this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).multiply(world);
    this.inv.copy(world).invert();
    u.uEye.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(this.inv);
    u.uFwd.value.set(0, 0, -1).transformDirection(cam.matrixWorld).transformDirection(this.inv);
    u.uNearFar.value.set(cam.near, cam.far);
    // The camera eases to a stop; the last hundredths of a pixel are not worth a redraw.
    let drift = 0;
    for (let i = 0; i < 16; i++) drift = Math.max(drift, Math.abs(this.vp.elements[i] - this.lastVP.elements[i]));
    if (!this.dirty && drift < 2e-5) return;
    this.lastVP.copy(this.vp);
    this.dirty = false;
    let x0 = 1, y0 = 1, x1 = -1, y1 = -1;
    for (let i = 0; i < 8; i++) {
      const v = this.v.set(i & 1 ? BOX_MAX.x : BOX_MIN.x, i & 2 ? BOX_MAX.y : BOX_MIN.y, i & 4 ? BOX_MAX.z : BOX_MIN.z, 1).applyMatrix4(this.vp);
      const w = Math.max(v.w, 1e-3);
      x0 = Math.min(x0, v.x / w); x1 = Math.max(x1, v.x / w); y0 = Math.min(y0, v.y / w); y1 = Math.max(y1, v.y / w);
    }
    x0 = Math.max(x0, -1); y0 = Math.max(y0, -1); x1 = Math.min(x1, 1); y1 = Math.min(y1, 1);
    if (x1 <= x0 || y1 <= y0) return;
    const sx = 2 / (x1 - x0), sy = 2 / (y1 - y0);
    u.uCrop.value.set(x0, y0, sx * 0.5, sy * 0.5);
    this.crop.set(sx, 0, 0, -(x1 + x0) / (x1 - x0), 0, sy, 0, -(y1 + y0) / (y1 - y0), 0, 0, 1, 0, 0, 0, 0, 1);
    this.depthCam.projectionMatrix.multiplyMatrices(this.crop, cam.projectionMatrix);
    this.depthCam.projectionMatrixInverse.copy(this.depthCam.projectionMatrix).invert();
    this.depthCam.matrixWorld.copy(cam.matrixWorld);
    this.depthCam.matrixWorldInverse.copy(cam.matrixWorldInverse);
    for (const m of this.depthMeshes) m.matrixWorld.copy(world);

    const target = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const auto = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate;
    renderer.autoClear = false;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt);
    renderer.clear(false, true, false);
    renderer.render(this.depthScene, this.depthCam);
    renderer.shadowMap.autoUpdate = shadows;
    renderer.autoClear = auto;
    renderer.setRenderTarget(target, face, mip);
    const viewport = (cam as unknown as { viewport?: THREE.Vector4 }).viewport;
    if (viewport) renderer.state.viewport(viewport);
  }

  private disposeTarget(): void { this.rt.depthTexture?.dispose(); this.rt.dispose(); }

  dispose(): void {
    this.disposeTarget();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.depthMat.dispose();
  }
}
