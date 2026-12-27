import * as THREE from 'three';
import { PRESETS, Stage, loadTerrain } from './render/stage';
import { buildJet } from './render/jet';
import { burner, vapour } from './render/fx';
(async () => {
  try {
    const T = await loadTerrain('/terrain/height.bin.gz', () => {}); const st = new Stage(document.getElementById('c') as HTMLCanvasElement, T); await st.build(PRESETS.high, async () => {}); (window as any).st = st; (window as any).THREE = THREE;
    const j = buildJet(0, 2048), b = burner(), v = vapour(); b.mesh.position.copy(j.nozzle); j.root.add(b.mesh); st.scene.add(j.root); (window as any).jet = j;
    (window as any).shot = (o: any) => {
      const V = { pitch: 0, roll: 0, yaw: 0, gear: 0, flap: 0, brake: 0, ab: 0, eng: 0.8, canopy: 0, damage: 0, ground: false, speed: 0, missiles: 4, night: 0, ...(o.v || {}) }; if (o.env) st.env(o.env); if (o.skin !== undefined) j.setSkin(o.skin);
      const p = new THREE.Vector3(...(o.p || [600, 3300, 3000])); j.root.position.copy(p); j.root.rotation.set(...((o.r || [0, 0, 0]) as [number, number, number]), 'YXZ'); j.root.visible = o.jet !== false; for (let i = 0; i < 40; i++) j.update(V as any, 0.05, 1); b.set(V.ab, V.eng, 1); void v;
      st.cam.fov = o.fov || 55; if (o.abs) { st.cam.position.set(...(o.abs as [number, number, number])); st.cam.lookAt(...(o.look as [number, number, number])); } else { const off = new THREE.Vector3(...(o.c || [10, 4, -14])); st.cam.position.copy(p).add(off); st.cam.lookAt(p.clone().add(new THREE.Vector3(...(o.l || [0, 0, 0])))); } st.focus(p); j.root.updateMatrixWorld(); st.planeShadow(0, j.root.matrixWorld); if (st.scatter) for (let i = 0; i < 90; i++) st.scatter.update(st.cam.position.x, st.cam.position.y, st.cam.position.z, 8); st.pipe.cut(); for (let i = 0; i < (o.n || 3); i++) st.frame(1 / 60, false); return { nodes: st.terrain.nodes, tris: j.tris, info: st.r.info.render.triangles };
    }; document.title = 'ready';
  } catch (e) { console.error(e); document.title = 'fail'; }
})();
import { Cockpit } from './render/cockpit';
import { EYE } from './render/jet';
(window as any).cock = (o: any) => { const st = (window as any).st as Stage; const w = window as any; w.ck ??= new Cockpit(0, 2048); const ck = w.ck as Cockpit; st.setInside(ck.scene, ck.cam); if (o.env) st.env(o.env); const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...((o.r || [0, 0, 0]) as [number, number, number]), 'YXZ')), p = new THREE.Vector3(...(o.p || [600, 3300, 3000])); w.jet.root.visible = false; ck.root.quaternion.copy(q); const h = new THREE.Quaternion().setFromEuler(new THREE.Euler(o.hp ?? -0.12, o.hy || 0, 0, 'YXZ')); ck.cam.position.copy(EYE).applyQuaternion(q); ck.cam.quaternion.copy(q).multiply(h); st.cam.position.copy(p).add(ck.cam.position); st.cam.quaternion.copy(ck.cam.quaternion); st.cam.fov = ck.cam.fov = 62; st.insideSun(ck.cam.position); const vis = { pitch: 0, roll: 0, yaw: 0, gear: 0, flap: 0, brake: 0, ab: 0, eng: 0.8, canopy: 0, damage: 0, ground: false, speed: 0, missiles: 4, night: 0 }; ck.update({ v: 230, mach: 0.72, alt: 3300, agl: 1800, hdg: 12, pitch: 0.05, bank: 0.3, vs: 12, g: 2.1, aoa: 0.05, thr: 0.8, rpm: 92, temp: 640, ab: 0, fuel: 1900, hp: 100, ammo: 260, mis: 4, flr: 24, gear: 0, flap: 0, brake: 0, warn: [], contacts: [{ x: 1200, z: -3200, foe: true, lock: false, dy: 300 }], stick: [0, 0, 0], obj: '1V1 DOGFIGHT', range: 6000 }, vis, 0.016, 1, 0); st.pipe.cut(); for (let i = 0; i < 3; i++) st.frame(1 / 60, true); return 1; };
