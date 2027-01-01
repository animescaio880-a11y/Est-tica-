// Liga clima e partículas ao jogo: poeira e respingos das rodas, fumaça do escapamento e do chassi
// avariado, faíscas em batidas e nas repetidoras quebradas, tambores de fogo, fumarolas do basalto.
import * as THREE from 'three';
import { Precipitation, Emitters } from './particles.js';
import { rng, clamp } from '../core/util.js';
import { box, cyl, merge } from '../world/geo.js';
import { SITES, TOWERS, ZONES, heightAt, roadClearance, solidsNear, addSolid, layoutOf, waterDepth } from '../world/map.js';
import { LAKE } from '../world/lake.js';

// Lugar livre (longe de pista e de obstáculos) em volta de um ponto.
function clearSpot(cx, cz, from = 14, to = 30) {
  for (let d = from; d <= to; d += 1)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2 + 0.7, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      if (roadClearance(x, z) < 7) continue;
      if (solidsNear(x, z).some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 3)) continue;
      return [x, z];
    }
  return null;
}

function barrelGeo() {
  const P = [cyl(0.42, 0.42, 1.05, 0x452a1c, [0, 0.52, 0], [0, 0, 0], 14)];
  for (const y of [0.18, 0.55, 0.92]) P.push(cyl(0.445, 0.445, 0.05, 0x5f4a3b, [0, y, 0], [0, 0, 0], 14));
  P.push(cyl(0.36, 0.36, 0.04, 0x1d1814, [0, 1.06, 0], [0, 0, 0], 14));
  for (const a of [0.3, 1.9, 4.1]) P.push(box(0.09, 0.5, 0.09, 0x3b2a1c, [Math.cos(a) * 0.17, 1.2, Math.sin(a) * 0.17], [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5]));
  return merge(P);
}

