// Locais: torres, acampamento, postos, ruínas, carcaças, antena e rede de postes.
import * as THREE from 'three';
import { box, rbox, cyl, beam, part, merge } from './geo.js';
import { SITES, layoutOf, wrecks, ROADS, heightAt, normalAt } from './map.js';
import { rng } from '../core/util.js';

const STEEL = 0x8b9094, DARK = 0x2b2d30, RUST = 0x7a4229, CONC = 0x8d857a, WHITE = 0xcfc8bb, RED = 0xa8382a, CANVAS = 0x55604a, TEAL = 0x2f5a5c, OCHRE = 0xa36a2c;

const builders = {
  container(P, R) {
    const col = R() < 0.5 ? TEAL : OCHRE;
    P.push(box(6, 2.6, 2.5, col, [0, 1.3, 0]));
    for (let x = -2.8; x <= 2.81; x += 0.4) for (const z of [-1.27, 1.27]) P.push(box(0.16, 2.3, 0.07, col, [x, 1.3, z]));
    for (const x of [-3, 3]) for (const z of [-1.25, 1.25]) P.push(box(0.2, 2.7, 0.2, DARK, [x, 1.35, z]));
    P.push(box(6.1, 0.14, 2.6, DARK, [0, 2.66, 0]), box(0.08, 2.1, 1.1, DARK, [3.04, 1.1, 0]));
  },
  tank(P) {
    for (const x of [-1.6, 1.6]) P.push(box(0.3, 1.4, 1.8, DARK, [x, 0.7, 0]));
    P.push(cyl(1.25, 1.25, 4.4, WHITE, [0, 2.2, 0], [0, 0, Math.PI / 2], 18));
    for (const x of [-2.2, -0.7, 0.7, 2.2]) P.push(cyl(1.29, 1.29, 0.12, RUST, [x, 2.2, 0], [0, 0, Math.PI / 2], 18));
    P.push(cyl(0.3, 0.3, 0.3, DARK, [0.6, 3.5, 0]), beam([2.3, 0, 0.9], [2.3, 2.2, 0.9], 0.07, RUST));
  },
  tent(P) {
    const s = new THREE.Shape(); s.moveTo(-2.3, 0); s.lineTo(-1.9, 1.5); s.lineTo(0, 2.5); s.lineTo(1.9, 1.5); s.lineTo(2.3, 0); s.closePath();
    P.push(part(new THREE.ExtrudeGeometry(s, { depth: 4, bevelEnabled: false }), CANVAS, [0, 0, -2]));
    P.push(box(1.1, 1.7, 0.05, DARK, [0, 0.85, 2.02]));
    for (const x of [-2.9, 2.9]) for (const z of [-2, 2]) P.push(beam([x * 0.66, 1.5, z], [x, 0, z], 0.025, DARK));
    P.push(box(0.9, 0.7, 0.7, 0x4a4f38, [3, 0.35, 0.3]), box(0.7, 0.55, 0.6, OCHRE, [3.1, 0.98, 0.3], [0, 0.3, 0]));
  },
  mast(P) {
    P.push(beam([0, 0, 0], [0, 9, 0], 0.12, STEEL, 8), box(1.4, 0.5, 0.3, DARK, [0, 9, 0]));
    for (const x of [-0.5, 0, 0.5]) P.push(box(0.32, 0.32, 0.08, 0xfff1c4, [x, 9, 0.17]));
    for (const a of [0, 2.1, 4.2]) P.push(beam([0, 6, 0], [Math.cos(a) * 3, 0, Math.sin(a) * 3], 0.025, DARK));
  },
  bench(P) {
    P.push(box(2.6, 0.12, 1, 0x6b4f34, [0, 0.95, 0]));
    for (const x of [-1.2, 1.2]) for (const z of [-0.4, 0.4]) P.push(box(0.1, 0.9, 0.1, DARK, [x, 0.45, z]));
    P.push(box(2.6, 1.3, 0.08, DARK, [0, 1.65, -0.48]), box(0.8, 0.4, 0.45, RED, [-0.6, 1.22, 0]), cyl(0.18, 0.18, 0.4, STEEL, [0.7, 1.21, 0.1]));
    for (let i = 0; i < 5; i++) P.push(box(0.09, 0.6, 0.04, STEEL, [-0.9 + i * 0.45, 1.75, -0.43], [0, 0, 0.3 - i * 0.14]));
  },
  pump(P) {
    P.push(box(1.1, 0.2, 0.8, CONC, [0, 0.1, 0]), rbox(0.75, 1.5, 0.5, 0.08, RED, [0, 0.95, 0]), box(0.5, 0.35, 0.04, WHITE, [0, 1.35, 0.26]), rbox(0.85, 0.22, 0.6, 0.08, WHITE, [0, 1.8, 0]));
    P.push(beam([0.4, 1.2, 0], [0.75, 0.6, 0.1], 0.04, DARK), beam([0.75, 0.6, 0.1], [0.45, 0.9, 0.3], 0.04, DARK));
  },
  hut(P) {
    P.push(box(4.2, 2.6, 3.4, CONC, [0, 1.3, 0]), box(4.6, 0.22, 3.9, DARK, [0, 2.72, 0], [0.06, 0, 0]));
    P.push(box(1, 1.9, 0.08, RUST, [-0.8, 0.95, 1.72]), box(1.1, 0.7, 0.08, 0x10161c, [1, 1.6, 1.72]), box(0.8, 0.5, 0.6, STEEL, [1.6, 2.98, -0.4]));
    P.push(beam([-1.6, 2.8, -1], [-1.6, 4.6, -1], 0.04, DARK));
  },
  console(P) {
    P.push(box(0.8, 1.05, 0.5, DARK, [0, 0.52, 0]), box(0.9, 0.55, 0.14, STEEL, [0, 1.28, -0.02], [-0.45, 0, 0]));
    P.push(box(0.55, 0.3, 0.03, 0xffb23a, [-0.1, 1.31, 0.07], [-0.45, 0, 0]));
    for (let i = 0; i < 3; i++) P.push(box(0.07, 0.07, 0.07, i ? STEEL : RED, [0.3, 1.18 + i * 0.11, 0.13 - i * 0.05]));
  },
  ruin(P, R) {
    for (let i = -3; i <= 3; i++) {
      P.push(box(1.22, 1.2 + R() * 2.6, 0.4, CONC, [i * 1.2, (1.2 + R()) / 2, -3]));
      if (i < 1) P.push(box(0.4, 0.8 + R() * 2.4, 1.22, CONC, [-3.9, 0.9, i * 1.2 + 1]));
    }
    for (let i = 0; i < 16; i++) P.push(box(0.3 + R(), 0.2 + R() * 0.4, 0.3 + R() * 0.8, R() < 0.3 ? RUST : CONC, [R() * 7 - 3.5, 0.15, R() * 5 - 2], [R(), R() * 3, R() * 0.5]));
    P.push(beam([-3.6, 3.6, -3], [1.5, 2.2, 0], 0.09, RUST), beam([3.6, 0, 1], [3.6, 4.2, 1], 0.12, RUST), box(3.4, 1.1, 0.14, TEAL, [2.4, 3.8, 1], [0, 0, -0.08]));
  },
  dish(P) {
    P.push(cyl(3.4, 4.4, 3, CONC, [0, 1.5, 0], [0, 0, 0], 20), box(2.4, 2.4, 2.4, STEEL, [0, 4.2, 0]));
    for (const x of [-2.4, 2.4]) P.push(beam([x * 0.4, 4, 0], [x, 10, 0], 0.4, STEEL, 8));
    const prof = []; for (let i = 0; i <= 10; i++) { const r = i * 0.95; prof.push(new THREE.Vector2(r, r * r * 0.042)); }
    const tilt = [0.75, 0, 0], at = [0, 10.4, 0];
    const bowl = new THREE.LatheGeometry(prof, 32);
    P.push(part(bowl, WHITE, at, tilt));
    const back = new THREE.LatheGeometry(prof.slice().reverse(), 32); back.translate(0, -0.18, 0);
    P.push(part(back, STEEL, at, tilt));
    const o = new THREE.Euler(...tilt), v = (x, y, z) => new THREE.Vector3(x, y, z).applyEuler(o).add(new THREE.Vector3(...at)).toArray();
    for (const a of [0, 2.1, 4.2]) P.push(beam(v(Math.cos(a) * 8, 2.7, Math.sin(a) * 8), v(0, 7.4, 0), 0.1, DARK));
    P.push(part(new THREE.SphereGeometry(0.55, 10, 8), RED, v(0, 7.4, 0)));
  },
  tower(P) {
    const H = 34, w = (y) => 2.6 - (y / H) * 2.1, legs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let y = 0, i = 0; y < H; y += 3.4, i++) {
      const col = i % 2 ? WHITE : RED, a = w(y), b = w(y + 3.4);
      legs.forEach(([x, z], k) => {
        const [nx, nz] = legs[(k + 1) % 4];
        P.push(beam([x * a, y, z * a], [x * b, y + 3.4, z * b], 0.12, col));
        P.push(beam([x * b, y + 3.4, z * b], [nx * b, y + 3.4, nz * b], 0.05, col, 3));
        P.push(beam([x * a, y, z * a], [nx * b, y + 3.4, nz * b], 0.045, col, 3));
      });
    }
    P.push(beam([0, H, 0], [0, H + 5, 0], 0.09, STEEL));
    for (const [y, a] of [[H - 2, 0], [H - 5, 2.2], [H - 9, 4.1]]) {
      P.push(cyl(0.9, 0.9, 0.3, WHITE, [Math.cos(a) * 1.1, y, Math.sin(a) * 1.1], [0, -a, Math.PI / 2], 14));
      P.push(box(0.2, 1.8, 0.45, STEEL, [Math.cos(a + 1.6) * 0.9, y, Math.sin(a + 1.6) * 0.9], [0, -a, 0]));
    }
    P.push(box(5.8, 0.4, 5.8, CONC, [0, 0.1, 0]));
  },
};

