import * as THREE from 'three';
import type { Terrain } from '../../shared/terrain';
import { BASE } from '../../shared/terrain';
import { CITY } from '../../shared/maps';
import { A, SKY_GLSL, applyAtmo } from './atmo';
import { at, box, cyl, merge } from './geo';

const std = (o: THREE.MeshStandardMaterialParameters) => { const m = new THREE.MeshStandardMaterial(o); m.onBeforeCompile = applyAtmo; return m; };
const h1 = (x: number) => { x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d); x = Math.imul(x ^ (x >>> 12), 0x297a2d39); return ((x ^ (x >>> 15)) >>> 0) / 4294967296; };

function corrugated(c: string, dark: string) { const k = document.createElement('canvas'); k.width = k.height = 256; const g = k.getContext('2d')!; g.fillStyle = c; g.fillRect(0, 0, 256, 256); for (let x = 0; x < 256; x += 8) { g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x, 0, 3, 256); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(x + 4, 0, 2, 256); } for (let i = 0; i < 160; i++) { g.fillStyle = dark; g.globalAlpha = Math.random() * 0.12; g.fillRect(Math.random() * 256, Math.random() * 200, 1 + Math.random() * 4, 20 + Math.random() * 90); } g.globalAlpha = 1; for (let y = 0; y < 256; y += 64) { g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(0, y, 256, 1.5); } const t = new THREE.CanvasTexture(k); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; }
const boxUV = (g: THREE.BufferGeometry, s: number) => { const p = g.getAttribute('position'), n = g.getAttribute('normal'), u = g.getAttribute('uv') as THREE.BufferAttribute; for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)); u.setXY(i, (ax > 0.6 ? p.getZ(i) : p.getX(i)) / s, (ay > 0.85 ? p.getZ(i) : p.getY(i)) / s); } return g; };

