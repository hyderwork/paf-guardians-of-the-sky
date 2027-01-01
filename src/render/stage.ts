import * as THREE from 'three';
import type { Terrain } from '../../shared/terrain';
import type { Settings } from '../../shared/protocol';
import { A, Blit, Sky } from './atmo';
import { Tex, makeTextures } from './textures';
import { TerrainView } from './terrain';
import { PipeQ, Pipeline } from './pipeline';
import { Scatter, buildBase } from './world';
import { Particles, Tracers } from './fx';
import { buildJet } from './jet';
import { Port } from './places';
import { MAPS } from '../../shared/maps';
import { Glows } from './fx';

export interface Quality { scale: number; dpr: number; msaa: number; fxaa: boolean; clouds: number; cloudScale: number; grid: number; range: number; oct: number; shadow: number; bloom: boolean; far: number; trees: number; treeR: number; tex: number; particles: number; /** sharpest the drawn instruments get, in pixels per CSS pixel */ hud: number; /** fewest picture lines the automatic detail may go down to */ floor?: number; blur?: boolean }
export const PRESETS: Record<string, Quality> = {
  /* for the weakest phones: no volumetric clouds, glow, blur, shadow map or trees, and the plain ground shader (TINY) */
  lite: { scale: 0.8, dpr: 1, msaa: 0, fxaa: true, clouds: 0, cloudScale: 0.34, grid: 12, range: 2, oct: 1, shadow: 0, bloom: false, far: 26000, trees: 0, treeR: 0, tex: 512, particles: 0.25, hud: 1, floor: 216 },
  /* same picture lines as before (328 on a phone 360 high), but stretched to a smaller canvas */
  low: { scale: 0.73, dpr: 1.25, msaa: 0, fxaa: true, clouds: 16, cloudScale: 0.34, grid: 16, range: 2, oct: 1, shadow: 512, bloom: true, far: 32000, trees: 12, treeR: 1000, tex: 1024, particles: 0.4, hud: 1.25 },
  medium: { scale: 0.68, dpr: 1.75, msaa: 0, fxaa: true, clouds: 28, cloudScale: 0.36, grid: 28, range: 2.3, oct: 2, shadow: 1024, bloom: true, far: 42000, trees: 70, treeR: 1600, tex: 2048, particles: 0.7, hud: 1.5 },
  high: { scale: 1, dpr: 1.25, msaa: 4, fxaa: false, clouds: 44, cloudScale: 0.5, grid: 36, range: 2.6, oct: 2, shadow: 2048, bloom: true, far: 50000, trees: 130, treeR: 2300, tex: 2048, particles: 1, hud: 2 },
  ultra: { scale: 1, dpr: 1.75, msaa: 4, fxaa: false, clouds: 64, cloudScale: 0.5, grid: 48, range: 3, oct: 2, shadow: 2048, bloom: true, far: 60000, trees: 190, treeR: 3000, tex: 4096, particles: 1.2, hud: 2 },
  cinematic: { scale: 1, dpr: 2, msaa: 4, fxaa: true, clouds: 96, cloudScale: 0.75, grid: 64, range: 3.4, oct: 2, shadow: 4096, bloom: true, far: 70000, trees: 240, treeR: 3500, tex: 4096, particles: 1.5, hud: 2 },
};
const WX = { clear: { cov: 0.3, lo: 4900, hi: 6300, haze: 0.55, gloom: 0, dens: 1 }, scattered: { cov: 0.56, lo: 4500, hi: 6500, haze: 0.8, gloom: 0.05, dens: 1 }, overcast: { cov: 0.74, lo: 4300, hi: 6300, haze: 2, gloom: 0.45, dens: 0.9 }, storm: { cov: 0.88, lo: 3900, hi: 7200, haze: 2.3, gloom: 0.95, dens: 1.25 } };

