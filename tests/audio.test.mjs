import test from 'node:test';
import assert from 'node:assert/strict';
import * as Y from '../src/js/audio/synth.js';

const SR = 32000;
const stats = (d) => {
  let peak = 0, sum = 0, bad = 0;
  for (const v of d) { if (!Number.isFinite(v)) bad++; peak = Math.max(peak, Math.abs(v)); sum += v * v; }
  return { peak, rms: Math.sqrt(sum / d.length), bad };
};
// Salto na emenda comparado com os saltos normais entre amostras vizinhas.
const seam = (d) => {
  const jumps = [];
  for (let i = 1; i < d.length; i += 3) jumps.push(Math.abs(d[i] - d[i - 1]));
  jumps.sort((a, b) => a - b);
  return Math.abs(d[0] - d[d.length - 1]) / (jumps[Math.floor(jumps.length * 0.999)] || 1e-9);
};

const all = {
  motor: () => Y.engineLoop(SR, 1400), pedrisco: () => Y.gravelLoop(SR), vento: () => Y.windLoop(SR),
  grilos: () => Y.cricketLoop(SR), corda: () => Y.pluck(SR, 110), metal: () => Y.clank(SR), batida: () => Y.crash(SR),
  trovao: () => Y.thunder(SR), interruptor: () => Y.click(SR), passo: () => Y.footstep(SR), chiado: () => Y.staticLoop(SR),
  pulso: () => Y.pulseBurst(SR), eco: () => Y.impulse(SR)[0], chuva: () => Y.rainLoop(SR),
};

test('amostras: finitas, audíveis e sem estouro', () => {
  for (const [name, make] of Object.entries(all)) {
    const s = stats(make());
    assert.equal(s.bad, 0, `${name} tem valor inválido`);
    assert.ok(s.peak <= 1.001, `${name} estoura (${s.peak})`);
    assert.ok(s.rms > 0.01, `${name} quase mudo (${s.rms})`);
  }
});

test('laços não têm estalo na emenda', () => {
  const loops = { ...Object.fromEntries(Y.ENGINE_POINTS.map((r, i) => [`motor ${r}`, Y.engineLoop(SR, r, 20 + i)])), pedrisco: Y.gravelLoop(SR), vento: Y.windLoop(SR), grilos: Y.cricketLoop(SR), chiado: Y.staticLoop(SR), chuva: Y.rainLoop(SR) };
  for (const [name, d] of Object.entries(loops)) assert.ok(seam(d) <= 1.5, `${name}: emenda ${seam(d).toFixed(2)}`);
});

test('corda dedilhada sai afinada', () => {
  for (const hz of [82.41, 196, 329.63]) {
    const d = Y.pluck(SR, hz), from = 4000, n = 8000;
    let best = 0, lag = 0;
    for (let L = Math.floor(SR / hz * 0.9); L <= Math.ceil(SR / hz * 1.1); L++) {
      let c = 0;
      for (let i = from; i < from + n; i++) c += d[i] * d[i + L];
      if (c > best) { best = c; lag = L; }
    }
    assert.ok(Math.abs(SR / lag - hz) / hz < 0.012, `${hz} Hz saiu ${(SR / lag).toFixed(1)}`);
  }
});

test('mistura do motor: no máximo duas vizinhas, potência constante', () => {
  for (let rpm = 600; rpm <= 3800; rpm += 50) {
    const w = Y.engineMix(rpm);
    assert.ok(w.filter((v) => v > 0.001).length <= 2);
    assert.ok(Math.abs(w.reduce((s, v) => s + v * v, 0) - 1) < 1e-6);
  }
});

test('marchas: rotação fica na faixa e cai na troca', () => {
  for (let v = 0; v <= 45; v += 0.25) {
    const r = Y.engineRpm(v, 1);
    assert.ok(r >= 800 && r <= 3800, `${v} m/s → ${r}`);
  }
  assert.ok(Y.engineRpm(6.2, 0.5) < Y.engineRpm(5.9, 0.5));
});
