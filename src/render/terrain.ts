import * as THREE from 'three';
import type { Terrain } from '../../shared/terrain';
import { A, Blit, SKY_GLSL, pass } from './atmo';
import type { Tex } from './textures';
import { CITY, MAPS } from '../../shared/maps';

export interface TerrainQ { grid: number; range: number; oct: number; clouds: number }

const COMMON = /* glsl */ `
uniform highp sampler2D uH; uniform float uN, uSize, uWater;
float hAt(ivec2 p){ int n=int(uN); return texelFetch(uH, ((p%n)+n)%n, 0).r; }
float hRaw(vec2 xz){ vec2 t=(xz/uSize+.5)*uN; vec2 i=floor(t), f=t-i; ivec2 k=ivec2(i); return mix(mix(hAt(k),hAt(k+ivec2(1,0)),f.x),mix(hAt(k+ivec2(0,1)),hAt(k+ivec2(1,1)),f.x),f.y); }`;

/** Quadtree terrain with continuous geomorphing (CDLOD). One instanced draw call. */
export class TerrainView {
  mesh: THREE.Mesh; mat: THREE.ShaderMaterial; hTex: THREE.DataTexture; private geo!: THREE.InstancedBufferGeometry; private aN!: THREE.InstancedBufferAttribute; private aM!: THREE.InstancedBufferAttribute;
  private mm: { min: Float32Array; max: Float32Array; n: number }[] = []; private shadowRt: THREE.WebGLRenderTarget; private shadowMat: THREE.ShaderMaterial; private nrmRt: THREE.WebGLRenderTarget; private flow: THREE.DataTexture;
  readonly LEAF = 384; readonly LV = 6; private range = 2.6; private fr = new THREE.Frustum(); private count = 0; private bx = new THREE.Box3();
  constructor(private r: THREE.WebGLRenderer, private blit: Blit, public T: Terrain, tex: Tex, q: TerrainQ) {
    const n = T.n; this.hTex = new THREE.DataTexture(T.h, n, n, THREE.RedFormat, THREE.FloatType); this.hTex.internalFormat = 'R32F'; this.hTex.minFilter = this.hTex.magFilter = THREE.NearestFilter; this.hTex.needsUpdate = true;
    const flow = (this.flow = new THREE.DataTexture(T.flow, n / 2, n / 2, THREE.RedFormat)); flow.wrapS = flow.wrapT = THREE.RepeatWrapping; flow.minFilter = flow.magFilter = THREE.LinearFilter; flow.needsUpdate = true;
    const base = { uH: { value: this.hTex }, uN: { value: n }, uSize: { value: T.size }, uWater: { value: T.water } };
    // normal xz, cavity (AO), flow
    this.nrmRt = new THREE.WebGLRenderTarget(n, n, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 });
    const nm = pass(`precision highp float; varying vec2 vUv; uniform sampler2D uF; ${COMMON} void main(){ ivec2 p=ivec2(gl_FragCoord.xy); float c=uSize/uN; float l=hAt(p-ivec2(1,0)),r=hAt(p+ivec2(1,0)),d=hAt(p-ivec2(0,1)),u=hAt(p+ivec2(0,1)),h=hAt(p);
      vec3 N=normalize(vec3(l-r,2.*c,d-u)); float ao=0.; for(int i=0;i<16;i++){ float a=float(i)*2.399, R=2.+float(i)*1.9; float q=hAt(p+ivec2(vec2(cos(a),sin(a))*R)); ao+=clamp((q-h)/(R*c)-.12,0.,1.6); } ao=exp(-ao/16.*1.5); gl_FragColor=vec4(N.xz*.5+.5, ao, texture2D(uF,(vec2(p)+.5)/uN).r); }`, { ...base, uF: { value: flow } });
    blit.draw(nm, this.nrmRt); nm.dispose();
    this.shadowRt = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    this.shadowMat = pass(`precision highp float; varying vec2 vUv; uniform vec3 uL; ${COMMON} void main(){ vec2 x=(vUv-.5)*uSize; float h=hRaw(x)+6.; vec2 d=uL.xz; float k=uL.y, s=1.; float t=30.; for(int i=0;i<90;i++){ float g=hRaw(x+d*t); float c=h+k*t-g; s=min(s, .5+.5*c/(t*.012+8.)); if(s<=0.||h+k*t>7300.) break; t+=max(24.,abs(c)*.35)+t*.012; } gl_FragColor=vec4(vec3(smoothstep(0.,1.,s)),1.); }`, { ...base, uL: { value: new THREE.Vector3() } });
    // min/max pyramid for culling
    let m = Math.round(T.size / this.LEAF), min = new Float32Array(m * m).fill(1e9), max = new Float32Array(m * m).fill(-1e9); const st = n / m;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = ((j / st) | 0) * m + ((i / st) | 0), h = T.h[j * n + i]; if (h < min[k]) min[k] = h; if (h > max[k]) max[k] = h; }
    for (let L = 0; L < this.LV; L++) { this.mm.push({ min, max, n: m }); const o = m >> 1, a = new Float32Array(o * o).fill(1e9), b = new Float32Array(o * o).fill(-1e9); for (let j = 0; j < o * 2; j++) for (let i = 0; i < o * 2; i++) { const k = (j >> 1) * o + (i >> 1); a[k] = Math.min(a[k], min[j * m + i]); b[k] = Math.max(b[k], max[j * m + i]); } m = o; min = a; max = b; }

    this.mat = new THREE.ShaderMaterial({
      toneMapped: false, defines: TerrainView.defs(q, q.grid, T),
      uniforms: { ...A, ...base, uNrm: { value: this.nrmRt.texture }, uShadow: { value: this.shadowRt.texture }, uDet: { value: tex.detail }, uDetN: { value: tex.detailN }, uSil: { value: null }, uPlC: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uPlR: { value: [150, 150] }, uWash: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uPlAb: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uPl: { value: [new THREE.Matrix4(), new THREE.Matrix4()] }, uPlOn: { value: new THREE.Vector2() }, uCamW: { value: new THREE.Vector2() }, uRain: { value: 0 } },
      vertexShader: /* glsl */ `
        ${COMMON} attribute vec4 aN; attribute vec2 aM; uniform vec3 uCam; uniform vec2 uCamW; uniform sampler2D uNrm, uDet; varying vec3 vWR; varying vec2 vXZ; varying float vRaw;
        void main(){ vec2 g=position.xz; vec2 p=aN.xy+g*aN.z; float h=max(hRaw(uCamW+p),uWater); float d=length(vec3(p.x,h-uCam.y,p.y)); float m=clamp((d-aM.x)/(aM.y-aM.x),0.,1.);
          vec2 f=fract(g*GRID*.5)*2./GRID; g-=f*m; p=aN.xy+g*aN.z; vec2 w=uCamW+p; float raw=hRaw(w); vec4 n=textureLod(uNrm,w/uSize+.5,0.); float sl=1.-sqrt(max(0.,1.-dot(n.xy*2.-1.,n.xy*2.-1.)));
          #ifndef TINY
          float near=1.-smoothstep(900.,2600.,d); raw+=near*(textureLod(uDet,w/210.,1.).r-.42)*22.*smoothstep(.12,.45,sl)*step(uWater+3.,raw);
          #endif
          h=max(raw,uWater); vRaw=raw; vXZ=w; vWR=vec3(p.x,h-uCam.y,p.y); gl_Position=projectionMatrix*viewMatrix*vec4(vWR+cameraPosition,1.); }`,
      fragmentShader: `${COMMON}\n${SKY_GLSL}\n${GROUND_FS}`,
    });
    this.setQuality(q); this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false;
  }
  setQuality(q: TerrainQ) {
    const g = new THREE.InstancedBufferGeometry(), n = q.grid, pos: number[] = [], idx: number[] = []; for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) pos.push(i / n, 0, j / n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; (i + j) & 1 ? idx.push(a, c, b, b, c, d) : idx.push(a, c, d, a, d, b); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); this.aN = new THREE.InstancedBufferAttribute(new Float32Array(4 * 1400), 4); this.aM = new THREE.InstancedBufferAttribute(new Float32Array(2 * 1400), 2); this.aN.setUsage(THREE.DynamicDrawUsage); this.aM.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aN', this.aN); g.setAttribute('aM', this.aM);
    this.geo?.dispose(); this.geo = g; this.range = q.range; if (this.mesh) this.mesh.geometry = g; this.mat.defines = TerrainView.defs(q, n, this.T); this.mat.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); this.shadowMat.dispose(); this.hTex.dispose(); this.flow.dispose(); this.nrmRt.dispose(); this.shadowRt.dispose(); }
  bakeShadow() { this.shadowMat.uniforms.uL.value.copy(A.uSun.value); this.blit.draw(this.shadowMat, this.shadowRt); }
  /** TINY: for the weakest phones, on top of LITE: no small bumps, roads or cloud shadows. */
  /** LITE: the ground shader for phones and small graphics chips, about half the work for nearly the same picture */
  static defs(q: TerrainQ, n: number, T: Terrain) { const lite = q.clouds < 40; return { OCT: q.oct, GRID: n.toFixed(1), BIOME: MAPS[T.map].biome, ROADS: lite ? '7000.' : '16000.', ...(lite ? { LITE: 1 } : {}), ...(q.clouds ? {} : { TINY: 1 }) }; }
  private near: Float32Array = new Float32Array(1400 * 6); private ord: number[] = [];
  update(cam: THREE.PerspectiveCamera) {
    const c = cam.position, S = this.T.size, R = this.LEAF * 32, far = A.uFar.value; this.mat.uniforms.uCamW.value.set(c.x - S * Math.round(c.x / S), c.z - S * Math.round(c.z / S)); A.uCam.value.copy(c);
    this.fr.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.count = 0;
    const x0 = Math.floor((c.x - far) / R), x1 = Math.floor((c.x + far) / R), z0 = Math.floor((c.z - far) / R), z1 = Math.floor((c.z + far) / R);
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) this.node(this.LV - 1, i, j, c, far);
    { const n = this.count, N = this.near, a = this.aN.array as Float32Array, m = this.aM.array as Float32Array, o = this.ord; o.length = n; for (let i = 0; i < n; i++) { o[i] = i; const h = a[i * 4 + 2] / 2, x = a[i * 4] + h, z = a[i * 4 + 1] + h; N[i * 6] = a[i * 4]; N[i * 6 + 1] = a[i * 4 + 1]; N[i * 6 + 2] = a[i * 4 + 2]; N[i * 6 + 3] = m[i * 2]; N[i * 6 + 4] = m[i * 2 + 1]; N[i * 6 + 5] = Math.sqrt(x * x + z * z) - h; } // nearest first: hills in front then hide what is behind them before it costs anything
      o.sort((p, q) => N[p * 6 + 5] - N[q * 6 + 5]); for (let i = 0; i < n; i++) { const j = o[i] * 6; a[i * 4] = N[j]; a[i * 4 + 1] = N[j + 1]; a[i * 4 + 2] = N[j + 2]; m[i * 2] = N[j + 3]; m[i * 2 + 1] = N[j + 4]; } }
    this.geo.instanceCount = this.count; this.aN.needsUpdate = this.aM.needsUpdate = true;
  }
  private node(L: number, i: number, j: number, c: THREE.Vector3, far: number) {
    const s = this.LEAF * (1 << L), x = i * s, z = j * s, mm = this.mm[L], M = mm.n, off = M / 2, k = ((((j + off) % M) + M) % M) * M + ((((i + off) % M) + M) % M), lo = Math.max(mm.min[k], this.T.water) - 10, hi = Math.max(mm.max[k], this.T.water) + 20; // the sea is drawn at its surface, not at its bed: without this, tiles near a low jet went missing
    const dx = Math.max(x - c.x, 0, c.x - x - s), dz = Math.max(z - c.z, 0, c.z - z - s), dy = Math.max(lo - c.y, 0, c.y - hi), d2 = dx * dx + dz * dz; if (d2 > far * far) return;
    this.bx.min.set(x, lo, z); this.bx.max.set(x + s, hi, z + s); if (!this.fr.intersectsBox(this.bx)) return;
    const rg = this.LEAF * this.range; if (L > 0 && Math.sqrt(d2 + dy * dy) < rg * (1 << (L - 1))) { for (let q = 0; q < 4; q++) this.node(L - 1, i * 2 + (q & 1), j * 2 + (q >> 1), c, far); return; }
    if (this.count >= 1400) return; const e = L === this.LV - 1 ? 1e9 : rg * (1 << L); this.aN.setXYZW(this.count, x - c.x, z - c.z, s, L); this.aM.setXY(this.count, e * 0.7, e * 0.98); this.count++;
  }
  get nodes() { return this.count; }
}