/** Owns the renderer and everything in the world that is not a specific aircraft. */
export class Stage {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); fx = new THREE.Scene(); near = new THREE.Scene(); private nearL = new THREE.DirectionalLight(); cam = new THREE.PerspectiveCamera(60, 1, 1.2, 90000); blit: Blit; sky: Sky; terrain!: TerrainView; pipe!: Pipeline; base = buildBase(); scatter: Scatter | null = null; port: Port | null = null; private last: Pick<Settings, 'time' | 'weather'> = { time: 16.6, weather: 'scattered' }; parts = new Particles(); tracers = new Tracers(); glows = new Glows(); /** light thrown on your own jet by flares, the gun and nearby blasts */ flash1 = new THREE.PointLight(0xffc890, 0, 60, 1.6); q: Quality = PRESETS.high; tex!: Tex; storm = 0; flash = 0; boomF = 0; t = 0; inside: { scene: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null; private insLight = new THREE.DirectionalLight(); gpu = '';
  constructor(canvas: HTMLCanvasElement, public T: Terrain) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false, depth: false }); this.r.toneMapping = THREE.NoToneMapping; this.r.outputColorSpace = THREE.LinearSRGBColorSpace; this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap; this.r.info.autoReset = false;
    const e = this.r.getContext().getExtension('WEBGL_debug_renderer_info'); if (e) this.gpu = String(this.r.getContext().getParameter(e.UNMASKED_RENDERER_WEBGL)); this.blit = new Blit(this.r); this.sky = new Sky(this.r, this.blit);
  }
  async build(q: Quality, step: (k: number, s: string) => Promise<void>) {
    this.q = q; await step(0.1, 'Growing clouds'); this.tex = makeTextures(this.r, this.blit, q.tex > 1024); this.pipe = new Pipeline(this.r, this.blit, this.tex);
    await step(0.35, 'Raising the mountains'); this.terrain = new TerrainView(this.r, this.blit, this.T, this.tex, q); this.scene.add(this.sky.mesh, this.terrain.mesh, this.base.group, this.sky.light, this.sky.light.target); this.fx.add(this.parts.mesh, this.tracers.mesh, this.base.group.getObjectByName('lights')!); this.fx.add(this.glows.mesh); this.near.add(this.nearL, this.nearL.target, this.flash1); { const n = this.nearL, a = n.shadow.camera; n.castShadow = this.q.shadow > 0; a.left = a.bottom = -10; a.right = a.top = 10; a.near = 1; a.far = 80; n.shadow.bias = -0.0006; n.shadow.normalBias = 0.03; } const L = this.fx.children[2]; L.position.copy(this.base.group.position);
    await step(0.6, 'Rolling out the Thunder'); this.silhouette(); this.quality(q); await step(0.8, 'Lighting the sky');
  }
  /** swap the ground under everything: about a second of work, so only between flights */
  setTerrain(T: Terrain) {
    if (T === this.T) return; const sil = this.terrain.mat.uniforms.uSil.value; this.terrain.dispose(); this.T = T; this.terrain = new TerrainView(this.r, this.blit, T, this.tex, this.q); this.terrain.mat.uniforms.uSil.value = sil; this.scene.add(this.terrain.mesh); this.props(); this.env(this.last);
  }
  private props() {
    const q = this.q; if (this.scatter) { this.scene.remove(this.scatter.group); this.scatter.group.traverse((o: any) => o.isInstancedMesh && o.dispose()); } this.scatter = q.trees ? new Scatter(this.T, q.treeR, q.trees) : null; if (this.scatter) this.scene.add(this.scatter.group);
    this.port?.dispose(); this.port = this.T.map === 'coast' ? new Port(this.T, q.oct > 1 ? 1 : 0.5) : null; if (this.port) this.scene.add(this.port.group);
  }
  private silhouette() {
    const j = buildJet(0, Math.min(2048, this.q.tex)), s = new THREE.Scene(); s.add(j.root); s.overrideMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff }); s.background = new THREE.Color(0); j.update({ pitch: 0, roll: 0, yaw: 0, gear: 0, flap: 0, brake: 0, ab: 0, eng: 0, canopy: 0, damage: 0, ground: false, speed: 0, missiles: 4, night: 0 }, 1, 0);
    const c = new THREE.OrthographicCamera(-8.5, 8.5, 8.5, -8.5, 1, 40); c.position.set(0, 20, 0); c.up.set(0, 0, -1); c.lookAt(0, 0, 0); const rt = new THREE.WebGLRenderTarget(256, 256, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.r.autoClear = true; this.r.setRenderTarget(rt); this.r.render(s, c); this.r.setRenderTarget(null); rt.texture.flipY = false; this.terrain.mat.uniforms.uSil.value = rt.texture;
  }
  quality(q: Quality) {
    this.q = q; A.uFar.value = q.far; this.terrain.setQuality(q); this.sky.light.castShadow = q.shadow > 512; this.nearL.castShadow = q.shadow > 0; const sz = Math.max(256, q.shadow); this.sky.light.shadow.mapSize.set(sz, sz); this.sky.light.shadow.map?.dispose(); this.sky.light.shadow.map = null as any; this.nearL.shadow.mapSize.set(sz, sz); this.nearL.shadow.map?.dispose(); this.nearL.shadow.map = null as any;
    this.props(); this.resize();
  }
  private share(q: Quality, h: number) { return Math.max(q.scale, Math.min(1, (q.floor ?? 288) / (h * Math.min(q.dpr, devicePixelRatio || 1)))); }
  /** picture lines these settings really give: below the floor a smaller scale changes nothing */
  lines(q: Quality, h = innerHeight) { return Math.round(h * Math.min(q.dpr, devicePixelRatio || 1) * this.share(q, h)); }
  resize(w = innerWidth, h = innerHeight) { const d = Math.min(this.q.dpr, devicePixelRatio || 1); this.r.setPixelRatio(d); this.r.setSize(w, h, false); const pq: PipeQ = { msaa: this.q.msaa, cloudScale: this.q.cloudScale, cloudSteps: this.q.clouds || 16, bloom: this.q.bloom, fxaa: this.q.fxaa || this.q.scale !== 1, scale: this.share(this.q, h), bdiv: this.q.oct > 1 ? 1 : 2, blur: this.q.blur === false || !this.q.clouds ? 0 : this.q.oct > 1 ? (this.q.clouds > 40 ? 8 : 5) : 3 }; this.pipe.setup(Math.round(w * d), Math.round(h * d), pq); this.cam.aspect = w / h; if (this.inside) { this.inside.cam.aspect = w / h; } }
  env(s: Pick<Settings, 'time' | 'weather'>) {
    this.last = s; const w = WX[s.weather], M = MAPS[this.T.map]; A.uCloud.value.set(w.lo + M.clouds, w.hi + M.clouds, w.cov + (s.weather === 'storm' ? 0 : M.cover), 0); this.storm = s.weather === 'storm' ? 1 : 0; this.pipe.cloudM.uniforms.uDens.value = w.dens; this.sky.set(s.time, w.haze * M.haze, w.gloom); this.terrain.bakeShadow(); this.terrain.mat.uniforms.uRain.value = this.storm; this.scene.environment = this.near.environment = this.sky.env; this.nearL.color.copy(this.sky.light.color); this.nearL.intensity = this.sky.light.intensity; if (this.inside) this.inside.scene.environment = this.sky.env; const dark = 1 - THREE.MathUtils.smoothstep(this.sky.sunEl, 0.03, 0.3); this.base.setNight(Math.max(dark, w.gloom * 0.5)); this.pipe.cut();
    document.body.classList.toggle('night', A.uNight.value > 0.5); // brighter buttons on a dark picture
  }
  setInside(s: THREE.Scene, c: THREE.PerspectiveCamera) { this.inside = { scene: s, cam: c }; s.environment = this.sky.env; s.add(this.insLight, this.insLight.target); const L = this.insLight; L.castShadow = this.q.shadow >= 1024; L.shadow.mapSize.set(1024, 1024); const sc = L.shadow.camera; sc.left = sc.bottom = -1.5; sc.right = sc.top = 1.5; sc.near = 1; sc.far = 30; L.shadow.bias = -0.002; L.shadow.normalBias = 0.004; c.aspect = this.cam.aspect; }
  /** own jet lives in `near`, drawn after the clouds so they never smear over it */
  focus(p: THREE.Vector3, other?: THREE.Vector3) { for (const [l, q] of [[this.nearL, p], [this.sky.light, other ?? p]] as const) { l.position.copy(q).addScaledVector(A.uSun.value, 40); l.target.position.copy(q); } }
  /** ripples under a low jet (0..1) and its flame, for the mirror in the water */
  water(i: 0 | 1, p: THREE.Vector3 | null, k = 0, ab = 0, flame: number[] = [30, 15, 6]) { const u = this.terrain.mat.uniforms, w = (u.uWash.value as THREE.Vector4[])[i], f = (u.uPlAb.value as THREE.Vector4[])[i]; if (!p) { w.z = 0; f.w = 0; return; } w.set(p.x - this.cam.position.x, p.z - this.cam.position.z, k, Math.max(0, p.y - this.T.water)); f.set(flame[0], flame[1], flame[2], ab * 0.55); }
  planeShadow(i: 0 | 1, m: THREE.Matrix4 | null) { const u = this.terrain.mat.uniforms; if (i) u.uPlOn.value.y = m ? 1 : 0; else u.uPlOn.value.x = m ? 1 : 0; if (m) { const t = new THREE.Matrix4().makeTranslation(this.cam.position); (u.uPl.value as THREE.Matrix4[])[i].copy(m).invert().multiply(t); const e = m.elements, k = 10.5 * Math.hypot(e[0], e[1], e[2]); (u.uPlC.value as THREE.Vector3[])[i].set(e[12], e[13], e[14]).sub(this.cam.position); (u.uPlR.value as number[])[i] = k * k; } }
  frame(dt: number, useInside: boolean) {
    this.t += dt; A.uTime.value = this.t % 3600; A.uWind.value.set(this.t * 9, this.t * 5); this.cam.updateMatrixWorld(); this.cam.updateProjectionMatrix(); this.sky.update(this.cam); this.terrain.update(this.cam); this.port?.update(this.cam.position); this.scatter?.update(this.cam.position.x, this.cam.position.y, this.cam.position.z, 6);
    if (this.storm) { if (Math.random() < dt * 0.16) this.flash = 1; this.flash *= Math.exp(-dt * 7); }
    const px = (this.fx.children.find((o) => (o as THREE.Points).isPoints) as THREE.Points).material as THREE.ShaderMaterial; px.uniforms.uPx.value = this.pipe.h / 900; this.parts.update(this.t);
    let ins = null; if (useInside && this.inside) { this.inside.cam.updateProjectionMatrix(); this.inside.cam.updateMatrixWorld(); this.insLight.color.copy(this.sky.light.color); this.insLight.intensity = this.sky.light.intensity; ins = this.inside; }
    this.pipe.finalM.uniforms.uExp.value = this.sky.exposure * (1 + 0.45 * A.uNight.value) * (1 + this.flash * 1.6 * Math.random()); this.pipe.finalM.uniforms.uRain.value = this.storm * (useInside ? 1 : 0.5); this.pipe.dt = dt; this.boomF *= Math.exp(-dt * 9); this.pipe.finalM.uniforms.uFlash.value = this.boomF; this.r.info.reset(); this.pipe.render(this.scene, this.cam, this.near, this.fx, ins); this.scatter?.flush();
  }
  insideSun(center: THREE.Vector3) { this.insLight.position.copy(center).addScaledVector(A.uSun.value, 12); this.insLight.target.position.copy(center); }
}
