import * as THREE from 'three';
import { A, SKY_GLSL } from './atmo';
import { FLAMES } from '../../shared/garage';

const CAP = 5000;
/** kind: 0 smoke, 1 fire, 2 spark, 3 vapour, 4 flash, 5 dust, 6 rocket exhaust, 7 oily black smoke, 8 water spray (8.0 in the shade .. 8.9 in full sun) */
export class Particles {
  mesh: THREE.Mesh; private g: THREE.InstancedBufferGeometry; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private c: THREE.InstancedBufferAttribute; private i = 0; private lo = CAP; private hi = 0; /** slots in use, and when the last particle is gone */ private top = 0; private end = 0; private o = new THREE.Vector3();
  constructor() {
    const g = (this.g = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const mk = () => { const x = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); x.setUsage(THREE.DynamicDrawUsage); return x; }; this.a = mk(); this.b = mk(); this.c = mk(); for (let i = 0; i < CAP; i++) this.b.setW(i, -1e6); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.setAttribute('iC', this.c); g.instanceCount = 0;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...A, uO: { value: this.o }, uPT: { value: 0 }, uWY: { value: -1e5 } }, transparent: true, depthWrite: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 iA,iB,iC; uniform vec3 uO; uniform float uPT; varying vec2 vQ; varying float vL,vK,vS; varying vec3 vWR;
        void main(){ float age=uPT-iB.w, life=iC.x, l=age/life; if(l<0.||l>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; } float drag=1.6; vec3 p=iA.xyz-uO+iB.xyz*(1.-exp(-age*drag))/drag; if(iC.w>1.5&&iC.w<2.5||iC.w>7.5) p.y-=4.9*age*age; else if(iC.w<.5||iC.w>6.5) p.y+=age*1.2;
          float s=mix(iC.y,iC.z,1.-pow(1.-l,2.2)); float r=iA.w*6.283+age*(iA.w-.5)*.9; vec2 q=mat2(cos(r),-sin(r),sin(r),cos(r))*position.xy; vec4 v=viewMatrix*vec4(p+uO,1.); if(iC.w>7.5){ vec3 vv=iB.xyz*exp(-age*drag); vv.y-=9.8*age; vec2 d=(viewMatrix*vec4(vv,0.)).xy; float sl=length(d); d=sl>.5?d/sl:vec2(0.,1.); q=vec2(d.y,-d.x)*position.x*.62+d*position.y*(1.+min(1.6,sl*.035)); } v.xy+=q*s; gl_Position=projectionMatrix*v; vQ=position.xy; vL=l; vK=iC.w; vS=iA.w*37.; vWR=p+uO-cameraPosition; }`,
      fragmentShader: `${SKY_GLSL} varying vec2 vQ; varying float vL,vK,vS; varying vec3 vWR; uniform float uWY;
        float h(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); } /* no sin: Intel rounds it differently on each side of a cell, which cut smoke into blocks */ float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
        void main(){ float r=length(vQ); if(r>1.) discard; float f=n(vQ*1.7+vS)*.55+n(vQ*3.9+vS*2.)*.3+n(vQ*8.+vS)*.15; float a=smoothstep(1.,.15,r+(.5-f)*.95); vec3 c; float al;
          vec3 lit=(uAmbUp*.55+uAmbDn*.25+uSunCol*(.28+.35*f))/PI;
          if(vK<.5){ al=a*(1.-vL)*.62*smoothstep(0.,.04,vL); c=mix(vec3(.028),vec3(.17,.172,.178),vL*.7+f*.3)*lit*2.6; }
          else if(vK<1.5){ float t=1.-vL; al=a*smoothstep(0.,.3,t); c=mix(vec3(.05,.045,.04)*lit*3., mix(vec3(9.,1.5,.2),vec3(30.,14.,4.),pow(max(f+t-.75,0.)*1.7,1.6)), smoothstep(.25,.8,t*(.55+f*.8))); }
          else if(vK<2.5){ al=0.; c=vec3(60.,26.,8.)*pow(max(0.,1.-r),2.)*(1.-vL)*2.; gl_FragColor=vec4(c,0.); return; }
          else if(vK<3.5){ al=a*(1.-vL)*.34*smoothstep(0.,.05,vL)*smoothstep(3.,18.,length(vWR))*smoothstep(-.5,3.,vWR.y+cameraPosition.y-uWY); c=lit*2.9; }
          else if(vK<4.5){ float e=pow(max(0.,1.-r),2.5)*(1.-vL); gl_FragColor=vec4(vec3(110.,70.,34.)*e,0.); return; }
          else if(vK>7.5){ float sh=clamp((vK-8.)/.9,0.,1.), g=n(vQ*vec2(5.5,2.2)+vS*1.7)*.55+n(vQ*vec2(13.,5.)+vS*3.1)*.45; float body=smoothstep(1.,.2,r); al=body*(smoothstep(.22+.3*vL,1.,g*(.7+.5*body))*.62+.34*body*g*g)*pow(1.-vL,.9)*smoothstep(0.,.04,vL)*smoothstep(3.,14.,length(vWR))*smoothstep(-.1,.9,vWR.y+cameraPosition.y-uWY); c=vec3(.88,.92,.95)*(uAmbUp*.8+uAmbDn*.25+uSunCol*sh*(.22+.5*g))/PI; }
          else if(vK>6.5){ al=a*pow(1.-vL,.8)*.86*smoothstep(0.,.03,vL); c=mix(vec3(.01),vec3(.075,.076,.08),vL*.75+f*.25)*lit*2.6; }
          else if(vK>5.5){ al=a*pow(1.-vL,1.4)*.6*smoothstep(0.,.03,vL); c=mix(vec3(.62),vec3(.8),f)*lit*2.6; }
          else { al=a*(1.-vL)*.4; c=vec3(.32,.27,.2)*lit*3.; }
          c=atmo(c,vWR); gl_FragColor=vec4(c*al,al); }`,
    }); this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  t = 0; /** level of the water, where spray sinks in softly */
  sea(y: number) { (this.mesh.material as THREE.ShaderMaterial).uniforms.uWY.value = y; }
  add(kind: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number) {
    if (this.t > this.end) this.i = this.top = 0; /* the sky is clean: begin again at the front, so that few slots are drawn */ const i = this.i; this.i = (i + 1) % CAP; this.top = Math.max(this.top, i + 1); this.end = Math.max(this.end, this.t + life); const o = this.o; void o; this.a.setXYZW(i, x, y, z, Math.random()); this.b.setXYZW(i, vx, vy, vz, this.t); this.c.setXYZW(i, life, s0, s1, kind); this.lo = Math.min(this.lo, i); this.hi = Math.max(this.hi, i + 1);
  }
  update(t: number) { this.t = t; (this.mesh.material as THREE.ShaderMaterial).uniforms.uPT.value = t; this.g.instanceCount = t > this.end ? 0 : this.top; if (this.hi > this.lo) { for (const a of [this.a, this.b, this.c]) { a.clearUpdateRanges(); a.addUpdateRange(this.lo * 4, (this.hi - this.lo) * 4); a.needsUpdate = true; } this.lo = CAP; this.hi = 0; } }
  burst(p: number[], v: number[], big: number) {
    const R = () => Math.random() * 2 - 1; this.add(4, p[0], p[1], p[2], v[0], v[1], v[2], 0.22, 26 * big, 40 * big);
    for (let i = 0; i < 9 * big; i++) this.add(1, p[0] + R() * 1.5, p[1] + R() * 1.5, p[2] + R() * 1.5, v[0] + R() * 9 * big, v[1] + R() * 9 * big, v[2] + R() * 9 * big, 0.5 + Math.random() * 0.5, 3.4 * big, 10 * big); for (let i = 0; i < 22 * big; i++) this.add(1, p[0] + R() * 3, p[1] + R() * 3, p[2] + R() * 3, v[0] + R() * 34 * big, v[1] + R() * 30 * big, v[2] + R() * 34 * big, 0.7 + Math.random() * 0.9, 2.2 * big, 7 * big);
    for (let i = 0; i < 16 * big; i++) this.add(0, p[0] + R() * 5, p[1] + R() * 5, p[2] + R() * 5, v[0] * 0.6 + R() * 22 * big, v[1] * 0.6 + R() * 18, v[2] * 0.6 + R() * 22 * big, 4 + Math.random() * 5, 5 * big, 24 * big); for (let i = 0; i < 40 * big; i++) this.add(2, p[0], p[1], p[2], v[0] + R() * 120, v[1] + R() * 110, v[2] + R() * 120, 0.8 + Math.random(), 0.5, 0.16);
  }
}

/** Glowing tracer rounds as stretched camera-facing quads. */
export class Tracers {
  mesh: THREE.Mesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private list: { p: THREE.Vector3; v: THREE.Vector3; t: number }[] = []; private g: THREE.InstancedBufferGeometry; private N = 256;
  constructor() {
    const g = (this.g = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3), 3); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.N * 3), 3); g.setAttribute('iP', this.a); g.setAttribute('iQ', this.b); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'attribute vec3 iP,iQ; varying vec2 vQ; void main(){ vec3 a=(viewMatrix*vec4(iP,1.)).xyz,b=(viewMatrix*vec4(iQ,1.)).xyz; vec3 p=mix(a,b,position.y); vec2 d=normalize(b.xy/max(.1,-b.z)-a.xy/max(.1,-a.z)+1e-6); float w=max(.1,-p.z*.0017); p.xy+=vec2(-d.y,d.x)*position.x*w; gl_Position=projectionMatrix*vec4(p,1.); vQ=position.xy; }', fragmentShader: 'varying vec2 vQ; void main(){ float k=pow(max(0.,1.-abs(vQ.x)),1.4)*smoothstep(0.,.8,vQ.y); gl_FragColor=vec4(vec3(46.,20.,5.)*k,1.); }' })); this.mesh.frustumCulled = false;
  }
  add(p: number[], v: number[]) { if (this.list.length < this.N) this.list.push({ p: new THREE.Vector3(...(p as [number, number, number])), v: new THREE.Vector3(...(v as [number, number, number])), t: 0 }); }
  update(dt: number, ground: (x: number, z: number) => number, hit: (p: THREE.Vector3) => void) { let n = 0; for (const s of this.list) { s.t += dt; s.v.y -= 9.8 * dt; s.p.addScaledVector(s.v, dt); if (s.p.y < ground(s.p.x, s.p.z)) { s.t = 9; hit(s.p); } if (s.t > 1.25) continue; this.list[n] = s; this.a.setXYZ(n, s.p.x - s.v.x * 0.045, s.p.y - s.v.y * 0.045, s.p.z - s.v.z * 0.045); this.b.setXYZ(n, s.p.x, s.p.y, s.p.z); n++; } this.list.length = n; this.g.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = true; }
}

/** Ribbon trail: wing-tip vortices and contrails. */
export class Ribbon {
  mesh: THREE.Mesh; private pos: Float32Array; private al: Float32Array; private pts: { p: THREE.Vector3; a: number; t: number }[] = []; private g: THREE.BufferGeometry;
  constructor(private n: number, private life: number, private w0: number, private w1: number) {
    const g = (this.g = new THREE.BufferGeometry()), idx: number[] = []; this.pos = new Float32Array(n * 6); this.al = new Float32Array(n * 2); for (let i = 0; i < n - 1; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('al', new THREE.BufferAttribute(this.al, 1).setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...A }, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, vertexShader: 'attribute float al; varying float vA; varying vec3 vWR; void main(){ vA=al; vWR=position-cameraPosition; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: `${SKY_GLSL} varying float vA; varying vec3 vWR; void main(){ vec3 c=(uAmbUp*.6+uSunCol*.4)/PI*.95; gl_FragColor=vec4(atmo(c,vWR),vA); }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  clear() { this.pts = []; this.g.setDrawRange(0, 0); }
  update(p: THREE.Vector3, a: number, t: number, cam: THREE.Vector3) {
    const L = this.pts; if (L.length && L[L.length - 1].p.distanceTo(p) > 400) L.length = 0; if (a > 0.01 || L.length) { if (!L.length || L[L.length - 1].t < t - this.life / this.n) L.push({ p: p.clone(), a, t }); else { L[L.length - 1].p.copy(p); L[L.length - 1].a = a; } } while (L.length && (t - L[0].t > this.life || L.length > this.n)) L.shift();
    if (L.length && L.every((q) => q.a <= 0.01)) L.length = 0; const d = new THREE.Vector3(), s = new THREE.Vector3(); for (let i = 0; i < L.length; i++) { const q = L[i], o = L[Math.min(L.length - 1, i + 1)], m = L[Math.max(0, i - 1)], u = (t - q.t) / this.life; d.subVectors(o.p, m.p); s.subVectors(q.p, cam).cross(d).normalize().multiplyScalar(this.w0 + (this.w1 - this.w0) * u); const k = i * 6; this.pos[k] = q.p.x + s.x; this.pos[k + 1] = q.p.y + s.y; this.pos[k + 2] = q.p.z + s.z; this.pos[k + 3] = q.p.x - s.x; this.pos[k + 4] = q.p.y - s.y; this.pos[k + 5] = q.p.z - s.z; const f = q.a * (1 - u) * (1 - u); this.al[i * 2] = this.al[i * 2 + 1] = f; }
    this.g.setDrawRange(0, Math.max(0, (L.length - 1) * 6)); (this.g.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true; (this.g.getAttribute('al') as THREE.BufferAttribute).needsUpdate = true;
  }
}