const GROUND_FS = /* glsl */ `
#define CITYX ${CITY.x.toFixed(1)}
#define CITYZ ${CITY.z.toFixed(1)}
#define CITYRX ${CITY.rx.toFixed(1)}
#define CITYRZ ${CITY.rz.toFixed(1)}
uniform sampler2D uNrm, uShadow, uDet, uDetN, uSil, uWeather; uniform mat4 uPl[2]; uniform vec3 uPlC[2]; uniform float uPlR[2]; uniform vec2 uPlOn, uWind; uniform vec4 uWash[2], uPlAb[2]; uniform vec4 uCloud; uniform float uRain;
varying vec3 vWR; varying vec2 vXZ; varying float vRaw;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float sbox(vec2 p, vec2 b){ vec2 d=abs(p)-b; return length(max(d,0.))+min(max(d.x,d.y),0.); }
float aa(float d, float w){ return 1.-smoothstep(-w,w,d); }
float cloudShade(vec3 wp){
  #ifdef TINY
  return 1.;
  #else
   float t=(uCloud.x+300.-wp.y)/max(uSun.y,.12); if(t<0.) return 1.; vec2 p=wp.xz+uSun.xz*t+uWind; if(uCloud.z<.02) return 1.; float c=texture2D(uWeather,p/26000.).r*.75+texture2D(uWeather,p/7100.).r*.25; return 1.-.78*smoothstep(1.-uCloud.z-.04,1.-uCloud.z+.14,c);
  #endif
}
void main(){
  float dist=length(vWR); vec3 V=-vWR/dist; vec2 uv=vXZ/uSize+.5; vec4 nm=texture2D(uNrm,uv); vec2 nxz=nm.xy*2.-1.; vec3 N=vec3(nxz.x,sqrt(max(.02,1.-dot(nxz,nxz))),nxz.y); float slope=1.-N.y, h=vRaw;
  /* far tiles are coarse: read the true height near water so rivers stay whole */ if(h<uWater+90.&&dist>900.) h=hRaw(vXZ); float ao=nm.z, flow=nm.w; vec3 wp=vec3(vXZ.x,h,vXZ.y);
  float lodN=1.-smoothstep(2500.,9000.,dist), lodF=1.-smoothstep(350.,1600.,dist);
  vec4 d3=texture2D(uDet,vXZ/1730.), d2=texture2D(uDet,vXZ/263.+d3.ba*.05), d4=texture2D(uDet,vXZ/7900.); vec4 d1=vec4(.5);
  // side projections keep cliffs from smearing
  vec3 w3=pow(abs(N),vec3(4.)); w3/=w3.x+w3.y+w3.z;
  #ifdef LITE
  // phones and small graphics chips: the side projections are read only where the ground is steep enough to show them
  float cl=1.-w3.y; bool steep=cl>.07; float rk=d2.r; vec4 nT=texture2D(uDetN,vXZ/263.+d3.ba*.05); vec3 rn=vec3(nT.r*2.-1.,0.,nT.g*2.-1.)*w3.y; vec2 gn=vec2(0.);
  float k2=1.-smoothstep(9000.,26000.,dist); { vec2 c=texture2D(uDetN,vXZ/1510.).rg*2.-1.; rn+=k2*1.15*w3.y*vec3(c.x,0.,c.y); }
  #ifdef TINY
  // one side projection, the one that faces the slope
  if(steep){ bool sx=w3.x>w3.z; vec2 s=sx?wp.zy:wp.xy; rk=mix(d2.r,texture2D(uDet,s/310.).r,cl); if(k2>0.){ vec2 p=texture2D(uDetN,s/1270.+.3).rg*2.-1.; rn+=k2*1.35*cl*(sx?vec3(0.,p.y,p.x):vec3(p.x,p.y,0.)); } }
  #else
  if(steep){ vec4 a=texture2D(uDet,wp.zy/310.), b=texture2D(uDet,wp.xy/310.); rk=dot(w3,vec3(a.r,d2.r,b.r)); if(k2>0.){ vec2 p=texture2D(uDetN,wp.zy/1270.+.3).rg*2.-1., q=texture2D(uDetN,wp.xy/1270.+.6).rg*2.-1.; rn+=k2*1.35*(w3.x*vec3(0.,p.y,p.x)+w3.z*vec3(q.x,q.y,0.)); rk=clamp(rk+k2*.1*dot(w3.xz,vec2(p.x+p.y,q.x+q.y)),0.,1.); }
    if(dist<4200.){ float k=1.-smoothstep(1800.,4200.,dist); vec2 p=texture2D(uDetN,wp.zy/120.).rg*2.-1., q=texture2D(uDetN,wp.xy/120.).rg*2.-1.; rn+=k*1.3*(w3.x*vec3(0.,p.y,p.x)+w3.z*vec3(q.x,q.y,0.)); } }
  #endif
  #else
  vec4 sx=texture2D(uDet,wp.zy/310.), sz=texture2D(uDet,wp.xy/310.); float rk=dot(w3,vec3(sx.r,d2.r,sz.r));
  vec2 nx=texture2D(uDetN,wp.zy/310.).rg*2.-1., nz=texture2D(uDetN,wp.xy/310.).rg*2.-1., ny=texture2D(uDetN,vXZ/263.+d3.ba*.05).rg*2.-1.;
  vec3 rn=vec3(0.); rn+=w3.x*vec3(0.,nx.y,nx.x)+w3.z*vec3(nz.x,nz.y,0.)+w3.y*vec3(ny.x,0.,ny.y); vec2 gn=vec2(0.);
  { float k=1.-smoothstep(1500.,5200.,dist); if(k>0.){ vec4 a=texture2D(uDetN,wp.zy/97.), b=texture2D(uDetN,wp.xy/97.), c=texture2D(uDetN,vXZ/91.); rn+=k*.9*(w3.x*vec3(0.,a.y*2.-1.,a.x*2.-1.)+w3.z*vec3(b.x*2.-1.,b.y*2.-1.,0.)+w3.y*vec3(c.x*2.-1.,0.,c.y*2.-1.)); float r2=dot(w3,vec3(texture2D(uDet,wp.zy/97.).r,texture2D(uDet,vXZ/91.).r,texture2D(uDet,wp.xy/97.).r)); rk=mix(rk,r2,.5*k); } }
  // crags big enough to read from kilometres away
  { float k=1.-smoothstep(9000.,26000.,dist); if(k>0.){ vec2 a=texture2D(uDetN,wp.zy/1270.+.3).rg*2.-1., b=texture2D(uDetN,wp.xy/1270.+.6).rg*2.-1., c=texture2D(uDetN,vXZ/1510.).rg*2.-1.; rn+=k*1.15*(w3.x*vec3(0.,a.y,a.x)+w3.z*vec3(b.x,b.y,0.)+w3.y*vec3(c.x,0.,c.y)); float r3=dot(w3,vec3(texture2D(uDet,wp.zy/1270.+.3).r,texture2D(uDet,vXZ/1510.).r,texture2D(uDet,wp.xy/1270.+.6).r)); rk=mix(rk,r3,.38); } }
  #endif
  #if OCT > 1 && defined(LITE)
    if(lodF>0.){ d1=texture2D(uDet,vXZ/37.); vec4 c=texture2D(uDetN,vXZ/37.); gn=(texture2D(uDetN,vXZ/13.).ba*2.-1.)*lodF; rn+=lodF*.75*w3.y*vec3(c.x*2.-1.,0.,c.y*2.-1.); if(steep){ vec2 p=texture2D(uDetN,(w3.x>w3.z?wp.zy:wp.xy)/43.).rg*2.-1.; rn+=lodF*.75*(w3.x*vec3(0.,p.y,p.x)+w3.z*vec3(p.x,p.y,0.)); } rk=mix(rk,d1.r,.4*lodF*w3.y); }
  #elif OCT > 1
    if(lodF>0.){ vec4 a=texture2D(uDetN,wp.zy/43.), b=texture2D(uDetN,wp.xy/43.), c=texture2D(uDetN,vXZ/37.); rn+=lodF*.75*(w3.x*vec3(0.,a.y*2.-1.,a.x*2.-1.)+w3.z*vec3(b.x*2.-1.,b.y*2.-1.,0.)+w3.y*vec3(c.x*2.-1.,0.,c.y*2.-1.)); d1=texture2D(uDet,vXZ/37.); gn=(texture2D(uDetN,vXZ/13.).ba*2.-1.)*lodF; rk=mix(rk,dot(w3,vec3(texture2D(uDet,wp.zy/43.).r,d1.r,texture2D(uDet,wp.xy/43.).r)),.4*lodF); }
  #endif
  // material weights
  float valley=1.-smoothstep(1530.,1760.,h+d3.a*60.), sn=h+(d3.a-.5)*900.+(d4.a-.5)*700.+(rk-.5)*420.-N.z*-380.+(1.-ao)*500.;
  float snow=smoothstep(3650.,4350.,sn)*(1.-smoothstep(.30,.46,slope+(rk-.45)*.42-smoothstep(5200.,6900.,h)*.1));
  float ice=smoothstep(.42,.6,flow)*smoothstep(3300.,3900.,h)*(1.-smoothstep(.05,.16,slope));
  #if BIOME==1 || BIOME==2
    snow=0.; ice=0.;
  #elif BIOME==3
    { float t=h+(d3.a-.5)*500.+(rk-.5)*300.+(1.-ao)*400.; snow=smoothstep(1500.,1750.,t)*(1.-smoothstep(.24,.42,slope+(rk-.45)*.45-smoothstep(5200.,6900.,h)*.1)); ice=(1.-smoothstep(1600.,1950.,h+d3.a*160.))*(1.-smoothstep(.03,.1,slope)); ice=max(ice,smoothstep(.42,.6,flow)*(1.-smoothstep(.05,.16,slope))); }
  #endif
  float rockW=smoothstep(.13,.30,slope+(d2.b-.5)*.12), veg=(1.-smoothstep(2500.,3500.,h+(d3.b-.5)*1300.+N.z*-300.))*(1.-smoothstep(.2,.42,slope+(d2.g-.4)*.1));
  float strata=rockW>.01||BIOME!=0?texture2D(uDet,vec2(wp.y/520.+d3.a*.35+wp.x/9000.,wp.x/21000.)).a:.5;
  vec3 rockC=mix(vec3(.105,.094,.085),vec3(.265,.23,.195),smoothstep(.2,.85,rk*.25+strata*.55+d4.g*.3)); rockC=mix(rockC,vec3(.19,.125,.085),smoothstep(.55,.8,d4.b)*.5); rockC*=.42+1.05*rk*rk+.32*rk; rockC*=mix(.62,1.12,smoothstep(.35,.95,ao));
  vec3 scree=mix(vec3(.17,.155,.135),vec3(.33,.30,.26),d2.g*.6+d4.g*.45)*(.72+.5*d1.g); vec3 grass=mix(vec3(.085,.088,.034),vec3(.19,.165,.075),d2.b*.8+d3.a*.5-.2)*(.75+.5*d1.b);
  float forest=smoothstep(.46,.58,d3.b*.6+d2.a*.45)*smoothstep(1560.,1750.,h)*(1.-smoothstep(2900.,3400.,h))*(1.-smoothstep(.26,.44,slope)); vec3 fc=mix(vec3(.014,.026,.012),vec3(.035,.052,.02),d1.b*.6+d2.g*.4);
  vec3 alb=mix(mix(scree,grass,veg),rockC,rockW); alb=mix(alb,fc,forest*.88*veg);
  #if BIOME==1
    { float band=texture2D(uDet,vec2(wp.y/210.+d3.a*.12,wp.x/26000.+.3)).a, b2=texture2D(uDet,vec2(wp.y/47.,.7)).g; rockC=mix(vec3(.235,.125,.07),vec3(.43,.29,.18),smoothstep(.3,.7,band)); rockC=mix(rockC,vec3(.5,.39,.27),smoothstep(.62,.8,b2)*.45); rockC*=(.45+1.*rk)*mix(.6,1.1,smoothstep(.35,.95,ao));
      vec3 sand=mix(vec3(.43,.27,.145),vec3(.56,.40,.245),d3.a*.6+d4.g*.5); sand*=.88+.2*d2.b; float gr=(1.-smoothstep(2300.,4600.,length(vXZ)))*.7; sand=mix(sand,vec3(.36,.29,.205)*(.75+.5*d1.g),gr); alb=mix(sand,rockC,smoothstep(.07,.2,slope+(d2.b-.5)*.05));
      float bush=smoothstep(.66,.74,texture2D(uDet,vXZ/173.).g*.55+d2.a*.5)*(1.-rockW)*(1.-smoothstep(2500.,9000.,dist)); alb=mix(alb,vec3(.075,.075,.035),bush*.7); float rp=(1.-smoothstep(120.,700.,dist))*(1.-rockW); rn.xz+=rp*.55*vec2(.3,1.)*sin(dot(vXZ,vec2(.5,1.55))+d2.a*11.); veg=0.; }
  #elif BIOME==2
    { rockC=mix(vec3(.23,.185,.14),vec3(.40,.34,.265),smoothstep(.25,.75,strata*.7+rk*.3))*(.5+1.*rk)*mix(.62,1.12,smoothstep(.35,.95,ao)); vec3 dry=mix(vec3(.30,.25,.165),vec3(.40,.34,.235),d2.b*.7+d3.a*.3)*(.75+.5*d1.b); float scrub=smoothstep(.42,.62,d3.b*.5+d2.g*.5+(1.-ao)*.5)*(1.-smoothstep(.22,.4,slope)); vec3 gc=mix(dry,mix(vec3(.07,.085,.033),vec3(.13,.135,.06),d2.a),scrub*.75); alb=mix(gc,rockC,smoothstep(.1,.26,slope+(d2.b-.5)*.1));
      vec2 cq=(vXZ-vec2(CITYX,CITYZ))/vec2(CITYRX,CITYRZ); float ur=1.-smoothstep(.9,1.05,length(cq)+(d3.b-.5)*.25); if(ur>.01&&h>uWater+3.){ vec2 g=vXZ-vec2(CITYX,CITYZ), b=vec2(120.,90.), f=abs(fract(g/b)-.5)*b; vec2 e=b*.5-f; float w=max(1.,dist*.0009), rd=1.-smoothstep(6.,6.+w,min(e.x,e.y)); float k=h21(floor(g/b)); vec3 blk=mix(vec3(.27,.245,.205),vec3(.2,.19,.18),k)*(.8+.4*d1.g); if(k>.93) blk=vec3(.06,.1,.035); vec3 cc=mix(blk,vec3(.085,.085,.09),rd*.9); alb=mix(alb,cc,ur*.93); veg=0.; valley*=1.-ur; } }
  #elif BIOME==3
    veg=0.; alb=mix(scree*.8,rockC*.85,rockW);
  #endif
  // terraced fields on the valley floor
  float fld=valley*(1.-smoothstep(.012,.035,slope))*smoothstep(1470.,1476.,h)*smoothstep(.44,.52,d4.b*.5+d3.a*.5);
  #if BIOME==1 || BIOME==3
    fld=0.;
  #endif
  if(fld>.01){ bool alt=d4.r>.47; vec2 q=(alt?vXZ*mat2(.92,-.39,.39,.92):vXZ*mat2(.55,.835,-.835,.55))/vec2(260.,170.)+d3.ba*.5; vec2 id=floor(q), f=fract(q); float r0=h21(id+(alt?0.:57.)), w0=260., w1=170.;
    /* split every plot at random, so no two neighbours match */ float nx=r0<.3?1.:r0<.72?2.:3.; float cx=min(floor(f.x*nx),nx-1.); f.x=fract(f.x*nx); w0/=nx; id=id*7.+vec2(cx,0.); float r1=h21(id+11.), ny=r1<.4?1.:r1<.8?2.:4.; float cy=min(floor(f.y*ny),ny-1.); f.y=fract(f.y*ny); w1/=ny; id+=vec2(0.,cy*3.+.5); float r=h21(id+3.7), r2=h21(id+19.3);
    vec3 fcol=r<.32?vec3(.066,.108,.03):r<.54?vec3(.125,.135,.05):r<.7?vec3(.21,.17,.095):r<.84?vec3(.15,.12,.08):vec3(.04,.072,.024); fcol*=.78+.44*r2; fcol=mix(fcol,grass*1.1,.16); 
    #ifdef LITE
    fcol*=.78+.45*d1.b;
    #else
    vec4 dl=texture2D(uDet,vXZ/47.); fcol*=.78+.45*dl.b;
    #endif
   
    float near=1.-smoothstep(500.,1500.,dist); if(near>0.) fcol*=1.-near*.22*smoothstep(.3,-.3,sin((r2>.5?f.x*w0:f.y*w1)*2.4));
    vec2 e=min(f,1.-f)*vec2(w0,w1); float ed=min(e.x,e.y), fw=max(1.,dist*.0011), edge=1.-smoothstep(1.6,3.2+fw,ed); float tree=edge>.01?edge*smoothstep(.45,.62,texture2D(uDet,vXZ/61.).g+(r1-.5)*.35):0.; fcol=mix(fcol,vec3(.09,.082,.055),edge*.45); fcol=mix(fcol,vec3(.016,.026,.011),tree*.9); alb=mix(alb,fcol,fld*.9); }
  /* a few roads that wander along the valley floor */
  #ifndef TINY
  if(valley>.05&&dist<ROADS){ float nn=textureLod(uDet,vXZ/9300.,5.).a; float gr=length(vec2(dFdx(nn),dFdy(nn)))+1e-6, px=length(fwidth(vXZ))*.7, wd=max(5.,px); float md=abs(nn-.5)/gr*px; float tr=(1.-smoothstep(wd*.6,wd*1.3,md))*min(1.,7./wd+.25); alb=mix(alb,vec3(.23,.21,.17),tr*valley*(1.-smoothstep(.02,.07,slope))*.8*(1.-smoothstep(ROADS*.5,ROADS,dist))); }
  #endif
  float shore=1.-smoothstep(uWater+1.,uWater+9.,h); 
  #if BIOME==2
    alb=mix(alb,vec3(.55,.47,.34)*(.8+.35*d1.g),1.-smoothstep(uWater+2.,uWater+14.,h+d2.b*6.)); shore*=.0;
  #endif
  alb=mix(alb,vec3(.34,.315,.27)*(.7+.5*d1.g),shore);
  vec3 snowC=mix(vec3(.78,.82,.88),vec3(.9,.92,.95),d2.b); vec3 iceC=vec3(.42,.5,.56); if(ice>.01) iceC=mix(iceC,vec3(.3,.28,.26),smoothstep(.35,.75,texture2D(uDet,vec2(vXZ.x/900.,vXZ.y/900.)+d3.ba*.3).r)); 
  #if BIOME==3
    { float cr=texture2D(uDet,vec2(vXZ.x/420.,vXZ.y/95.)+d3.ba*.25).r, mo=smoothstep(.60,.72,texture2D(uDet,vec2(vXZ.x/1500.,vXZ.y/17000.)).a); iceC=mix(vec3(.50,.62,.70),vec3(.18,.36,.46),smoothstep(.3,.1,cr)); iceC=mix(iceC,vec3(.2,.19,.18),mo*.75); iceC=mix(iceC,snowC,smoothstep(.45,.62,d2.b*.5+d3.a*.5)*.7); }
  #endif
  snowC=mix(snowC,iceC,ice*.65);
  float sW=max(snow,ice*.8); alb=mix(alb,snowC,sW);
  float rough=mix(.95,.55,sW), spec=.02+.02*sW;
  float nk=mix(1.6,.3,sW)*mix(.35,1.,max(rockW,.2)); N=normalize(N+rn*nk*mix(.45,1.,lodN)*(1.-valley*.75)+vec3(gn.x,0.,gn.y)*.55*(1.-rockW)*(1.-sW*.6));

  // air base (fictional layout) painted analytically so it stays sharp and never z-fights
  float base=0.;
  if(abs(vXZ.x-200.)<700. && abs(vXZ.y)<2000.){
    vec2 p=vXZ; float w=max(fwidth(p.x),fwidth(p.y))*.75+.02; float n=texture2D(uDet,p/29.).g, n2=texture2D(uDet,p/160.).b;
    float rw=aa(sbox(p,vec2(23.,1450.)),w), sh=aa(sbox(p,vec2(30.,1500.)),w); float tx=aa(sbox(p-vec2(180.,0.),vec2(11.,1440.)),w);
    for(int i=0;i<4;i++){ float zc=i==0?-1420.:i==1?-480.:i==2?480.:1420.; tx=max(tx,aa(sbox(p-vec2(95.,zc),vec2(90.,11.)),w)); }
    tx=max(tx,aa(sbox(p-vec2(205.,-120.),vec2(30.,11.)),w)); tx=max(tx,aa(sbox(p-vec2(205.,300.),vec2(30.,11.)),w)); float ap=aa(sbox(p-vec2(380.,60.),vec2(150.,430.)),w);
    vec3 asph=vec3(.078,.078,.08)*(.75+.45*n)*(.85+.35*n2), conc=vec3(.25,.24,.225)*(.8+.3*n)*(.82+.36*n2); conc*=1.-.35*max(aa(abs(fract(p.x/7.5)-.5)*-7.5+3.72,w),aa(abs(fract(p.y/7.5)-.5)*-7.5+3.72,w))*(1.-smoothstep(300.,900.,dist));
    vec3 c=alb; c=mix(c,vec3(.17,.155,.125)*(.8+.4*n),aa(sbox(p-vec2(250.,0.),vec2(330.,1700.)),60.)*.55); c=mix(c,asph*1.25,sh); c=mix(c,asph*1.1,tx); c=mix(c,conc,ap); c=mix(c,asph,rw);
    float rub=exp(-pow((abs(p.y)-1080.)/190.,2.))*exp(-pow(p.x/7.5,2.)*.9); c=mix(c,vec3(.018),rub*rw*.75*(.5+n));
    float mk=0.; mk=max(mk,aa(sbox(vec2(p.x,mod(p.y+25.,50.)-25.),vec2(.45,15.)),w)*step(abs(p.y),1370.)); mk=max(mk,aa(abs(abs(p.x)-22.)-.45,w)*step(abs(p.y),1445.));
    float ay=abs(p.y); mk=max(mk,aa(sbox(vec2(mod(p.x,3.6)-1.8,ay-1415.),vec2(.9,15.)),w)*step(abs(p.x),20.)*step(1.8,abs(p.x))); mk=max(mk,aa(sbox(vec2(abs(p.x)-9.,ay-1130.),vec2(3.,25.)),w)); for(int i=0;i<2;i++) mk=max(mk,aa(sbox(vec2(abs(p.x)-9.,ay-980.+float(i)*150.),vec2(2.2,11.)),w));
    c=mix(c,vec3(.62)*(.65+.5*n),mk*rw*.85*(1.-rub*.6)); float yl=aa(abs(p.x-180.)-.16,w)*step(abs(p.y),1420.)*tx; for(int i=0;i<4;i++){ float zc=i==0?-1420.:i==1?-480.:i==2?480.:1420.; yl=max(yl,aa(abs(p.y-zc)-.16,w)*step(abs(p.x-95.),86.)); } yl=max(yl,aa(abs(p.x-300.)-.16,w)*ap); c=mix(c,vec3(.55,.36,.04),yl*.85);
    base=max(max(rw,sh),max(tx,ap)); alb=c; if(base>.01){ N=normalize(mix(N,vec3(0.,1.,0.),base*.94)); rough=mix(rough,.72,base); ao=mix(ao,1.,base); } }

  float sun=max(dot(N,uSun),0.), sh=texture2D(uShadow,uv).r*cloudShade(wp);
  // soft aircraft shadow from its top-view silhouette
  ${/* written out twice: indexing these lists in a loop crashes some Android graphics drivers */ [0, 1].map((i) => `if(${i ? 'uPlOn.y' : 'uPlOn.x'}>=.5){ vec3 cd=cross(uPlC[${i}]-vWR,uSun); if(!(dot(cd,cd)>uPlR[${i}])){ vec3 o=(uPl[${i}]*vec4(vWR,1.)).xyz, l=mat3(uPl[${i}])*uSun; { float t=abs(l.y)>.05?-o.y/l.y:-1.; if(t>0.&&t<900.){ vec2 q=(o+l*t).xz*vec2(1.,-1.)/17.+.5; if(all(greaterThan(q,vec2(0.)))&&all(lessThan(q,vec2(1.)))) sh*=1.-textureLod(uSil,clamp(q,0.,1.),clamp(log2(1.+max(t,0.)*.16),0.,6.)).r*.95*(1.-smoothstep(300.,900.,t)); } } }}`).join(' ')}
  vec3 amb=1.35*mix(uAmbDn,mix(uAmbUp,vec3(dot(uAmbUp,vec3(.33))),.3),.5+.5*N.y)*ao*mix(.6,1.,smoothstep(.0,.55,rk+sW));
  vec3 col=alb/PI*(uSunCol*sun*sh+amb); vec3 Hh=normalize(V+uSun); float ndh=max(dot(N,Hh),0.), a2=rough*rough*rough*rough; float D=a2/(PI*pow(ndh*ndh*(a2-1.)+1.,2.)); col+=uSunCol*sun*sh*D*spec*.25/max(.25,dot(N,V));
  // water
  float wt=1.-smoothstep(uWater-1.2,uWater+.4,h);
  if(wt>.001){ vec2 a=vXZ+vec2(uTime*1.6,uTime*2.2); vec2 w17=texture2D(uDetN,(vXZ-a*.3)/17.).ba-.5; vec3 wn=normalize(vec3((texture2D(uDetN,a/61.).ba-.5)*.16+w17*.14*lodF,1.).xzy); wn.y=1.;
  #if BIOME==2
   wn.xz+=(texture2D(uDetN,vXZ/210.+uTime*vec2(.006,.009)).ba-.5)*.34+(texture2D(uDetN,vXZ/830.-uTime*vec2(.002,.003)).ba-.5)*.22;
  #endif
  // air pressed down by a low jet: rings and torn little waves
  float cap=0.; { vec2 d0=vWR.xz-uWash[0].xy, d1=vWR.xz-uWash[1].xy; float jit=(w17.x+w17.y)*9., r0=max(length(d0)+jit,0.), r1=max(length(d1)+jit,0.); // no texture reads of its own: a loop with six of them cost 10 ms a frame on an Intel HD 520
    float f0=uWash[0].z*exp(-r0/(20.+uWash[0].w*.5)), f1=uWash[1].z*exp(-r1/(20.+uWash[1].w*.5)), f=f0+f1;
    wn.xz+=w17*f*1.5+(d0*(sin(r0*.8-uTime*10.)*f0/(r0+1.))+d1*(sin(r1*.8-uTime*10.)*f1/(r1+1.)))*.09;
    cap=smoothstep(.2,.42,w17.x-w17.y*.6+(d2.g-.5)*.25)*f*.5*(1.-smoothstep(90.,260.,dist)); }
  wn=normalize(wn); float fr=.02+.98*pow(1.-max(dot(wn,V),0.),5.); vec3 R=reflect(-V,wn); R.y=abs(R.y)+.01; float dep=clamp((uWater-h)/8.,0.,1.); vec3 bed=mix(vec3(.16,.2,.18),vec3(.025,.11,.115),dep);
  #if BIOME==2
    { float dp=uWater-h, wv=texture2D(uDet,vXZ/90.+uTime*.01).b; bed=mix(vec3(.12,.27,.25),vec3(.012,.085,.115),smoothstep(0.,14.,dp)); bed=mix(bed,vec3(.006,.032,.058),smoothstep(10.,42.,dp)); float fo=smoothstep(.55,1.,sin(dp*2.6+uTime*.9+wv*5.)*.5+.5)*(1.-smoothstep(.4,4.5,dp)); fo=max(fo,(1.-smoothstep(0.,.7,dp))*.9); fo=max(fo,smoothstep(.80,.88,texture2D(uDet,vXZ/57.+vec2(uTime*.012,0.)).g*.6+texture2D(uDet,vXZ/310.).b*.45)*.35*(1.-smoothstep(1500.,6000.,dist))); bed=mix(bed,vec3(.75),clamp(fo,0.,1.)*.85); }
  #endif
 vec3 wc=bed/PI*(uSunCol*max(uSun.y,0.)*sh+uAmbUp)*.8; vec3 rf=skyLut(normalize(R));
  // the jet itself and its flame, mirrored
  vec3 Rn=normalize(R); ${/* written out twice: indexing these lists in a loop crashes some Android graphics drivers */ [0, 1].map((i) => `if(${i ? 'uPlOn.y' : 'uPlOn.x'}>=.5){ vec3 cd=cross(uPlC[${i}]-vWR,Rn); if(!(dot(cd,cd)>uPlR[${i}]*4.)){ vec3 o=(uPl[${i}]*vec4(vWR,1.)).xyz, l=mat3(uPl[${i}])*R; float t=abs(l.y)<.03?-1.:-o.y/l.y; if(!(t<0.||t>500.)){ vec2 b=(o+l*t).xz, q=b*vec2(1.,-1.)/17.+.5; float fd=1.-smoothstep(120.,500.,t); if(all(greaterThan(q,vec2(0.)))&&all(lessThan(q,vec2(1.)))) rf=mix(rf,(uAmbDn*.6+uAmbUp*.2)*.12,textureLod(uSil,clamp(q,0.,1.),clamp(log2(1.+max(t,0.)*.09),0.,5.)).r*fd*.92); b.y-=9.5; rf+=uPlAb[${i}].rgb*exp(-b.x*b.x*.5-b.y*b.y*.09)*fd*uPlAb[${i}].a; }}}`).join(' ')}
  wc=mix(wc,rf,fr); wc=mix(wc,vec3(.8)/PI*(uSunCol*max(uSun.y,0.)*sh+uAmbUp),min(cap,.8)); float fz=smoothstep(60.,2600.,dist), s=pow(max(dot(normalize(V+uSun),wn),0.),mix(420.,34.,sqrt(fz))); float gl=texture2D(uDet,vXZ/47.+uTime*vec2(.031,.012)).g*texture2D(uDet,vXZ/71.-uTime*vec2(.017,.026)).g*4.; s*=mix(3.,.034,sqrt(sqrt(fz)))*mix(1.,(.35+.9*texture2D(uDet,vXZ/640.+uTime*.004).b)*(.45+.75*gl*gl),fz); wc+=uSunCol*s*sh; col=mix(col,wc,wt); }
  if(uRain>0.) col*=1.-.25*uRain*(1.-sW);
  gl_FragColor=vec4(atmo(col,vWR),1.);
}`;
