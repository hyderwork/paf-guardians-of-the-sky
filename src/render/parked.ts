import * as THREE from 'three';
import { BASE } from '../../shared/terrain';
import { buildJet } from './jet';
import { at, box, cyl, merge } from './geo';
import { applyAtmo } from './atmo';

/** Jets that stay on the apron and the trucks beside them. Each jet is baked into a handful of meshes, because nothing on it moves. */
export function parkedJets(tex: number, many: boolean, sil: THREE.Texture | null): THREE.Group {
  const g = new THREE.Group(); g.position.set(BASE.x, BASE.alt, BASE.z); const spots: [number, number, number][] = many ? [[-300, 0, 2], [-195, 1, 6], [-90, 2, 1], [15, 3, 3], [194, 0, 0], [282, 1, 7], [370, 0, 2]] : [[-300, 0, 2], [-90, 1, 6], [194, 0, 0]]; const made = new Map<number, THREE.Mesh[]>();
  for (const [z, kind, skin] of spots) {
    let m = made.get(kind); if (!m) { // one model for each type
      const j = buildJet(skin, tex, kind); for (let i = 0; i < 60; i++) j.update({ pitch: 0.12, roll: 0, yaw: 0, gear: 1, flap: 0, brake: 0, ab: 0, eng: 0, canopy: kind % 2 ? 0 : 1, damage: 0, ground: true, speed: 0, missiles: 2, night: 0 }, 0.1, 0); j.root.updateMatrixWorld(true); const by = new Map<THREE.Material, THREE.Mesh[]>();
      j.root.traverseVisible((o) => { const k = o as THREE.Mesh; if (!k.isMesh || Array.isArray(k.material)) return; k.geometry.boundingSphere ?? k.geometry.computeBoundingSphere(); if (k.geometry.boundingSphere!.radius < 0.22) return; const l = by.get(k.material) ?? []; l.push(k); by.set(k.material, l); });
      m = [...by].map(([mat, l]) => { const parts = l.map((k) => { const q = k.geometry.clone(); q.applyMatrix4(k.matrixWorld); return q; }); const names = Object.keys(parts[0].attributes).filter((n) => parts.every((q) => q.attributes[n]?.itemSize === parts[0].attributes[n].itemSize)); return new THREE.Mesh(join(parts, names), mat); }); made.set(kind, m);
    }
    const h = new THREE.Group(); h.position.set(512, 1.92, z); h.rotation.y = Math.PI / 2; for (const k of m) { const c = new THREE.Mesh(k.geometry, k.material); c.castShadow = false; h.add(c); } g.add(h);
    if (sil) { const p = new THREE.PlaneGeometry(17, 17); p.rotateX(-Math.PI / 2); const s = new THREE.Mesh(p, new THREE.MeshBasicMaterial({ color: 0, alphaMap: sil, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 })); s.position.set(512, 0.14, z); s.rotation.y = Math.PI / 2; s.renderOrder = 2; g.add(s); }
  }
  const mat = (c: number, r = 0.7) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: r }); m.onBeforeCompile = applyAtmo; return m; }, tank: THREE.BufferGeometry[] = [], cab: THREE.BufferGeometry[] = [], dark: THREE.BufferGeometry[] = [];
  for (const [z] of spots) { const x = 522, w = z + 13; tank.push(at(cyl(1.25, 1.25, 5.4, 18), x, 2.15, w, 0, 0, Math.PI / 2)); cab.push(at(box(1.9, 2.1, 2.4), x - 4.2, 1.75, w), at(box(8.6, 0.35, 2.3), x - 0.9, 0.85, w)); dark.push(at(box(0.1, 0.8, 2.1), x - 5.17, 2.2, w)); for (const a of [-4.1, 0.6, 1.9]) for (const s of [-1, 1]) dark.push(at(cyl(0.48, 0.48, 0.32, 14), x + a, 0.48, w + s * 1.05, Math.PI / 2)); }
  g.add(new THREE.Mesh(merge(tank), mat(0x59634a)), new THREE.Mesh(merge(cab), mat(0x4a5440)), new THREE.Mesh(merge(dark), mat(0x0c0d0e, 0.5))); g.traverse((o) => o.updateMatrix()); return g;
}
/** joins geometries that share these attributes */
function join(l: THREE.BufferGeometry[], names: string[]): THREE.BufferGeometry {
  const f = l.map((q) => (q.index ? q.toNonIndexed() : q)), n = f.reduce((a, q) => a + q.attributes.position.count, 0), o = new THREE.BufferGeometry();
  for (const k of names) { const s = f[0].attributes[k].itemSize, a = new Float32Array(n * s); let i = 0; for (const q of f) { const b = q.attributes[k] as THREE.BufferAttribute; for (let v = 0; v < b.count; v++) for (let c = 0; c < s; c++) a[i++] = b.getComponent(v, c); } o.setAttribute(k, new THREE.BufferAttribute(a, s)); }
  o.computeBoundingSphere(); return o;
}
