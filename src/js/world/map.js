// Mundo determinístico: relevo, estradas, locais de interesse e obstáculos. Puro.
import { rng, fbm, noise, smooth, lerp, clamp } from '../core/util.js';
import { PLACES, SENSORS, nearPlace, collidersOf } from './places.js';
import { LAKE, carve, depthOn } from './lake.js';

export const SIZE = 2400, HALF = SIZE / 2, STEP = 4, N = SIZE / STEP + 1;

export const SITES = {
  base:   { x: 0,    z: 300,  r: 46, name: 'Posto Zero' },
  t1:     { x: -640, z: 390,  r: 30, name: 'Repetidora da Salina', tower: 0 },
  t2:     { x: -560, z: -470, r: 30, name: 'Repetidora do Cânion', tower: 1 },
  t3:     { x: 200,  z: -650, r: 30, name: 'Repetidora do Basalto', tower: 2 },
  t4:     { x: 730,  z: 200,  r: 30, name: 'Repetidora do Capinzal', tower: 3 },
  t5:     { x: 380,  z: 780,  r: 30, name: 'Repetidora da Represa', tower: 4 },
  mother: { x: 760,  z: -720, r: 40, name: 'Antena-Mãe' },
  p1:     { x: -300, z: -50,  r: 24, name: 'Posto Arenito', fuel: true },
  p2:     { x: 360,  z: -230, r: 24, name: 'Posto Ferrovia', fuel: true },
  p3:     { x: -230, z: 720,  r: 24, name: 'Posto Norte', fuel: true },
};
export const TOWERS = ['t1', 't2', 't3', 't4', 't5'];

const ROUTES = [
  [[0, 300], [-150, 330], [-320, 300], [-480, 370], [-640, 390]],
  [[0, 300], [-120, 170], [-300, -50], [-390, -230], [-470, -370], [-560, -470]],
  [[0, 300], [130, 120], [230, -40], [360, -230], [300, -420], [200, -650]],
  [[0, 300], [190, 350], [400, 290], [560, 180], [730, 200]],
  [[0, 300], [60, 470], [200, 600], [380, 780]],
  [[-640, 390], [-540, 600], [-380, 700], [-230, 720], [40, 790], [380, 780]],
  [[-560, -470], [-330, -620], [-80, -590], [200, -650]],
  [[360, -230], [540, -120], [640, 40], [730, 200]],
  // Subida da serra em zigue-zague até a Antena-Mãe
  [[360, -230], [480, -330], [640, -340], [810, -390], [920, -480], [830, -560], [680, -540], [590, -620], [650, -720], [760, -720]],
];

function catmull(p, spacing = 3) {
  const out = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / spacing));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t2 + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1].slice());
  return out;
}
export const ROADS = ROUTES.map((r) => catmull(r));

const zone = (x, z, cx, cz, r) => 1 - smooth(r * 0.55, r, Math.hypot(x - cx, z - cz));
export const ZONES = {
  salt:   (x, z) => zone(x, z, -700, 420, 430),
  canyon: (x, z) => zone(x, z, -620, -520, 500),
  basalt: (x, z) => zone(x, z, 180, -700, 420),
  grass:  (x, z) => zone(x, z, 720, 240, 520),
  mount:  (x, z) => 1 - smooth(120, 640, Math.hypot(x - 780, z + 700)),
};

// Região do mapa para o clima.
export const regionAt = (x, z) => (ZONES.basalt(x, z) > 0.4 ? 'basalt' : ZONES.mount(x, z) > 0.4 ? 'mount' : null);

