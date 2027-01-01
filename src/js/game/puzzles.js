// Os três enigmas das ruínas. Puro: a tela só desenha o que está aqui.
import { rng } from '../core/util.js';

export const REWARD = { breakers: 22, code: 25, cables: 30 };
export const CODE = '0317';

// ---- Quadro de disjuntores: tocar num inverte ele e os vizinhos; vence com todos ligados ----
export function toggle(cells, i) {
  const r = (i / 3) | 0, c = i % 3, next = cells.slice();
  for (const [dr, dc] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const y = r + dr, x = c + dc;
    if (y >= 0 && y < 3 && x >= 0 && x < 3) next[y * 3 + x] = !next[y * 3 + x];
  }
  return next;
}
export function makeBreakers(seed) {
  const R = rng(seed);
  let cells = Array(9).fill(true);
  // Parte do estado resolvido e aperta botões distintos: sempre tem solução.
  const picks = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => R() - 0.5).slice(0, 4);
  for (const i of picks) cells = toggle(cells, i);
  return cells.every(Boolean) ? toggle(cells, 4) : cells;
}
export const breakersSolved = (cells) => cells.every(Boolean);

// ---- Cabos: girar os trechos até a corrente ir da fonte (esquerda) ao cofre (direita) ----
export const SIDE = 4;
const SHAPES = { I: [0, 2], L: [0, 1], T: [0, 1, 2] }; // 0 cima, 1 direita, 2 baixo, 3 esquerda
const STEP = [[-1, 0], [0, 1], [1, 0], [0, -1]];
export const openings = (t) => SHAPES[t.type].map((d) => (d + t.rot) % 4);

export function powered(grid) {
  const lit = new Set();
  const start = grid.from * SIDE;
  if (!openings(grid.tiles[start]).includes(3)) return { lit, solved: false };
  const queue = [start];
  lit.add(start);
  let solved = false;
  while (queue.length) {
    const i = queue.shift(), r = (i / SIDE) | 0, c = i % SIDE;
    for (const d of openings(grid.tiles[i])) {
      const y = r + STEP[d][0], x = c + STEP[d][1];
      if (x === SIDE && d === 1 && r === grid.to) solved = true;
      if (y < 0 || y >= SIDE || x < 0 || x >= SIDE) continue;
      const j = y * SIDE + x;
      if (!lit.has(j) && openings(grid.tiles[j]).includes((d + 2) % 4)) { lit.add(j); queue.push(j); }
    }
  }
  return { lit, solved };
}

export function makeCables(seed) {
  const R = rng(seed);
  const from = (R() * SIDE) | 0, to = (R() * SIDE) | 0;
  // Caminho sem cruzar a si mesmo, por busca em profundidade embaralhada.
  const seen = new Set(), path = [];
  const walk = (r, c) => {
    const i = r * SIDE + c;
    if (r < 0 || r >= SIDE || c < 0 || c >= SIDE || seen.has(i)) return false;
    seen.add(i); path.push([r, c]);
    if (r === to && c === SIDE - 1) return true;
    for (const [dr, dc] of STEP.slice().sort(() => R() - 0.5)) if (walk(r + dr, c + dc)) return true;
    path.pop();
    return false;
  };
  walk(from, 0);
  const types = ['I', 'L', 'T'];
  const tiles = Array.from({ length: SIDE * SIDE }, () => ({ type: types[(R() * 3) | 0], rot: (R() * 4) | 0 }));
  const dir = (a, b) => STEP.findIndex(([dr, dc]) => dr === b[0] - a[0] && dc === b[1] - a[1]);
  path.forEach((cell, k) => {
    const inD = k ? dir(cell, path[k - 1]) : 3, outD = k < path.length - 1 ? dir(cell, path[k + 1]) : 1;
    const type = Math.abs(inD - outD) === 2 ? 'I' : 'L';
    const rot = [0, 1, 2, 3].find((q) => { const o = SHAPES[type].map((d) => (d + q) % 4); return o.includes(inD) && o.includes(outD); });
    tiles[cell[0] * SIDE + cell[1]] = { type, rot };
  });
  const solution = tiles.map((t) => t.rot);
  for (const t of tiles) t.rot = (t.rot + ((R() * 4) | 0)) % 4;
  const grid = { from, to, tiles, solution };
  // Nunca começa resolvido: desliga o primeiro trecho se preciso.
  for (let k = 0; k < 4 && powered(grid).solved; k++) tiles[from * SIDE].rot = (tiles[from * SIDE].rot + 1) % 4;
  return grid;
}
export const rotateTile = (grid, i) => { grid.tiles[i].rot = (grid.tiles[i].rot + 1) % 4; };
