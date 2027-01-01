import * as THREE from 'three';

/** Uniforms shared by every material in the world (same objects, so one write updates all). */
export const A = {
  uSky: { value: null as THREE.Texture | null }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(20, 19, 17) }, uAmbUp: { value: new THREE.Color(1, 1.4, 2) }, uAmbDn: { value: new THREE.Color(0.5, 0.45, 0.4) },
  uHaze: { value: 1 }, uCam: { value: new THREE.Vector3() }, uTime: { value: 0 }, uFar: { value: 50000 }, uWeather: { value: null as THREE.Texture | null }, uCloud: { value: new THREE.Vector4(4300, 6200, 0.45, 0) }, uWind: { value: new THREE.Vector2() }, uNight: { value: 0 },
};
export type AtmoU = typeof A;

export const SKY_GLSL = /* glsl */ `
#define PI 3.14159265
uniform sampler2D uSky; uniform vec3 uSun, uSunCol, uAmbUp, uAmbDn, uCam; uniform float uHaze, uTime, uFar, uNight;
vec3 skyLut(vec3 d){
  float e = asin(clamp(d.y,-1.,1.)); vec2 a = normalize(d.xz+vec2(1e-6,0.)), s = normalize(uSun.xz+vec2(1e-6,0.));
  float u = acos(clamp(dot(a,s),-1.,1.))/PI, v = .5+.5*sign(e)*sqrt(abs(e)/(PI*.5));
  return texture2D(uSky, vec2(clamp(u,.004,.996), clamp(v,.004,.996))).rgb;
}
// aerial perspective along a camera-relative ray, exponential density in height
vec3 atmo(vec3 col, vec3 wr){
  float d = length(wr); vec3 v = wr/max(d,1.); float y0 = max(uCam.y,0.), y1 = max(y0+wr.y,0.);
  float dy = (y1-y0)/8200., k = exp(-y0/8200.)*(abs(dy)<1e-3 ? 1. : (1.-exp(-dy))/dy), km = exp(-y0/2300.)*(abs(dy*3.565)<1e-3 ? 1. : (1.-exp(-dy*3.565))/(dy*3.565));
  vec3 od = (vec3(5.8,13.0,30.0)*1e-6*k*.78 + vec3(9.5e-6)*uHaze*km*1.75)*d;
  vec3 T = exp(-od); vec3 h = normalize(vec3(v.x, max(v.y,.012)+.01, v.z));
  vec3 sky = skyLut(h); col = col*T + sky*(1.-T);
  float e = smoothstep(uFar*.72, uFar, length(wr.xz)); return mix(col, sky, e);
}`;