/** Afterburner plume with shock diamonds. Attach at the nozzle, pointing +Z. */
export function burner(flame = 0): { mesh: THREE.Group; set(ab: number, eng: number, t: number): void; tint(flame: number): void; /** puts the plume where the engines of a jet are */ fit(j: { nozzle: THREE.Vector3; twin: number; flame: number }): void } {
  const g = new THREE.Group(), u = { uA: { value: 0 }, uE: { value: 0 }, uT: { value: 0 }, c0: { value: new THREE.Vector3() }, c1: { value: new THREE.Vector3() }, c2: { value: new THREE.Vector3() } }, geo = new THREE.CylinderGeometry(1, 1, 1, 28, 40, true); geo.translate(0, 0.5, 0); geo.rotateX(Math.PI / 2);
  const mk = (r: number, len: number, core: number) => { const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: { ...u, uR: { value: r }, uL: { value: len }, uCore: { value: core } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
    vertexShader: 'uniform float uR,uL,uT,uA,uCore; varying float vZ,vF; void main(){ vZ=position.z; float w=1.-.55*vZ-.25*vZ*vZ; float d=1.+.16*(1.-uCore)*0.+.22*uCore*sin(vZ*34.)*(1.-vZ); vec3 p=vec3(position.xy*uR*w*d,position.z*uL*(.55+.45*uA)*(1.+.05*sin(uT*61.)+.03*sin(uT*97.))); vec4 v=modelViewMatrix*vec4(p,1.); vec3 ax=normalize(normalMatrix*vec3(0.,0.,1.)), vd=normalize(-v.xyz), vp=vd-ax*dot(vd,ax); vF=pow(abs(dot(normalize(normalMatrix*vec3(position.xy,0.)),vp/max(length(vp),.02))),1.8)*(.35+.65*smoothstep(0.,.35,length(vp))+.4*smoothstep(.5,0.,length(vp))*(1.-vZ)); gl_Position=projectionMatrix*v; }',
    fragmentShader: 'uniform float uA,uT,uCore,uE; uniform vec3 c0,c1,c2; varying float vZ,vF; void main(){ float dia=pow(.5+.5*sin(vZ*34.-1.2),3.)*(1.-vZ); vec3 a=mix(c0,c1,smoothstep(0.,.5,vZ)); vec3 c=mix(a,c2,uCore*(.3+dia*.75)); float f=vF*pow(max(0.,1.-vZ),1.55)*(.55+uCore*dia*1.6)*uA; gl_FragColor=vec4(c*f*.55,1.); }' })); m.frustumCulled = false; m.renderOrder = 6; g.add(m); }; mk(0.43, 7.2, 0); mk(0.27, 5.4, 1);
  const tint = (f: number) => (FLAMES[f] ?? FLAMES[0]).c.forEach((c, i) => [u.c0, u.c1, u.c2][i].value.fromArray(c)); tint(flame);
  return { mesh: g, tint, fit(j) { g.position.copy(j.nozzle); while (g.children.length > 2) g.remove(g.children[2]); const l = g.children.slice(); for (const m of l) { m.position.x = j.twin; m.scale.set(j.flame, j.flame, 1); if (j.twin) { const c = m.clone(); c.position.x = -j.twin; g.add(c); } } }, set(ab, eng, t) { u.uA.value = ab; u.uE.value = eng; u.uT.value = t; g.visible = ab > 0.01; } };
}
/** Condensation sheet over the wings at high G. */
export function vapour(): { mesh: THREE.Mesh; set(k: number, t: number): void } {
  const g = new THREE.PlaneGeometry(9.4, 6.2, 1, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0.62, 1.9); const u = { ...A, uK: { value: 0 }, uTT: { value: 0 } }; const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, vertexShader: 'varying vec2 vU; varying vec3 vWR; void main(){ vU=uv; vWR=(modelMatrix*vec4(position,1.)).xyz-cameraPosition; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: `${SKY_GLSL} varying vec2 vU; varying vec3 vWR; uniform float uK,uTT; float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); } float n(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); } void main(){ vec2 p=vec2(abs(vU.x-.5)*2.,vU.y); float le=.96-p.x*.55; float a=smoothstep(le,le-.12,p.y)*smoothstep(.0,.45,p.y)*smoothstep(1.,.75,p.x)*smoothstep(.02,.2,p.x); a*=.35+.9*n(vec2(vU.x*13.,vU.y*4.+uTT*22.))*n(vec2(vU.x*29.,vU.y*7.+uTT*31.)); gl_FragColor=vec4(atmo((uAmbUp*.6+uSunCol*.4)/PI,vWR),clamp(a*uK*1.5,0.,.85)); }` })); m.renderOrder = 4; return { mesh: m, set(k, t) { u.uK.value = k; u.uTT.value = t % 100; m.visible = k > 0.01; } };
}

