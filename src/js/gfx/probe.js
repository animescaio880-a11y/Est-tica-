// Sonda de reflexo e luz ambiente (PMREM). No Médio vê só o céu, de tempos em tempos; no Alto e no
// Ultra fotografa o mundo em volta da caminhonete, uma face por quadro.
import * as THREE from 'three';

export class Probe {
  constructor(renderer, scene, sky) {
    this.renderer = renderer; this.scene = scene; this.sky = sky;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.skyScene = new THREE.Scene();
    this.dome = new THREE.Mesh(sky.dome.geometry, sky.dome.material);
    this.dome.frustumCulled = false;
    this.skyScene.add(this.dome);
    this.mode = null; this.out = null; this.cube = null; this.face = -1; this.wait = 0; this.hour = -99;
    this.at = new THREE.Vector3(1e9, 0, 0);
  }

  configure(q) {
    const mode = !q.probe ? null : q.tier === 'medium' ? 'sky' : 'world';
    if (mode === this.mode && (mode !== 'world' || this.cube.width === q.probe)) return;
    this.out?.dispose(); this.out = null;
    this.cube?.dispose(); this.cube = null;
    this.mode = mode; this.face = -1; this.wait = 0; this.hour = -99;
    if (mode === 'world') {
      this.cube = new THREE.WebGLCubeRenderTarget(q.probe, { type: THREE.HalfFloatType });
      this.camera = new THREE.CubeCamera(0.5, 2000, this.cube);
      this.camera.coordinateSystem = this.renderer.coordinateSystem;
      this.camera.updateCoordinateSystem();
    }
  }

  renderFace(i, hide) {
    const r = this.renderer, shadows = r.shadowMap.autoUpdate, visible = hide.visible, dome = this.sky.dome.position.clone();
    r.shadowMap.autoUpdate = false; hide.visible = false;
    this.sky.dome.position.copy(this.camera.position);
    r.setRenderTarget(this.cube, i);
    r.render(this.scene, this.camera.children[i]);
    this.sky.dome.position.copy(dome);
    hide.visible = visible; r.shadowMap.autoUpdate = shadows;
  }

  // Devolve a textura de ambiente atual (ou null no nível sem sonda).
  update(dt, hour, focus, truck) {
    if (!this.mode) return null;
    const r = this.renderer, before = r.getRenderTarget();
    this.wait -= dt;
    const moved = this.at.distanceTo(focus) > 14, later = Math.abs(hour - this.hour) > 0.2;
    if (Math.abs(hour - this.hour) > 1) this.wait = 0; // salto de hora: não refletir o céu antigo
    if (this.mode === 'sky') {
      if (!this.out || (this.wait <= 0 && later)) {
        this.wait = 5; this.hour = hour;
        this.sky.u.probe.value = 1;
        const next = this.pmrem.fromScene(this.skyScene, 0, 1, 2000);
        this.sky.u.probe.value = 0;
        this.out?.dispose(); this.out = next;
      }
    } else if (!this.out || this.face >= 0 || (this.wait <= 0 && (moved || later))) {
      if (this.face < 0) {
        this.face = 0; this.at.copy(focus); this.hour = hour; this.wait = 1.5;
        this.camera.position.set(focus.x, focus.y + 2.4, focus.z);
        this.camera.updateMatrixWorld(true);
      }
      this.sky.u.probe.value = 1;
      // A primeira captura sai inteira; depois, uma face por quadro.
      const count = this.out ? 1 : 6;
      for (let n = 0; n < count && this.face < 6; n++) this.renderFace(this.face++, truck);
      this.sky.u.probe.value = 0;
      if (this.face >= 6) { this.face = -1; this.out = this.pmrem.fromCubemap(this.cube.texture, this.out); }
    }
    r.setRenderTarget(before);
    return this.out?.texture || null;
  }
}
