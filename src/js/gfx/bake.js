// Luz estática: oclusão de ambiente cozida por vértice nas construções (voxels + raios no hemisfério).
// Somada ao sol dinâmico, dá a "luz mista". Puro: testado em Node.
const DIRS = [];
for (let i = 0; i < 12; i++) {
  const y = 0.18 + 0.8 * ((i + 0.5) / 12), r = Math.sqrt(1 - y * y), a = i * 2.39996;
  DIRS.push([Math.cos(a) * r, y, Math.sin(a) * r]);
}

export function voxelize(pos, cell) {
  const set = new Set();
  const key = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  for (let t = 0; t + 8 < pos.length; t += 9) {
    const ax = pos[t], ay = pos[t + 1], az = pos[t + 2];
    const ux = pos[t + 3] - ax, uy = pos[t + 4] - ay, uz = pos[t + 5] - az;
    const vx = pos[t + 6] - ax, vy = pos[t + 7] - ay, vz = pos[t + 8] - az;
    const n = Math.min(64, Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz)) / (cell * 0.7))));
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) set.add(key(ax + (ux * i + vx * j) / n, ay + (uy * i + vy * j) / n, az + (uz * i + vz * j) / n));
  }
  return { set, has: (x, y, z) => set.has(key(x, y, z)) };
}

// pos e nor: triângulos soltos (sem índice). Devolve 1 = aberto, menor = enfurnado.
export function bakeAO(pos, nor, { cell = 0.32, reach = 2.4, strength = 0.95 } = {}) {
  const vox = voxelize(pos, cell), out = new Float32Array(pos.length / 3), memo = new Map();
  for (let v = 0; v < out.length; v++) {
    const i = v * 3;
    const x = pos[i], y = pos[i + 1], z = pos[i + 2], nx = nor[i], ny = nor[i + 1], nz = nor[i + 2];
    const id = `${(x * 20) | 0},${(y * 20) | 0},${(z * 20) | 0},${(nx * 2) | 0},${(ny * 2) | 0},${(nz * 2) | 0}`;
    let ao = memo.get(id);
    if (ao === undefined) {
      // Base ortonormal em torno da normal.
      let tx = Math.abs(ny) < 0.9 ? nz : 0, ty = Math.abs(ny) < 0.9 ? 0 : -nz, tz = Math.abs(ny) < 0.9 ? -nx : ny;
      const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      const ox = x + nx * cell * 1.6, oy = y + ny * cell * 1.6, oz = z + nz * cell * 1.6;
      let occ = 0;
      for (const [a, b, c] of DIRS) {
        const dx = tx * a + nx * b + bx * c, dy = ty * a + ny * b + by * c, dz = tz * a + nz * b + bz * c;
        for (let t = 0; t < reach; t += cell * (1 + t))
          if (vox.has(ox + dx * t, oy + dy * t, oz + dz * t)) { occ += 1 - (t / reach) * 0.7; break; }
      }
      ao = Math.max(0.28, 1 - (occ / DIRS.length) * strength);
      memo.set(id, ao);
    }
    out[v] = ao;
  }
  return out;
}
