import * as THREE from 'three';
import type { Stage } from '../render/stage';
import { JetParts, buildJet } from '../render/jet';
import { burner } from '../render/fx';
import { lookOf } from '../../shared/garage';

/** Live backdrop for the menus: the player's own jet cruising up the valley. */
export class Attract {
  jet: JetParts; b = burner(); g = new THREE.Group(); t = 0; close = 0; tgt = 0; private z = 5200; on = false; private skin = -1; private hi = 3000; spin = 0; /** keeps the afterburner lit, to show its colour */ burn = false; /** keeps the camera on this side */ hold = false; private lit = 0;
  constructor(private s: Stage, private tex: number, kind = 0) { this.jet = buildJet(0, tex, kind); this.b.mesh.position.copy(this.jet.nozzle); this.g.add(this.b.mesh); }
  show(v: boolean) { if (v === this.on) return; this.on = v; if (v) { this.s.near.add(this.jet.root); this.s.fx.add(this.g); this.s.pipe.cut(); } else { this.burn = this.hold = false; this.tgt = 0; this.jet.root.removeFromParent(); this.s.fx.remove(this.g); } }
  setJet(k: number) { if (k === this.jet.kind) return; const r = this.jet.root; r.removeFromParent(); this.jet = buildJet(Math.max(0, this.skin), this.tex, k); if (this.on) this.s.near.add(this.jet.root); }
  setSkin(i: number) { if (i !== this.skin) { this.skin = i; this.jet.setSkin(i); this.b.tint(lookOf(i).flame); } }
  /** turns the camera to a side worth seeing: 0 from behind, 3.14 from the front */
  face(a: number) { this.spin = a + 2.35 - Math.sin(this.t * 0.045) * 0.75; this.close = Math.max(this.close, 0.9); this.s.pipe.cut(); }
  frame(dt: number) {
    this.t += dt; this.z -= dt * 165; if (this.z < -21000) { this.z += 49152; this.s.pipe.cut(); } const t = this.t, S = this.s, z = this.z, L = 49152; this.close += (this.tgt - this.close) * Math.min(1, dt * 2.4);
    const rx = (q: number) => -1700 + 5200 * (1 - Math.cos((2 * Math.PI * q) / L)) + 1500 * (1 - Math.cos((4 * Math.PI * q) / L)), valley = S.T.map === 'valley', x = (valley ? rx(z) + 900 : S.T.map === 'coast' ? 3200 + z * 0.12 : 700) + Math.sin(t * 0.11) * 260, slope = valley ? (rx(z - 400) - rx(z + 400)) / 800 : S.T.map === 'coast' ? -0.12 : 0, y = (this.hi += ((valley ? 3150 : Math.max(2050, ...[0, 700, 1600, 2800, 4200].map((d) => S.T.height(x - slope * -d, z - d) + 620))) - this.hi) * Math.min(1, dt * 0.45)) + Math.sin(t * 0.17) * 160, bank = -Math.cos(t * 0.11) * 0.24 + Math.sin(t * 0.4) * 0.05;
    const j = this.jet.root; j.position.set(x, y, z); j.rotation.set(0.035 + Math.cos(t * 0.17) * 0.03, -Math.atan(slope), bank, 'YXZ'); j.updateMatrixWorld(true); this.g.position.copy(j.position); this.g.quaternion.copy(j.quaternion); const ab = Math.max(0, Math.sin(t * 0.21 - 1) - 0.55) * 2.2 * (1 - this.close) + (this.lit += ((this.burn ? 1 : 0) - this.lit) * Math.min(1, dt * 4)); this.b.set(Math.min(1, ab), 0.8, t % 50); this.jet.update({ pitch: Math.sin(t * 0.5) * 0.12, roll: Math.sin(t * 0.4) * 0.2, yaw: 0, gear: 0, flap: 0, brake: 0, ab: Math.min(1, ab), eng: 0.8, canopy: 0, damage: 0, ground: false, speed: 165, missiles: 4, night: 0 }, dt, t);
    const c = S.cam, port = c.aspect < 1, a0 = -2.35 + Math.sin(t * 0.045) * 0.75, a = THREE.MathUtils.lerp(a0, a0 + this.spin, this.close), r = THREE.MathUtils.lerp(23, 14.5, this.close) * (port ? 1.35 + 0.55 * this.close : 1), h = THREE.MathUtils.lerp(3.2 + Math.sin(t * 0.08) * 2.6, 3.4, this.close); if (!this.hold) this.spin += dt * 0.22 * this.tgt; c.fov = 46; c.up.set(0, 1, 0); const off = new THREE.Vector3(Math.sin(a) * r, h, Math.cos(a) * r); c.position.copy(j.position).add(off); c.lookAt(j.position); c.updateMatrixWorld(); const side = new THREE.Vector3(1, 0, 0).applyQuaternion(c.quaternion).multiplyScalar(port ? 0 : -r * (0.27 + 0.05 * this.close)).add(new THREE.Vector3(0, -r * (port ? 0.12 + 0.05 * this.close : 0.085 + 0.015 * this.close), 0)); c.lookAt(j.position.clone().add(side)); c.updateProjectionMatrix(); S.focus(j.position); S.planeShadow(0, null); S.pipe.finalM.uniforms.uHeat.value.z = 0; S.pipe.finalM.uniforms.uG.value = 0; S.pipe.finalM.uniforms.uHurt.value = 0; S.pipe.finalM.uniforms.uNV.value = 0; S.frame(dt, false);
  }
}
