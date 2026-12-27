import * as THREE from 'three';
import type { Terrain } from '../../shared/terrain';
import { CITY } from '../../shared/maps';
import { A, applyAtmo } from './atmo';
import { at, box, cyl, merge } from './geo';

const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
/** Coast map only: a port city laid out on the same street grid the ground shader paints, and ships at sea. */
export class Port {
  group = new THREE.Group(); private mats: THREE.Material[] = []; private geos: THREE.BufferGeometry[] = [];
  constructor(T: Terrain, detail: number) {
    const R = rng(77), m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), c = new THREE.Color(), list: [number, number, number, number, number, number][] = [];
    for (let j = Math.floor(-CITY.rz / 90); j <= CITY.rz / 90; j++) for (let i = Math.floor(-CITY.rx / 120); i <= CITY.rx / 120; i++) {
      const cx = CITY.x + (i + 0.5) * 120, cz = CITY.z + (j + 0.5) * 90, e = Math.hypot((cx - CITY.x) / CITY.rx, (cz - CITY.z) / CITY.rz), y = T.raw(cx, cz); if (e > 1 || y < T.water + 4 || T.slope(cx, cz) > 0.12 || R() < 0.08 + e * 0.22) continue;
      const core = Math.max(0, 1 - Math.hypot((cx - CITY.x + 700) / 900, (cz - CITY.z - 250) / 620)), tall = R() < core * 0.75; if (tall) { const w = 26 + R() * 22, h = 45 + core * 95 * (0.4 + R()); list.push([cx + (R() - 0.5) * 24, cz + (R() - 0.5) * 14, y, w, h, w * (0.7 + R() * 0.5)]); if (R() < 0.6) list.push([cx + (R() < 0.5 ? -34 : 34), cz, y, 24, 14 + R() * 22, 48]); continue; }
      const n = 2 + ((R() * 3) | 0); for (let k = 0; k < n; k++) for (const z of [-19, 19]) { if (R() < 0.12) continue; const w = (98 / n) * (0.7 + R() * 0.25); list.push([cx - 49 + (k + 0.5) * (98 / n), cz + z, y, w, 7 + R() * R() * 26 * (1.25 - e * 0.7), 24 + R() * 10]); }
    }
    const N = Math.min(list.length, Math.round(4200 * detail)), g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0); this.geos.push(g);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0.02 }); mat.onBeforeCompile = (sh) => {
      applyAtmo(sh); sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBp; varying vec3 vBn; varying float vBs;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 sc=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)); vBp=position*sc; vBn=normal; vBs=fract(instanceMatrix[3].x*.137+instanceMatrix[3].z*.071);');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBp; varying vec3 vBn; varying float vBs; float bh(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float win=0., lit=0.; if(abs(vBn.y)<.5){ float u=abs(vBn.x)>.5?vBp.z:vBp.x; vec2 g=vec2(u/3.4,vBp.y/3.3); vec2 f=fract(g), id=floor(g); float px=clamp(length(fwidth(g))*1.2,0.,1.); win=mix(step(.2,f.x)*step(f.x,.8)*step(.28,f.y)*step(f.y,.82),.33,px)*step(.8,vBp.y); lit=step(.62,bh(id+vBs*91.))*win*mix(1.,.5,px); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.06,.075),win*.85); roughnessFactor=mix(roughnessFactor,.12,win*(1.-px)); diffuseColor.rgb*=mix(.55,1.,smoothstep(0.,9.,vBp.y)); } else diffuseColor.rgb*=.75+.4*bh(floor(vBp.xz/5.)+vBs);`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=mix(vec3(1.,.72,.38),vec3(.8,.9,1.),step(.7,bh(vec2(vBs,floor(vBp.y/3.3)))))*lit*uNight*.075;');
    }; this.mats.push(mat);
    const M = new THREE.InstancedMesh(g, mat, N); M.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3); const pal = [[0.62, 0.57, 0.48], [0.7, 0.66, 0.58], [0.5, 0.48, 0.45], [0.6, 0.5, 0.4], [0.74, 0.72, 0.68], [0.45, 0.5, 0.53]];
    const step = list.length / Math.max(1, N); for (let i = 0; i < N; i++) { const [x, z, y, w, h, d] = list[Math.floor(i * step)]; m.compose(p.set(x, y - 1, z), q.identity(), s.set(w, h + 1, d)); M.setMatrixAt(i, m); const k = pal[(R() * pal.length) | 0], b = 0.55 + R() * 0.45; M.setColorAt(i, c.setRGB(k[0] * b, k[1] * b, k[2] * b)); } M.frustumCulled = false; this.group.add(M);
    // ships
    const std = (col: number, r = 0.7) => { const k = new THREE.MeshStandardMaterial({ color: col, roughness: r, metalness: 0.1 }); k.onBeforeCompile = applyAtmo; this.mats.push(k); return k; }, hull = new THREE.Shape(); hull.moveTo(-13, -90); hull.lineTo(13, -90); hull.lineTo(14, 55); hull.quadraticCurveTo(13, 82, 0, 100); hull.quadraticCurveTo(-13, 82, -14, 55); hull.closePath(); const hg = new THREE.ExtrudeGeometry(hull, { depth: 13, bevelEnabled: false }); hg.rotateX(-Math.PI / 2); hg.translate(0, -3, 0);
    const deck = merge([at(box(22, 18, 14), 0, 19, 74), at(box(27, 4, 9), 0, 28, 72), at(cyl(2.4, 3, 9, 10), 0, 31, 80)]), cargo: THREE.BufferGeometry[] = []; for (let i = 0; i < 9; i++) for (let k = 0; k < 3; k++) if (R() < 0.85) cargo.push(at(box(7.2, 5 + 5 * ((R() * 3) | 0), 13), (k - 1) * 7.6, 13, -70 + i * 15)); const cg = merge(cargo); this.geos.push(hg, deck, cg);
    const spots: [number, number, number][] = [[3400, 6400, 0.4], [9100, 5700, 1.7], [-7600, 7300, 2.4], [14200, 11200, 0.9], [500, 9100, 2.9], [-2600, 13600, 1.2], [6900, 13900, 0.2], [17900, 7000, 2.1], [-14300, 10600, 0.7], [11900, 16400, 1.5]], put = (g0: THREE.BufferGeometry, mt: THREE.Material) => { const I = new THREE.InstancedMesh(g0, mt, spots.length); spots.forEach(([x, z, a], i) => { m.compose(p.set(x, T.water, z), q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), s.setScalar(0.85 + ((i * 37) % 10) * 0.05)); I.setMatrixAt(i, m); }); I.frustumCulled = false; this.group.add(I); };
    put(hg, std(0x5a1f1a)); put(deck, std(0xd8d6cf)); put(cg, std(0x3d6a86));
    // quayside cranes
    const cr = merge([at(box(2, 46, 2), -9, 23, -8), at(box(2, 46, 2), 9, 23, -8), at(box(2, 46, 2), -9, 23, 8), at(box(2, 46, 2), 9, 23, 8), at(box(4, 3, 84), 0, 46, 14), at(box(20, 2, 2), 0, 30, 0), at(box(3, 18, 3), 0, 55, -6)]), cz: [number, number][] = []; for (let x = CITY.x - 1500; x < CITY.x + 1500; x += 170) { let z = CITY.z; while (z < 6500 && T.raw(x, z) > T.water + 2.5) z += 12; if (z < 6500) cz.push([x, z - 16]); } this.geos.push(cr); const cm = new THREE.InstancedMesh(cr, std(0xb8501e), Math.max(1, cz.length)); cz.forEach(([x, z], i) => { m.makeTranslation(x, T.raw(x, z), z); cm.setMatrixAt(i, m); }); cm.count = cz.length; cm.frustumCulled = false; this.group.add(cm);
  }
  /** the city is only worth drawing from within visible range */
  update(c: THREE.Vector3) { this.group.visible = Math.hypot(c.x - CITY.x, c.z - 6000) < 26000; }
  dispose() { this.group.removeFromParent(); for (const g of this.geos) g.dispose(); for (const m of this.mats) m.dispose(); this.group.traverse((o: any) => o.isInstancedMesh && o.dispose()); }
}
void A;
