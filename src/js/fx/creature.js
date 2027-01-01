// O Eco: inseto de sucata com seis patas, abdômen que enche de luz e um bico que suga a bateria.
import * as THREE from 'three';
import { box, cyl, beam, part, merge } from '../world/geo.js';
import { heightAt } from '../world/map.js';
import { clamp, lerp } from '../core/util.js';

export const MAX = 6, LEGS = 6, ARC = 12;
const HIP = 1.55, TIP = new THREE.Vector3(0, 0.62, 2.45);
const DARK = 0x1c2023, PLATE = 0x3a4044, RUST = 0x6e3c28, BONE = 0x8f8a7c;

// Carcaça: tórax blindado, cabeça pequena, antenas e o bico em agulha.
function bodyGeo() {
  const P = [];
  P.push(part(new THREE.IcosahedronGeometry(1, 1), DARK, [0, 0, 0], [0, 0, 0], [0.46, 0.36, 0.66]));
  for (let i = 0; i < 4; i++) P.push(box(0.74 - i * 0.08, 0.07, 0.24, i % 2 ? RUST : PLATE, [0, 0.33 - i * 0.012, 0.36 - i * 0.26], [-0.16, 0, 0]));
  P.push(part(new THREE.IcosahedronGeometry(1, 1), PLATE, [0, -0.04, 0.78], [0.25, 0, 0], [0.24, 0.2, 0.34]));
  // Mandíbulas, antenas quebradas e um prato de rádio nas costas.
  for (const s of [-1, 1]) {
    P.push(beam([s * 0.16, -0.14, 0.92], [s * 0.3, -0.36, 1.18], 0.035, BONE, 5), beam([s * 0.3, -0.36, 1.18], [s * 0.09, -0.46, 1.34], 0.022, BONE, 4));
    P.push(beam([s * 0.13, 0.12, 0.84], [s * 0.46, 0.84, 1.02], 0.018, PLATE, 4), beam([s * 0.46, 0.84, 1.02], [s * 0.66, 1.06, 0.62], 0.012, PLATE, 3));
    P.push(beam([s * 0.2, 0.3, -0.3], [s * 0.34, 1.22, -0.62], 0.016, PLATE, 4), box(0.16, 0.02, 0.02, PLATE, [s * 0.34, 1.12, -0.6]));
    P.push(beam([s * 0.3, -0.1, 0.55], [s * 0.34, -0.22, -0.5], 0.03, RUST, 5), beam([s * 0.34, -0.22, -0.5], [s * 0.1, -0.1, -0.86], 0.03, DARK, 5));
  }
  P.push(part(new THREE.SphereGeometry(0.3, 12, 5, 0, Math.PI * 2, 0, 1.15), BONE, [0.1, 0.62, -0.12], [-0.7, 0, 0.3]), beam([0, 0.3, -0.1], [0.1, 0.5, -0.12], 0.04, PLATE, 5));
  return merge(P);
}
function proboscisGeo() {
  // Nasce na origem e aponta para +z; a ponta fica a 1 m (o comprimento vem da escala).
  const P = [];
  P.push(cyl(0.014, 0.085, 1, BONE, [0, 0, 0.5], [Math.PI / 2, 0, 0], 8));
  for (let i = 0; i < 5; i++) P.push(cyl(0.095 - i * 0.012, 0.095 - i * 0.012, 0.035, i % 2 ? RUST : PLATE, [0, 0, 0.1 + i * 0.16], [Math.PI / 2, 0, 0], 8));
  return merge(P);
}
function eyeGeo() {
  const P = [];
  for (const [x, y, z, r] of [[0.14, 0.04, 1.04, 0.07], [-0.14, 0.04, 1.04, 0.07], [0.07, 0.13, 1.02, 0.038], [-0.07, 0.13, 1.02, 0.038]])
    P.push(part(new THREE.SphereGeometry(r, 8, 6), 0xffffff, [x, y, z]));
  // Filetes de luz entre as placas.
  for (let i = 0; i < 3; i++) P.push(box(0.5 - i * 0.07, 0.016, 0.03, 0xffffff, [0, 0.35 - i * 0.012, 0.23 - i * 0.26], [-0.16, 0, 0]));
  return merge(P);
}
function ribGeo() {
  const P = [];
  for (let i = 0; i < 5; i++) {
    const t = i / 4, r = 0.24 + Math.sin(Math.PI * (0.18 + t * 0.66)) * 0.2;
    P.push(part(new THREE.TorusGeometry(r, 0.045, 5, 14), i % 2 ? RUST : DARK, [0, 0, -0.04 - t * 0.78]));
  }
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
    P.push(beam([Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], [Math.cos(a) * 0.44, Math.sin(a) * 0.44, -0.45], 0.022, PLATE, 4), beam([Math.cos(a) * 0.44, Math.sin(a) * 0.44, -0.45], [0, 0, -1.02], 0.022, PLATE, 4));
  }
  return merge(P);
}

