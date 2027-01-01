// Rochas, árvores secas, arbustos e capim com instâncias recicladas ao redor do jogador.
import * as THREE from 'three';
import { beam, merge, part } from './geo.js';
import { propsIn, cellOf, CELL, heightAt, roadDistanceAt, ZONES } from './map.js';
import { rng, noise } from '../core/util.js';
import { insideBuilding } from './places.js';

function rockGeo(seed, flat) {
  const g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 0.72 + noise(x * 1.7 + seed, z * 1.7 + y * 2.3) * 0.62;
    p.setXYZ(i, x * k, y * k * flat, z * k);
  }
  g.computeVertexNormals();
  return g;
}
function treeGeo() {
  const R = rng(8), parts = [];
  const branch = (from, dir, len, rad, depth) => {
    const to = [from[0] + dir[0] * len, from[1] + dir[1] * len, from[2] + dir[2] * len];
    parts.push(beam(from, to, rad, 0xffffff, depth > 1 ? 5 : 3));
    if (!depth) return;
    for (let i = 0; i < 3; i++) {
      const d = [dir[0] + R() * 1.6 - 0.8, dir[1] * 0.6 + R() * 0.5, dir[2] + R() * 1.6 - 0.8], l = Math.hypot(...d);
      const t = 0.5 + i * 0.25;
      branch([from[0] + dir[0] * len * t, from[1] + dir[1] * len * t, from[2] + dir[2] * len * t], d.map((v) => v / l), len * 0.66, rad * 0.55, depth - 1);
    }
  };
  branch([0, -0.1, 0], [0.06, 1, 0], 2.4, 0.17, 2);
  return merge(parts);
}
function tuftGeo(blades, h, spread) {
  const R = rng(blades), pos = [], nor = [], col = [];
  for (let i = 0; i < blades; i++) {
    const a = R() * Math.PI * 2, r = R() * spread, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const lean = 0.2 + R() * 0.4, hh = h * (0.6 + R() * 0.6), w = 0.045;
    const tx = x + Math.cos(a) * lean * hh, tz = z + Math.sin(a) * lean * hh;
    const a0 = [x - Math.sin(a) * w, 0, z + Math.cos(a) * w], a1 = [x + Math.sin(a) * w, 0, z - Math.cos(a) * w], tip = [tx, hh, tz];
    // Frente e verso como faces próprias, ambas com normal para cima (evita lâminas pretas).
    for (const v of [a0, a1, tip, a1, a0, tip]) { pos.push(...v); nor.push(0, 1, 0); const s = v === tip ? 1.2 : 0.7; col.push(s, s, s); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

const obj = new THREE.Object3D(), color = new THREE.Color(), dir = new THREE.Vector3();

// Recorte pelo campo de visão no plano do chão. Olhando muito para cima ou para baixo, não recorta.
export function viewCone(camera) {
  if (!camera) return null;
  camera.getWorldDirection(dir);
  if (Math.abs(dir.y) > 0.6) return null;
  const len = Math.hypot(dir.x, dir.z), half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) + 0.45;
  return { x: camera.position.x, z: camera.position.z, fx: dir.x / len, fz: dir.z / len, cos: Math.cos(Math.min(half, Math.PI * 0.8)), yaw: Math.atan2(dir.x, dir.z) };
}
export const seen = (cone, px, pz, near = 40) => {
  if (!cone) return true;
  const dx = px - cone.x, dz = pz - cone.z, d = Math.hypot(dx, dz);
  return d < near || (dx * cone.fx + dz * cone.fz) / d > cone.cos;
};

export class Props {
  constructor(scene) {
    const lam = (o) => new THREE.MeshLambertMaterial(o);
    const make = (geo, mat, cap, shadow) => {
      const m = new THREE.InstancedMesh(geo, mat, cap);
      m.frustumCulled = false; m.count = 0; m.castShadow = shadow;
      m.setColorAt(0, color.set(1, 1, 1));
      scene.add(m); return m;
    };
    this.kinds = {
      boulder: make(rockGeo(3, 0.8), lam({ flatShading: true }), 260, true),
      rock: make(rockGeo(11, 0.62), lam({ flatShading: true }), 1400, false),
      tree: make(treeGeo(), lam({ vertexColors: true }), 160, true),
      bush: make(tuftGeo(46, 0.75, 0.45), lam({ vertexColors: true }), 800, false),
    };
    this.grass = make(tuftGeo(16, 0.42, 0.55), lam({ vertexColors: true }), 2600, false);
    this.last = [1e9, 1e9]; this.lastGrass = [1e9, 1e9]; this.yaw = null; this.cone = null;
    this.radius = 170; this.grassRadius = 45;
  }
  tint(x, z, t) {
    if (t === 'tree') return color.set(0x4d3e33);
    if (t === 'bush') return color.set(ZONES.grass(x, z) > 0.3 ? 0x8c8246 : 0x6f6a44);
    if (ZONES.basalt(x, z) > 0.4) return color.set(0x4a4442);
    if (ZONES.canyon(x, z) > 0.4) return color.set(0x9a583d);
    if (ZONES.salt(x, z) > 0.5) return color.set(0xb6ad9d);
    return color.set(0x87705a);
  }
  update(x, z, force, camera) {
    const cone = viewCone(camera), yaw = cone ? cone.yaw : null;
    const turned = (yaw === null) !== (this.yaw === null) || (yaw !== null && Math.abs(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw))) > 0.18);
    if (turned) { this.yaw = yaw; this.cone = cone; this.last = [1e9, 1e9]; this.lastGrass = [1e9, 1e9]; }
    if (force || Math.hypot(x - this.last[0], z - this.last[1]) > 24) {
      this.last = [x, z];
      const count = { boulder: 0, rock: 0, tree: 0, bush: 0 }, R = this.radius;
      for (let i = cellOf(x - R - 80); i <= cellOf(x + R + 80); i++)
        for (let j = cellOf(z - R - 80); j <= cellOf(z + R + 80); j++)
          for (const p of propsIn(i, j)) {
            const d = Math.hypot(p.x - x, p.z - z);
            const limit = p.t === 'boulder' || p.t === 'tree' ? R + 80 : p.t === 'rock' ? R * 0.65 : R * 0.8;
            const mesh = this.kinds[p.t];
            if (d > limit || count[p.t] >= mesh.instanceMatrix.count || !seen(this.cone, p.x, p.z)) continue;
            const y = heightAt(p.x, p.z);
            obj.position.set(p.x, y + (p.t === 'boulder' ? p.s * 0.25 : p.t === 'rock' ? p.s * 0.15 : -0.05), p.z);
            obj.rotation.set(p.t === 'tree' || p.t === 'bush' ? 0 : p.a * 0.07, p.a, 0);
            obj.scale.setScalar(p.s);
            obj.updateMatrix();
            mesh.setMatrixAt(count[p.t], obj.matrix);
            mesh.setColorAt(count[p.t]++, this.tint(p.x, p.z, p.t).multiplyScalar(0.85 + ((p.a * 7) % 1) * 0.3));
          }
      for (const [k, m] of Object.entries(this.kinds)) { m.count = count[k]; m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
    }
    if (force || Math.hypot(x - this.lastGrass[0], z - this.lastGrass[1]) > 8) {
      this.lastGrass = [x, z];
      let n = 0;
      const G = 2.6, R = this.grassRadius, cap = this.grass.instanceMatrix.count;
      for (let i = Math.floor((x - R) / G); i <= (x + R) / G; i++)
        for (let j = Math.floor((z - R) / G); j <= (z + R) / G; j++) {
          const h = Math.abs(Math.sin(i * 127.1 + j * 311.7) * 43758.5453) % 1, h2 = (h * 91.7) % 1;
          const px = (i + h2) * G, pz = (j + ((h * 37.3) % 1)) * G;
          const gz = ZONES.grass(px, pz);
          if (n >= cap || h > 0.14 + gz * 0.62 + noise(px / 22, pz / 22) * 0.3 - 0.12) continue;
          if (Math.hypot(px - x, pz - z) > R || roadDistanceAt(px, pz) < 6 || ZONES.salt(px, pz) > 0.3 || ZONES.basalt(px, pz) > 0.6 || insideBuilding(px, pz) || !seen(this.cone, px, pz, 9)) continue;
          obj.position.set(px, heightAt(px, pz) - 0.03, pz);
          obj.rotation.set(0, h2 * 6.28, 0);
          obj.scale.setScalar(0.6 + h2 * 0.8 + gz * 0.4);
          obj.updateMatrix();
          this.grass.setMatrixAt(n, obj.matrix);
          this.grass.setColorAt(n++, color.set(gz > 0.3 ? 0xc4a75c : 0x9a8652).multiplyScalar(0.8 + h2 * 0.4));
        }
      this.grass.count = n; this.grass.instanceMatrix.needsUpdate = true; this.grass.instanceColor.needsUpdate = true;
    }
  }
}
