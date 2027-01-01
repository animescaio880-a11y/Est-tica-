// A represa quase seca: forma da margem, rebaixamento do terreno e profundidade. Puro.
// Rasa de propósito (no máximo 1,8 m): a caminhonete atravessa, mais devagar.
import { noise, smooth, lerp } from '../core/util.js';

export const LAKE = { x: 460, z: 930, r: 70, level: -2.5, depth: 1.8 };

// Fator do raio da margem em cada direção (deixa o contorno irregular).
export const shore = (angle) => 1 + 0.13 * Math.sin(3 * angle + 1) + 0.07 * Math.sin(5 * angle + 4);

const reach = (x, z) => {
  const dx = x - LAKE.x, dz = z - LAKE.z;
  return Math.hypot(dx, dz) / (LAKE.r * shore(Math.atan2(dz, dx)));
};

// Cota nova do terreno em (x, z), dada a original.
export function carve(x, z, h) {
  const d = reach(x, z);
  if (d >= 1.35) return h;
  const bed = d < 0.9
    ? LAKE.level - LAKE.depth * smooth(0.9, 0.3, d) - (noise(x / 9, z / 9) - 0.5) * 0.3 * smooth(0.9, 0.6, d)
    : LAKE.level + 0.5 * smooth(0.9, 1.08, d);
  return lerp(h, bed, smooth(1.35, 1.1, d));
}

// Lâmina d'água sobre o terreno de cota h (0 fora da represa).
export const depthOn = (x, z, h) => (reach(x, z) < 1.12 ? Math.max(0, LAKE.level - h) : 0);
