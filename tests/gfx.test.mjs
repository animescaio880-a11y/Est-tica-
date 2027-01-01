import { bigParts, behindHill, occluded } from '../src/js/gfx/cull.js';
import { buildWorld, waterDepth, roadClearance, wrecks } from '../src/js/world/map.js';
import { LAKE } from '../src/js/world/lake.js';
import test from 'node:test';
import { Climate, forecast, KINDS, LOOKS } from '../src/js/gfx/climate.js';
import assert from 'node:assert/strict';
import { QUALITY, TIERS, TOGGLES, detectTier, resolveQuality, createGovernor } from '../src/js/gfx/quality.js';

test('os quatro níveis têm os mesmos campos', () => {
  const keys = Object.keys(QUALITY.low).sort();
  for (const t of TIERS) assert.deepEqual(Object.keys(QUALITY[t]).sort(), keys, t);
});

test('custo nunca diminui quando o nível sobe', () => {
  for (const k of ['far', 'props', 'grass', 'shadow', 'cascades', 'tex', 'bloom', 'volumetric', 'probe', 'clouds', 'cloudMap', 'particles'])
    for (let i = 1; i < TIERS.length; i++) assert.ok(QUALITY[TIERS[i]][k] >= QUALITY[TIERS[i - 1]][k], `${k} em ${TIERS[i]}`);
});

test('detecção: celular nunca começa em Alto; software fica no Baixo', () => {
  const mobile = { mobile: true, cores: 8, memory: 8 };
  assert.equal(detectTier({ ...mobile, gpu: 'ANGLE (ARM, Mali-G52 MC2, OpenGL ES 3.2)' }), 'medium'); // Redmi 14C
  assert.equal(detectTier({ ...mobile, gpu: 'Adreno (TM) 750' }), 'medium');
  assert.equal(detectTier({ ...mobile, gpu: 'Mali-G31' }), 'low');
  assert.equal(detectTier({ ...mobile, gpu: 'Mali-G52', memory: 2 }), 'low');
  assert.equal(detectTier({ gpu: 'Google SwiftShader' }), 'low');
  assert.equal(detectTier({ gpu: 'NVIDIA GeForce RTX 4070', cores: 16, memory: 8 }), 'ultra');
  assert.equal(detectTier({ gpu: 'NVIDIA GeForce GTX 1060', cores: 8, memory: 8 }), 'high');
  assert.equal(detectTier({ gpu: 'Intel(R) UHD Graphics 620', cores: 8, memory: 8 }), 'medium');
});

test('escolha do jogador vence a detecção e as chaves desligam efeitos', () => {
  assert.equal(resolveQuality('auto', 'medium').tier, 'medium');
  assert.equal(resolveQuality('ultra', 'low').tier, 'ultra');
  assert.equal(resolveQuality('lixo', 'lixo').tier, 'medium');
  const off = resolveQuality('ultra', 'ultra', { bloom: false, motionBlur: false, dof: false });
  assert.ok(!off.bloom && !off.motionBlur && !off.dof);
  const low = resolveQuality('low', 'low', { motionBlur: true, grain: true });
  assert.ok(!low.motionBlur && !low.grain && !low.post);
  assert.equal(TOGGLES.grain, false);
});

test('sem alvos HDR o pós é desligado; sem MSAA entra FXAA', () => {
  const q = resolveQuality('ultra', 'ultra', {}, { floatTargets: false });
  assert.ok(!q.post && !q.taa && !q.ssr);
  const h = resolveQuality('high', 'high', {}, { floatTargets: true, maxSamples: 0 });
  assert.ok(h.post && h.msaa === 0 && h.fxaa);
});

test('governador só desce depois de muito tempo ruim com resolução mínima', () => {
  const g = createGovernor(3);
  assert.equal(g.sample(10, 0.9, 'high'), null); // ainda há resolução para cortar
  assert.equal(g.sample(10, 0.6, 'high'), null);
  assert.equal(g.sample(10, 0.6, 'high'), null);
  assert.equal(g.sample(10, 0.6, 'high'), 'medium');
  for (let i = 0; i < 9; i++) assert.equal(g.sample(10, 0.6, 'low'), null);
});

test('oclusão cozida: canto entre chão e parede escurece, campo aberto não', async () => {
  const { bakeAO } = await import('../src/js/gfx/bake.js');
  const quad = (a, b, c, d) => [...a, ...b, ...c, ...a, ...c, ...d];
  const pos = new Float32Array([...quad([-3, 0, -3], [-3, 0, 3], [3, 0, 3], [3, 0, -3]), ...quad([0, 0, -3], [0, 0, 3], [0, 3, 3], [0, 3, -3])]);
  const corner = new Float32Array([0.05, 0, 0, 0.05, 0, 0, 0.05, 0, 0]), open = new Float32Array([2.8, 0, 0, 2.8, 0, 0, 2.8, 0, 0]);
  const up = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]);
  const all = new Float32Array([...pos, ...corner, ...open]), nor = new Float32Array(all.length);
  nor.set(up, pos.length); nor.set(up, pos.length + 9);
  const ao = bakeAO(all, nor);
  const a = ao[pos.length / 3], b = ao[pos.length / 3 + 3];
  assert.ok(a < 0.85 && b > 0.95 && a < b, `canto ${a} aberto ${b}`);
});

