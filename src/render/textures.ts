import * as THREE from 'three';
import { Blit, pass } from './atmo';

const NOISE = /* glsl */ `
precision highp float; precision highp sampler2D; varying vec2 vUv;
uint hs(uint x){ x^=x>>16; x*=0x7feb352du; x^=x>>15; x*=0x846ca68bu; x^=x>>16; return x; }
vec3 h3(ivec3 p){ uint n=hs(uint(p.x)+hs(uint(p.y)+hs(uint(p.z)+91u))); uvec3 q=uvec3(n,hs(n+1u),hs(n+2u)); return vec3(q)/4294967295.; }
ivec3 wr(ivec3 p,int m){ return ((p%m)+m)%m; }
float gn(vec3 p,int m){ ivec3 i=ivec3(floor(p)); vec3 f=fract(p), u=f*f*f*(f*(f*6.-15.)+10.); float r[8]; int k=0; for(int z=0;z<2;z++)for(int y=0;y<2;y++)for(int x=0;x<2;x++){ vec3 o=vec3(x,y,z); vec3 g=normalize(h3(wr(i+ivec3(x,y,z),m))*2.-1.); r[k++]=dot(g,f-o); }
  return mix(mix(mix(r[0],r[1],u.x),mix(r[2],r[3],u.x),u.y),mix(mix(r[4],r[5],u.x),mix(r[6],r[7],u.x),u.y),u.z)*1.15; }
float wo(vec3 p,int m){ ivec3 i=ivec3(floor(p)); vec3 f=fract(p); float d=1.; for(int z=-1;z<2;z++)for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec3 o=vec3(x,y,z); vec3 q=o+h3(wr(i+ivec3(x,y,z),m))-f; d=min(d,dot(q,q)); } return 1.-sqrt(d); }
float fb(vec3 p,int m,int n){ float a=.5,s=0.; for(int i=0;i<n;i++){ s+=a*gn(p,m); p*=2.; m*=2; a*=.5; } return s; }
float fw(vec3 p,int m){ return wo(p,m)*.625+wo(p*2.,m*2)*.25+wo(p*4.,m*4)*.125; }
float rd(vec3 p,int m,int n){ float a=.55,s=0.,w=1.; for(int i=0;i<n;i++){ float r=1.-abs(gn(p,m))*1.7; r*=r*w; w=clamp(r*1.6,0.,1.); s+=a*r; p*=2.; m*=2; a*=.5; } return s; }`;

export interface Tex { cloud: THREE.Texture; weather: THREE.Texture; detail: THREE.Texture; detailN: THREE.Texture }
export function makeTextures(r: THREE.WebGLRenderer, b: Blit, hi: boolean): Tex {
  const N = hi ? 96 : 64, rt3 = new THREE.WebGL3DRenderTarget(N, N, N, { depthBuffer: false }); const t = rt3.texture; t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  const zU = { value: 0 }, m3 = pass(`${NOISE} uniform float uZ; void main(){ vec3 p=vec3(vUv,uZ); float pw=fb(p*4.,4,5)*.5+.5, w=fw(p*4.,4); float base=clamp(w+(pw-.5)*1.1*(1.-w)+ (pw-.5)*.35,0.,1.); gl_FragColor=vec4(base, fw(p*8.,8), fw(p*16.,16), pw); }`, { uZ: zU });
  for (let z = 0; z < N; z++) { zU.value = (z + 0.5) / N; b.draw(m3, rt3 as any, z); }
  const mk = (n: number, fs: string, u: Record<string, THREE.IUniform> = {}, aniso = 1) => { const rt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: aniso }); const m = pass(fs, u); b.draw(m, rt); r.setRenderTarget(null); m.dispose(); return rt.texture; };
  // R cloud coverage, G cirrus streaks, B fine fbm, A large blotches
  const weather = mk(512, `${NOISE} void main(){ vec3 p=vec3(vUv,.37); float a=fb(p*vec3(5.,5.,1.),5,5)*.9+.5, w=fw(p*vec3(9.,9.,1.),9); vec2 q=vUv+.06*vec2(fb(p*vec3(4.,4.,1.)+3.,4,3),fb(p*vec3(4.,4.,1.)+7.,4,3)); float c=rd(vec3(q*vec2(6.,6.),.6),6,6); gl_FragColor=vec4(clamp(a*.62+w*.52-.08,0.,1.), clamp(c,0.,1.), fb(vec3(vUv*16.,.2),16,5)*.9+.5, fb(vec3(vUv*3.,.8),3,4)*.9+.5); }`);
  const D = hi ? 1024 : 512, H = `
    float rock(vec2 u){ vec3 p=vec3(u*4.,.3); vec2 q=u+.03*vec2(gn(vec3(u*8.,.1),8),gn(vec3(u*8.,.7),8)); float r=rd(vec3(q*6.,.3),6,6), c=1.-smoothstep(.0,.16,abs(gn(vec3(q*9.,.5),9))); return clamp(r*.78+fb(vec3(q*32.,.4),32,4)*.35+.12-c*.09,0.,1.); }
    float gravel(vec2 u){ return clamp(wo(vec3(u*48.,.5),48)*.6+wo(vec3(u*110.,.5),110)*.3+fb(vec3(u*12.,.4),12,4)*.4+.05,0.,1.); }`;
  const detail = mk(D, `${NOISE}${H} void main(){ gl_FragColor=vec4(rock(vUv), gravel(vUv), clamp(fb(vec3(vUv*22.,.9),22,5)*1.1+.5,0.,1.), clamp(fb(vec3(vUv*5.,.1),5,6)*1.1+.5,0.,1.)); }`, {}, 8);
  const detailN = mk(D, `precision highp float; varying vec2 vUv; uniform sampler2D uD; uniform float uP; void main(){ vec2 e=vec2(uP,0.); vec4 l=texture2D(uD,vUv-e.xy),r=texture2D(uD,vUv+e.xy),d=texture2D(uD,vUv-e.yx),u=texture2D(uD,vUv+e.yx); vec2 a=vec2(l.r-r.r,d.r-u.r)*2.6, b=vec2(l.g-r.g,d.g-u.g)*1.6; gl_FragColor=vec4(a*.5+.5,b*.5+.5); }`, { uD: { value: detail }, uP: { value: 1 / D } }, 8);
  return { cloud: t, weather, detail, detailN };
}
