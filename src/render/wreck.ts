import * as THREE from 'three';
import type { Particles } from './fx';
import { applyAtmo } from './atmo';

interface Piece { m: THREE.Mesh; v: THREE.Vector3; w: THREE.Vector3; t: number; life: number; hot: number; acc: number }
/** What is left of an aircraft: tumbling, burning pieces that trail smoke until they hit the ground. */
export class Wrecks {
  private list: Piece[] = []; private geo: THREE.BufferGeometry[]; private mat: THREE.MeshStandardMaterial;
  constructor(private scene: THREE.Scene) {
    const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -2, 0, 0, 1.8, 3.1, 0.1, 1.5, 0, 0.12, -2, 3.1, 0.18, 1.5, 0, 0.12, 1.8, 2.2, 0, -0.1, 2.2, 0.12, -0.1], 3)); wing.setIndex([0, 6, 1, 6, 2, 1, 3, 5, 7, 7, 5, 4, 0, 3, 6, 6, 3, 7, 6, 7, 2, 2, 7, 4, 1, 2, 5, 5, 2, 4]); const w2 = wing.toNonIndexed(); w2.computeVertexNormals();
    const rough = (g: THREE.BufferGeometry, k: number) => { const n = g.index ? g.toNonIndexed() : g, p = n.getAttribute('position'); for (let i = 0; i < p.count; i++) { const s = Math.sin(p.getX(i) * 12.9 + p.getY(i) * 78.2 + p.getZ(i) * 37.7) * 43758.5, f = s - Math.floor(s); p.setXYZ(i, p.getX(i) * (1 + (f - 0.5) * k), p.getY(i) * (1 + (f - 0.5) * k), p.getZ(i) * (1 + (f - 0.5) * k)); } n.computeVertexNormals(); return n; };
    const body = new THREE.CylinderGeometry(0.62, 0.8, 4.6, 9, 4); body.rotateX(Math.PI / 2); const chunk = new THREE.IcosahedronGeometry(0.55, 0), plate = new THREE.BoxGeometry(1.3, 0.05, 0.8, 2, 1, 2);
    this.geo = [rough(body, 0.35), w2, w2, rough(chunk, 0.8), rough(plate, 0.5), rough(plate, 0.7), rough(chunk, 1.1), rough(plate, 0.4)];
    this.mat = new THREE.MeshStandardMaterial({ color: 0x3a3c3e, roughness: 0.85, metalness: 0.3, side: THREE.DoubleSide }); this.mat.onBeforeCompile = applyAtmo;
  }
  add(p: number[], v: THREE.Vector3, scale: number, first = 0) {
    const R = () => Math.random() * 2 - 1; this.geo.forEach((g, i) => { if (i < first) return; if (this.list.length > 40) this.drop(this.list.shift()!); const m = new THREE.Mesh(g, this.mat); m.position.set(p[0], p[1], p[2]); m.scale.setScalar(scale); m.quaternion.setFromEuler(new THREE.Euler(R() * 3, R() * 3, R() * 3)); this.scene.add(m); const k = i ? 26 : 9; this.list.push({ m, v: v.clone().multiplyScalar(i ? 0.65 + Math.random() * 0.3 : 0.92).add(new THREE.Vector3(R() * k, R() * k + 6, R() * k)), w: new THREE.Vector3(R(), R(), R()).multiplyScalar(i ? 9 : 2.6), t: 0, life: i < 3 ? 14 : 5 + Math.random() * 3, hot: i < 3 ? 1 : i < 5 ? 0.5 : 0, acc: 0 }); });
  }
  private drop(q: Piece) { this.scene.remove(q.m); }
  clear() { for (const q of this.list) this.drop(q); this.list = []; }
  update(dt: number, P: Particles, k: number, ground: (x: number, z: number) => number) {
    const dq = new THREE.Quaternion(); this.list = this.list.filter((q) => {
      q.t += dt; const sp = q.v.length(); q.v.multiplyScalar(Math.max(0, 1 - dt * (q.hot === 1 ? 0.0011 : 0.0035) * sp)); q.v.y -= 9.8 * dt; q.m.position.addScaledVector(q.v, dt); const a = q.w.length() * dt; q.m.quaternion.premultiply(dq.setFromAxisAngle(q.w.clone().normalize(), a)); const p = q.m.position;
      if (p.y < ground(p.x, p.z) + 0.5) { if (q.hot) { P.burst([p.x, p.y + 1, p.z], [0, 5, 0], 0.55 * q.hot); } for (let i = 0; i < 5; i++) P.add(5, p.x, p.y + 1, p.z, (Math.random() - 0.5) * 14, 7 + Math.random() * 8, (Math.random() - 0.5) * 14, 1.8, 1, 7); this.drop(q); return false; }
      if (q.t > q.life) { this.drop(q); return false; }
      if (q.hot) { q.acc += dt * (q.hot === 1 ? 24 : 13) * k; while (q.acc > 1) { q.acc--; const u = Math.random() * dt, x = p.x - q.v.x * u, y = p.y - q.v.y * u, z = p.z - q.v.z * u; P.add(0, x, y, z, q.v.x * 0.08, q.v.y * 0.08, q.v.z * 0.08, 3.5 + Math.random() * 2.5, 1.2 * q.hot, 6.5 * q.hot + 1); if (q.t < 7) P.add(1, x, y, z, q.v.x * 0.5, q.v.y * 0.5, q.v.z * 0.5, 0.35 + Math.random() * 0.25, 0.9 * q.hot, 2.3 * q.hot); } }
      return true; });
  }
}
