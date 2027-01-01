// Utilidades puras (sem DOM, sem Three): usadas pelo jogo e pelos testes em Node.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(ix, iz) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hash(ix, iz), hash(ix + 1, iz), u), lerp(hash(ix, iz + 1), hash(ix + 1, iz + 1), u), v);
}

export function fbm(x, z, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise(x * f, z * f); f *= 2.03; a *= 0.5; }
  return s / (1 - a * 2);
}

// Vetores e quaternions mínimos para a física.
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
};

export const Q = {
  fromYaw: (y) => [0, Math.sin(y / 2), 0, Math.cos(y / 2)],
  rotate(q, v) {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  },
  unrotate(q, v) { return Q.rotate([-q[0], -q[1], -q[2], q[3]], v); },
  integrate(q, w, dt) {
    const [x, y, z, s] = q, [a, b, c] = w, h = dt / 2;
    const r = [
      x + h * (a * s + b * z - c * y),
      y + h * (b * s + c * x - a * z),
      z + h * (c * s + a * y - b * x),
      s + h * (-a * x - b * y - c * z),
    ];
    const l = Math.hypot(...r);
    return r.map((n) => n / l);
  },
};

// Resolução automática: mede janelas de 2 s e ignora pausas longas (app em segundo plano).
export function createScaler() {
  let frames = 0, time = 0, scale = 1, fps = 0, windows = 0;
  const reset = () => { frames = 0; time = 0; };
  return {
    get scale() { return scale; },
    get fps() { return fps; },
    get windows() { return windows; },
    reset,
    restore() { scale = 1; reset(); },
    // Devolve true quando a escala muda.
    sample(seconds, auto = true) {
      if (!(seconds > 0) || seconds > 0.5) { reset(); return false; }
      frames++; time += seconds;
      if (time < 2) return false;
      fps = Math.round(frames / time); windows++; reset();
      if (!auto) return false;
      const next = fps < 30 ? Math.max(0.6, scale - 0.1) : fps > 52 ? Math.min(1.25, scale + 0.05) : scale;
      const changed = next !== scale; scale = next;
      return changed;
    },
  };
}