const FRAG = '#include <fog_fragment>';
/** Patch any built-in material so it sits in the same atmosphere as the terrain. */
export function applyAtmo(sh: { uniforms: any; vertexShader: string; fragmentShader: string }) {
  Object.assign(sh.uniforms, { uSky: A.uSky, uSun: A.uSun, uSunCol: A.uSunCol, uAmbUp: A.uAmbUp, uAmbDn: A.uAmbDn, uCam: A.uCam, uHaze: A.uHaze, uTime: A.uTime, uFar: A.uFar, uNight: A.uNight });
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWR;').replace('#include <project_vertex>', `#include <project_vertex>
    vec4 wrp = vec4(transformed,1.);
    #ifdef USE_INSTANCING
      wrp = instanceMatrix * wrp;
    #endif
    vWR = (modelMatrix*wrp).xyz - cameraPosition;`);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWR;\n' + SKY_GLSL.replace('#define PI 3.14159265', '')).replace(FRAG, 'gl_FragColor.rgb = atmo(gl_FragColor.rgb, vWR);');
}

const LUT_FS = /* glsl */ `
precision highp float; varying vec2 vUv; uniform vec3 uL; uniform float uAlt, uE, uMie, uNightK;
#define PI 3.14159265
const float Re=6360e3, Ra=6440e3; const vec3 bR=vec3(5.8,13.5,33.1)*1e-6, bO=vec3(.65,1.881,.085)*1e-6;
float isec(vec3 o, vec3 d, float r){ float b=dot(o,d), c=dot(o,o)-r*r, h=b*b-c; return h<0.?-1.:-b+sqrt(h); }
vec3 dens(float h){ return vec3(exp(-h/8000.), exp(-h/1500.), max(0.,1.-abs(h-25000.)/15000.)); }
vec3 ext(vec3 od){ return bR*od.x + vec3(uMie*1.11)*od.y + bO*od.z; }
vec3 sunT(vec3 p, vec3 l){ float b=dot(p,l), c=dot(p,p)-Re*Re, q=b*b-c; float sh = 1.; if(b<0. && q>0.) return vec3(0.);
  float t=isec(p,l,Ra), dt=t/10.; vec3 od=vec3(0.); for(int i=0;i<10;i++){ float s=(float(i)+.5)/10.; vec3 q2=p+l*(s*s*t); od+=dens(length(q2)-Re)*(2.*s*dt); } return exp(-ext(od))*sh; }
void main(){
  float az=vUv.x*PI, vv=vUv.y*2.-1., e=sign(vv)*vv*vv*PI*.5; vec2 s=normalize(uL.xz+vec2(1e-6,0.)); vec2 p2=vec2(-s.y,s.x);
  vec3 d=vec3(0.,sin(e),0.); d.xz=(s*cos(az)+p2*sin(az))*cos(e);
  vec3 o=vec3(0.,Re+max(uAlt,30.),0.); float t=isec(o,d,Ra), b=dot(o,d), q=b*b-(dot(o,o)-Re*Re); if(b<0.&&q>0.) t=-b-sqrt(q);
  float mu=dot(d,uL), pR=.0596831*(1.+mu*mu), g=.78, pM=.1193662*(1.-g*g)*(1.+mu*mu)/((2.+g*g)*pow(1.+g*g-2.*g*mu,1.5));
  vec3 od=vec3(0.), L=vec3(0.); const int N=26; float ps=0.;
  for(int i=0;i<N;i++){ float a=(float(i)+1.)/float(N), s1=a*a*t, ds=s1-ps; vec3 x=o+d*(ps+ds*.5); ps=s1; float h=length(x)-Re; vec3 dn=dens(h); od+=dn*ds*.5; vec3 T=exp(-ext(od)); od+=dn*ds*.5;
    vec3 S=sunT(x,uL); vec3 ms = (bR*dn.x+uMie*dn.y)*.075*smoothstep(-.12,.35,uL.y+.05); L+=T*((bR*dn.x*pR+uMie*dn.y*pM)*S + ms*mix(vec3(1.),S,.4))*ds; }
  L*=uE; L+=vec3(.55,.8,1.5)*.0011*uNightK*(.6+.4*max(d.y,0.));
  gl_FragColor=vec4(L,1.);
}`;
export const QUAD_VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

/** Small helper that draws a fullscreen shader into a target. */
export class Blit {
  scene = new THREE.Scene(); cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); mesh: THREE.Mesh;
  constructor(public r: THREE.WebGLRenderer) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh); }
  draw(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null, layer = 0) { const a = this.r.autoClear; this.r.autoClear = false; this.mesh.material = m; this.r.setRenderTarget(to, layer); this.r.render(this.scene, this.cam); this.r.autoClear = a; }
}
export const pass = (fs: string, uniforms: Record<string, THREE.IUniform>, extra: Partial<THREE.ShaderMaterialParameters> = {}) => new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

const Re = 6360e3, Ra = 6440e3, bR = [5.8e-6, 13.5e-6, 33.1e-6], bO = [0.65e-6, 1.881e-6, 0.085e-6];
function transmit(y: number, el: number, mie: number): number[] { // JS twin of sunT for the light colour
  const o = [0, Re + y], d = [Math.cos(el), Math.sin(el)], b = o[1] * d[1], hit = b * b - (o[1] * o[1] - Re * Re); if (b < 0 && hit > 0) return [0, 0, 0];
  const t = -b + Math.sqrt(b * b - (o[1] * o[1] - Ra * Ra)); const od = [0, 0, 0]; const N = 24;
  for (let i = 0; i < N; i++) { const s = (i + 0.5) / N, x = d[0] * s * s * t, yy = o[1] + d[1] * s * s * t, h = Math.hypot(x, yy) - Re, w = (2 * s * t) / N; od[0] += Math.exp(-h / 8000) * w; od[1] += Math.exp(-h / 1500) * w; od[2] += Math.max(0, 1 - Math.abs(h - 25000) / 15000) * w; }
  return [0, 1, 2].map((k) => Math.exp(-(bR[k] * od[0] + mie * 1.11 * od[1] + bO[k] * od[2])));
}

export class Sky {
  rt: THREE.WebGLRenderTarget; mat: THREE.ShaderMaterial; mesh: THREE.Mesh; exposure = 1; sunEl = 0.7; light = new THREE.DirectionalLight(0xffffff, 1); hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 0); env: THREE.Texture | null = null; private pm: THREE.PMREMGenerator; private envRt: THREE.WebGLRenderTarget | null = null; private mie = 4e-6; private frame = 0; isMoon = false;
  constructor(private r: THREE.WebGLRenderer, private blit: Blit) {
    this.rt = new THREE.WebGLRenderTarget(192, 128, { type: THREE.HalfFloatType, depthBuffer: false }); A.uSky.value = this.rt.texture;
    this.mat = pass(LUT_FS, { uL: { value: new THREE.Vector3() }, uAlt: { value: 2000 }, uE: { value: 20 }, uMie: { value: 4e-6 }, uNightK: { value: 0 } });
    const m = new THREE.ShaderMaterial({
      depthWrite: false, toneMapped: false, uniforms: { ...A, uIPV: { value: new THREE.Matrix4() }, uMoon: { value: 0 }, uCirrus: { value: 0.5 } },
      vertexShader: 'varying vec4 vF; uniform mat4 uIPV; void main(){ gl_Position=vec4(position.xy,1.,1.); vF=uIPV*vec4(position.xy,1.,1.); }',
      fragmentShader: `${SKY_GLSL}
      varying vec4 vF; uniform float uMoon, uCirrus; uniform sampler2D uWeather; uniform vec2 uWind;
      float h31(vec3 p){ p=fract(p*vec3(443.897,441.423,437.195)); p+=dot(p,p.yzx+19.19); return fract((p.x+p.y)*p.z); }
      void main(){ vec3 d=normalize(vF.xyz/vF.w); vec3 c=skyLut(d); float m=dot(d,uSun);
        if(uMoon<.5){ float disc=smoothstep(.99998-.0000105,.99998,m); c+=uSunCol*disc*160.*step(-.01,d.y); c+=uSunCol*(pow(max(m,0.),1800.)*.35+pow(max(m,0.),220.)*.028); }
        else { float disc=smoothstep(.99993,.99995,m); vec3 n=d-uSun; c+=vec3(1.,.97,.9)*disc*.9*(.7+.3*sin(n.x*900.)*sin(n.y*760.)); c+=vec3(.6,.75,1.)*pow(max(m,0.),900.)*.05; }
        if(uNight>.01 && d.y>-.02){ vec3 q=d*170., i=floor(q), f=fract(q)-.5; float h=h31(i); float st=step(.965,h)*smoothstep(.12,.0,length(f-(vec3(h31(i+7.),h31(i+3.),h31(i+5.))-.5)*.6)); float mw=pow(max(0.,1.-abs(dot(d,normalize(vec3(.5,.35,.8))))*2.2),3.); c+=vec3(.9,.95,1.1)*st*(h31(i+1.)*.8+.12)*.35*uNight; c+=vec3(.5,.55,.8)*mw*.006*uNight*(.5+texture2D(uWeather,d.xy*1.3).g); }
        if(d.y>.02){ vec2 p=d.xz/(d.y+.06)*.05+uWind*2e-6; float ci=texture2D(uWeather,p*vec2(.6,1.7)).g*.6+texture2D(uWeather,p*vec2(2.3,5.1)).b*.4; ci=smoothstep(.52,.95,ci)*uCirrus*smoothstep(.02,.22,d.y); vec3 cc=uSunCol*(.045+.16*pow(max(m,0.),10.))+uAmbUp*.22; c=mix(c,cc,ci*.62); }
        gl_FragColor=vec4(min(c,vec3(9000.)),1.); }`,
    });
    this.mesh = new THREE.Mesh(blit.mesh.geometry, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 10; /* after the ground: only the sky that can be seen is worked out */
    this.pm = new THREE.PMREMGenerator(r); this.light.castShadow = true; const sc = this.light.shadow.camera; sc.left = sc.bottom = -11; sc.right = sc.top = 11; sc.near = 1; sc.far = 80; this.light.shadow.mapSize.set(1024, 1024); this.light.shadow.bias = -0.0006; this.light.shadow.normalBias = 0.03;
  }
  /** hour 0..24, haze about 0.6 (clear) to 5 (storm) */
  set(hour: number, haze: number, gloom: number) {
    const a = ((hour - 6) / 12) * Math.PI, el = Math.sin(a) * 1.02, az = -1.9 + ((hour - 6) / 12) * 2.6; this.isMoon = el < -0.12;
    const L = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); if (this.isMoon) { const me = 0.75; L.set(Math.sin(az + 1.2) * Math.cos(me), Math.sin(me), -Math.cos(az + 1.2) * Math.cos(me)); }
    A.uSun.value.copy(L); this.sunEl = el; const E = this.isMoon ? 0.045 : 20; this.mie = 2.2e-6 * (0.55 + haze); A.uHaze.value = haze; A.uNight.value = THREE.MathUtils.smoothstep(-el, 0.02, 0.2);
    const T = transmit(2500, Math.asin(L.y), this.mie), g = 1 - gloom * 0.55; A.uSunCol.value.setRGB(T[0] * E * g, T[1] * E * g, T[2] * E * g); if (this.isMoon) A.uSunCol.value.setRGB(0.03, 0.036, 0.05);
    Object.assign(this.mat.uniforms.uL.value, L); this.mat.uniforms.uL.value.copy(L); this.mat.uniforms.uE.value = E; this.mat.uniforms.uMie.value = this.mie; this.mat.uniforms.uNightK.value = A.uNight.value * 1.6;
    (this.mesh.material as THREE.ShaderMaterial).uniforms.uMoon.value = this.isMoon ? 1 : 0; (this.mesh.material as THREE.ShaderMaterial).uniforms.uCirrus.value = gloom > 0.5 ? 0 : 0.75;
    this.draw(2500);
    // ambient from the table itself (average of a few directions)
    const buf = new Uint16Array(192 * 128 * 4); this.r.readRenderTargetPixels(this.rt, 0, 0, 192, 128, buf as any); const up = [0, 0, 0]; let w = 0; for (let v = 66; v < 128; v += 4) for (let u = 4; u < 192; u += 12) { const e = Math.pow((v / 128) * 2 - 1, 2) * 1.5708, k = Math.sin(e) * Math.cos(e) * ((v / 128) * 2 - 1); w += k; for (let c = 0; c < 3; c++) up[c] += THREE.DataUtils.fromHalfFloat(buf[(v * 192 + u) * 4 + c]) * k; }
    const s = Math.PI / w, warm = 1 + gloom * 0.4; A.uAmbUp.value.setRGB(up[0] * s * warm, up[1] * s * warm, up[2] * s); const gr = Math.max(0, L.y) * 0.17; A.uAmbDn.value.setRGB(up[0] * s * 0.16 + A.uSunCol.value.r * gr, up[1] * s * 0.15 + A.uSunCol.value.g * gr * 0.92, up[2] * s * 0.14 + A.uSunCol.value.b * gr * 0.8);
    const lum = 0.3 * A.uSunCol.value.r * Math.max(0.12, L.y) + 0.59 * A.uSunCol.value.g * Math.max(0.12, L.y) + 0.33 * (A.uAmbUp.value.g + A.uAmbUp.value.r); this.exposure = 2.5 / Math.max(0.02, Math.pow(lum, 0.93)); if (this.isMoon) this.exposure = Math.min(this.exposure, 15);
    this.light.color.copy(A.uSunCol.value); const m = Math.max(this.light.color.r, this.light.color.g, this.light.color.b, 1e-4); this.light.color.multiplyScalar(1 / m); this.light.intensity = m; this.bakeEnv();
  }
  private bakeEnv() {
    const s = new THREE.Scene(), m = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ...A }, vertexShader: 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `${SKY_GLSL} varying vec3 vD; void main(){ vec3 d=normalize(vD); vec3 g=uAmbDn/PI*1.4; vec3 c = mix(g, skyLut(normalize(vec3(d.x,max(d.y,.01),d.z))), smoothstep(-.06,.03,d.y)); c += uSunCol*pow(max(dot(d,uSun),0.),90.)*.9; gl_FragColor=vec4(c,1.); }` });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m); s.add(mesh); const old = this.envRt; this.envRt = this.pm.fromScene(s, 0, 0.1, 100); this.env = this.envRt.texture; old?.dispose(); m.dispose(); mesh.geometry.dispose();
  }
  private alt = -1e9; private draw(alt: number) { this.alt = alt; this.mat.uniforms.uAlt.value = alt; this.blit.draw(this.mat, this.rt); }
  update(cam: THREE.PerspectiveCamera) { if (this.frame++ % 6 === 0 && Math.abs(cam.position.y - this.alt) > 20) this.draw(cam.position.y); const u = (this.mesh.material as THREE.ShaderMaterial).uniforms, m = new THREE.Matrix4().copy(cam.matrixWorld); m.setPosition(0, 0, 0); u.uIPV.value.copy(m).multiply(cam.projectionMatrixInverse); }
}
