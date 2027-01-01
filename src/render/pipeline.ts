import * as THREE from 'three';
import { A, Blit, SKY_GLSL, pass } from './atmo';
import type { Tex } from './textures';

export interface PipeQ { msaa: number; cloudScale: number; cloudSteps: number; bloom: boolean; fxaa: boolean; scale: number; bdiv: number; blur: number }
const HF = THREE.HalfFloatType;

/** HDR frame: opaque world, volumetric clouds, effects, cockpit, then bloom / tone map / FXAA. */
export class Pipeline {
  main!: THREE.WebGLRenderTarget; private c: THREE.WebGLRenderTarget[] = []; private ci = 0; private mips: THREE.WebGLRenderTarget[] = []; private ldr!: THREE.WebGLRenderTarget; w = 1; h = 1; dt = 1 / 60; private reproj = new THREE.Matrix4();
  cloudM: THREE.ShaderMaterial; private compM: THREE.ShaderMaterial; private downM: THREE.ShaderMaterial; private upM: THREE.ShaderMaterial; finalM: THREE.ShaderMaterial; private fxaaM: THREE.ShaderMaterial; private frame = 0; private prevVP = new THREE.Matrix4(); q!: PipeQ; cloudsOn = true;
  constructor(private r: THREE.WebGLRenderer, private blit: Blit, tex: Tex) {
    A.uWeather.value = tex.weather;
    this.cloudM = pass(CLOUD_FS, { ...A, uDepth: { value: null }, uCloud3: { value: tex.cloud }, uIPV: { value: new THREE.Matrix4() }, uNF: { value: new THREE.Vector2() }, uFwd: { value: new THREE.Vector3() }, uFrame: { value: 0 }, uHist: { value: null }, uPrev: { value: new THREE.Matrix4() }, uBlend: { value: 0 }, uRes: { value: new THREE.Vector2() }, uDens: { value: 1 } }, { defines: { STEPS: 40 } });
    this.compM = pass('varying vec2 vUv; uniform sampler2D tC; uniform vec3 px; void main(){ vec4 c=texture2D(tC,vUv); if(px.z>.5){ c=c*.34+(texture2D(tC,vUv+vec2(px.x,px.y*.5))+texture2D(tC,vUv+vec2(-px.x*.5,px.y))+texture2D(tC,vUv+vec2(-px.x,-px.y*.5))+texture2D(tC,vUv+vec2(px.x*.5,-px.y)))*.165; } gl_FragColor=c; }', { tC: { value: null }, px: { value: new THREE.Vector3() } }, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.SrcAlphaFactor, blendEquation: THREE.AddEquation });
    this.downM = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float first; vec3 s(vec2 o){ vec3 c=max(texture2D(t,vUv+o*px).rgb,vec3(0.)); if(first>.5) c/=1.+max(c.r,max(c.g,c.b))*.06; return c; } void main(){ vec3 c=s(vec2(0.))*.125+(s(vec2(-1.,-1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.))+s(vec2(1.,1.)))*.125+(s(vec2(-2.,0.))+s(vec2(2.,0.))+s(vec2(0.,-2.))+s(vec2(0.,2.)))*.0625+(s(vec2(-2.,-2.))+s(vec2(2.,-2.))+s(vec2(-2.,2.))+s(vec2(2.,2.)))*.03125; gl_FragColor=vec4(min(c,vec3(400.)),1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.upM = pass(`varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c=texture2D(t,vUv).rgb*4.; c+=(texture2D(t,vUv+vec2(px.x,0.)).rgb+texture2D(t,vUv-vec2(px.x,0.)).rgb+texture2D(t,vUv+vec2(0.,px.y)).rgb+texture2D(t,vUv-vec2(0.,px.y)).rgb)*2.; c+=texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+vec2(px.x,-px.y)).rgb+texture2D(t,vUv+vec2(-px.x,px.y)).rgb; gl_FragColor=vec4(c/16.*k,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.finalM = pass(FINAL_FS, { t: { value: null }, b: { value: null }, uExp: { value: 1 }, uBloom: { value: 0.05 }, uT: { value: 0 }, uG: { value: 0 }, uHurt: { value: 0 }, uNV: { value: 0 }, uHeat: { value: new THREE.Vector4(0.5, 0.5, 0, 0) }, uAsp: { value: 1 }, uFade: { value: 0 }, uRain: { value: 0 }, uFilt: { value: 0 }, uZ: { value: null }, uRP: { value: new THREE.Matrix4() }, uShut: { value: 0 }, uNF: { value: new THREE.Vector2() }, uSunP: { value: new THREE.Vector4() }, uSunC: { value: new THREE.Color() }, uFlash: { value: 0 }, uCon: { value: 0.34 } }, { defines: { MB: 5 } });
    this.fxaaM = pass(FXAA_FS, { t: { value: null }, px: { value: new THREE.Vector2() }, uSh: { value: 0 } });
  }
  setup(w: number, h: number, q: PipeQ) {
    w = Math.max(2, Math.round(w * q.scale)); h = Math.max(2, Math.round(h * q.scale)); this.q = q; this.w = w; this.h = h; this.dispose();
    this.main = new THREE.WebGLRenderTarget(w, h, { type: HF, samples: q.msaa, depthBuffer: true }); this.main.depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    const cs = Math.min(1, Math.max(q.cloudScale, 260 / w)), cw = Math.max(2, Math.ceil(w * cs)), ch = Math.max(2, Math.ceil(h * cs)); /* never so coarse that clouds turn into squares */ for (let i = 0; i < 2; i++) this.c.push(new THREE.WebGLRenderTarget(cw, ch, { type: HF, depthBuffer: false })); this.cloudM.uniforms.uRes.value.set(cw, ch); if (this.cloudM.defines!.STEPS !== q.cloudSteps) { this.cloudM.defines = { STEPS: q.cloudSteps }; this.cloudM.needsUpdate = true; } /* a new size needs no new program: compiling one stops the game for a moment */
    if (this.finalM.defines!.MB !== q.blur) { this.finalM.defines = { MB: q.blur }; this.finalM.needsUpdate = true; } let a = w >> q.bdiv, b = h >> q.bdiv; for (let i = 0; i < (q.bloom ? 6 : 1) && a > 4 && b > 4; i++) { this.mips.push(new THREE.WebGLRenderTarget(a, b, { type: HF, depthBuffer: false })); a >>= 1; b >>= 1; }
    this.ldr = new THREE.WebGLRenderTarget(w, h, { depthBuffer: false }); this.frame = 0;
  }
  private dispose() { this.main?.depthTexture?.dispose(); this.main?.dispose(); this.ldr?.dispose(); for (const t of [...this.c, ...this.mips]) t.dispose(); this.c = []; this.mips = []; }
  /** forget the previous frame after a camera cut */
  cut() { this.frame = 0; }
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, near: THREE.Scene, fx: THREE.Scene, inside: { scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null, toScreen = true) {
    const r = this.r, vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    r.setRenderTarget(this.main); r.autoClear = false; r.clear(true, true, false); r.render(scene, cam);
    if (this.cloudsOn) {
      const u = this.cloudM.uniforms, rot = new THREE.Matrix4().copy(cam.matrixWorld); rot.setPosition(0, 0, 0); u.uIPV.value.copy(rot).multiply(cam.projectionMatrixInverse); u.uNF.value.set(cam.near, cam.far); cam.getWorldDirection(u.uFwd.value); u.uDepth.value = this.main.depthTexture; u.uFrame.value = this.frame % 64; u.uHist.value = this.c[1 - this.ci].texture; u.uPrev.value.copy(this.prevVP); u.uBlend.value = this.frame > 0 ? 0.9 : 0;
      this.blit.draw(this.cloudM, this.c[this.ci]); this.compM.uniforms.tC.value = this.c[this.ci].texture; this.compM.uniforms.px.value.set(0.8 / this.c[0].width, 0.8 / this.c[0].height, this.q.cloudSteps < 20 ? 1 : 0); this.ci = 1 - this.ci; r.setRenderTarget(this.main); this.blit.draw(this.compM, this.main);
    }
    this.reproj.copy(this.prevVP).multiply(vp.clone().invert()); const moved = this.frame > 0; this.prevVP.copy(vp); this.frame++;
    r.setRenderTarget(this.main); r.render(near, cam); r.setRenderTarget(this.main); r.render(fx, cam); if (inside) { r.clearDepth(); r.render(inside.scene, inside.cam); }
    let src = this.main.texture; if (this.q.bloom) {
      for (let i = 0; i < this.mips.length; i++) { const m = this.mips[i]; this.downM.uniforms.t.value = src; const z = i ? 1 : this.q.bdiv; this.downM.uniforms.px.value.set(i ? 1 / this.mips[i - 1].width : z / this.w, i ? 1 / this.mips[i - 1].height : z / this.h); this.downM.uniforms.first.value = i ? 0 : 1; this.blit.draw(this.downM, m); src = m.texture; }
      for (let i = this.mips.length - 1; i > 0; i--) { this.upM.uniforms.t.value = this.mips[i].texture; this.upM.uniforms.px.value.set(1 / this.mips[i].width, 1 / this.mips[i].height); this.upM.uniforms.k.value = 0.8; this.blit.draw(this.upM, this.mips[i - 1]); }
    }
    const f = this.finalM.uniforms; f.t.value = this.main.texture; f.b.value = this.mips[0].texture; f.uAsp.value = this.w / this.h; f.uBloom.value = this.q.bloom ? 0.035 : 0; f.uT.value = A.uTime.value; f.uCon.value = 0.34 * (1 - A.uNight.value); f.uZ.value = this.main.depthTexture; f.uRP.value.copy(this.reproj); f.uNF.value.set(cam.near, cam.far); f.uShut.value = moved && this.q.blur > 0 ? Math.min(1, (1 / 60 / Math.max(this.dt, 1e-3)) * 0.62) : 0; { const sp = A.uSun.value.clone().multiplyScalar(1e4).applyMatrix4(cam.matrixWorldInverse.clone().setPosition(0, 0, 0)), front = sp.z < 0; sp.applyMatrix4(cam.projectionMatrix); f.uSunP.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, front && Math.abs(sp.x) < 1.25 && Math.abs(sp.y) < 1.35 ? 1 : 0, Math.min(1, cam.projectionMatrix.elements[5] / 1.66)); f.uSunC.value.copy(A.uSunCol.value); } const out = toScreen ? null : this.ldr;
    if (this.q.fxaa) { this.blit.draw(this.finalM, this.ldr); this.fxaaM.uniforms.t.value = this.ldr.texture; this.fxaaM.uniforms.px.value.set(1 / this.w, 1 / this.h); this.fxaaM.uniforms.uSh.value = this.q.scale < 0.95 ? 0.55 : 0.28; r.setRenderTarget(null); this.blit.draw(this.fxaaM, out === this.ldr ? null : out); } else this.blit.draw(this.finalM, out);
    r.setRenderTarget(null);
  }
}

const CLOUD_FS = /* glsl */ `
precision highp float; precision highp sampler3D; ${SKY_GLSL}
varying vec2 vUv; uniform sampler2D uDepth, uWeather, uHist; uniform sampler3D uCloud3; uniform mat4 uIPV, uPrev; uniform vec2 uNF, uWind, uRes; uniform vec3 uFwd; uniform vec4 uCloud; uniform float uFrame, uBlend, uDens;
float remap(float x,float a,float b){ return clamp((x-a)/(b-a),0.,1.); }
float dens(vec3 p, bool fine){ float hh=(p.y-uCloud.x)/(uCloud.y-uCloud.x); if(hh<=0.||hh>=1.) return 0.; vec2 q=p.xz+uWind; float cv=textureLod(uWeather,q/26000.,0.).r*.78+textureLod(uWeather,q/7100.,0.).r*.22; float c=smoothstep(1.-uCloud.z-.03,1.-uCloud.z+.27,cv);
  if(c<=0.) return 0.; float top=mix(.35,1.,smoothstep(.15,.95,c)); float g=smoothstep(0.,.09,hh)*(1.-smoothstep(top*.45,top,hh)); vec3 s=vec3(q.x,p.y,q.y); vec4 n=textureLod(uCloud3,s/3300.,0.); float b=remap(n.r*.8+n.g*.2, 1.-c*g*.98, 1.); b*=1.35; if(b<=0.) return 0.;
  if(fine){ vec4 e=textureLod(uCloud3,(s+vec3(uTime*4.,-uTime*3.,0.))/760.,0.); vec4 e2=textureLod(uCloud3,(s-vec3(uTime*3.,0.,uTime*2.))/231.,0.); float er=e.g*.5+e.b*.28+e2.g*.22; b=remap(b, mix(1.-er,er,clamp(hh*4.,0.,1.))*.5, 1.); } return b*mix(b*1.5,1.,smoothstep(.1,.6,b))*smoothstep(.0,.16,c)*(.55+.6*hh)*uDens; }
float hg(float m,float g){ float k=1.+g*g-2.*g*m; return (1.-g*g)/(12.566*k*sqrt(k)); }
void main(){
  vec4 f=uIPV*vec4(vUv*2.-1.,1.,1.); vec3 d=normalize(f.xyz/f.w); float z=texture2D(uDepth,vUv).r; float lin=z>=1.?1e6: uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); float maxT=z>=1.?1e6:lin/max(.05,dot(d,uFwd));
  float y=uCam.y, t0=0., t1=0.; if(abs(d.y)<1e-4) d.y=1e-4; float a=(uCloud.x-y)/d.y, b=(uCloud.y-y)/d.y; t0=max(0.,min(a,b)); t1=max(a,b); t1=min(min(t1,maxT),46000.);
  vec3 L=vec3(0.); float T=1., wd=0., ws=0.;
  if(t1>t0){
    float ign=fract(52.9829189*fract(dot(gl_FragCoord.xy+5.588238*uFrame,vec2(.06711056,.00583715))));
    float m=dot(d,uSun), ph=mix(hg(m,.72),hg(m,-.18),.42)*1.05+hg(m,.93)*.05; float len=t1-t0; float cap=min(len,mix(9000.,30000.,smoothstep(0.,.18,1.-abs(d.y)))); float n=float(STEPS), t=t0, st=cap/n;
    // geometric spacing: short steps near the eye, long ones far away
    float q=pow(max(1.0001,(t0+cap+260.)/(t0+260.)),1./n); float cur=t0+260.;
    for(int i=0;i<STEPS;i++){ float nx=cur*q, ds=nx-cur, tt=cur-260.+ds*ign; cur=nx; if(tt>t1) break; vec3 p=vec3(uCam.x,y,uCam.z)+d*tt; float dn=dens(p,tt<16000.);
      if(dn>.002){ float hh=(p.y-uCloud.x)/(uCloud.y-uCloud.x); float od=0., sl=70.; for(int j=0;j<5;j++){ vec3 lp=p+uSun*sl*(float(j)+.6); od+=dens(lp,j<2)*sl; sl*=1.75; } od*=.0165;
        float be=max(exp(-od),exp(-od*.24)*.34), pw=1.-exp(-od*2.-dn*3.); vec3 amb=mix(uAmbDn*.4,uAmbUp*1.2,smoothstep(0.,.6,hh)*.5+.5)*.15; vec3 S=uSunCol*be*ph*mix(1.,pw*2.,.45*smoothstep(.4,-.4,m))*2.75+amb; float ex=dn*.0135*2.2, tr=exp(-ex*ds); L+=T*(1.-tr)*S*.92; wd+=tt*T*(1.-tr); ws+=T*(1.-tr); T*=tr; if(T<.012){ T=0.; break; } } }
  }
  float md=ws>0.?wd/ws:9000.; vec3 wr=d*md; if(ws>0.){ vec3 fogged=atmo(L/max(1e-4,1.-T),wr); L=fogged*(1.-T); }
  vec4 o=vec4(min(L,vec3(200.)),T);
  if(uBlend>0.){ vec4 pc=uPrev*vec4(uCam+d*min(md,maxT),1.); vec2 pu=pc.xy/pc.w*.5+.5; if(pc.w>0.&&all(greaterThan(pu,vec2(0.)))&&all(lessThan(pu,vec2(1.)))){ vec4 hs=texture2D(uHist,pu); float df=abs(hs.a-o.a); float k=uBlend*(1.-.35*smoothstep(.45,1.,df)); if(maxT<1e5) k=min(k,.8); if(maxT<2500.) k=0.; o=mix(o,hs,k); } }
  gl_FragColor=o;
}`;

const FINAL_FS = /* glsl */ `
varying vec2 vUv; uniform sampler2D t,b; uniform float uExp,uBloom,uT,uG,uHurt,uNV,uAsp,uFade,uRain,uFilt; uniform vec4 uHeat; uniform sampler2D uZ; uniform mat4 uRP; uniform float uShut,uFlash,uCon; uniform vec2 uNF; uniform vec4 uSunP; uniform vec3 uSunC; float lz(vec2 p){ float z=texture2D(uZ,p).r; return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
float hs(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y); }
vec3 agx(vec3 c){ const mat3 M=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104); const mat3 I=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
  c=M*c; c=clamp((log2(max(c,1e-10))+12.47393)/(4.026069+12.47393),0.,1.); vec3 x2=c*c,x4=x2*x2; c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232; float l=dot(c,vec3(.2126,.7152,.0722)); c=pow(max(c,0.),vec3(1.32)); l=pow(max(l,0.),1.32); c=l+(c-l)*1.22; c=I*c; return clamp(c,0.,1.); }
void main(){ vec2 u=vUv; if(uHeat.z>0.){ vec2 d=(u-uHeat.xy)*vec2(uAsp,1.); float k=exp(-dot(d,d)/(uHeat.w*uHeat.w))*uHeat.z; u+=(vec2(vn(u*vec2(uAsp,1.)*70.+vec2(0.,uT*14.)),vn(u*vec2(uAsp,1.)*64.+vec2(9.,uT*17.)))-.5)*.0045*k; }
  if(uRain>0.){ vec2 q=u*vec2(uAsp,1.)*vec2(26.,9.); q.y+=uT*2.2+hs(vec2(floor(q.x),3.))*9.; float r=smoothstep(.86,1.,vn(q*vec2(1.,.6))); u+=vec2(0.,r*.007)*uRain; }
  vec3 c=texture2D(t,u).rgb;
  #if MB > 0
  if(uShut>0.){ float z=texture2D(uZ,vUv).r, L=uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); if(L>60.){ vec4 q=uRP*vec4(vUv*2.-1.,z*2.-1.,1.); vec2 m=(vUv-(q.xy/q.w*.5+.5))*uShut; float l=length(m*vec2(uAsp,1.)); if(q.w>0.&&l>.0012){ m*=min(1.,.028/l); float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5, w=1.; for(int i=0;i<MB;i++){ vec2 p=u+m*((float(i)+.5+j)/float(MB)-.5); if(lz(p)>60.){ c+=min(texture2D(t,p).rgb,vec3(60.)); w+=1.; } } c/=w; } } }
  #endif
  c+=texture2D(b,u).rgb*uBloom; vec2 v=vUv-.5;
  /* light scattering in the lens when the sun is in view and not hidden */
  if(uSunP.z>.5){ vec2 sp=clamp(uSunP.xy,.002,.998); float vis=smoothstep(30.,260.,dot(texture2D(t,sp).rgb,vec3(.33)))*smoothstep(.12,0.,max(abs(uSunP.x-.5),abs(uSunP.y-.5))-.5); if(vis>0.){ vec2 q=(vUv-uSunP.xy)*vec2(uAsp,1.); float R=length(q); c+=uSunC*vis*(.055*exp(-R*3.2)+.16*exp(-R*13.)+.05*exp(-abs(q.y)*150.)*exp(-abs(q.x)*3.5)); for(int i=0;i<3;i++){ float k=i==0?.42:i==1?1.38:1.8; vec2 g=(vUv-.5+(uSunP.xy-.5)*(k-1.)*1.)*vec2(uAsp,1.); float rr=i==0?.035:i==1?.07:.13; c+=uSunC*vis*.0022*smoothstep(rr,rr*.86,length(g))*(i==0?vec3(.5,1.,.7):i==1?vec3(1.,.7,.4):vec3(.4,.6,1.)); } } }
  c+=uFlash*vec3(3.,1.8,.95)*.007*(uSunC.g+.6); float r2=dot(v*vec2(1.,.82),v*vec2(1.,.82)); c*=uExp; c*=1.-r2*.75; c=agx(c); c=mix(c,c*c*(3.-2.*c),uCon); { float l=dot(c,vec3(.3,.59,.11)); c=mix(c*vec3(.97,1.,1.03),c*vec3(1.012,1.,.985),smoothstep(.15,.75,l)); }
  if(uFilt>.5&&uFilt<1.5) c=vec3(dot(c,vec3(.3,.59,.11))); else if(uFilt>1.5&&uFilt<2.5) c=c*vec3(1.07,1.,.86)+vec3(.02,.01,0.); else if(uFilt>2.5) c=c*vec3(.88,1.,1.1);
  if(uNV>.5){ float l=dot(texture2D(t,u).rgb+texture2D(b,u).rgb*.06,vec3(.3,.6,.1))*uNV; l=l/(l+.02/ max(uExp*.02,.05)); l=pow(l,.75)*1.05+(hs(vUv+fract(uT))-.5)*.07; c=vec3(.16,1.,.4)*l; c*=smoothstep(.86,.5,length(v*vec2(uAsp*.62,1.))); }
  float g=clamp(uG,0.,1.); c*=1.-smoothstep(1.05-g*1.0,1.25-g*.72,length(v)*1.9)*g; c=mix(c,vec3(dot(c,vec3(.3,.6,.1))),g*.6); if(uG<0.) c=mix(c,c*vec3(1.25,.35,.3),clamp(-uG,0.,1.)*.8);
  c=mix(c,vec3(.55,.03,.02),uHurt*smoothstep(.25,.75,length(v)*1.2)); c+=(hs(vUv*vec2(913.,711.)+fract(uT))-.5)*.012; gl_FragColor=vec4(c*(1.-uFade),1.); }`;

const FXAA_FS = /* glsl */ `
varying vec2 vUv; uniform sampler2D t; uniform vec2 px; uniform float uSh; float l(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
void main(){ vec3 m=texture2D(t,vUv).rgb,ca=texture2D(t,vUv+vec2(-1.,-1.)*px).rgb,cb=texture2D(t,vUv+vec2(1.,-1.)*px).rgb,cc=texture2D(t,vUv+vec2(-1.,1.)*px).rgb,cd=texture2D(t,vUv+vec2(1.,1.)*px).rgb; float a=l(ca),b=l(cb),c=l(cc),d=l(cd),e=l(m); float mn=min(e,min(min(a,b),min(c,d))),mx=max(e,max(max(a,b),max(c,d))); vec3 av=(ca+cb+cc+cd)*.25; if(mx-mn<max(.05,mx*.16)){ gl_FragColor=vec4(m+clamp((m-av)*uSh*1.6,-.06,.06),1.); return; }
  vec2 q=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float rd=max((a+b+c+d)*.03125,.0078), k=1./(min(abs(q.x),abs(q.y))+rd); q=clamp(q*k,-8.,8.)*px; vec3 A=.5*(texture2D(t,vUv+q*(1./3.-.5)).rgb+texture2D(t,vUv+q*(2./3.-.5)).rgb), B=A*.5+.25*(texture2D(t,vUv-q*.5).rgb+texture2D(t,vUv+q*.5).rgb); float L=l(B); vec3 o=L<mn||L>mx?A:B; gl_FragColor=vec4(o+clamp((o-av)*uSh,-.05,.05),1.); }`;
