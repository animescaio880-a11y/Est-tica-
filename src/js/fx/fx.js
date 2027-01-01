// Tempestade de estática, raios, onda do pulso e os Ecos.
import * as THREE from 'three';
import { heightAt } from '../world/map.js';
import { Creatures } from './creature.js';

const soft = () => {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.45, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
};

export class FX {
  constructor(scene) {
    this.tex = soft();
    const n = 900, pos = new Float32Array(n * 6);
    this.rain = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i += 3) { this.rain[i] = Math.random() * 60 - 30; this.rain[i + 1] = Math.random() * 20; this.rain[i + 2] = Math.random() * 60 - 30; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.storm = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xd9c2a4, transparent: true, opacity: 0, depthWrite: false }));
    this.storm.frustumCulled = false; scene.add(this.storm);

    this.bolt = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(36), 3)), new THREE.LineBasicMaterial({ color: 0xcfe8ff, fog: false }));
    this.bolt.visible = false; this.bolt.frustumCulled = false; scene.add(this.bolt);
    this.flash = 0; this.boltT = 4;

    this.creatures = new Creatures(scene, this.tex);
    this.wave = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64), new THREE.MeshBasicMaterial({ color: 0xaef2ff, transparent: true, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.wave.rotation.x = -Math.PI / 2; this.wave.visible = false; scene.add(this.wave);
    this.waveT = 1;
  }

  pulse(x, y, z) { this.wave.position.set(x, y + 1, z); this.waveT = 0; }

  update(dt, { storm, echoes, focus, clock, drainFrom, onFoot }) {
    this.storm.visible = storm > 0.02;
    this.storm.material.opacity = storm * 0.5;
    if (this.storm.visible) {
      const p = this.storm.geometry.attributes.position.array, r = this.rain;
      for (let i = 0, j = 0; i < r.length; i += 3, j += 6) {
        r[i] += dt * 26; r[i + 1] -= dt * 3;
        if (r[i] > 30) r[i] -= 60;
        if (r[i + 1] < 0) r[i + 1] += 20;
        const x = focus.x + r[i], y = focus.y - 3 + r[i + 1], z = focus.z + r[i + 2];
        p[j] = x; p[j + 1] = y; p[j + 2] = z; p[j + 3] = x - 0.9; p[j + 4] = y + 0.1; p[j + 5] = z - 0.2;
      }
      this.storm.geometry.attributes.position.needsUpdate = true;
    }

    this.flash = Math.max(0, this.flash - dt * 4);
    if (this.flash < 0.2) this.bolt.visible = false;
    let thunder = false;
    if (storm > 0.55 && (this.boltT -= dt) < 0) {
      this.boltT = 3 + Math.random() * 7; this.flash = 1; thunder = true;
      const a = Math.random() * Math.PI * 2, d = 45 + Math.random() * 60;
      let x = focus.x + Math.cos(a) * d, z = focus.z + Math.sin(a) * d;
      const p = this.bolt.geometry.attributes.position.array;
      for (let i = 0; i < 12; i++) {
        p[i * 3] = x; p[i * 3 + 1] = heightAt(x, z) + (11 - i) * 8; p[i * 3 + 2] = z;
        x += Math.random() * 8 - 4; z += Math.random() * 8 - 4;
      }
      this.bolt.geometry.attributes.position.needsUpdate = true;
      this.bolt.visible = true;
    }

    this.creatures.update(dt, echoes, drainFrom || focus, focus, clock, onFoot);

    if (this.waveT < 1) {
      this.waveT += dt * 1.6;
      this.wave.visible = this.waveT < 1;
      this.wave.scale.setScalar(1 + this.waveT * 42);
      this.wave.material.opacity = 1 - this.waveT;
    }
    return thunder;
  }
}