export class Ambience {
  constructor(scene) {
    this.scene = scene;
    this.precip = new Precipitation(scene);
    this.parts = new Emitters(scene);
    this.acc = {};
    this.scale = 1;

    // Tambores de fogo nos postos.
    this.fires = [];
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true }), geo = barrelGeo();
    for (const id of ['base', 'p1', 'p2', 'p3']) {
      const spot = clearSpot(SITES[id].x, SITES[id].z);
      if (!spot) continue;
      const [x, z] = spot, y = heightAt(x, z);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y - 0.03, z); mesh.castShadow = true;
      scene.add(mesh); addSolid(x, z, 0.5);
      this.fires.push({ x, y: y + 1.12, z });
    }
    this.light = new THREE.PointLight(0xff8a2a, 0, 16, 1.8);
    this.light.visible = false; scene.add(this.light);

    // Fumarolas do campo de basalto.
    const R = rng(91), rocks = [];
    this.vents = [];
    for (let i = 0; i < 400 && this.vents.length < 22; i++) {
      const x = 180 + (R() - 0.5) * 560, z = -700 + (R() - 0.5) * 420;
      if (ZONES.basalt(x, z) < 0.6 || roadClearance(x, z) < 9 || Math.hypot(x - SITES.t3.x, z - SITES.t3.z) < 40) continue;
      if (this.vents.some((v) => Math.hypot(v.x - x, v.z - z) < 24)) continue;
      const y = heightAt(x, z);
      this.vents.push({ x, y, z, phase: R() * 6 });
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + R(), r = 0.55 + R() * 0.3, s = 0.25 + R() * 0.3;
        rocks.push({ x: x + Math.cos(a) * r, z: z + Math.sin(a) * r, s, a });
      }
    }
    const stone = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ color: 0x2b2928 }), rocks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    rocks.forEach((r, i) => stone.setMatrixAt(i, m.compose(v.set(r.x, heightAt(r.x, r.z) + r.s * 0.25, r.z), q.setFromAxisAngle(up, r.a), s.set(r.s, r.s * 0.7, r.s))));
    stone.computeBoundingSphere();
    scene.add(stone);

    // Caixas de energia das repetidoras: soltam faíscas enquanto não são religadas.
    this.boxes = TOWERS.map((id) => {
      const site = SITES[id], console_ = layoutOf(id).find((p) => p[0] === 'console');
      const x = site.x + (console_ ? console_[1] : 2), z = site.z + (console_ ? console_[2] : 2);
      return { x, y: heightAt(x, z) + 1.25, z, wait: 1 + Math.random() * 2 };
    });
    this.light3 = new THREE.Color(1, 1, 1);
    this.lamp = { pos: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, 1), on: 0 };
    this.tmp = new THREE.Vector3(); this.tmp2 = new THREE.Vector3();
  }

  configure(q) {
    this.scale = q.particles;
    this.precip.scale = q.particles;
    this.parts.limit = Math.round(220 * q.particles);
    this.light.visible = q.tier === 'high' || q.tier === 'ultra';
  }

  // Quantas partículas soltar neste quadro, para uma taxa por segundo.
  due(key, rate, dt) {
    const v = (this.acc[key] || 0) + rate * dt * this.scale, n = Math.floor(v);
    this.acc[key] = v - n;
    return Math.min(n, 24);
  }

  burst(type, x, y, z, count, speed, up = 0, k = 1) {
    for (let i = 0; i < Math.ceil(count * this.scale); i++) {
      const a = Math.random() * Math.PI * 2, b = Math.acos(Math.random() * 2 - 1), s = speed * (0.35 + Math.random() * 0.65);
      this.parts.spawn(type, x, y, z, Math.sin(b) * Math.cos(a) * s, Math.abs(Math.cos(b)) * s + up, Math.sin(b) * Math.sin(a) * s, k);
    }
  }

  impact(x, y, z, strength) { this.burst('spark', x, y, z, 10 + strength * 4, 4 + strength, 1.5); this.burst('dust', x, y - 0.4, z, 4, 1.5, 0.4, 0.8); }
  creatureDeath(x, y, z) { this.burst('spark', x, y, z, 34, 6, 2); this.burst('magic', x, y, z, 26, 3.5); this.burst('smoke', x, y, z, 5, 1, 0.5, 0.7); }
  pulse(x, y, z) { this.burst('magic', x, y + 0.8, z, 60, 9); }

  update(dt, { camera, time, focus, vehicle, truck, throttle, state, climate, night, hdr, fog, headlights, onFoot, storm }) {
    const f = vehicle.forward, p = vehicle.pos, sp = Math.abs(vehicle.speed), wet = climate.wet;
    const gust = Math.sin(time * 0.13) * 0.6 + Math.sin(time * 0.047) * 0.4;
    const wind = [climate.wind * (1.1 + gust * 0.5), climate.wind * (0.35 + Math.sin(time * 0.09) * 0.4)];
    // Luz do ambiente para o que não emite: cai à noite e no temporal.
    const day = 1 - night * 0.82;
    this.light3.setRGB(day * (1 - storm * 0.25) * (1 - climate.overcast * 0.2), day * (1 - storm * 0.35) * (1 - climate.overcast * 0.18), day * (1 - storm * 0.45) * (1 - climate.overcast * 0.12) + night * 0.06);

    // Rodas: poeira no seco, respingos no molhado.
    const rate = Math.min(60, sp * 3 + vehicle.slip * 14);
    for (let i = this.due('wheel', vehicle.grounded && sp > 2.5 ? rate : 0, dt); i > 0; i--) {
      const side = Math.random() < 0.5 ? 0.95 : -0.95;
      const x = p[0] - f[0] * 1.7 + f[2] * side + Math.random() - 0.5, z = p[2] - f[2] * 1.7 - f[0] * side + Math.random() - 0.5;
      const y = heightAt(x, z);
      // Dentro da represa as rodas levantam água, não poeira.
      if (waterDepth(x, z) > 0.05) {
        for (let k = 0; k < 3; k++) this.parts.spawn('splash', x, LAKE.level + 0.05, z, (Math.random() - 0.5) * 4 - f[0] * 2, 2 + Math.random() * 3, (Math.random() - 0.5) * 4 - f[2] * 2, 1);
        continue;
      }
      if (Math.random() > wet) this.parts.spawn('dust', x, y + 0.2, z, Math.random() - 0.5, 0.6 + Math.random() * 0.6, Math.random() - 0.5, Math.min(1, sp / 18 + vehicle.slip * 0.1));
      else this.parts.spawn('splash', x, y + 0.15, z, (Math.random() - 0.5) * 3, 1.6 + Math.random() * 2, (Math.random() - 0.5) * 3, 1);
    }
    // Respingos da chuva no chão, em volta do jogador.
    for (let i = this.due('rain', climate.rain * 70, dt); i > 0; i--) {
      const a = Math.random() * Math.PI * 2, d = 2 + Math.random() * 16;
      const x = focus.x + Math.cos(a) * d, z = focus.z + Math.sin(a) * d;
      this.parts.spawn('splash', x, heightAt(x, z) + 0.05, z, 0, 0.7 + Math.random(), 0, 0.8);
    }

    // Escapamento e avarias. Sem o motorista o motor fica desligado.
    truck.updateMatrixWorld();
    if (!onFoot) {
      for (let i = this.due('exhaust', throttle > 0.2 ? 7 : 1.2, dt); i > 0; i--) {
        truck.localToWorld(this.tmp.set(-0.6, -0.15, -2.2));
        this.parts.spawn('steam', this.tmp.x, this.tmp.y, this.tmp.z, -f[0] * 1.2, 0.1, -f[2] * 1.2, 0.35);
      }
    }
    if (state.hull < 45) {
      truck.localToWorld(this.tmp.set(0, 1.0, 1.7));
      const bad = clamp((45 - state.hull) / 45, 0, 1);
      for (let i = this.due('smoke', 3 + bad * 10, dt); i > 0; i--)
        this.parts.spawn('smoke', this.tmp.x, this.tmp.y, this.tmp.z, f[0] * vehicle.speed * 0.3, 0.7, f[2] * vehicle.speed * 0.3, 0.35 + bad * 0.65);
      if (state.hull < 22) {
        for (let i = this.due('vapor', 6, dt); i > 0; i--) this.parts.spawn('steam', this.tmp.x, this.tmp.y, this.tmp.z, 0, 1, 0, 0.9);
        if (this.due('short', 0.8, dt)) this.burst('spark', this.tmp.x, this.tmp.y - 0.2, this.tmp.z, 7, 2.5, 1);
      }
    }

    // Fogo: só perto da câmera.
    let nearest = null, best = 70;
    for (const fire of this.fires) {
      const d = Math.hypot(fire.x - camera.position.x, fire.z - camera.position.z);
      if (d > 90) continue;
      if (d < best) { best = d; nearest = fire; }
    }
    if (nearest) {
      const { x, y, z } = nearest;
      for (let i = this.due('fire', 26, dt); i > 0; i--) this.parts.spawn('fire', x + (Math.random() - 0.5) * 0.4, y, z + (Math.random() - 0.5) * 0.4, 0, 0.5 + Math.random(), 0, 1 - climate.rain * 0.6);
      if (this.due('ember', 4, dt)) this.parts.spawn('ember', x, y + 0.3, z, 0, 1 + Math.random(), 0);
      if (this.due('firesmoke', 3, dt)) this.parts.spawn('smoke', x, y + 0.9, z, 0, 0.8, 0, 0.55);
    }
    const flicker = 0.75 + 0.15 * Math.sin(time * 13) + 0.1 * Math.sin(time * 31);
    if (nearest) this.light.position.set(nearest.x, nearest.y + 0.5, nearest.z);
    this.light.intensity = nearest ? (8 + night * 26) * flicker : 0;

    for (const v of this.vents) {
      if (Math.hypot(v.x - camera.position.x, v.z - camera.position.z) > 85) continue;
      // Sopram em pulsos.
      if (Math.sin(time * 0.5 + v.phase) > -0.2 && this.due(`v${v.phase}`, 5, dt))
        this.parts.spawn('steam', v.x + (Math.random() - 0.5) * 0.3, v.y + 0.2, v.z + (Math.random() - 0.5) * 0.3, 0, 1.2 + Math.random(), 0, 0.85);
    }

    this.boxes.forEach((b, i) => {
      if (state.towers[i] || Math.hypot(b.x - camera.position.x, b.z - camera.position.z) > 90) return;
      if ((b.wait -= dt) > 0) return;
      b.wait = 0.6 + Math.random() * 2.4;
      this.burst('spark', b.x, b.y, b.z, 16, 3.2, 1.2);
    });

    // Faróis também iluminam chuva, neve e poeira no facho.
    this.lamp.on = headlights ? 1 : 0;
    if (headlights) {
      truck.localToWorld(this.lamp.pos.set(0, 0.8, 2));
      truck.localToWorld(this.lamp.dir.set(0, 0.55, 14)).sub(this.lamp.pos).normalize();
    }
    const calmDust = climate.dust * (1 - wet) * (1 - night * 0.7);
    this.precip.update({
      camera, time, wind, light: this.light3, lamp: this.lamp, fog,
      amounts: { rain: climate.rain, snow: climate.snow, ash: climate.ash, leaves: onFoot || sp < 30 ? climate.leaves : climate.leaves * 0.5, dust: calmDust },
    });
    this.parts.update(dt, { wind, ground: heightAt, light: this.light3, time, fog, glow: hdr ? 3.4 : 1.25 });
    return wind;
  }
}
