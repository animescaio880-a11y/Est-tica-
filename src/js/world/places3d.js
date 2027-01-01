// Desenho das casas, ruínas, sensores e itens de missão. Cada local vira uma malha só.
import * as THREE from 'three';
import { box, cyl, beam, part, merge } from './geo.js';
import { PLACES, HOUSE, RUIN, SENSORS, toWorld } from './places.js';
import { heightAt } from './map.js';
import { rng, noise, smooth } from '../core/util.js';
import { PARTS, partSpot, generatorSpot, pickupSpot, dropSpot } from '../game/missions.js';

const DARK = 0x262829, STEEL = 0x8b9094, RUST = 0x74412a, CONC = 0x8d867c, WOOD = 0x4a382a, WOOD2 = 0x6b533a,
  PAPER = 0xe9e1cc, BRICK = 0x8a4a35, CLOTH = 0x6d3b32, TIN = 0x747a76, OLIVE = 0x56604a;

// Sujeira junto ao chão e variação de tom, para nada ficar com cara de plástico liso.
function grime(list) {
  for (const g of list) {
    const p = g.attributes.position, c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const k = (0.66 + 0.34 * smooth(0, 1.4, y)) * (0.84 + 0.32 * noise(p.getX(i) * 0.8 + 3, (p.getZ(i) + y) * 0.8));
      c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
    }
  }
  return list;
}

// Ponto e ângulo ao longo de uma parede.
function along([x1, z1, x2, z2]) {
  const L = Math.hypot(x2 - x1, z2 - z1), dx = (x2 - x1) / L, dz = (z2 - z1) / L;
  const mx = (x1 + x2) / 2, mz = (z1 + z2) / 2;
  return { L, ry: Math.atan2(-dz, dx), at: (u, y, off = 0) => [mx + dx * u - dz * off, y, mz + dz * u + dx * off] };
}

function houseWall(P, R, seg, color, burnt) {
  const { L, ry, at } = along(seg), h = 2.75, T = 0.3;
  const wall = (u, y, w, hh, col = color) => P.push(box(w, hh, T, col, at(u, y), [0, ry, 0]));
  if (seg[4]) {
    const ww = 1.15, side = (L - ww) / 2;
    for (const s of [-1, 1]) wall(s * (ww / 2 + side / 2), h / 2, side, h);
    wall(0, 0.5, ww, 1);
    wall(0, (2.05 + h) / 2, ww, h - 2.05);
    for (const y of [1, 2.05]) P.push(box(ww + 0.18, 0.09, T + 0.1, WOOD, at(0, y), [0, ry, 0]));
    for (const u of [-ww / 2, ww / 2, 0]) P.push(box(0.07, 1.05, u ? T + 0.06 : 0.05, WOOD, at(u, 1.52), [0, ry, 0]));
    if (R() < 0.45) for (const [y, a] of [[1.35, 0.22], [1.72, -0.14]]) P.push(box(ww + 0.35, 0.14, 0.05, WOOD2, at(0, y, T / 2 + 0.05), [0, ry, a]));
  } else wall(0, h / 2, L, h);
  // Reboco caído mostrando tijolo, rachaduras e rodapé.
  for (let i = 0; i < 3; i++) {
    const u = (R() - 0.5) * (L - 0.9), y = R() < 0.5 ? 0.3 + R() * 0.35 : 2.25 + R() * 0.3;
    for (let k = 0; k < 5; k++) P.push(box(0.24, 0.09, T + 0.012, BRICK, at(u + (k % 3) * 0.26 - 0.26 + (k > 2 ? 0.13 : 0), y + (k > 2 ? 0.11 : 0)), [0, ry, 0]));
  }
  for (const off of [T / 2 + 0.006, -T / 2 - 0.006]) {
    let u = (R() - 0.5) * (L - 1), y = h - 0.05;
    for (let k = 0; k < 4; k++) {
      const nu = u + (R() - 0.5) * 0.35, ny = y - 0.14 - R() * 0.16;
      if (!seg[4] || Math.abs(nu) > 0.75) P.push(beam(at(u, y, off), at(nu, ny, off), 0.012, DARK, 3));
      u = nu; y = ny;
    }
  }
  if (burnt) for (let i = 0; i < 6; i++) P.push(box(0.5 + R() * 0.7, 0.4 + R() * 0.8, T + 0.014, 0x2a231d, at((R() - 0.5) * (L - 1), 2.2 + R() * 0.3), [0, ry, 0]));
}