function rawHeight(x, z) {
  let h = fbm(x / 380 + 11, z / 380 + 7, 4) * 46 - 14 + fbm(x / 85, z / 85, 3) * 5;
  const c = ZONES.canyon(x, z);
  if (c > 0) {
    const r = fbm(x / 150 + 31, z / 150 + 3, 4);
    const t = smooth(0.48, 0.56, r) * 24 + smooth(0.62, 0.67, r) * 18;
    h = lerp(h, 6 + t + fbm(x / 24, z / 24, 2) * 2, c);
  }
  const b = ZONES.basalt(x, z);
  if (b > 0) h += b * (Math.pow(noise(x / 17, z / 17), 3) * 5 - 1);
  const m = ZONES.mount(x, z);
  h += m * m * 92 + m * fbm(x / 70 + 5, z / 70, 4) * 18;
  const s = ZONES.salt(x, z);
  h = lerp(h, 3 + noise(x / 60, z / 60) * 0.35, s);
  const edge = smooth(1060, 1200, Math.max(Math.abs(x), Math.abs(z)));
  h += edge * (55 + fbm(x / 60, z / 60, 3) * 60);
  return h;
}

export const heights = new Float32Array(N * N);
export const roadDist = new Float32Array(N * N).fill(99);
let built = false;

export function buildWorld() {
  if (built) return;
  built = true;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) heights[j * N + i] = rawHeight(i * STEP - HALF, j * STEP - HALF);

  const stamp = (cx, cz, radius, fn) => {
    const i0 = Math.max(0, Math.floor((cx - radius + HALF) / STEP)), i1 = Math.min(N - 1, Math.ceil((cx + radius + HALF) / STEP));
    const j0 = Math.max(0, Math.floor((cz - radius + HALF) / STEP)), j1 = Math.min(N - 1, Math.ceil((cz + radius + HALF) / STEP));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) fn(j * N + i, Math.hypot(i * STEP - HALF - cx, j * STEP - HALF - cz));
  };

  // 1) Perfil suavizado, preso à cota dos locais e com inclinação limitada.
  const siteY = new Map(Object.entries(SITES).map(([id, st]) => [id, heightAt(st.x, st.z)]));
  const profiles = ROADS.map((road) => {
    const raw = road.map(([x, z]) => heightAt(x, z));
    const p = raw.map((_, i) => {
      let s = 0, n = 0;
      for (let k = -18; k <= 18; k++) { const v = raw[i + k]; if (v !== undefined) { s += v; n++; } }
      return s / n;
    });
    const pinned = road.map(([x, z], i) => {
      for (const [id, st] of Object.entries(SITES))
        if (Math.hypot(x - st.x, z - st.z) < st.r * 1.6) { p[i] = siteY.get(id); return true; }
      return false;
    });
    const G = 0.45; // ~15% por ponto de ~3 m
    for (let pass = 0; pass < 6; pass++) {
      for (let i = 1; i < p.length; i++) if (!pinned[i]) p[i] = clamp(p[i], p[i - 1] - G, p[i - 1] + G);
      for (let i = p.length - 2; i >= 0; i--) if (!pinned[i]) p[i] = clamp(p[i], p[i + 1] - G, p[i + 1] + G);
    }
    return p;
  });
  // Junções: pontos quase coincidentes de estradas diferentes recebem a mesma cota.
  const acc = new Float32Array(N * N), wgt = new Float32Array(N * N);
  ROADS.forEach((road, ri) => road.forEach(([x, z], k) => stamp(x, z, 20, (id, d) => {
    if (d < roadDist[id]) roadDist[id] = d;
    const w = Math.pow(Math.max(0, 1 - d / 20), 4);
    acc[id] += profiles[ri][k] * w; wgt[id] += w;
  })));
  for (let id = 0; id < N * N; id++) {
    if (!wgt[id]) continue;
    const t = 1 - smooth(6, 19, roadDist[id]);
    heights[id] = lerp(heights[id], acc[id] / wgt[id], t);
  }
  // 2) Terraplenagem dos locais.
  for (const [id_, s] of Object.entries(SITES)) {
    const y = siteY.get(id_);
    stamp(s.x, s.z, s.r * 1.8, (id, d) => { heights[id] = lerp(heights[id], y, 1 - smooth(s.r * 0.8, s.r * 1.8, d)); });
  }
  for (const p of Object.values(PLACES)) {
    const y = heightAt(p.x, p.z);
    stamp(p.x, p.z, p.r * 1.8, (id, d) => { heights[id] = lerp(heights[id], y, 1 - smooth(p.r * 0.8, p.r * 1.8, d)); });
  }
  buildObstacles();
  // 3) Represa. Vem depois dos obstáculos para carcaças e rochas continuarem nos mesmos lugares.
  stamp(LAKE.x, LAKE.z, LAKE.r * 1.7, (id) => { heights[id] = carve((id % N) * STEP - HALF, Math.floor(id / N) * STEP - HALF, heights[id]); });
}