/** White-hot points of light: burning flares and rocket motors. Never smaller than a few pixels, so they read from kilometres away. */
export class Glows {
  mesh: THREE.Mesh; n = 0; private g: THREE.InstancedBufferGeometry; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; readonly CAP = 96;
  constructor() {
    const g = (this.g = new THREE.InstancedBufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.CAP * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.CAP * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage); g.setAttribute('iA', this.a); g.setAttribute('iB', this.b); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 iA,iB; varying vec2 vQ; varying vec4 vB; varying float vD; void main(){ vec4 v=viewMatrix*vec4(iA.xyz,1.); float s=max(iA.w,-v.z*.02); vD=length(v.xyz); v.xy+=position.xy*s; v.z+=1.; gl_Position=projectionMatrix*v; vQ=position.xy; vB=iB; }',
      fragmentShader: 'varying vec2 vQ; varying vec4 vB; varying float vD; void main(){ float r=length(vQ); if(r>1.) discard; float e=1.-r; vec2 q=abs(vQ); float star=exp(-q.x*3.2)*exp(-q.y*60.)+exp(-q.y*3.2)*exp(-q.x*60.); float core=smoothstep(.13,.05,r); vec3 c=vB.rgb*(pow(e,5.)*.55+pow(e,2.2)*.035+star*e*.5)+vec3(1.,.97,.9)*core*5.5; gl_FragColor=vec4(c*vB.a*exp(-vD/26000.),1.); }' })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 7;
  }
  begin() { this.n = 0; }
  put(p: THREE.Vector3, size: number, k: number, r = 7, g = 4.6, b = 2.4) { if (this.n >= this.CAP) return; this.a.setXYZW(this.n, p.x, p.y, p.z, size); this.b.setXYZW(this.n, r, g, b, k); this.n++; }
  end() { this.g.instanceCount = this.n; this.a.needsUpdate = this.b.needsUpdate = true; }
}