function table(P, x, z, w = 1.3, d = 0.8, y = 0.8) {
  P.push(box(w, 0.08, d, WOOD2, [x, y, z]));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) P.push(box(0.08, y, 0.08, WOOD, [x + sx * (w / 2 - 0.08), y / 2, z + sz * (d / 2 - 0.08)]));
}

function house(P, R, id) {
  const burnt = id === 'h_fazenda';
  const color = { h_sobral: 0xa7957a, h_operadora: 0x879089, h_mecanico: 0x97795a, h_fazenda: 0x7d6a5a, h_represa: 0x928878 }[id];
  P.push(box(9.4, 0.14, 7.4, 0x6f665a, [0, 0.03, 0]));
  for (let x = -4.2; x < 4.4; x += 0.6) P.push(box(0.55, 0.03, 6.8, R() < 0.2 ? DARK : WOOD, [x, 0.11, 0]));
  for (const w of HOUSE.walls) houseWall(P, R, w, color, burnt);

  // Vão da porta: verga, batentes e a folha pendurada.
  P.push(box(2.3, 0.5, 0.3, color, [0, 2.5, 3.5]), box(2.45, 0.1, 0.4, WOOD, [0, 2.25, 3.5]));
  for (const x of [-1.12, 1.12]) P.push(box(0.12, 2.25, 0.4, WOOD, [x, 1.12, 3.5]));
  P.push(box(1.05, 2.1, 0.07, WOOD2, [-0.93, 1.1, 2.99], [0, 1.33, 0.05]), box(0.08, 0.08, 0.13, STEEL, [-0.82, 1.1, 2.55]));

  // Oitões e telhado de zinco com folhas faltando: o céu aparece por dentro.
  const tri = new THREE.Shape(); tri.moveTo(-3.5, 0); tri.lineTo(3.5, 0); tri.lineTo(0, 1.45); tri.closePath();
  const gable = new THREE.ExtrudeGeometry(tri, { depth: 0.3, bevelEnabled: false });
  P.push(part(gable, color, [-4.65, 2.75, 0], [0, Math.PI / 2, 0]));
  if (!burnt) P.push(part(gable, color, [4.35, 2.75, 0], [0, Math.PI / 2, 0]));
  const ang = 0.388;
  for (const side of [1, -1]) {
    for (let i = 0; i < 8; i++) {
      const x = -4.3 + i * 1.23;
      P.push(box(0.1, 0.12, 4.15, WOOD, [x - 0.6, 3.47, side * 1.9], [side * ang, 0, 0]));
      if (R() < (burnt ? 0.55 : side > 0 ? 0.3 : 0.14)) continue;
      const col = R() < 0.35 ? RUST : TIN, sag = R() < 0.15 ? 0.09 : 0;
      P.push(box(1.21, 0.035, 4.2, col, [x, 3.56 - sag, side * 1.9], [side * ang, 0, sag]));
      for (const dx of [-0.4, 0, 0.4]) P.push(box(0.09, 0.05, 4.2, col, [x + dx, 3.6 - sag, side * 1.9], [side * ang, 0, sag]));
    }
  }
  P.push(box(9.9, 0.14, 0.14, WOOD, [0, 4.25, 0]), box(0.6, 2, 0.6, BRICK, [-3, 4, -1.6]), box(0.75, 0.14, 0.75, DARK, [-3, 5.05, -1.6]));

  // Varanda torta.
  P.push(beam([-2.4, 0, 5], [-2.4, 2.35, 5], 0.08, WOOD, 6), beam([2.7, 0, 5.1], [2.35, 2.2, 4.9], 0.08, WOOD, 6));
  P.push(box(5.6, 0.07, 1.8, burnt ? DARK : WOOD2, [0, 2.45, 4.35], [0.14, 0, -0.025]));

  // Móveis.
  table(P, -2.6, -2.3);
  P.push(box(0.5, 0.06, 0.5, WOOD2, [-1.6, 0.34, -1.6], [0.1, 0.5, 1.45]), box(0.06, 0.55, 0.5, WOOD2, [-1.35, 0.3, -1.5], [0.1, 0.5, 1.45]));
  for (const x of [3.0, 4.15]) P.push(box(0.07, 1.8, 0.4, WOOD, [x, 0.9, -3.05]));
  for (const y of [0.55, 1.1, 1.65]) P.push(box(1.2, 0.05, 0.4, WOOD2, [3.58, y, -3.05]));
  for (let i = 0; i < 8; i++) P.push(cyl(0.08, 0.08, 0.2, i % 3 ? TIN : RUST, [3.15 + (i % 4) * 0.28, i < 4 ? 0.68 : 1.23, -3.05], [0, 0, 0], 8));
  P.push(box(0.7, 0.5, 0.7, WOOD2, [3.4, 0.36, -2.2], [0, 0.2, 0]));
  P.push(box(1.1, 0.22, 2, 0x8c8272, [3.4, 0.48, 1.4]), box(1.15, 0.12, 2.05, RUST, [3.4, 0.32, 1.4]), box(1.02, 0.08, 1.1, CLOTH, [3.4, 0.63, 1.8], [0, 0.04, 0]));
  for (let i = 0; i < 5; i++) P.push(box(0.05, 0.6, 0.05, RUST, [2.92 + i * 0.24, 0.65, 0.36]));
  P.push(box(0.75, 0.9, 0.6, DARK, [-3.7, 0.55, 2.5]), cyl(0.09, 0.09, 2.6, DARK, [-3.7, 2.2, 2.5], [0, 0, 0], 8), cyl(0.16, 0.14, 0.14, STEEL, [-3.8, 1.07, 2.4], [0, 0, 0], 10));
  P.push(box(2.6, 0.02, 1.7, CLOTH, [-0.4, 0.135, -0.6], [0, 0.12, 0]), box(2.2, 0.022, 1.3, 0x4d2c27, [-0.4, 0.138, -0.6], [0, 0.12, 0]));
  P.push(box(0.55, 0.7, 0.02, PAPER, [0.9, 1.6, -3.34]), box(0.57, 0.16, 0.03, BRICK, [0.9, 1.9, -3.33]));
  for (const [x, y, a] of [[-0.9, 1.7, 0.05], [-0.2, 1.55, -0.12]]) P.push(box(0.46, 0.36, 0.04, DARK, [x, y, -3.33], [0, 0, a]), box(0.36, 0.26, 0.05, 0x8d8573, [x, y, -3.325], [0, 0, a]));

  // Quintal.
  P.push(cyl(0.42, 0.42, 1.05, RUST, [5.5, 0.52, -2.2]), cyl(0.44, 0.44, 0.06, DARK, [5.5, 0.75, -2.2]));
  P.push(part(new THREE.TorusGeometry(0.42, 0.16, 8, 18), DARK, [-5.6, 0.16, 2.6], [Math.PI / 2, 0, 0]));
  let prev = null;
  for (let x = -8; x <= 8.01; x += 1.6) {
    if (Math.abs(x) < 2) { prev = null; continue; }
    const hh = 0.6 + R() * 0.55, top = [x + (R() - 0.5) * 0.3, hh, 8.2];
    P.push(beam([x, -0.1, 8.2], top, 0.07, WOOD, 5));
    if (prev && R() < 0.7) P.push(beam([prev[0], prev[1] * 0.75, 8.2], [top[0], top[1] * 0.75, 8.2], 0.04, WOOD2, 4));
    prev = top;
  }
  for (let i = 0; i < 24; i++) {
    const x = (R() - 0.5) * 15, z = (R() - 0.5) * 12;
    if (Math.abs(x) < 4.8 && Math.abs(z) < 3.8) continue;
    P.push(box(0.15 + R() * 0.7, 0.04 + R() * 0.1, 0.1 + R() * 0.25, R() < 0.4 ? TIN : R() < 0.5 ? BRICK : WOOD, [x, 0.06, z], [R() * 0.3, R() * 3, R() * 0.3]));
  }
  if (PLACES[id].tank) {
    for (const x of [-0.7, 0.7]) for (const z of [-0.7, 0.7]) P.push(beam([-6.6 + x, 0, -2 + z], [-6.6 + x * 0.8, 2.6, -2 + z * 0.8], 0.08, WOOD, 6));
    P.push(box(1.9, 0.1, 1.9, WOOD2, [-6.6, 2.65, -2]), cyl(0.85, 0.85, 1.5, TIN, [-6.6, 3.45, -2], [0, 0, 0], 16), cyl(0.05, 0.9, 0.35, RUST, [-6.6, 4.35, -2], [0, 0, 0], 16));
    for (const y of [2.95, 3.95]) P.push(cyl(0.87, 0.87, 0.07, RUST, [-6.6, y, -2], [0, 0, 0], 16));
  }

  // Cada casa conta quem morou nela.
  if (id === 'h_operadora') {
    P.push(box(0.6, 0.34, 0.3, DARK, [-3, 1.02, -2.5]), box(0.3, 0.14, 0.02, 0xffb23a, [-3.1, 1.06, -2.34]), beam([-2.75, 1.18, -2.55], [-2.5, 2.1, -2.7], 0.012, STEEL, 4));
    for (const x of [-2.86, -2.74]) P.push(cyl(0.035, 0.035, 0.05, STEEL, [x, 0.98, -2.33], [Math.PI / 2, 0, 0], 8));
    P.push(part(new THREE.TorusGeometry(0.14, 0.025, 6, 14, Math.PI), DARK, [-2.15, 0.9, -2.5], [0, 0.3, 0]));
    P.push(beam([4.2, 2.6, -3.2], [6, 6.4, -4.4], 0.05, STEEL, 6), box(1.6, 0.05, 0.05, STEEL, [5.7, 5.8, -4.2], [0, 0.6, 0]));
  }
  if (id === 'h_mecanico') {
    table(P, 0.4, -2.9, 2.2, 0.7, 0.95);
    for (let i = 0; i < 6; i++) P.push(box(0.08, 0.04, 0.45, STEEL, [-0.4 + i * 0.3, 1.02, -2.9], [0, (R() - 0.5) * 0.9, 0]));
    for (let i = 0; i < 3; i++) P.push(box(0.36, 0.3, 0.24, DARK, [-0.6 + i * 0.5, 0.27, -2.3], [0, R(), 0]), box(0.08, 0.06, 0.08, i % 2 ? BRICK : STEEL, [-0.7 + i * 0.5, 0.45, -2.3]));
    for (let i = 0; i < 3; i++) P.push(part(new THREE.TorusGeometry(0.4, 0.17, 8, 16), DARK, [-6, 0.18 + i * 0.34, -0.8], [Math.PI / 2, 0, i]));
  }
  if (burnt) for (let i = 0; i < 6; i++) P.push(beam([(R() - 0.5) * 8, 3 + R(), (R() - 0.5) * 2], [(R() - 0.5) * 8, 0.2, (R() - 0.5) * 6], 0.08, 0x1d1814, 5));
}

