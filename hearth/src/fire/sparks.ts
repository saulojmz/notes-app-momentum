import * as THREE from 'three';

const AMBIENT = 72, BURST = 56;

/** Stateless GPU sparks: every particle's path is a pure function of its seed and the clock. */
export class Sparks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private pokeAt = -100;

  constructor(noise: THREE.Texture) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const n = AMBIENT + BURST, seed = new Float32Array(n * 4);
    let s = 1234567;
    const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    for (let i = 0; i < n; i++) { seed[i * 4] = rnd(); seed[i * 4 + 1] = rnd(); seed[i * 4 + 2] = rnd(); seed[i * 4 + 3] = i < AMBIENT ? 0 : 1; }
    g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4));
    g.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { tNoise: { value: noise }, uTime: { value: 0 }, uPoke: { value: -100 }, uRate: { value: 1 }, uPx: { value: 0.001 } },
      vertexShader: /* glsl */ `
        precision highp sampler3D;
        attribute vec4 aSeed; uniform sampler3D tNoise; uniform float uTime,uPoke,uRate,uPx; varying vec2 vQ; varying vec3 vC;
        float h(float n){ return fract(sin(n)*43758.5453); }
        vec3 path(vec3 o,vec3 v,float t,float s){
          float k=1.7; vec3 p=o+v*(1.-exp(-k*t))/k+vec3(0.,.42*t+.10*t*t,0.);
          float g=smoothstep(0.,.7,t);
          p+=textureLod(tNoise,vec3(p.x*1.3,p.y*.9-uTime*.10,p.z*1.3)+s,0.).xyz*vec3(.13,.05,.08)*g;
          p+=textureLod(tNoise,vec3(p.x*4.,p.y*3.-uTime*.23,p.z*4.)+s*3.,0.).xyz*vec3(.032,.02,.025)*g;
          p.z=mix(p.z,.17,.35*g); return p;
        }
        void main(){
          float t,life,cyc=0.;
          if(aSeed.w<.5){ float per=5.+9.*aSeed.x; float c=uTime/per+aSeed.y*7.; cyc=floor(c); t=fract(c)*per; life=.7+1.1*h(aSeed.z*91.+cyc); if(h(cyc*3.1+aSeed.y*17.)>uRate*.75) life=0.; }
          else { t=uTime-uPoke-aSeed.x*.22; life=.6+1.5*aSeed.y*aSeed.y; cyc=floor(uPoke*10.); }
          float r1=h(aSeed.x*311.+cyc*1.7),r2=h(aSeed.y*173.+cyc*2.3),r3=h(aSeed.z*77.+cyc*3.1);
          vec3 o=vec3((r1-.5)*.36,.27+.06*r3,.10+.17*r2);
          float pop=aSeed.w>.5?1.:step(.8,r3);
          vec3 v=vec3((r2-.5)*mix(.35,1.5,pop),mix(.25,1.25,pop*r1),(r3-.42)*mix(.2,.75,pop));
          float a=t/max(life,1e-3);
          if(life<=0.||t<0.||a>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
          vec3 p=path(o,v,t,aSeed.z), q=path(o,v,max(t-.014,0.),aSeed.z);
          vec4 A=modelViewMatrix*vec4(p,1.),B=modelViewMatrix*vec4(q,1.);
          vec2 d=A.xy-B.xy; float L=length(d); vec2 x=L>1e-5?d/L:vec2(0.,1.),y=vec2(-x.y,x.x);
          float size=mix(.0010,.0021,r3*r3)*(1.-.5*a), px=uPx*-A.z;
          // never thinner than a pixel: widen and dim instead of flickering in and out of the raster grid
          float w=max(size,px*.75), dim=min(1.,size/w);
          vec4 c=mix(B,A,position.x*.5+.5); c.xy+=x*position.x*w*1.6+y*position.y*w*1.6;
          gl_Position=projectionMatrix*c;
          vQ=position.xy;
          float T=1.-a; float tw=.75+.25*sin(t*37.+aSeed.x*60.);
          vC=mix(vec3(1.,.10,.01),mix(vec3(1.,.38,.06),vec3(1.,.66,.28),smoothstep(.6,1.,T)),smoothstep(.1,.6,T))*(14.*T*T+.8*T)*tw*dim;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec3 vC;
        void main(){ float r=dot(vQ,vQ); float f=max(1.-r,0.); gl_FragColor=vec4(vC*f*f,0.); }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'fire-sparks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 11;
    const size = new THREE.Vector2();
    this.mesh.onBeforeRender = (r, _s, cam) => {
      const t = r.getRenderTarget(), hpx = t ? t.height : r.getDrawingBufferSize(size).y;
      mat.uniforms.uPx.value = 2 / (cam.projectionMatrix.elements[5] * hpx);
      mat.uniformsNeedUpdate = true;
    };
  }

  update(t: number, rate: number): void {
    const u = this.mesh.material.uniforms;
    u.uTime.value = t; u.uPoke.value = this.pokeAt; u.uRate.value = rate;
  }
  poke(t: number): void { this.pokeAt = t; }
  dispose(): void { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