/** Fictional air base: hangars, shelters, tower, fuel farm and working runway lights. */
export function buildBase(): { group: THREE.Group; setNight(k: number): void } {
  const g = new THREE.Group(); g.position.set(BASE.x, BASE.alt, BASE.z); g.name = 'base'; const add = (geo: THREE.BufferGeometry, m: THREE.Material) => { const k = new THREE.Mesh(geo, m); k.matrixAutoUpdate = false; g.add(k); return k; };
  const wall = std({ map: corrugated('#8d9488', '#3a3a30'), roughness: 0.75, metalness: 0.25 }), roof = std({ map: corrugated('#6f7a72', '#5a3a22'), roughness: 0.6, metalness: 0.4 }), conc = std({ color: 0x9a968c, roughness: 0.95 }), dark = std({ color: 0x0c0d0f, roughness: 0.9 }), glass = std({ color: 0x0c1a1c, roughness: 0.05, metalness: 0.7, envMapIntensity: 1.6 }), white = std({ color: 0xd2d2cc, roughness: 0.7 }), red = std({ color: 0xa32015, roughness: 0.7 }), green = std({ color: 0x4f5a3f, roughness: 0.95 });
  const W: THREE.BufferGeometry[] = [], R: THREE.BufferGeometry[] = [], D: THREE.BufferGeometry[] = [], C: THREE.BufferGeometry[] = [], G: THREE.BufferGeometry[] = [];
  const lit = new THREE.MeshBasicMaterial({ color: 0x000000 }), Lw: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) { // big arched hangars facing the apron
    const z = -300 + i * 105, x = 575, arch: THREE.BufferGeometry = new THREE.CylinderGeometry(42, 42, 66, 28, 1, true, 0, Math.PI); arch.scale(1, 1, 0.5); arch.rotateZ(Math.PI / 2); arch.rotateX(0); { const q = arch; q.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)); }
    arch.computeBoundingBox(); R.push(boxUV(at(arch, x, 5, z), 14)); W.push(boxUV(at(box(66, 6, 1.2), x, 2.5, z - 41.8), 9), boxUV(at(box(66, 6, 1.2), x, 2.5, z + 41.8), 9));
    const sh = new THREE.Shape(); sh.moveTo(-42, 0); sh.lineTo(-42, 5); for (let k = 0; k <= 20; k++) { const a = Math.PI - (k / 20) * Math.PI; sh.lineTo(Math.cos(a) * 42, 5 + Math.sin(a) * 21); } sh.lineTo(42, 0); const back = new THREE.ShapeGeometry(sh); W.push(boxUV(at(back.clone(), x + 32, 0, z, 0, -Math.PI / 2), 9)); D.push(at(back.clone(), x + 31, 0, z, 0, -Math.PI / 2)); 
    const hole = new THREE.Path(); hole.moveTo(-32, 0); hole.lineTo(-32, 15); hole.lineTo(32, 15); hole.lineTo(32, 0); const f = sh.clone(); f.holes.push(hole); W.push(boxUV(at(new THREE.ShapeGeometry(f), x - 33, 0, z, 0, -Math.PI / 2), 9)); for (let k = 0; k < 5; k++) Lw.push(at(box(10, 0.3, 1.2), x - 18 + k * 9, 20, z)); for (const s of [-1, 1]) W.push(boxUV(at(box(1, 15, 15), x - 34, 7.5, z + s * 26), 6));
  }
  for (let i = 0; i < 7; i++) { // hardened shelters
    const z = 150 + i * 44, m = new THREE.CylinderGeometry(15, 15, 30, 20, 1, true, 0, Math.PI); m.scale(1, 1, 0.62); m.rotateZ(Math.PI / 2); m.applyMatrix4(new THREE.Matrix4().makeRotationX(-Math.PI / 2)); G.push(at(m, 560, 0, z)); const e = new THREE.CircleGeometry(15, 20, 0, Math.PI); e.scale(1, 0.62, 1); D.push(at(e, 546, 0, z, 0, -Math.PI / 2));
  }
  // control tower
  C.push(at(cyl(4.6, 5.4, 30, 20), 430, 15, -520), at(box(34, 7, 18), 445, 3.5, -520), at(cyl(8.4, 7.2, 1.2, 20), 430, 30.6, -520), at(cyl(9, 9, 0.9, 20), 430, 36.2, -520), at(cyl(0.15, 0.2, 12, 6), 430, 42, -520)); const cab = add(at(new THREE.CylinderGeometry(8.6, 7.4, 4.6, 20, 1), 430, 33.5, -520), glass); void cab;
  // support buildings, fuel tanks
  for (const [x, z, w, h, d] of [[620, 520, 40, 8, 24], [670, 470, 26, 11, 40], [640, -620, 60, 7, 18], [600, -560, 24, 9, 24], [700, 400, 30, 6, 20], [690, -500, 20, 12, 20]]) { W.push(boxUV(at(box(w, h, d), x, h / 2, z), 8)); C.push(at(box(w + 1.5, 0.6, d + 1.5), x, h + 0.3, z)); for (let k = 0; k < Math.floor(w / 5); k++) Lw.push(at(box(2, 1.2, 0.1), x - w / 2 + 3 + k * 5, h * 0.6, z + d / 2 + 0.06)); }
  for (let i = 0; i < 4; i++) C.push(at(cyl(9, 9, 11, 28), 720 + (i % 2) * 24, 5.5, 560 + (i >> 1) * 24));
  const tw = std({ color: 0xb0512a, roughness: 0.8 }); add(merge([at(cyl(0.6, 1.4, 26, 6), 760, 13, -560), at(box(12, 5, 0.6), 760, 28, -560, 0.25)]), tw);
  // parked vehicles
  for (let i = 0; i < 9; i++) { const x = 522 + h1(i * 7) * 9, z = -345 + i * 47 + (i > 3 ? 40 : 0); /* along the edge: jets drive on the apron */ G.push(at(box(2.4, 1.6, 5.4), x, 1.3, z, 0, h1(i) * 3)); D.push(at(box(2.5, 0.6, 5), x, 0.5, z, 0, h1(i) * 3)); }
  add(merge(W), wall); add(merge(R), roof).material = Object.assign(roof, { side: THREE.DoubleSide }); wall.side = THREE.DoubleSide; add(merge(D), dark); add(merge(C), conc); green.side = THREE.DoubleSide; add(merge(G), green); add(merge(Lw), lit);
  add(merge([at(cyl(0.2, 0.2, 12, 6), 300, 6, -470), at(cyl(0.2, 0.2, 12, 6), 520, 6, 470)]), white); add(merge([at(new THREE.ConeGeometry(0.9, 4, 10), 38, 5, -1200, 0, 0, 1.4), at(new THREE.ConeGeometry(0.9, 4, 10), 38, 5, 1200, 0, 0, 1.4)]), red);
  // lights as points, sized so they stay visible from the air
  const P: number[] = [], K: number[] = [], put = (x: number, y: number, z: number, r: number, gg: number, b: number, s = 1) => { P.push(x, y, z); K.push(r * s, gg * s, b * s); };
  for (let z = -1450; z <= 1450; z += 58) for (const s of [-1, 1]) put(s * 24.5, 0.35, z, 1, 0.82, 0.55); for (let z = -1440; z <= 1440; z += 40) for (const s of [-1, 1]) put(180 + s * 12, 0.3, z, 0.08, 0.2, 1, 0.8); for (let x = -22; x <= 22; x += 4) for (const s of [-1, 1]) { put(x, 0.35, s * 1453, 0.05, 1, 0.25, 1.2); put(x, 0.35, s * 1457, 1, 0.06, 0.03, 0.9); }
  for (let k = 1; k <= 14; k++) for (const s of [-1, 1]) for (let x = -2; x <= 2; x++) put(x * 2.4, 0.6 + k * 0.2, s * (1460 + k * 30), 1, 0.9, 0.75, 1.1); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) put(-34 - i * 5, 0.8, s * 1130, 1, i < 2 ? 0.95 : 0.08, i < 2 ? 0.85 : 0.04, 2); for (let i = 0; i < 24; i++) put(250 + (i % 2) * 270, 16, -360 + (i >> 1) * 72, 1, 0.78, 0.45, 2.2); put(430, 48.5, -520, 1, 0.05, 0.03, 3);
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); pg.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); const pu = { uK: { value: 1 }, uPx: { value: 1 } };
  const pm = new THREE.ShaderMaterial({ uniforms: pu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, vertexShader: 'attribute vec3 color; varying vec3 vC; uniform float uK,uPx; void main(){ vec4 v=modelViewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; float d=-v.z; float s=uPx*900./d; gl_PointSize=clamp(s,2.2,34.); vC=color*uK*min(1.,s*.5+.12)*exp(-d/16000.); }', fragmentShader: 'varying vec3 vC; void main(){ float r=length(gl_PointCoord-.5)*2.; float a=pow(max(0.,1.-r),2.2); gl_FragColor=vec4(vC*(a+smoothstep(.35,.1,r)*2.),1.); }' });
  const pts = new THREE.Points(pg, pm); pts.name = 'lights'; pts.frustumCulled = false; g.add(pts); for (const c of g.children) c.updateMatrix();
  return { group: g, setNight(k) { pu.uK.value = 0.25 + k * 2.2; lit.color.setRGB(0.02 + 2.2 * k, 0.018 + 1.6 * k, 0.015 + 0.9 * k); } };
}