function station(P, kind, x, z) {
  if (kind === 'breakers') {
    P.push(box(1.5, 1.7, 0.35, OLIVE, [x, 1.15, z]), box(1.38, 1.56, 0.04, DARK, [x, 1.15, z + 0.18]));
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) P.push(box(0.24, 0.3, 0.08, STEEL, [x - 0.4 + c * 0.4, 1.65 - r * 0.46, z + 0.22]), box(0.07, 0.14, 0.09, (r + c) % 2 ? BRICK : DARK, [x - 0.4 + c * 0.4, 1.69 - r * 0.46, z + 0.27], [-0.4, 0, 0]));
    P.push(box(0.7, 1.7, 0.05, OLIVE, [x - 1.07, 1.15, z + 0.42], [0, 1.0, 0]));
  } else if (kind === 'code') {
    P.push(box(1.3, 1.4, 0.8, 0x34393b, [x, 0.75, z]), box(1.1, 1.2, 0.05, 0x454b4e, [x, 0.75, z + 0.42]));
    P.push(cyl(0.24, 0.24, 0.1, STEEL, [x - 0.2, 0.85, z + 0.48], [Math.PI / 2, 0, 0], 18), box(0.05, 0.4, 0.06, DARK, [x - 0.2, 0.85, z + 0.56], [0, 0, 0.7]));
    for (let i = 0; i < 9; i++) P.push(box(0.09, 0.09, 0.05, PAPER, [x + 0.22 + (i % 3) * 0.12, 1.0 - ((i / 3) | 0) * 0.12, z + 0.46]));
    for (const sx of [-0.55, 0.55]) P.push(box(0.14, 0.12, 0.7, DARK, [x + sx, 0.04, z]));
  } else {
    P.push(box(1.6, 1.3, 0.45, 0x6b6f66, [x, 1.05, z]), box(1.45, 1.15, 0.05, DARK, [x, 1.05, z + 0.23]));
    for (let i = 0; i < 6; i++) P.push(cyl(0.07, 0.07, 0.09, i % 2 ? RUST : STEEL, [x - 0.55 + i * 0.22, 1.4, z + 0.28], [Math.PI / 2, 0, 0], 8));
    for (let i = 0; i < 5; i++) {
      const sx = x - 0.5 + i * 0.25, col = [0x8c3128, 0x22262a, 0x3b5a4a, 0x8c3128, 0x22262a][i];
      P.push(beam([sx, 1.35, z + 0.28], [sx + (i - 2) * 0.1, 0.5, z + 0.55], 0.035, col, 5), beam([sx + (i - 2) * 0.1, 0.5, z + 0.55], [x + (i - 2) * 0.9, 0.08, z + 1.1 + (i % 2) * 0.4], 0.035, col, 5));
    }
    for (const sx of [-0.7, 0.7]) P.push(box(0.1, 0.45, 0.1, DARK, [x + sx, 0.22, z]));
  }
}

