import * as THREE from 'three';

/**
 * Tiling 64³ half-float noise, baked on the GPU at start-up (64 tiny draws, no CPU stall).
 * RGB = divergence-free curl vector (8 cells per tile), A = two-octave scalar noise. All roughly -1..1.
 */
export function bakeNoise3D(renderer: THREE.WebGLRenderer): THREE.WebGL3DRenderTarget {
  const n = 64;
  const rt = new THREE.WebGL3DRenderTarget(n, n, n, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
  });
  rt.texture.wrapR = THREE.RepeatWrapping;
  rt.texture.generateMipmaps = false;
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uZ: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uZ;
      uvec3 h3(uvec3 v){ v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return v; }
      vec3 g3(vec3 c,float per,float s){ c=mod(c,per); uvec3 u=h3(uvec3(c)+uvec3(uint(s)*131u,uint(s)*57u,uint(s)*211u)); return vec3(u&0xffffu)/32767.5-1.; }
      float gn(vec3 p,float per,float s){
        vec3 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);
        #define C(x,y,z) dot(g3(i+vec3(x,y,z),per,s),f-vec3(x,y,z))
        return mix(mix(mix(C(0,0,0),C(1,0,0),u.x),mix(C(0,1,0),C(1,1,0),u.x),u.y),mix(mix(C(0,0,1),C(1,0,1),u.x),mix(C(0,1,1),C(1,1,1),u.x),u.y),u.z);
      }
      void main(){
        vec3 p=vec3(vUv,uZ)*8.; vec2 e=vec2(.05,0.);
        #define D(s,ax) (gn(p+ax,8.,s)-gn(p-ax,8.,s))
        vec3 c=vec3(D(3.,e.yxy)-D(2.,e.yyx), D(1.,e.yyx)-D(3.,e.xyy), D(2.,e.xyy)-D(1.,e.yxy))/.1;
        float a=gn(p,8.,4.)*1.25+gn(p*2.,16.,5.)*.55;
        gl_FragColor=vec4(c*.55,a);
      }`,
  });
  const scene = new THREE.Scene();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  scene.add(quad);
  const cam = new THREE.Camera();
  const prev = renderer.getRenderTarget(), layer = renderer.getActiveCubeFace(), auto = renderer.autoClear;
  renderer.autoClear = false;
  for (let z = 0; z < n; z++) {
    mat.uniforms.uZ.value = (z + 0.5) / n;
    renderer.setRenderTarget(rt, z);
    renderer.render(scene, cam);
  }
  renderer.setRenderTarget(prev, layer);
  renderer.autoClear = auto;
  quad.geometry.dispose();
  mat.dispose();
  return rt;
}
