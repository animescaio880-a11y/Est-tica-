// Terreno: textura global (biomas + estradas), malhas por bloco com 3 níveis de detalhe.
import * as THREE from 'three';
import { HALF, SIZE, STEP, ROADS, SITES, ZONES, heightAt, normalAt, buildWorld } from './map.js';
import { fbm, noise, lerp, smooth, rng } from '../core/util.js';
import { PLACES } from './places.js';
import { LAKE, depthOn } from './lake.js';

const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function paintMap(res = 1024) {
  buildWorld();
  const c = document.createElement('canvas'); c.width = c.height = res;
  const g = c.getContext('2d');
  const img = g.createImageData(res, res);
  const base = hex(0x97704c), base2 = hex(0xb08a5e), salt = hex(0xd9d2c3), red = hex(0x94573f), red2 = hex(0xb57c57);
  const basalt = hex(0x45403e), grass = hex(0xa89255), grass2 = hex(0x7d7445), rock = hex(0x77685d), snow = hex(0xa49c94);
  const px = SIZE / res;
  // Mistura de solos para o material: basalto, capim, sal e (depois) estrada.
  const splat = new Uint8Array(res * res * 4);
  for (let j = 0; j < res; j++) {
    const z = -HALF + (j + 0.5) * px;
    for (let i = 0; i < res; i++) {
      const x = -HALF + (i + 0.5) * px;
      const n = fbm(x / 130, z / 130, 3), n2 = noise(x / 14, z / 14);
      let col = mix(base, base2, smooth(0.35, 0.65, n));
      const gr = ZONES.grass(x, z); if (gr > 0) col = mix(col, mix(grass2, grass, n2), gr);
      const cy = ZONES.canyon(x, z); if (cy > 0) col = mix(col, mix(red, red2, smooth(0.3, 0.7, n)), cy);
      const bs = ZONES.basalt(x, z); if (bs > 0) col = mix(col, mix(basalt, base, smooth(0.66, 0.8, n) * 0.6), bs);
      const mt = ZONES.mount(x, z); if (mt > 0) col = mix(col, mix(rock, snow, smooth(62, 95, heightAt(x, z))), smooth(0.05, 0.45, mt));
      const st = ZONES.salt(x, z);
      if (st > 0) {
        const crack = Math.abs(noise(x / 11, z / 11) - 0.5) < 0.018 ? 0.82 : 1;
        col = mix(col, salt.map((v) => v * crack), smooth(0.1, 0.8, st));
      }
      const ny = normalAt(x, z, 4)[1];
      col = mix(col, mix(rock, red, cy), smooth(0.93, 0.72, ny));
      // Leito da represa: lama escura, mais clara na beirada.
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r * 1.6) {
        const h = heightAt(x, z), wet = smooth(LAKE.level + 0.75, LAKE.level + 0.1, h), deep = depthOn(x, z, h);
        col = mix(col, mix([80, 65, 50], [32, 48, 48], smooth(0, 1.2, deep)), wet);
      }
      const k = 0.9 + n2 * 0.2;
      const o = (j * res + i) * 4;
      img.data[o] = col[0] * k; img.data[o + 1] = col[1] * k; img.data[o + 2] = col[2] * k; img.data[o + 3] = 255;
      splat[o] = bs * 255; splat[o + 1] = gr * 255; splat[o + 2] = smooth(0.1, 0.8, st) * 255;
    }
  }
  g.putImageData(img, 0, 0);
  const rc = document.createElement('canvas'); rc.width = rc.height = res;
  const rg = rc.getContext('2d', { willReadFrequently: true });
  rg.lineCap = rg.lineJoin = 'round'; rg.strokeStyle = '#fff';
  rg.lineWidth = 7 * (res / SIZE);
  for (const road of ROADS) { rg.beginPath(); road.forEach(([x, z], k) => rg[k ? 'lineTo' : 'moveTo']((x + HALF) * (res / SIZE), (z + HALF) * (res / SIZE))); rg.stroke(); }
  const rd = rg.getImageData(0, 0, res, res).data;
  for (let i = 0; i < res * res; i++) splat[i * 4 + 3] = rd[i * 4 + 3];
  c.splat = { data: splat, size: res };
  // Estradas de terra com trilhas de pneu.
  const sc = res / SIZE;
  const path = (road) => { g.beginPath(); road.forEach(([x, z], k) => g[k ? 'lineTo' : 'moveTo']((x + HALF) * sc, (z + HALF) * sc)); };
  g.lineCap = g.lineJoin = 'round';
  for (const [w, style] of [[13, 'rgba(92,66,45,.45)'], [8.5, '#8a6a4e'], [5.2, '#6e5340'], [1.8, '#8d6f53']])
    for (const r of ROADS) { path(r); g.lineWidth = w * sc; g.strokeStyle = style; g.stroke(); }
  for (const s of [...Object.values(SITES), ...Object.values(PLACES).map((p) => ({ x: p.x, z: p.z, r: p.r * 0.85 }))]) {
    const cx = (s.x + HALF) * sc, cz = (s.z + HALF) * sc, r = s.r * sc;
    const gd = g.createRadialGradient(cx, cz, r * 0.4, cx, cz, r);
    gd.addColorStop(0, 'rgba(96,78,62,.85)'); gd.addColorStop(1, 'rgba(96,78,62,0)');
    g.fillStyle = gd; g.fillRect(cx - r, cz - r, r * 2, r * 2);
  }
  return c;
}