function ruin(P, R, id) {
  const stone = { r_sismica: 0x9a7360, r_lab: 0x77716b, r_sub: 0x8f877a }[id];
  for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++)
    if (R() > 0.12) P.push(box(2.95, 0.08 + R() * 0.02, 2.75, R() < 0.5 ? 0x756e63 : 0x6a6359, [-7.5 + i * 3, 0.02, -5.6 + j * 2.8], [0, (R() - 0.5) * 0.02, 0]));

  // Paredes de blocos, cada coluna com a sua altura: ruína, não muro novo.
  RUIN.walls.forEach((seg, k) => {
    const { L, ry, at } = along(seg), n = Math.max(1, Math.round(L / 1.15)), w = L / n;
    const room = Math.abs(seg[0]) <= 3.5 && Math.abs(seg[2]) <= 3.5;
    for (let i = 0; i < n; i++) {
      const u = -L / 2 + (i + 0.5) * w;
      const f = noise(k * 3.7 + i * 0.55, id.length + k) * 1.5 - 0.15;
      const courses = Math.max(1, Math.round((room ? 4 : 2) + f * (room ? 2.5 : 4.5)));
      for (let c = 0; c < courses; c++) {
        const top = c === courses - 1;
        const shade = new THREE.Color(stone).multiplyScalar(0.72 + R() * 0.5).getHex();
        P.push(box(w - 0.04 - R() * 0.08, 0.46 + R() * 0.05, 0.46 + R() * 0.09, shade, at(u + (c % 2 ? 0.08 : -0.08) + (top ? (R() - 0.5) * 0.26 : 0), 0.27 + c * 0.5, (R() - 0.5) * 0.13), [(R() - 0.5) * 0.05, ry + (R() - 0.5) * (top ? 0.3 : 0.08), (R() - 0.5) * (top ? 0.16 : 0.05)]));
      }
      if (R() < 0.22) P.push(beam(at(u, courses * 0.5), at(u + (R() - 0.5) * 0.3, courses * 0.51 + 0.4 + R() * 0.6), 0.022, RUST, 4));
      for (let j = 0; j < 2; j++) if (R() < 0.55) P.push(box(0.2 + R() * 0.45, 0.14 + R() * 0.25, 0.2 + R() * 0.4, stone, at(u + R() - 0.5, 0.12, (R() < 0.5 ? -1 : 1) * (0.45 + R() * 0.6)), [R(), R() * 3, R()]));
    }
  });
  // Sala de controle: verga, laje caída e a estação do enigma.
  P.push(box(3.1, 0.32, 0.5, CONC, [0, 2.95, -1.5]));
  for (const x of [-1.45, 1.45]) P.push(box(0.26, 2.85, 0.56, CONC, [x, 1.42, -1.5]));
  P.push(box(7.6, 0.24, 2.4, CONC, [0, 3.45, -5.95], [0.04, 0, 0.012]), box(3.6, 0.22, 2.2, CONC, [-2.3, 2.6, -3.6], [0.1, 0, 0.5]));
  station(P, PLACES[id].puzzle, ...RUIN.puzzle);

  // Colunas quebradas, caixotes e o mastro caído.
  for (const [kind, x, z] of RUIN.furniture) {
    if (kind === 'column') {
      const h = x < 0 ? 3.6 : 2.2;
      P.push(cyl(0.34, 0.4, h, CONC, [x, h / 2, z], [0, 0, 0], 12), cyl(0.52, 0.52, 0.2, CONC, [x, 0.1, z], [0, 0, 0], 12));
      for (let i = 0; i < 4; i++) P.push(beam([x + Math.cos(i * 1.6) * 0.2, h, z + Math.sin(i * 1.6) * 0.2], [x + Math.cos(i * 1.6) * 0.45, h + 0.5 + R() * 0.4, z + Math.sin(i * 1.6) * 0.45], 0.025, RUST, 4));
    } else P.push(box(0.9, 0.7, 0.8, WOOD2, [x, 0.36, z], [0, 0.2, 0]), box(0.94, 0.08, 0.84, WOOD, [x, 0.55, z], [0, 0.2, 0]));
  }
  const mast = (a, b) => {
    const off = [[0.35, 0], [-0.35, 0], [0, 0.55]];
    const p = (t, k) => [a[0] + (b[0] - a[0]) * t + off[k][0], a[1] + (b[1] - a[1]) * t + off[k][1], a[2] + (b[2] - a[2]) * t];
    for (let k = 0; k < 3; k++) {
      P.push(beam(p(0, k), p(1, k), 0.06, RUST, 5));
      for (let i = 0; i < 9; i++) P.push(beam(p(i / 9, k), p((i + 1) / 9, (k + 1) % 3), 0.025, STEEL, 3));
    }
  };
  mast([10.5, 0.2, 6], [13, 0.5, -5]);
  mast([-7.8, 0, -5.8], [-8.6, 8.5, -6.8]);
  P.push(part(new THREE.SphereGeometry(1.5, 14, 6, 0, Math.PI * 2, 0, 1.1), 0xbdb6a6, [-11, 0.3, 1.5], [2.2, 0.3, 0.4]));
  // Poste da placa.
  for (const x of [3.6, 6.2]) P.push(beam([x, 0, 8], [x, 2, 8], 0.07, DARK, 6));
}