test('todas as cores das construções têm material escolhido de propósito', async () => {
  const { isMapped, materialFor, LAYER_COUNT, TILE, DEPTH } = await import('../src/js/gfx/matmap.js');
  const { readFileSync } = await import('node:fs');
  assert.equal(TILE.length, LAYER_COUNT); assert.equal(DEPTH.length, LAYER_COUNT);
  for (const file of ['js/world/structures.js', 'js/world/places3d.js']) {
    const src = readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8');
    for (const line of src.split('\n')) {
      if (/Material|Light|fog|color\.set/.test(line)) continue; // luzes e brilhos não são peças
      for (const [, hex] of line.matchAll(/0x([0-9a-f]{6})\b/gi)) assert.ok(isMapped(parseInt(hex, 16)), `${file}: 0x${hex}`);
    }
  }
  assert.ok(materialFor(0x000001) < LAYER_COUNT);
});

test('clima: determinístico, começa limpo e responde ao lugar e à hora', () => {
  assert.equal(forecast(5, 0, { hour: 12 }), 'clear');
  const seen = new Set();
  let basalt = 0, snow = 0;
  for (let slot = 1; slot < 300; slot++) {
    assert.equal(forecast(5, slot, { hour: 12 }), forecast(5, slot, { hour: 12 }));
    for (const hour of [6, 12, 23]) seen.add(forecast(5, slot, { hour }));
    seen.add(forecast(5, slot, { hour: 12, region: 'basalt' }));
    if (forecast(5, slot, { hour: 12, region: 'basalt' }) === 'ash') basalt++;
    if (forecast(5, slot, { hour: 23, region: 'mount' }) === 'snow') snow++;
  }
  assert.deepEqual([...seen].sort(), [...KINDS].sort());
  assert.ok(basalt > 140 && snow > 140, `cinzas ${basalt}, neve ${snow}`);
});

test('clima: troca gradual, chão molha e seca, tempestade cobre', () => {
  const c = new Climate();
  c.update(0, { choice: 'auto', played: 0 });
  c.update(0, { choice: 'rain' });
  assert.equal(c.rain, 1); assert.equal(c.wet, 1); // escolha nos ajustes vale na hora
  c.update(1, { choice: 'auto', played: 0 });
  assert.ok(c.rain > 0.5 && c.rain < 1, `transição ${c.rain}`);
  for (let i = 0; i < 1500; i++) c.update(0.1, { choice: 'auto', played: 0 });
  assert.ok(c.rain < 0.01 && c.wet === 0, `seco: ${c.rain} ${c.wet}`);
  c.update(0.1, { choice: 'snow', storm: 1 });
  assert.equal(c.snow, 0); assert.ok(c.wind > 3);
  for (const kind of KINDS) assert.ok(LOOKS[kind], kind);
});

test('LOD: tira peças miúdas e mantém as grandes, mesmo finas', () => {
  // Três triângulos soltos: um grande, um miúdo e um fio comprido.
  const pos = [0, 0, 0, 3, 0, 0, 0, 3, 0, 9, 9, 9, 9.1, 9, 9, 9, 9.1, 9, 5, 0, 0, 5.01, 0, 0, 5, 8, 0];
  assert.deepEqual(bigParts(pos, [0, 1, 2, 3, 4, 5, 6, 7, 8]), [0, 1, 2, 6, 7, 8]);
});

test('oclusão: morro no meio esconde, terreno plano não', () => {
  const flat = () => 0, hill = (x) => (x > 90 && x < 130 ? 30 : 0), eye = { x: 0, y: 3, z: 0 };
  assert.equal(behindHill(eye, 260, 6, 0, flat), false);
  assert.equal(behindHill(eye, 260, 6, 0, hill), true);
  assert.equal(behindHill(eye, 260, 90, 0, hill), false); // alto o bastante para aparecer
  assert.equal(behindHill(eye, 60, 6, 0, () => 50), false); // de perto nunca some
  assert.equal(occluded(eye, { cx: 260, cz: 0, top: 6, radius: 8 }, hill), true);
});

test('represa: funda no meio, rasa na beira, seca fora e longe de estradas e itens', () => {
  buildWorld();
  assert.ok(waterDepth(LAKE.x, LAKE.z) > 1.2);
  let max = 0;
  for (let a = 0; a < 6.28; a += 0.2) {
    assert.equal(waterDepth(LAKE.x + Math.cos(a) * LAKE.r * 1.5, LAKE.z + Math.sin(a) * LAKE.r * 1.5), 0);
    for (let d = 0; d < LAKE.r * 1.3; d += 3) max = Math.max(max, waterDepth(LAKE.x + Math.cos(a) * d, LAKE.z + Math.sin(a) * d));
  }
  assert.ok(max <= 2.1, `funda demais: ${max}`);
  assert.ok(roadClearance(LAKE.x, LAKE.z) > LAKE.r * 1.25);
  for (const w of wrecks) assert.ok(Math.hypot(w.x - LAKE.x, w.z - LAKE.z) > LAKE.r * 1.3);
});