const UP = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m4 = new THREE.Matrix4();
const hip = new THREE.Vector3(), knee = new THREE.Vector3(), foot = new THREE.Vector3(), tip = new THREE.Vector3();
const va = new THREE.Vector3(), vd = new THREE.Vector3(), vs = new THREE.Vector3(), hidden = new THREE.Matrix4().makeScale(0, 0, 0);
function segment(mesh, i, a, b, r) {
  vd.subVectors(b, a);
  const len = vd.length() || 1e-3;
  q.setFromUnitVectors(UP, vd.divideScalar(len));
  mesh.setMatrixAt(i, m4.compose(va.addVectors(a, b).multiplyScalar(0.5), q, vs.set(r, len, r)));
}

export class Creatures {
  constructor(scene, glow) {
    const skin = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x0b151a });
    const body = bodyGeo(), probe = proboscisGeo(), eyes = eyeGeo(), ribs = ribGeo();
    const lit = (color, extra) => new THREE.MeshBasicMaterial({ color, fog: false, ...extra });
    this.pool = Array.from({ length: MAX }, () => {
      const root = new THREE.Group(), torso = new THREE.Group();
      root.add(torso);
      const hull = new THREE.Mesh(body, skin); hull.castShadow = true;
      const beak = new THREE.Mesh(probe, skin); beak.position.set(0, -0.12, 1.0);
      const eye = new THREE.Mesh(eyes, lit(0x8ff2ff));
      const abdomen = new THREE.Group(); abdomen.position.set(0, 0.06, -0.58);
      const cage = new THREE.Mesh(ribs, skin);
      const core = new THREE.Mesh(new THREE.SphereGeometry(0.31, 14, 10), lit(0x1c6a8a));
      core.position.z = -0.45; core.scale.z = 1.45;
      abdomen.add(cage, core);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0x4fc8ff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, opacity: 0.3 }));
      halo.position.set(0, 0.05, -0.9);
      torso.add(hull, beak, eye, abdomen, halo);
      root.visible = false; scene.add(root);
      return { root, torso, beak, eye, abdomen, core, halo };
    });
    const legGeo = new THREE.CylinderGeometry(0.62, 1, 1, 6);
    this.legs = new THREE.InstancedMesh(legGeo, new THREE.MeshLambertMaterial({ color: 0x2a3034, emissive: 0x0e1c22 }), MAX * LEGS * 2);
    // Sem soma de cores: sobre o chão iluminado pelo farol o arco continua azul.
    this.arc = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), lit(0x3fdcff, { transparent: true, depthWrite: false, opacity: 0.95 }), MAX * ARC);
    for (const mesh of [this.legs, this.arc]) {
      mesh.frustumCulled = false;
      for (let i = 0; i < mesh.count; i++) mesh.setMatrixAt(i, hidden);
      scene.add(mesh);
    }
    // Cargas roubadas viajando pelo arco.
    this.motes = Array.from({ length: MAX * 3 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: 0xd8fbff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      s.visible = false; scene.add(s); return s;
    });
    this.active = 0;
    this.points = Array.from({ length: ARC + 1 }, () => new THREE.Vector3());
  }

  // target: de onde a energia sai (o capô da caminhonete ou o jogador a pé).
  // onFoot: a energia sai do jogador, logo abaixo da câmera. O arco então passa por baixo, o bico para
  // mais longe e tudo afina perto do olho, para não cobrir a tela.
  update(dt, list, target, focus, clock, onFoot = false) {
    let legs = false, arcs = false;
    const lift = onFoot ? -0.4 : 0.85;
    const nearEye = (p) => (onFoot ? clamp(Math.hypot(p.x - target.x, p.z - target.z) / 3.5, 0.18, 1) : 1);
    this.pool.forEach((o, i) => {
      const e = list[i];
      o.root.visible = !!e;
      if (!e) {
        for (let k = 0; k < LEGS * 2; k++) this.legs.setMatrixAt(i * LEGS * 2 + k, hidden);
        for (let k = 0; k < ARC; k++) this.arc.setMatrixAt(i * ARC + k, hidden);
        for (let k = 0; k < 3; k++) this.motes[i * 3 + k].visible = false;
        return;
      }
      const vis = (e.vis ||= { phase: e.phase, x: e.x, z: e.z, charge: 0, yaw: Math.atan2(focus.x - e.x, focus.z - e.z), born: 0 });
      const moved = Math.min(1, Math.hypot(e.x - vis.x, e.z - vis.z));
      vis.x = e.x; vis.z = e.z; vis.phase += moved * 3.4;
      vis.born = Math.min(1, vis.born + dt * 1.2);
      const dying = e.dying ? clamp(e.dying, 0, 1) : 0;
      const dist = Math.hypot(focus.x - e.x, focus.z - e.z);
      // Suga a até 13 m, o mesmo alcance que as regras usam.
      const drain = e.dying ? 0 : clamp((13 - dist) / 5, 0, 1);
      vis.charge = clamp(vis.charge + (drain > 0 ? dt * 0.22 : -dt * 0.12), 0, 1);
      const want = Math.atan2(focus.x - e.x, focus.z - e.z);
      vis.yaw += Math.atan2(Math.sin(want - vis.yaw), Math.cos(want - vis.yaw)) * Math.min(1, dt * 5);

      const ground = heightAt(e.x, e.z);
      const scale = 1.02 * (0.4 + 0.6 * vis.born) * (dying > 0.6 ? 1 - (dying - 0.6) / 0.4 : 1);
      o.root.position.set(e.x, ground, e.z);
      o.root.rotation.y = vis.yaw;
      o.root.scale.setScalar(Math.max(0.001, scale));
      const bob = Math.sin(clock * 3 + e.phase) * 0.05 + Math.abs(Math.sin(vis.phase)) * 0.06 * Math.min(1, moved * 20);
      // Morrendo, o corpo desaba; sugando, ele se inclina para frente.
      o.torso.position.y = lerp(HIP + bob - drain * 0.22, 0.3, Math.min(1, dying * 2.2));
      o.torso.rotation.set(drain * 0.2 + dying * 0.5, 0, dying * 0.9);

      // O bico estica até o alvo quando está perto.
      const reach = lerp(1.05, clamp((dist - (onFoot ? 2.4 : 1)) / scale - 1, 1.05, 2.3), drain);
      o.beak.scale.set(1, 1, reach);
      o.beak.rotation.x = lerp(0.6, 0.34, drain) + Math.sin(clock * 11 + e.phase) * 0.02;

      const pulse = 0.5 + 0.5 * Math.sin(clock * (4 + drain * 10) + e.phase);
      o.abdomen.scale.setScalar(1 + vis.charge * 0.34 + pulse * 0.04 * drain);
      o.abdomen.rotation.x = -0.12 - vis.charge * 0.1 + Math.sin(clock * 2 + e.phase) * 0.05;
      o.core.material.color.setRGB(0.012 + vis.charge * 0.5, 0.14 + vis.charge * 0.66 + pulse * 0.1, 0.25 + vis.charge * 0.7 + pulse * 0.12);
      o.eye.material.color.setHex(drain > 0.2 ? 0xff5a3c : 0x8ff2ff);
      o.halo.scale.setScalar(2.2 + vis.charge * 1.6 + dying * 5);
      o.halo.material.opacity = (0.16 + vis.charge * 0.28 + dying * 0.6) * (1 - dying * dying);

      // Patas: joelhos altos, passada em trípode, pés sempre no chão.
      const c = Math.cos(vis.yaw), s = Math.sin(vis.yaw);
      const world = (v, lx, ly, lz) => v.set(e.x + (lx * c + lz * s) * scale, ly, e.z + (-lx * s + lz * c) * scale);
      for (let k = 0; k < LEGS; k++) {
        const side = k < 3 ? 1 : -1, row = k % 3, gait = vis.phase + ((k + (k < 3 ? 0 : 1)) % 2) * Math.PI;
        const lz = [0.42, 0.04, -0.34][row];
        const fx = side * [1.35, 1.7, 1.45][row] * (1 + dying * 0.4), fz = [1.15, 0.05, -1.25][row] + Math.sin(gait) * 0.3;
        const lift = Math.max(0, Math.cos(gait)) * 0.3 * Math.min(1, moved * 30);
        world(hip, side * 0.3, ground + o.torso.position.y * scale - 0.05, lz);
        world(foot, fx, 0, fz);
        foot.y = heightAt(foot.x, foot.z) + lift;
        world(knee, side * 0.3 + (fx - side * 0.3) * 0.56, 0, lz + (fz - lz) * 0.56);
        knee.y = ground + lerp(HIP + 0.78, 0.25, dying) * scale + lift * 0.5;
        const n = i * LEGS * 2 + k * 2;
        segment(this.legs, n, hip, knee, 0.075 * scale);
        segment(this.legs, n + 1, knee, foot, 0.052 * scale);
      }
      legs = true;

      // Arco de energia do alvo até a ponta do bico.
      o.root.updateMatrixWorld(true);
      o.beak.localToWorld(tip.set(0, 0, 1));
      const show = drain > 0.05;
      for (let k = 0; k <= ARC; k++) {
        const t = k / ARC, sag = Math.sin(Math.PI * t);
        this.points[k].lerpVectors(target, tip, t);
        this.points[k].y += sag * lift; // por cima da caçamba e do capô; por baixo do olho a pé
        if (k && k < ARC) this.points[k].add(va.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.55 * sag));
      }
      for (let k = 0; k < ARC; k++) {
        if (show) segment(this.arc, i * ARC + k, this.points[k], this.points[k + 1], (0.026 + drain * 0.028) * nearEye(this.points[k]));
        else this.arc.setMatrixAt(i * ARC + k, hidden);
      }
      for (let k = 0; k < 3; k++) {
        const mote = this.motes[i * 3 + k];
        mote.visible = show || (dying > 0 && dying < 1);
        if (show) {
          const t = (clock * 1.5 + k / 3) % 1;
          mote.position.lerpVectors(target, tip, t); mote.position.y += Math.sin(Math.PI * t) * lift;
          mote.scale.setScalar(0.55 * drain * nearEye(mote.position) ** 2);
        } else if (mote.visible) {
          const a = k * 2.1 + e.phase;
          mote.position.set(e.x + Math.cos(a) * dying * 2.4, ground + 1.3 - dying * dying * 2 + k * 0.2, e.z + Math.sin(a) * dying * 2.4);
          mote.scale.setScalar(0.7 * (1 - dying));
        }
      }
      arcs ||= show;
    });
    this.legs.instanceMatrix.needsUpdate = true;
    this.arc.instanceMatrix.needsUpdate = true;
    this.active = list.length;
    return { legs, arcs };
  }
}