export function grainTexture() {
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const g = c.getContext('2d'), img = g.createImageData(s, s), R = rng(5);
  for (let j = 0; j < s; j++)
    for (let i = 0; i < s; i++) {
      // Ruído periódico o bastante para repetir sem emenda aparente.
      const wrap = (f) => {
        const a = i / s, b = j / s;
        return noise(a * f, b * f) * (1 - a) * (1 - b) + noise((a - 1) * f, b * f) * a * (1 - b) +
          noise(a * f, (b - 1) * f) * (1 - a) * b + noise((a - 1) * f, (b - 1) * f) * a * b;
      };
      const v = 128 + (wrap(8) - 0.5) * 120 + (wrap(32) - 0.5) * 110 + (R() - 0.5) * 70;
      const o = (j * s + i) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = v; img.data[o + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class Terrain {
  constructor(scene, mapCanvas, grain) {
    const map = new THREE.CanvasTexture(mapCanvas);
    map.colorSpace = THREE.SRGBColorSpace; map.flipY = false; map.anisotropy = 4;
    this.material = new THREE.MeshLambertMaterial({ map });
    this.material.onBeforeCompile = (sh) => {
      sh.uniforms.grain = { value: grain };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vWn;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = position; vWn = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D grain; varying vec3 vW; varying vec3 vWn;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float d1 = texture2D(grain, vW.xz * 0.11).r;
          float d2 = texture2D(grain, vW.xz * 0.017).r;
          float steep = smoothstep(0.9, 0.62, normalize(vWn).y);
          float band = texture2D(grain, vec2(vW.x + vW.z, vW.y * 6.0) * 0.008).r;
          diffuseColor.rgb *= (0.62 + 0.76 * d1) * (0.8 + 0.4 * d2);
          diffuseColor.rgb *= mix(1.0, 0.45 + 1.1 * band + 0.18 * step(0.5, fract(vW.y * 0.23)), steep);`);
    };
    this.chunks = [];
    const n = SIZE / 200;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const x0 = -HALF + i * 200, z0 = -HALF + j * 200;
        const lods = [STEP, 8, 20].map((s) => this.build(x0, z0, s));
        lods.forEach((m) => { m.visible = false; scene.add(m); });
        this.chunks.push({ cx: x0 + 100, cz: z0 + 100, lods });
      }
  }
  build(x0, z0, step) {
    const n = 200 / step, pos = [], nor = [], uv = [], idx = [];
    const vertex = (x, z, drop) => {
      pos.push(x, heightAt(x, z) - drop, z);
      nor.push(...normalAt(x, z, step));
      uv.push((x + HALF) / SIZE, (z + HALF) / SIZE);
    };
    for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) vertex(x0 + i * step, z0 + j * step, 0);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    // Saia nas bordas esconde frestas entre níveis de detalhe.
    const edges = [
      [(k) => [x0 + k * step, z0], (k) => k, false],
      [(k) => [x0 + k * step, z0 + 200], (k) => n * (n + 1) + k, true],
      [(k) => [x0, z0 + k * step], (k) => k * (n + 1), true],
      [(k) => [x0 + 200, z0 + k * step], (k) => k * (n + 1) + n, false],
    ];
    for (const [at, top, flip] of edges) {
      const start = pos.length / 3;
      for (let k = 0; k <= n; k++) vertex(...at(k), 7);
      for (let k = 0; k < n; k++) {
        const a = top(k), b = top(k + 1), c = start + k, d = start + k + 1;
        if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, this.material);
    m.receiveShadow = true; m.matrixAutoUpdate = false;
    return m;
  }
  update(x, z, view) {
    for (const c of this.chunks) {
      const d = Math.hypot(c.cx - x, c.cz - z);
      const lvl = d < view.near ? 0 : d < view.near * 2.1 ? 1 : 2;
      c.lods.forEach((m, i) => { m.visible = i === lvl && d < view.far + 150; });
    }
  }
}
