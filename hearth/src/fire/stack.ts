import * as THREE from 'three';
import { assetUrl, loadBytes } from '../core/assets';

interface PartMeta { verts: number; tris: number; pos: number; nor: number; uv: number; col: number; vis: number; idx: number; }

export interface Stack {
  group: THREE.Group;
  /** Geometries that can hide flames; re-rendered into the flame volume's private depth map. */
  occluders: THREE.BufferGeometry[];
  uniforms: {
    uTime: THREE.IUniform<number>;
    uEmit: THREE.IUniform<THREE.Vector4[]>;
    uTint: THREE.IUniform<THREE.Color>;
    uEmber: THREE.IUniform<number>;
  };
  dispose(): void;
}

const VERT = /* glsl */ `
attribute vec4 aCol; attribute vec4 aVis; attribute float aId;
varying vec3 vP; varying vec3 vN; varying vec2 vUv2; varying vec4 vC; varying vec4 vV; varying float vId;
void main(){
  vP=position; vN=normal; vUv2=uv; vC=aCol; vV=aVis; vId=aId;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`;

const FRAG = /* glsl */ `
precision highp sampler3D;
varying vec3 vP; varying vec3 vN; varying vec2 vUv2; varying vec4 vC; varying vec4 vV; varying float vId;
uniform sampler2D tBarkD,tBarkN,tWoodD,tWoodN,tCharN,tCharM; uniform sampler3D tNoise;
uniform float uTime,uEmber; uniform vec4 uEmit[4]; uniform vec3 uEmitPos[4]; uniform vec3 uTint; uniform vec3 uEye;

// Incandescence of solid carbon: dull red -> orange -> pale yellow, energy rising steeply with temperature.
vec3 ember(float t){
  t=max(t,0.);
  vec3 c=mix(vec3(1.,.075,.006),vec3(1.,.25,.03),smoothstep(.15,.6,t));
  c=mix(c,vec3(1.,.50,.14),smoothstep(.6,1.15,t));
  return c*t*t*t*7.;
}
mat3 tbn(vec3 n,vec3 p,vec2 uv){
  vec3 dx=dFdx(p),dy=dFdy(p); vec2 ux=dFdx(uv),uy=dFdy(uv);
  vec3 a=cross(dy,n),b=cross(n,dx); vec3 T=a*ux.x+b*uy.x,B=a*ux.y+b*uy.y;
  float s=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12)); return mat3(T*s,B*s,n);
}
void main(){
  vec3 N=normalize(vN),V=normalize(uEye-vP);
  float ao=vC.y,heat=vC.z;
  vec3 alb; float rough,specK; vec3 F0=vec3(.04); vec3 glow=vec3(0.); vec3 n=N; float cav=1.;
#if PART==2
  float g=texture(tNoise,vP*9.).a;
  alb=vec3(.020,.018,.017)*(1.+.5*g); rough=.52+.15*g; F0=vec3(.14,.125,.11); specK=1.;
  if(vC.w>.5){ alb=vec3(.012,.008,.004); F0=vec3(.72,.43,.17); rough=.26; }
  n=normalize(N+.16*texture(tNoise,vP*22.).xyz);
  glow=ember(heat*uEmber*.55)*.35;
#else
  mat3 M=tbn(N,vP,vUv2);
  vec2 cu=vUv2*3.4+vId*.31;
  vec3 cn=texture(tCharN,cu).xyz; vec4 cm=texture(tCharM,cu);
  float crack=cm.x,blk=cm.y,flake=cm.z;
  vec3 slow=texture(tNoise,vP*1.9+vec3(uTime*.011,-uTime*.017,uTime*.013)).xyz;
  float crawl=texture(tNoise,vP*3.1+slow*.05+vec3(0.,-uTime*.02,vId*.13)).a;
  float breathe=.5+.5*sin(uTime*(.35+.5*blk)+blk*40.+vP.x*9.);
  #if PART==0
    vec3 bd=texture(tBarkD,vUv2*1.7).rgb,wd=texture(tWoodD,vUv2*2.).rgb;
    vec3 bn=texture(tBarkN,vUv2*1.7).xyz,wn=texture(tWoodN,vUv2*2.).xyz;
    float bark=smoothstep(.35,.65,vC.w);
    float hgt=mix(wn.z,bn.z,bark);
    float c=smoothstep(.40,.72,vC.x+(.5-hgt)*.35+(flake-.4)*.18);
    vec3 raw=mix(wd*wd*vec3(1.35,.93,.58)*1.3,bd*vec3(.62,.44,.32)*1.5,bark);
    raw*=mix(1.,.35,smoothstep(.25,.62,vC.x));
    alb=mix(raw,vec3(.013,.012,.012)*(.5+crack),c);
    vec2 nx=mix(mix(wn.xy,bn.xy,bark)*2.-1.,(cn.xy*2.-1.)*1.25,c);
    n=normalize(M*vec3(nx,1.)); cav=mix(mix(.75,1.,hgt)*mix(1.,.6+.6*bn.z,bark),.35+.65*crack,c);
    // Burnt-out skin turns to pale ash on hot, exposed edges.
    float ash=c*smoothstep(.42,.9,flake+heat*.55-(1.-crack)*.4+N.y*.12)*smoothstep(.12,.5,heat+.2*N.y);
    alb=mix(alb,vec3(.30,.285,.265)*(.6+.5*cn.z),ash*.8);
    float T=heat*(.80+.38*crawl+.14*breathe);
    float seam=1.-crack;
    float t=T*(.50+.95*seam)+ (blk-.55)*.30*smoothstep(.25,.7,T) - ash*.25;
    glow=ember(t*uEmber*1.06)*c*smoothstep(.05,.22,T);
    rough=mix(.85,.45,c*(1.-ash)); specK=mix(.35,1.,c);
  #else
    float coal=smoothstep(.3,.7,vC.w);
    float ash=clamp(mix(1.-vC.x*.5,.25+.7*N.y*(1.-heat*.5)+(flake-.45)*.8,coal),0.,1.);
    float fine=texture(tNoise,vP*31.).a*.5+texture(tNoise,vP*13.).a*.5;
    ash=clamp(ash+fine*.45,0.,1.);
    alb=mix(vec3(.014,.013,.013),vec3(.34,.325,.305)*(.75+.35*fine),ash*mix(.85,.75,coal));
    n=normalize(M*vec3((cn.xy*2.-1.)*mix(.35,.8,coal),1.)+.10*texture(tNoise,vP*37.).xyz); cav=mix(1.,.5+.5*crack,coal);
    float T=heat*(.78+.45*crawl+.18*breathe);
    float t=T*(.68+.62*(1.-crack)*coal+.25*(1.-coal)*fine)-ash*.22*(1.-T*.4)+(1.-ao)*.22*smoothstep(.2,.6,T);
    glow=ember(min(t*uEmber,1.05)*.92);
    rough=.85; specK=.3;
  #endif
#endif
  vec3 dif=vec3(0.),spe=vec3(0.); float a2=rough*rough; a2*=a2; float nv=max(dot(n,V),.02);
  for(int i=0;i<4;i++){
    vec3 d=uEmitPos[i]-vP; float r2=dot(d,d); vec3 L=d*inversesqrt(r2);
    float e=uEmit[i].w/(r2+.018)*vV[i];
    float nl=dot(n,L); 
    vec3 col=uEmit[i].rgb*e;
    dif+=col*max(nl*.8+.2,0.);
    nl=max(nl,0.); vec3 H=normalize(L+V); float nh=max(dot(n,H),0.);
    float q=nh*nh*(a2-1.)+1.;
    spe+=col*nl*a2/(3.14*q*q)*.25/max(nl*nv,.12)*mix(F0,vec3(1.),pow(1.-max(dot(H,V),0.),5.));
  }
  // Light bounced back off the hearth and the room: keeps the near face of the front log readable.
  vec3 amb=uTint*uEmit[0].w*ao*(vec3(.95,.52,.24)*(.8+1.9*max(N.z,0.)+.4*N.y));
  gl_FragColor=vec4(alb*(dif+amb)*cav+spe*specK*cav+glow,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export async function loadStack(noise: THREE.Texture, aniso: number): Promise<Stack> {
  const loader = new THREE.TextureLoader();
  const textures: THREE.Texture[] = [];
  const tex = async (name: string, srgb: boolean) => {
    const t = await loader.loadAsync(assetUrl(`fire/${name}.webp`));
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = Math.min(aniso, 4);
    textures.push(t);
    return t;
  };
  const [buf, barkD, barkN, woodD, woodN, charN, charM] = await Promise.all([
    loadBytes('fire/hearthfire.bin'), tex('bark_d', true), tex('bark_n', false), tex('wood_d', true), tex('wood_n', false), tex('char_n', false), tex('char_m', false),
  ]);
  const len = new DataView(buf).getUint32(0, true);
  const meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, len))) as { parts: Record<string, PartMeta>; emitters: number[][] };
  const base = 4 + len;

  const uniforms = {
    uTime: { value: 0 },
    uEmit: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) },
    uTint: { value: new THREE.Color(1, 1, 1) },
    uEmber: { value: 1 },
  };
  const shared = {
    ...uniforms,
    uEmitPos: { value: meta.emitters.map((e) => new THREE.Vector3().fromArray(e)) },
    uEye: { value: new THREE.Vector3() },
    tNoise: { value: noise }, tBarkD: { value: barkD }, tBarkN: { value: barkN }, tWoodD: { value: woodD }, tWoodN: { value: woodN },
    tCharN: { value: charN }, tCharM: { value: charM },
  };
  const group = new THREE.Group();
  group.name = 'fire-stack';
  const occluders: THREE.BufferGeometry[] = [], materials: THREE.Material[] = [];
  const inv = new THREE.Matrix4();
  ['logs', 'bed', 'iron'].forEach((name, part) => {
    const m = meta.parts[name], g = new THREE.BufferGeometry();
    const pos = new THREE.InterleavedBuffer(new Int16Array(buf, base + m.pos, m.verts * 4), 4);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(pos, 3, 0, true));
    g.setAttribute('aId', new THREE.InterleavedBufferAttribute(pos, 1, 3, false));
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(buf, base + m.nor, m.verts * 4), 4), 3, 0, true));
    // metres, stored as 1/4096 m fixed point
    const uv = new Int16Array(buf, base + m.uv, m.verts * 2), fuv = new Float32Array(uv.length);
    for (let i = 0; i < uv.length; i++) fuv[i] = uv[i] / 4096;
    g.setAttribute('uv', new THREE.BufferAttribute(fuv, 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(new Uint8Array(buf, base + m.col, m.verts * 4), 4, true));
    g.setAttribute('aVis', new THREE.BufferAttribute(new Uint8Array(buf, base + m.vis, m.verts * 4), 4, true));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, base + m.idx, m.tris * 3), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    const mat = new THREE.ShaderMaterial({ defines: { PART: part }, uniforms: shared, vertexShader: VERT, fragmentShader: FRAG });
    const mesh = new THREE.Mesh(g, mat);
    mesh.name = `fire-${name}`;
    mesh.onBeforeRender = (_r, _s, cam) => {
      shared.uEye.value.setFromMatrixPosition(cam.matrixWorld).applyMatrix4(inv.copy(mesh.matrixWorld).invert());
      mat.uniformsNeedUpdate = true;
    };
    group.add(mesh);
    materials.push(mat);
    occluders.push(g);
  });
  return {
    group, occluders, uniforms,
    dispose() { for (const o of [...occluders, ...materials, ...textures]) o.dispose(); },
  };
}