export function buildStructures(scene) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const R = rng(4242), beacons = {}, groups = [];
  const beaconGeo = new THREE.SphereGeometry(0.45, 10, 8);
  const addSite = (id, s) => {
    const P = [];
    for (const [kind, dx, dz, a] of layoutOf(id)) {
      const local = [];
      builders[kind](local, R);
      const m = new THREE.Matrix4().makeRotationY(a).setPosition(s.x + dx, heightAt(s.x + dx, s.z + dz), s.z + dz);
      local.forEach((g) => { g.applyMatrix4(m); P.push(g); });
    }
    const mesh = new THREE.Mesh(merge(P), mat);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
    scene.add(mesh); groups.push({ mesh, x: s.x, z: s.z, far: id[0] === 't' || id === 'mother' ? 2600 : 700 });
    if (s.tower !== undefined || id === 'mother') {
      const lamp = new THREE.Mesh(beaconGeo, new THREE.MeshBasicMaterial({ color: 0xff3b24, fog: false }));
      // A luz fica no alto da própria estrutura, onde quer que ela tenha sido posta.
      const [, lx, lz] = layoutOf(id).find((i) => i[0] === (id === 'mother' ? 'dish' : 'tower'));
      lamp.position.set(s.x + lx, heightAt(s.x + lx, s.z + lz) + (id === 'mother' ? 22 : 39.4), s.z + lz);
      scene.add(lamp); beacons[id] = lamp;
    }
  };
  for (const [id, s] of Object.entries(SITES)) addSite(id, s);

  // Carcaças (cada uma vira parte de uma malha por quadrante).
  const quads = [[], [], [], []];
  for (const w of wrecks) {
    const P = [], paint = [0x6e4636, 0x5f4a3b, 0x57564f, 0x645836][w.id % 4];
    const GLASS = 0x11161a, BLOTCH = 0x452a1c, PRIMER = 0x7d766a;
    P.push(rbox(1.9, 0.6, 4.1, 0.18, paint, [0, 0.55, 0]), rbox(1.8, 0.75, 1.6, 0.25, paint, [0, 1.15, -0.2]));
    // Vidros: faixas um pouco maiores que a cabine para aparecerem dos quatro lados.
    for (const z of [-0.56, 0.16]) P.push(box(1.83, 0.34, 0.6, GLASS, [0, 1.24, z]));
    P.push(box(1.42, 0.34, 1.63, GLASS, [0, 1.24, -0.2]));
    P.push(box(1.85, 0.1, 1.62, paint, [0, 1.52, -0.2]), box(1.5, 0.08, 1.2, PRIMER, [0.15, 1.05, 1.5], [-0.5, 0.12, 0]));
    // Para-choques, grade, faróis quebrados, caixas de roda, portas e ferrugem.
    P.push(box(2.0, 0.18, 0.16, DARK, [0, 0.42, 2.08]), box(2.0, 0.18, 0.16, DARK, [0.05, 0.36, -2.08], [0, 0.04, 0.07]), box(1.0, 0.24, 0.05, DARK, [0, 0.64, 2.06]));
    for (const x of [-0.7, 0.7]) P.push(box(0.26, 0.18, 0.05, x < 0 ? GLASS : PRIMER, [x, 0.66, 2.06]));
    for (const x of [-0.955, 0.955]) {
      for (const z of [-1.35, 1.35]) P.push(box(0.04, 0.34, 1.02, DARK, [x, 0.47, z]));
      for (const z of [-0.82, -0.02, 0.68]) P.push(box(0.02, 0.46, 0.03, DARK, [x, 0.62, z]));
    }
    for (let i = 0; i < 9; i++) {
      const side = i % 2 ? 0.958 : -0.958;
      P.push(box(0.012, 0.08 + R() * 0.2, 0.12 + R() * 0.45, BLOTCH, [side, 0.42 + R() * 0.32, R() * 2.6 - 1.3], [R() * 0.5 - 0.25, 0, 0]));
      if (i < 5) P.push(box(0.14 + R() * 0.45, 0.012, 0.12 + R() * 0.4, BLOTCH, [R() * 1.3 - 0.65, 1.575, R() * 1.1 - 0.75], [0, R() * 3, 0]));
    }
    for (const [x, z] of [[0.95, 1.35], [-0.95, 1.35], [-0.95, -1.35]]) P.push(cyl(0.42, 0.42, 0.32, DARK, [x, 0.36, z], [0, 0, Math.PI / 2], 12), cyl(0.2, 0.2, 0.34, PRIMER, [x, 0.36, z], [0, 0, Math.PI / 2], 8));
    P.push(cyl(0.42, 0.42, 0.3, DARK, [1.7, 0.18, -2], [0.1, 0, 0.15], 12), box(0.9, 0.5, 0.7, OCHRE, [-1.6, 0.25, 1.9], [0, 0.6, 0]));
    const n = normalAt(w.x, w.z);
    const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...n));
    const rot = tilt.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, w.a, (R() - 0.5) * 0.14)));
    const m = new THREE.Matrix4().compose(new THREE.Vector3(w.x, heightAt(w.x, w.z) - 0.08, w.z), rot, new THREE.Vector3(1, 1, 1));
    P.forEach((g) => { g.applyMatrix4(m); quads[(w.x > 0) + 2 * (w.z > 0)].push(g); });
  }
  for (const q of quads) if (q.length) { const mesh = new THREE.Mesh(merge(q), mat); mesh.castShadow = true; scene.add(mesh); }

  // Linha de postes acompanhando a estrada do basalto.
  const poles = [];
  const road = ROADS[2];
  let prev = null;
  for (let i = 12; i < road.length - 6; i += 14) {
    const [x, z] = road[i], [x2, z2] = road[i + 1];
    const l = Math.hypot(x2 - x, z2 - z) || 1, px = x - ((z2 - z) / l) * 11, pz = z + ((x2 - x) / l) * 11;
    const y = heightAt(px, pz), top = [px, y + 9, pz];
    poles.push(beam([px, y - 0.3, pz], top, 0.16, 0x4a3a2c, 6), box(2.2, 0.14, 0.14, DARK, [px, y + 8.7, pz], [0, Math.atan2(x2 - x, z2 - z), 0]));
    if (prev && Math.hypot(prev[0] - px, prev[2] - pz) < 70) {
      const mid = [(prev[0] + px) / 2, (prev[1] + top[1]) / 2 - 1, (prev[2] + pz) / 2];
      poles.push(beam(prev, mid, 0.02, DARK, 3), beam(mid, top, 0.02, DARK, 3));
    }
    prev = top;
  }
  scene.add(new THREE.Mesh(merge(poles), mat));

  return {
    beacons,
    meshes: groups.map((g) => g.mesh),
    update(x, z, towers, clock) {
      for (const g of groups) g.mesh.visible = Math.hypot(g.x - x, g.z - z) < g.far;
      for (const [id, lamp] of Object.entries(beacons)) {
        const on = id === 'mother' ? towers.every(Boolean) : towers[SITES[id].tower];
        lamp.material.color.setHex(on ? 0x52ffc8 : 0xff3b24);
        lamp.scale.setScalar(on ? 1.25 : (clock % 2 < 1.2 ? 1 : 0.35));
      }
    },
  };
}
