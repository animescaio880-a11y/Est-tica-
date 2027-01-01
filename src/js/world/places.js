// Casas abandonadas, ruínas e pontos das missões. Puro: o mapa, o desenho e as regras leem daqui.

// Plantas em coordenadas locais (+z é a frente, virada para a estrada).
// Cada parede: [x1, z1, x2, z2, temJanela]. O desenho e a colisão saem da mesma tabela.
export const HOUSE = {
  walls: [
    [-4.5, -3.5, 0, -3.5, 1], [0, -3.5, 4.5, -3.5, 1],
    [-4.5, -3.5, -4.5, 3.5, 1], [4.5, -3.5, 4.5, 3.5, 1],
    [-4.5, 3.5, -1.15, 3.5, 1], [1.15, 3.5, 4.5, 3.5, 1],
  ],
  furniture: [['table', -2.6, -2.3, 0.6], ['shelf', 3.6, -2.7, 0.5], ['bed', 3.4, 1.4, 0.8], ['stove', -3.7, 2.5, 0.5]],
  docs: [[-2.6, -2.3], [3.4, -2.2]],
  part: [-2.9, 1.2],
};

export const RUIN = {
  walls: [
    [-9, -7, -3.5, -7, 0], [-3.5, -7, 3.5, -7, 0], [3.5, -7, 9, -7, 0],
    [-9, -7, -9, 1.5, 0], [-9, 4.6, -9, 7, 0],
    [9, -7, 9, -1.2, 0], [9, 2.2, 9, 7, 0],
    [-9, 7, -3, 7, 0], [2.6, 7, 9, 7, 0],
    [-3.5, -7, -3.5, -1.5, 0], [3.5, -7, 3.5, -1.5, 0],
    [-3.5, -1.5, -1.3, -1.5, 0], [1.3, -1.5, 3.5, -1.5, 0],
  ],
  furniture: [['column', -6, 2, 0.55], ['column', 6, 2, 0.55], ['crate', 6.4, -4.6, 0.6], ['crate', -2.5, -4, 0.55]],
  docs: [[-2.5, -4], [6.4, -4.6]],
  puzzle: [0, -6.1],
  drop: [0, 3.6],
};

export const PLACES = {
  r_sismica: { kind: 'ruin', name: 'Estação Sísmica', x: -610, z: -330, a: 2.31, r: 22, puzzle: 'code', docs: ['d02', 'd14'] },
  r_lab: { kind: 'ruin', name: 'Laboratório de Campo', x: 44, z: -664, a: 0.22, r: 22, puzzle: 'cables', docs: ['d05', 'd07'], drop: true },
  r_sub: { kind: 'ruin', name: 'Subestação Velha', x: 160, z: -25, a: 1.01, r: 22, puzzle: 'breakers', docs: ['d08', 'd11'] },
  h_sobral: { kind: 'house', name: 'Casa dos Sobral', x: -520, z: 250, a: 0.22, r: 16, tank: true, docs: ['d03', 'd09'], generator: [6.4, 1.2] },
  h_operadora: { kind: 'house', name: 'Casa da Operadora', x: -163, z: 458, a: 3.08, r: 16, docs: ['d12'] },
  h_mecanico: { kind: 'house', name: 'Rancho do Tonico', x: -405, z: -17, a: 2.13, r: 16, docs: ['d06'], part: 'vela' },
  h_fazenda: { kind: 'house', name: 'Fazenda Queimada', x: 567, z: 341, a: -2.43, r: 16, tank: true, docs: ['d04', 'd10'] },
  h_represa: { kind: 'house', name: 'Cabana do Represeiro', x: 250, z: 860, a: -3.1, r: 16, docs: ['d01', 'd13'], part: 'correia' },
};

// Peças do gerador, sensores sísmicos e a célula de energia (posições no mundo).
export const SENSORS = { s1: [-711, 270], s2: [-180, -460], s3: [520, -40], s4: [-62, 914] };
export const LOOSE_PARTS = { bobina: { site: 'p2', dx: -3, dz: 13 } };
export const PART_NAMES = { vela: 'Vela de ignição', bobina: 'Bobina', correia: 'Correia' };
export const CARGO_PICKUP = { site: 'p1', dx: -4, dz: 9 };

export function toWorld(p, lx, lz) {
  const c = Math.cos(p.a), s = Math.sin(p.a);
  return [p.x + lx * c + lz * s, p.z - lx * s + lz * c];
}

export const nearPlace = (x, z, pad = 0) => Object.values(PLACES).some((p) => Math.hypot(x - p.x, z - p.z) < p.r + pad);
export const insideBuilding = (x, z) => Object.values(PLACES).some((p) => Math.hypot(x - p.x, z - p.z) < (p.kind === 'ruin' ? 12 : 6.2));

// Círculos de colisão ao longo das paredes e dos móveis grandes.
export function collidersOf(id) {
  const p = PLACES[id], plan = p.kind === 'ruin' ? RUIN : HOUSE, out = [];
  for (const [x1, z1, x2, z2] of plan.walls) {
    const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.5));
    for (let i = 0; i <= n; i++) {
      const [x, z] = toWorld(p, x1 + ((x2 - x1) * i) / n, z1 + ((z2 - z1) * i) / n);
      out.push({ x, z, r: 0.3 });
    }
  }
  for (const [, lx, lz, r] of plan.furniture) { const [x, z] = toWorld(p, lx, lz); out.push({ x, z, r }); }
  if (p.tank) { const [x, z] = toWorld(p, -6.6, -2); out.push({ x, z, r: 1.1 }); }
  if (p.puzzle) { const [x, z] = toWorld(p, ...RUIN.puzzle); out.push({ x, z, r: 0.55 }); }
  if (p.generator) { const [x, z] = toWorld(p, ...p.generator); out.push({ x, z, r: 0.75 }); }
  return out;
}