const inCity = (x: number, z: number) => Math.hypot((x - CITY.x) / CITY.rx, (z - CITY.z) / CITY.rz) < 1.06;
function treeTexture(): THREE.Texture {
  const c = document.createElement('canvas'); c.width = 256; c.height = 512; const g = c.getContext('2d')!; g.clearRect(0, 0, 256, 512); g.fillStyle = '#2a2018'; g.fillRect(122, 60, 12, 450);
  for (let y = 24; y < 480; y += 5) { const w = 8 + ((y - 20) / 470) * 104 * (0.8 + 0.35 * Math.random()); for (let i = 0; i < 26; i++) { const x = (Math.random() * 2 - 1) * w, l = 10 + Math.random() * 18, s = 22 + Math.random() * 46 + (1 - Math.abs(x) / w) * -10; g.strokeStyle = `rgba(${s * 0.62 | 0},${s | 0},${s * 0.5 | 0},.95)`; g.lineWidth = 2.4 + Math.random() * 2; g.beginPath(); g.moveTo(128 + x * 0.8, y - Math.abs(x) * 0.1); g.lineTo(128 + x + Math.sign(x) * l * 0.5, y + l * 0.75 + Math.abs(x) * 0.16); g.stroke(); } }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/** Streams conifers and village houses around the camera into fixed instanced buffers. */
export class Scatter {
  group = new THREE.Group(); private tiles = new Map<string, number>(); private free: number[] = []; private tree: THREE.InstancedMesh; private house: THREE.InstancedMesh; private queue: [number, number, number][] = []; private last = ''; readonly TS = 384; private per: number; private R: number; private hN = 14; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private s = new THREE.Vector3(); private p = new THREE.Vector3(); private e = new THREE.Euler();
  constructor(private T: Terrain, radius: number, per: number) {
    this.R = Math.max(1, Math.round(radius / this.TS)); this.per = per; const cap = (2 * this.R + 1) ** 2;
    const a = new THREE.PlaneGeometry(0.5, 1); a.translate(0, 0.48, 0); const b = a.clone().rotateY(Math.PI / 2), c = a.clone().rotateY(Math.PI / 4), geo = merge([a, b, c]); { const n = geo.getAttribute('normal') as THREE.BufferAttribute, p = geo.getAttribute('position'); for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3(p.getX(i) * 2, 0.55, p.getZ(i) * 2).normalize(); n.setXYZ(i, v.x, v.y, v.z); } }
    const tm = new THREE.MeshStandardMaterial({ map: treeTexture(), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, envMapIntensity: 0.6 }); tm.onBeforeCompile = (sh) => { applyAtmo(sh); sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal; float faceDirection = 1.;'); };
    this.tree = new THREE.InstancedMesh(geo, tm, cap * per); this.tree.frustumCulled = false; this.tree.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * per * 3).fill(1), 3);
    const hg = merge([at(box(9, 5, 7), 0, 1.6, 0), at(box(9.6, 0.4, 7.6), 0, 4.2, 0), at(box(3.6, 2.6, 4), 1.6, 5.4, 0.6)]), hm = std({ color: 0xffffff, roughness: 0.95 }); this.house = new THREE.InstancedMesh(hg, hm, cap * this.hN); this.house.frustumCulled = false; this.house.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * this.hN * 3).fill(1), 3);
    const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < cap * per; i++) this.tree.setMatrixAt(i, z); for (let i = 0; i < cap * this.hN; i++) this.house.setMatrixAt(i, z); for (let i = cap - 1; i >= 0; i--) this.free.push(i); this.group.add(this.tree, this.house);
  }
  update(x: number, y: number, z: number, budget: number) {
    this.group.visible = y - this.T.height(x, z) < 3200; const ci = Math.floor(x / this.TS), cj = Math.floor(z / this.TS), k = ci + ',' + cj;
    if (k !== this.last) { this.last = k; const keep = new Set<string>(); this.queue = []; for (let j = -this.R; j <= this.R; j++) for (let i = -this.R; i <= this.R; i++) { const d = i * i + j * j; if (d > (this.R + 0.3) ** 2) continue; const n = ci + i + ',' + (cj + j); keep.add(n); if (!this.tiles.has(n)) this.queue.push([d, ci + i, cj + j]); } for (const [n, s] of this.tiles) if (!keep.has(n)) { this.tiles.delete(n); this.free.push(s); } this.queue.sort((a, b) => b[0] - a[0]); }
    while (budget-- > 0 && this.queue.length) { const [, i, j] = this.queue.pop()!; this.fill(i, j); }
  }
  private fill(ti: number, tj: number) {
    const slot = this.free.pop(); if (slot === undefined) return; this.tiles.set(ti + ',' + tj, slot); const N = 128, wi = ((ti % N) + N) % N, wj = ((tj % N) + N) % N; let seed = wi * 7919 + wj * 104729 + 17; const rn = () => h1((seed = (seed * 1664525 + 1013904223) | 0)); const T = this.T, col = new THREE.Color();
    const b0 = slot * this.per; for (let n = 0; n < this.per; n++) {
      const x = (ti + rn()) * this.TS, z = (tj + rn()) * this.TS, h = T.raw(x, z), clump = Math.sin(x * 0.009 + 1.7) * Math.sin(z * 0.0083) + Math.sin(x * 0.031 + z * 0.027) * 0.6 + rn() * 0.9 - 0.45, valley = h < 1545; let ok = h > T.water + 8 && h < 3150 + rn() * 400 && clump > (valley ? 0.55 : -0.05); const bio = T.map; if (bio === 'glacier') ok = false; if (bio === 'desert') ok = ok && h < 1600 && rn() < 0.22; if (bio === 'coast') ok = ok && rn() < 0.6 && !inCity(x, z); if (ok && Math.abs(x) < 900 && Math.abs(z) < 2300) ok = false; if (ok && T.slope(x, z) > 0.85) ok = false;
      if (ok) { const s = (bio === 'desert' ? 3.2 : valley ? 9 : bio === 'coast' ? 7 : 14) * (0.6 + rn() * 0.8); this.m.compose(this.p.set(x, h - 0.4, z), this.q.setFromEuler(this.e.set(0, rn() * 6.3, 0)), this.s.set(s * (valley ? 1.5 : 1), s, s * (valley ? 1.5 : 1))); col.setRGB(0.8 + rn() * 0.5, 0.85 + rn() * 0.4 + (valley ? 0.25 : 0), 0.7 + rn() * 0.3); } else { this.m.makeScale(0, 0, 0); }
      this.tree.setMatrixAt(b0 + n, this.m); this.tree.setColorAt(b0 + n, col);
    }
    const cx = (ti + 0.5) * this.TS, cz = (tj + 0.5) * this.TS, v = rn() < 0.3, h0 = this.hN * slot; for (let n = 0; n < this.hN; n++) { const x = cx + (rn() + rn() - 1) * 130, z = cz + (rn() + rn() - 1) * 130, h = T.raw(x, z); if (v && T.map !== 'glacier' && (T.map !== 'desert' || rn() < 0.5) && !(T.map === 'coast' && inCity(x, z)) && h > (T.map === 'valley' ? 1472 : T.water + 7) && h < 1760 && T.slope(x, z) < 0.16 && !(Math.abs(x - 200) < 1000 && Math.abs(z) < 2500)) { const s = 0.7 + rn() * 0.6; this.m.compose(this.p.set(x, h, z), this.q.setFromEuler(this.e.set(0, Math.floor(rn() * 4) * 1.57 + 0.3, 0)), this.s.set(s, s, s)); const w = 0.35 + rn() * 0.35; col.setRGB(w, w * 0.93, w * 0.82); } else this.m.makeScale(0, 0, 0); this.house.setMatrixAt(h0 + n, this.m); this.house.setColorAt(h0 + n, col); }
    const mark = (a: THREE.BufferAttribute, s: number, c: number) => { a.addUpdateRange(s, c); a.needsUpdate = true; }; mark(this.tree.instanceMatrix, b0 * 16, this.per * 16); mark(this.tree.instanceColor!, b0 * 3, this.per * 3); mark(this.house.instanceMatrix, h0 * 16, this.hN * 16); mark(this.house.instanceColor!, h0 * 3, this.hN * 3);
  }
  flush() { for (const a of [this.tree.instanceMatrix, this.tree.instanceColor!, this.house.instanceMatrix, this.house.instanceColor!]) a.clearUpdateRanges(); }
}
void A; void SKY_GLSL;
