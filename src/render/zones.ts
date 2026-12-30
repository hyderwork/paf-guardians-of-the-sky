import * as THREE from 'three';
import { ZONE, zonesOf } from '../../shared/zones';
import type { Terrain } from '../../shared/terrain';

/** Air superiority: three glass domes in the sky with a beam down to the ground. Their colour says who holds them. */
export class ZoneMarks {
  private g = new THREE.Group(); private m: THREE.ShaderMaterial[] = []; private rings: THREE.Mesh[] = []; private col: THREE.Color[] = []; private flash = [0, 0, 0];
  constructor(private root: THREE.Object3D, T: Terrain) {
    zonesOf(T).forEach((z, i) => {
      const o = new THREE.Group(); o.position.set(z[0], z[1], z[2]); this.col[i] = new THREE.Color(1, 1, 1); const mk = (kind: number) => { const m = new THREE.ShaderMaterial({ uniforms: { uC: { value: this.col[i] }, uF: { value: 0 }, uT: { value: 0 }, uK: { value: kind } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        vertexShader: 'varying vec3 vN,vW; varying vec2 vU; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz-cameraPosition; vN=normalize(mat3(modelMatrix)*normal); vU=uv; gl_Position=projectionMatrix*viewMatrix*w; }',
        fragmentShader: 'uniform vec3 uC; uniform float uF,uT,uK; varying vec3 vN,vW; varying vec2 vU; void main(){ float d=length(vW), a; if(uK<.5){ float f=1.-abs(dot(normalize(vN),vW/d)); a=pow(f,2.6)*1.05+.03+.07*pow(max(0.,sin(vU.y*60.-uT*1.6)),24.); } else if(uK<1.5) a=.95; else a=.6*pow(1.-vU.y,1.3)*smoothstep(0.,.06,1.-vU.y); a*=smoothstep(40.,260.,d)*(1.+uF*1.6); gl_FragColor=vec4(uC*a*2.8,a*.12); }' }); this.m.push(m); return m; };
      o.add(new THREE.Mesh(new THREE.SphereGeometry(ZONE.r, 40, 24), mk(0))); const ring = new THREE.Mesh(new THREE.TorusGeometry(ZONE.r * 1.02, 5, 6, 96), mk(1)); ring.rotation.x = Math.PI / 2; o.add(ring); this.rings.push(ring);
      const h = z[1] - ZONE.r - T.height(z[0], z[2]) + 60, beam = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, h, 10, 1, true).rotateX(Math.PI), mk(2)); beam.position.y = -ZONE.r - h / 2; o.add(beam); this.g.add(o);
    }); this.g.traverse((q) => { q.frustumCulled = false; q.renderOrder = 4; }); root.add(this.g);
  }
  taken(i: number) { this.flash[i] = 1; }
  update(own: number[], mine: number, dt: number, t: number) { own.forEach((o, i) => { this.col[i].lerp(new THREE.Color(...((o === 0 ? [0.8, 0.86, 0.9] : o === mine ? [0.2, 0.75, 1.6] : [1.7, 0.24, 0.16]) as [number, number, number])), Math.min(1, dt * 5)); this.flash[i] = Math.max(0, this.flash[i] - dt * 0.8); for (let k = 0; k < 3; k++) { const u = this.m[i * 3 + k].uniforms; u.uF.value = this.flash[i]; u.uT.value = t; } this.rings[i].rotation.y = Math.sin(t * 0.3 + i) * 0.12; }); }
  drop() { this.g.removeFromParent(); this.g.traverse((q: any) => { q.geometry?.dispose?.(); }); for (const m of this.m) m.dispose(); }
}