function signTexture(lines) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#8e8a78'; g.fillRect(0, 0, 512, 256);
  g.strokeStyle = '#1b1d1c'; g.lineWidth = 10; g.strokeRect(14, 14, 484, 228);
  g.fillStyle = '#1b1d1c'; g.textAlign = 'center';
  g.font = '600 34px "IBM Plex Mono", monospace'; g.fillText(lines[0], 256, 74);
  g.font = '700 58px "Barlow Condensed", sans-serif'; lines.slice(1).forEach((t, i) => g.fillText(t, 256, 140 + i * 62));
  const R = rng(lines[1].length);
  for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(110,62,34,${R() * 0.45})`; g.beginPath(); g.arc(R() * 512, R() < 0.5 ? R() * 60 : 180 + R() * 76, R() * 9, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const SIGNS = { r_sismica: ['PROJETO ESCUTA', 'ESTAÇÃO', 'SÍSMICA'], r_lab: ['PROJETO ESCUTA', 'LABORATÓRIO', 'DE CAMPO'], r_sub: ['COMPANHIA FERRAZ', 'SUBESTAÇÃO', 'PERIGO'] };

function glintTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  r.addColorStop(0, 'rgba(255,240,200,1)'); r.addColorStop(0.18, 'rgba(255,196,90,.8)'); r.addColorStop(1, 'rgba(255,170,50,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  g.strokeStyle = 'rgba(255,230,170,.85)'; g.lineWidth = 2;
  g.beginPath(); g.moveTo(32, 4); g.lineTo(32, 60); g.moveTo(4, 32); g.lineTo(60, 32); g.stroke();
  return new THREE.CanvasTexture(c);
}

export function buildPlaces(scene) {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const R = rng(1717);
  const tex = glintTexture();
  const places = [], glints = [], lamps = [], sensors = {}, parts = {};
  const glint = (x, y, z, when) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    s.position.set(x, y, z); s.visible = false; scene.add(s);
    glints.push({ s, when, phase: glints.length * 1.7 });
    return s;
  };
  const lamp = (x, y, z, size = 0.09) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(size, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b24, fog: false }));
    m.position.set(x, y, z); scene.add(m); return m;
  };
  const solid = (list, x, y, z, ry = 0) => {
    const mesh = new THREE.Mesh(merge(list), mat);
    mesh.position.set(x, y, z); mesh.rotation.y = ry;
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.updateMatrix(); mesh.matrixAutoUpdate = false;
    scene.add(mesh); return mesh;
  };

  for (const [id, p] of Object.entries(PLACES)) {
    const P = [], y = heightAt(p.x, p.z);
    (p.kind === 'ruin' ? ruin : house)(P, R, id);
    grime(P);
    const plan = p.kind === 'ruin' ? RUIN : HOUSE;
    // Os papéis: folha no móvel e um brilho discreto até ser lida.
    p.docs.forEach((doc, i) => {
      const [lx, lz] = plan.docs[i];
      const top = p.kind === 'ruin' ? 0.73 : i ? 0.63 : 0.85;
      P.push(box(0.3, 0.012, 0.42, PAPER, [lx, top, lz], [0, 0.35 + i, 0]));
      for (let k = 0; k < 5; k++) P.push(box(0.2, 0.004, 0.012, 0x3a342c, [lx, top + 0.009, lz - 0.14 + k * 0.065], [0, 0.35 + i, 0]));
      const [wx, wz] = toWorld(p, lx, lz);
      glint(wx, y + top + 0.3, wz, (s) => !s.side.docs.includes(doc));
    });
    const mesh = solid(P, p.x, y, p.z, p.a);
    places.push({ mesh, x: p.x, z: p.z, extras: [] });
    if (p.puzzle) {
      const [wx, wz] = toWorld(p, RUIN.puzzle[0], RUIN.puzzle[1] + 0.25);
      lamps.push({ m: lamp(wx, y + 2.15, wz, 0.075), on: (s) => s.side.puzzles.includes(id) });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 1.4), new THREE.MeshLambertMaterial({ map: signTexture(SIGNS[id]), side: THREE.DoubleSide }));
      const [sx, sz] = toWorld(p, 4.9, 8.06);
      sign.position.set(sx, y + 1.95, sz); sign.rotation.y = p.a; scene.add(sign);
      places.at(-1).extras.push(sign);
    }
  }

  // Sensores sísmicos.
  for (const [id, [x, z]] of Object.entries(SENSORS)) {
    const y = heightAt(x, z), P = [];
    P.push(cyl(0.3, 0.38, 0.2, CONC, [0, 0.1, 0]), beam([0, 0, 0], [0, 1.5, 0], 0.07, STEEL, 8), box(0.5, 0.42, 0.3, OLIVE, [0, 1.15, 0.05]), box(0.3, 0.12, 0.02, DARK, [0, 1.2, 0.21]));
    P.push(box(0.85, 0.04, 0.55, 0x1c2b44, [0, 1.66, -0.1], [-0.5, 0, 0]), box(0.9, 0.025, 0.6, STEEL, [0, 1.635, -0.11], [-0.5, 0, 0]), beam([0.3, 1.3, 0], [0.45, 2.3, 0], 0.012, DARK, 4));
    solid(grime(P), x, y, z, (x + z) % 6.28);
    lamps.push({ m: lamp(x + 0, y + 1.85, z), on: (s) => s.side.sensors.includes(id) });
    glint(x, y + 2.5, z, (s) => !s.side.sensors.includes(id));
    sensors[id] = true;
  }

  // Peças do gerador.
  for (const id of PARTS) {
    const at = partSpot(id), y = heightAt(at.x, at.z), P = [];
    P.push(box(0.55, 0.22, 0.45, WOOD2, [0, 0.21, 0], [0, 0.4, 0]), box(0.57, 0.05, 0.47, WOOD, [0, 0.31, 0], [0, 0.4, 0]));
    if (id === 'vela') P.push(cyl(0.05, 0.05, 0.22, PAPER, [0, 0.42, 0], [0, 0, 1.3]), cyl(0.065, 0.065, 0.1, STEEL, [0.13, 0.45, 0], [0, 0, 1.3], 6));
    if (id === 'bobina') P.push(cyl(0.11, 0.11, 0.26, 0xb06a2c, [0, 0.45, 0], [0, 0, Math.PI / 2], 14), cyl(0.14, 0.14, 0.03, DARK, [0.14, 0.45, 0], [0, 0, Math.PI / 2], 14), cyl(0.14, 0.14, 0.03, DARK, [-0.14, 0.45, 0], [0, 0, Math.PI / 2], 14));
    if (id === 'correia') P.push(part(new THREE.TorusGeometry(0.17, 0.028, 6, 20), DARK, [0, 0.37, 0], [Math.PI / 2, 0, 0], [1, 0.7, 1]));
    const mesh = solid(P, at.x, y, at.z);
    parts[id] = { mesh, glint: glint(at.x, y + 0.85, at.z, (s) => !s.side.parts.includes(id) && !s.side.generator) };
  }

  // Gerador dos Sobral, com as janelas e a luz que acendem depois do conserto.
  const gen = generatorSpot(), gy = heightAt(gen.x, gen.z), sobral = PLACES.h_sobral;
  {
    const P = [];
    for (const z of [-0.4, 0.4]) P.push(box(1.7, 0.1, 0.12, DARK, [0, 0.08, z]));
    P.push(box(0.8, 0.55, 0.7, OLIVE, [-0.3, 0.45, 0]), cyl(0.3, 0.3, 0.65, RUST, [0.45, 0.48, 0], [0, 0, Math.PI / 2], 14), box(0.7, 0.22, 0.6, BRICK, [-0.3, 0.86, 0]));
    for (let i = 0; i < 5; i++) P.push(box(0.04, 0.5, 0.74, DARK, [-0.6 + i * 0.15, 0.45, 0]));
    P.push(beam([0.6, 0.6, -0.2], [0.75, 1.5, -0.25], 0.06, DARK, 8), beam([-0.3, 0.75, 0.35], [0.45, 0.6, 0.3], 0.025, DARK, 5));
    solid(grime(P), gen.x, gy, gen.z, sobral.a);
  }
  lamps.push({ m: lamp(gen.x, gy + 1.08, gen.z), on: (s) => s.side.generator });
  glint(gen.x, gy + 1.6, gen.z, (s) => !s.side.generator && s.side.parts.length === PARTS.length);
  const windows = new THREE.Group();
  {
    const glow = new THREE.MeshBasicMaterial({ color: 0xffb765, transparent: true, opacity: 0.85, fog: false, side: THREE.DoubleSide });
    const sy = heightAt(sobral.x, sobral.z);
    for (const seg of HOUSE.walls.filter((w) => w[4])) {
      const { ry, at } = along(seg);
      const [lx, , lz] = at(0, 0);
      const [wx, wz] = toWorld(sobral, lx, lz);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.98), glow);
      pane.position.set(wx, sy + 1.52, wz); pane.rotation.y = sobral.a + ry;
      windows.add(pane);
    }
    windows.visible = false; scene.add(windows);
  }
  const porch = new THREE.PointLight(0xffb765, 0, 34, 1.4);
  { const [x, z] = toWorld(sobral, 0, 4.6); porch.position.set(x, heightAt(sobral.x, sobral.z) + 2.6, z); scene.add(porch); }

  // Célula de energia e o ponto de entrega.
  const pick = pickupSpot(), drop = dropSpot();
  const cell = solid(cellParts(), pick.x, heightAt(pick.x, pick.z), pick.z, 0.6);
  const cellGlint = glint(pick.x, heightAt(pick.x, pick.z) + 1.5, pick.z, (s) => !s.side.cargo && !s.side.done.includes('carga'));
  const pad = new THREE.Mesh(new THREE.RingGeometry(1.5, 1.8, 40), new THREE.MeshBasicMaterial({ color: 0x52ffc8, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  pad.rotation.x = -Math.PI / 2; pad.position.set(drop.x, heightAt(drop.x, drop.z) + 0.16, drop.z); scene.add(pad);

  const fill = new THREE.PointLight(0xffe3bd, 0, 16, 1.2);
  scene.add(fill);

  return {
    meshes: places.map((p) => p.mesh),
    update(x, z, s, clock) {
      const here = Object.values(PLACES).find((p) => Math.hypot(p.x - x, p.z - z) < (p.kind === 'ruin' ? 10 : 6));
      fill.intensity = here ? (here.kind === 'house' ? 9 : 5) : 0;
      if (here) {
        const [fx, fz] = here.kind === 'house' ? [here.x, here.z] : toWorld(here, 0, -3.6);
        fill.position.set(fx, heightAt(here.x, here.z) + 2.7, fz);
      }
      for (const p of places) {
        const near = Math.hypot(p.x - x, p.z - z) < 750;
        p.mesh.visible = near;
        for (const e of p.extras) e.visible = near;
      }
      for (const g of glints) {
        const d = Math.hypot(g.s.position.x - x, g.s.position.z - z);
        g.s.visible = g.when(s) && d < 45;
        // De perto o brilho encolhe para não cobrir o objeto.
        if (g.s.visible) g.s.scale.setScalar((0.34 + Math.max(0, Math.sin(clock * 2.6 + g.phase)) * 0.3) * Math.max(0.4, Math.min(1, d / 6)));
      }
      for (const l of lamps) {
        const on = l.on(s);
        l.m.material.color.setHex(on ? 0x52ffc8 : 0xff3b24);
        l.m.scale.setScalar(on || clock % 2 < 1.2 ? 1 : 0.4);
      }
      for (const id of PARTS) parts[id].mesh.visible = !s.side.parts.includes(id) && !s.side.generator;
      windows.visible = s.side.generator;
      porch.intensity = s.side.generator ? 22 : 0;
      cell.visible = !s.side.cargo && !s.side.done.includes('carga');
      cellGlint.visible &&= cell.visible;
      pad.visible = !!s.side.cargo;
      if (pad.visible) pad.scale.setScalar(1 + Math.sin(clock * 4) * 0.08);
    },
  };
}

// A célula de energia (também vai na caçamba da caminhonete durante a entrega).
export function cellParts() {
  const P = [box(0.95, 0.6, 0.65, 0x333a3d, [0, 0.34, 0]), box(1.0, 0.08, 0.7, DARK, [0, 0.67, 0]), box(1.0, 0.08, 0.7, DARK, [0, 0.06, 0])];
  for (const x of [-0.25, 0, 0.25]) P.push(box(0.08, 0.34, 0.67, 0x52ffc8, [x, 0.36, 0]));
  for (const x of [-0.3, 0.3]) P.push(cyl(0.05, 0.05, 0.14, x < 0 ? BRICK : STEEL, [x, 0.76, 0], [0, 0, 0], 8));
  return P;
}
