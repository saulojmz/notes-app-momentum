import * as THREE from 'three';

/** Camera-facing teardrop flames (yaw only, so they stay upright) with a soft halo in the same quad. */
export function makeCandles(wicks: THREE.Vector3[], time: THREE.IUniform<number>, calm: THREE.IUniform<number>): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const at = new Float32Array(wicks.length * 4);
  wicks.forEach((w, i) => at.set([w.x, w.y, w.z, (i * 0.618 + 0.17) % 1], i * 4));
  g.setAttribute('aWick', new THREE.InstancedBufferAttribute(at, 4));
  g.instanceCount = wicks.length;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uTime: time, uCalm: calm },
    vertexShader: /* glsl */ `
      attribute vec4 aWick; varying vec2 vQ; varying float vS;
      void main(){
        // 1 unit = flame height (30 mm); quad covers +-2.2 units for the halo
        vec3 c=(modelMatrix*vec4(aWick.xyz,1.)).xyz+vec3(0.,.013,0.);
        vec3 d=cameraPosition-c; vec3 r=normalize(vec3(d.z,0.,-d.x)); vec3 u=normalize(mix(vec3(0.,1.,0.),cross(normalize(d),r),.35));
        vQ=position.xy*2.2; vS=aWick.w;
        gl_Position=projectionMatrix*viewMatrix*vec4(c+(r*vQ.x+u*vQ.y)*.030+normalize(d)*.012,1.);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying float vS; uniform float uTime,uCalm;
      float n1(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(fract(sin(i*127.1)*43758.5),fract(sin((i+1.)*127.1)*43758.5),f)-.5; }
      void main(){
        float t=uTime*mix(1.,.45,uCalm), s=vS*97.;
        float lean=(n1(t*.7+s)*.5+n1(t*2.1+s*2.)*.18)*uCalmMix, tall=1.+(n1(t*1.3+s*3.)*.28+n1(t*5.+s)*.07)*uCalmMix;
        vec2 q=vQ; float y=(q.y+.45)/tall; float yc=clamp(y,0.,1.);
        q.x-=lean*yc*yc*.55+sin(y*5.-t*7.+s)*.016*yc;
        float w=.205*pow(yc+.012,.42)*pow(max(1.-yc,0.),.72)*1.55;
        float e=(w-abs(q.x))/.05; float body=smoothstep(0.,1.6,e)*smoothstep(-.01,.05,y)*smoothstep(1.02,.93,y);
        float core=smoothstep(.4,3.4,e);
        float foot=smoothstep(.34,.02,y);
        vec3 c=mix(vec3(1.,.40,.07)*3.,vec3(1.,.74,.38)*9.,core*smoothstep(.08,.42,y));
        c=mix(c,vec3(1.,.56,.2)*4.5,smoothstep(.72,1.,y));
        c=mix(c,vec3(.13,.2,.75)*.55,foot*.92);
        // wick
        float wk=smoothstep(.022,.010,abs(q.x-.012*sin(y*9.)))*smoothstep(.20,.17,y)*smoothstep(-.08,-.04,y);
        c=mix(c,vec3(1.,.25,.04)*1.2*smoothstep(.1,.19,y)+.004,wk);
        float r=length(vQ-vec2(lean*.15,.08));
        float edge=smoothstep(2.2,1.2,r); float halo=(.034/(r*r+.16)-.0065)*edge;
        vec3 L=c*max(body,wk)+vec3(1.,.50,.17)*max(halo,0.)*tall;
        gl_FragColor=vec4(L,max(body*mix(.85,.25,foot),wk));
      }`.replace(/uCalmMix/g, 'mix(1.,.4,uCalm)'),
  });
  const m = new THREE.Mesh(g, mat);
  m.name = 'candle-flames';
  m.frustumCulled = false;
  m.renderOrder = 12;
  return m;
}
