// Atmosfera física (Rayleigh + Mie, espalhamento simples). Puro: usado para a cor do sol e
// para calibrar a tabela do céu que a placa calcula com as mesmas constantes.
export const ATMOS = { ground: 6371e3, top: 6471e3, rayleigh: [5.8e-6, 13.5e-6, 33.1e-6], mie: 21e-6, hr: 8000, hm: 1200, g: 0.76, sun: 20 };

// Distância até sair da atmosfera, partindo de 500 m acima do chão com elevação dada (seno).
const exit = (y) => { const r = ATMOS.ground + 500, b = r * y; return -b + Math.sqrt(b * b + ATMOS.top ** 2 - r * r); };

function depth(y, length, steps) {
  const r = ATMOS.ground + 500;
  let dr = 0, dm = 0;
  for (let i = 0; i < steps; i++) {
    const t = ((i + 0.5) / steps) * length, h = Math.sqrt(r * r + t * t + 2 * r * y * t) - ATMOS.ground;
    dr += Math.exp(-Math.max(h, 0) / ATMOS.hr); dm += Math.exp(-Math.max(h, 0) / ATMOS.hm);
  }
  return [(dr * length) / steps, (dm * length) / steps];
}

// Fração da luz do sol que chega ao chão, por canal. y = seno da elevação.
export function transmittance(y, steps = 32) {
  const s = Math.max(y, 0.005), [dr, dm] = depth(s, exit(s), steps);
  return ATMOS.rayleigh.map((b) => Math.exp(-(b * dr + ATMOS.mie * 1.1 * dm)));
}

// Radiância do céu no zênite para um sol com elevação y (usada para casar brilho com a arte).
export function zenith(y, steps = 16) {
  const length = 100e3, out = [0, 0, 0];
  let odr = 0, odm = 0;
  const phaseR = (3 / (16 * Math.PI)) * (1 + y * y);
  for (let i = 0; i < steps; i++) {
    const t0 = (i / steps) ** 2 * length, t1 = ((i + 1) / steps) ** 2 * length, t = (t0 + t1) / 2, ds = t1 - t0;
    const dr = Math.exp(-(t + 500) / ATMOS.hr) * ds, dm = Math.exp(-(t + 500) / ATMOS.hm) * ds;
    odr += dr; odm += dm;
    const sunT = transmittance(y, 8);
    for (let c = 0; c < 3; c++) out[c] += sunT[c] * Math.exp(-(ATMOS.rayleigh[c] * odr + ATMOS.mie * 1.1 * odm)) * ATMOS.rayleigh[c] * dr * phaseR * ATMOS.sun;
  }
  return out;
}