// Mesma triangulação da malha renderizada (diagonal i+1,j -> i,j+1).
export function heightAt(x, z) {
  const gx = clamp((x + HALF) / STEP, 0, N - 1.001), gz = clamp((z + HALF) / STEP, 0, N - 1.001);
  const i = gx | 0, j = gz | 0, fx = gx - i, fz = gz - j, k = j * N + i;
  const a = heights[k], b = heights[k + 1], c = heights[k + N], d = heights[k + N + 1];
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
// Profundidade da água no ponto (0 em terra).
export const waterDepth = (x, z) => depthOn(x, z, heightAt(x, z));
export function normalAt(x, z, e = 1.5) {
  const nx = heightAt(x - e, z) - heightAt(x + e, z), nz = heightAt(x, z - e) - heightAt(x, z + e), ny = 2 * e;
  const l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}
export function roadDistanceAt(x, z) {
  const i = clamp(Math.round((x + HALF) / STEP), 0, N - 1), j = clamp(Math.round((z + HALF) / STEP), 0, N - 1);
  return roadDist[j * N + i];
}

// ---- Props e obstáculos (grade espacial) ----
export const CELL = 40;
export const props = new Map(); // chave -> [{t,x,z,s,r,a}]
const key = (i, j) => i * 1000 + j;
export const cellOf = (v) => Math.floor((v + HALF) / CELL);
export const wrecks = [];
export const solids = new Map();

export function addSolid(x, z, r) {
  for (let i = cellOf(x - r); i <= cellOf(x + r); i++)
    for (let j = cellOf(z - r); j <= cellOf(z + r); j++) {
      const k = key(i, j);
      if (!solids.has(k)) solids.set(k, []);
      solids.get(k).push({ x, z, r });
    }
}
export function solidsNear(x, z) { return solids.get(key(cellOf(x), cellOf(z))) || []; }
export function propsIn(i, j) { return props.get(key(i, j)) || []; }

const nearSite = (x, z, pad) => Object.values(SITES).some((s) => Math.hypot(x - s.x, z - s.z) < s.r + pad);

// Estruturas com colisão (posição relativa ao local); o render usa a mesma tabela.
export const LAYOUT = {
  base: [['container', -18, -12, 0.3, 3.4], ['container', -20, 4, -0.1, 3.4], ['tank', 17, -14, 0, 3], ['tent', 16, 12, -0.5, 3], ['mast', -6, -24, 0, 1], ['bench', -10, 14, 0, 1.4], ['pump', 10, -6, 0, 0.9]],
  tower: [['tower', 0, 0, 0, 3.2], ['hut', 11, -7, 0.4, 3], ['console', 3.4, 4.6, 0, 0.6]],
  outpost: [['ruin', -11, -6, 0.2, 4.6], ['tank', 12, -8, 0, 3], ['pump', 5, 5, 0, 0.9]],
  mother: [['dish', 0, -14, 0, 8], ['hut', 16, 6, -0.6, 3], ['console', 0, 4, 0, 0.6]],
};
const planOf = (id) => (id === 'base' ? LAYOUT.base : id === 'mother' ? LAYOUT.mother : SITES[id].fuel ? LAYOUT.outpost : LAYOUT.tower);

// Distância exata do ponto ao eixo da estrada mais próxima.
export function roadClearance(x, z) {
  let best = Infinity;
  for (const road of ROADS)
    for (let i = 1; i < road.length; i++) {
      const [ax, az] = road[i - 1], dx = road[i][0] - ax, dz = road[i][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  return best;
}

// Cada estrutura parte da planta-base e se afasta o mínimo necessário para
// liberar a pista (3 m além do próprio raio) e não encostar nas vizinhas.
function placeSite(id) {
  const { x, z } = SITES[id], placed = [];
  for (const [kind, px, pz, a, r] of planOf(id)) {
    // O console acompanha a torre para continuar "ao pé" dela.
    const tower = kind === 'console' && placed.find((p) => p[0] === 'tower');
    const wx = px + (tower ? tower[1] : 0), wz = pz + (tower ? tower[2] : 0);
    const free = (dx, dz) => roadClearance(x + dx, z + dz) >= r + 3 &&
      placed.every((p) => Math.hypot(dx - p[1], dz - p[2]) >= r + p[4] + 1.2);
    let at = null;
    for (let d = 0; !at && d <= 40; d += 0.5)
      for (let k = 0; !at && k < (d ? 32 : 1); k++) {
        const dx = wx + Math.cos((k / 32) * Math.PI * 2) * d, dz = wz + Math.sin((k / 32) * Math.PI * 2) * d;
        if (free(dx, dz)) at = [dx, dz];
      }
    const [dx, dz] = at || [wx, wz];
    placed.push([kind, Math.round(dx * 10) / 10, Math.round(dz * 10) / 10, a, r]);
  }
  return placed;
}
const placedSites = new Map();
export function layoutOf(id) {
  if (!placedSites.has(id)) placedSites.set(id, placeSite(id));
  return placedSites.get(id);
}

function buildObstacles() {
  const R = rng(90210);
  for (const [id, s] of Object.entries(SITES))
    for (const [, dx, dz, , r] of layoutOf(id)) addSolid(s.x + dx, s.z + dz, r);
  for (const id of Object.keys(PLACES)) for (const c of collidersOf(id)) addSolid(c.x, c.z, c.r);
  for (const [x, z] of Object.values(SENSORS)) addSolid(x, z, 0.4);

  // Carcaças com sucata: perto de estradas e dos locais.
  let guard = 0;
  while (wrecks.length < 34 && guard++ < 4000) {
    const road = ROADS[(R() * ROADS.length) | 0], k = (R() * road.length) | 0;
    const side = R() < 0.5 ? -1 : 1, off = 10 + R() * 14;
    const x = road[k][0] + side * off * (R() - 0.2), z = road[k][1] + side * off;
    if (roadDistanceAt(x, z) < 8 || nearSite(x, z, 6) || normalAt(x, z)[1] < 0.93) continue;
    if (wrecks.some((w) => Math.hypot(w.x - x, w.z - z) < 90)) continue;
    wrecks.push({ id: wrecks.length, x, z, a: R() * Math.PI * 2, loot: 3 + ((R() * 3) | 0) });
    addSolid(x, z, 1.9);
  }

  const cells = SIZE / CELL;
  for (let i = 0; i < cells; i++)
    for (let j = 0; j < cells; j++) {
      const list = [];
      for (let n = 0; n < 16; n++) {
        const x = i * CELL - HALF + R() * CELL, z = j * CELL - HALF + R() * CELL;
        const roll = R(), size = R(), a = R() * Math.PI * 2;
        if (roadDistanceAt(x, z) < 9 || nearSite(x, z, 4) || nearPlace(x, z)) continue;
        const salt = ZONES.salt(x, z), grass = ZONES.grass(x, z), rocky = Math.max(ZONES.basalt(x, z), ZONES.canyon(x, z), ZONES.mount(x, z));
        if (salt > 0.4 && roll > 0.06) continue;
        let t, s, r = 0;
        if (roll < 0.035 + rocky * 0.05) { t = 'boulder'; s = 1.2 + size * 2.2; r = s * 0.85; }
        else if (roll < 0.42 + rocky * 0.3) { t = 'rock'; s = 0.2 + size * size * 0.8; }
        else if (roll < 0.45 + grass * 0.05 && salt < 0.1) { t = 'tree'; s = 0.8 + size * 0.7; r = 0.35 * s; }
        else if (salt < 0.1) { t = 'bush'; s = 0.4 + size * 0.8; }
        else continue;
        list.push({ t, x, z, s, r, a });
        if (r) addSolid(x, z, r);
      }
      props.set(key(i, j), list);
    }
}
