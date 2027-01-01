// Síntese das amostras do jogo. Puro: devolve Float32Array, sem WebAudio.
// Em vez de osciladores contínuos, cada som é montado a partir do que o produz:
// explosões do motor, pedras sob o pneu, rajadas, cordas dedilhadas, metal.
import { rng } from '../core/util.js';

const TAU = Math.PI * 2;
const lowpass = (data, sr, hz, wrap = false) => {
  const k = 1 - Math.exp((-TAU * hz) / sr);
  let y = 0;
  if (wrap) for (let i = 0; i < data.length; i++) y += k * (data[i] - y); // aquece o filtro para emendar o laço
  for (let i = 0; i < data.length; i++) { y += k * (data[i] - y); data[i] = y; }
  return data;
};
const highpass = (data, sr, hz, wrap = false) => {
  const low = lowpass(data.slice(), sr, hz, wrap);
  for (let i = 0; i < data.length; i++) data[i] -= low[i];
  return data;
};
export function normalize(data, peak = 0.9) {
  let mean = 0, max = 0;
  for (const v of data) mean += v;
  mean /= data.length;
  for (let i = 0; i < data.length; i++) { data[i] -= mean; max = Math.max(max, Math.abs(data[i])); }
  if (max > 0) for (let i = 0; i < data.length; i++) data[i] *= peak / max;
  return data;
}
// Soma em anel: a cauda que passa do fim volta ao começo, então o laço não tem emenda.
const addWrap = (out, at, i, v) => { out[(at + i) % out.length] += v; };

// Ressonador de dois polos excitado por um grão de ruído.
function grain(out, sr, R, at, hz, dur, amp, q = 6) {
  const n = Math.max(8, (dur * sr) | 0), w = (TAU * hz) / sr, r = Math.exp(-w / (2 * q));
  const a1 = 2 * r * Math.cos(w), a2 = -r * r, g = (1 - r) * amp * 3;
  let y1 = 0, y2 = 0;
  for (let i = 0; i < n * 2; i++) {
    const x = i < n ? (R() * 2 - 1) * (1 - i / n) ** 2 : 0;
    const y = x * g + a1 * y1 + a2 * y2;
    y2 = y1; y1 = y;
    addWrap(out, at, i, y);
  }
}

// Motor de 4 cilindros, 4 tempos: duas explosões por volta, ressonâncias fixas do escapamento.
export function engineLoop(sr, rpm, seed = 1) {
  const R = rng(seed), cycle = 120 / rpm, cycles = Math.max(8, Math.ceil(1.6 / cycle));
  const n = Math.round(cycles * cycle * sr), out = new Float32Array(n), firing = n / (cycles * 4);
  const cylinder = [1, 0.78, 0.92, 0.72];
  // Os modos médios existem porque alto-falante de celular quase não reproduz o grave.
  const modes = [[58, 0.022, 1], [104, 0.015, 0.8], [187, 0.009, 0.6], [342, 0.006, 0.55], [640, 0.0045, 0.4], [910, 0.003, 0.25], [1650, 0.0016, 0.1]];
  const jitter = 0.035 * Math.min(1, 900 / rpm);
  for (let k = 0; k < cycles * 4; k++) {
    const at = (Math.round(k * firing + (R() - 0.5) * firing * jitter) + n) % n;
    const amp = cylinder[k % 4] * (0.88 + R() * 0.24);
    const phase = modes.map(() => R() * 0.6);
    const len = (0.07 * sr) | 0;
    let noise = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sr, rise = Math.min(1, t / 0.0012);
      let v = 0;
      for (let m = 0; m < modes.length; m++) v += modes[m][2] * Math.exp(-t / modes[m][1]) * Math.sin(TAU * modes[m][0] * t + phase[m]);
      noise += 0.22 * (R() * 2 - 1 - noise);
      v += noise * 1.5 * Math.exp(-t / 0.006);
      addWrap(out, at, i, v * amp * rise);
    }
    // Batida mecânica de válvulas, bem baixa.
    grain(out, sr, R, (at + ((firing * 0.5) | 0)) % n, 2400 + R() * 900, 0.0025, 0.14, 4);
  }
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 1.15); // saturação cria harmônicos audíveis
  return normalize(out, 0.85);
}

// Pneu em terra: estalos de pedrisco sobre um ronco grave.
export function gravelLoop(sr, seconds = 4, seed = 2) {
  const R = rng(seed), n = (sr * seconds) | 0, out = new Float32Array(n);
  for (let k = 0; k < seconds * 260; k++) {
    const hz = 600 * Math.pow(7, R()), amp = 0.04 + Math.pow(R(), 4);
    grain(out, sr, R, (R() * n) | 0, hz, 0.002 + R() * 0.012, amp, 3 + R() * 4);
  }
  const rumble = new Float32Array(n);
  for (let i = 0; i < n; i++) rumble[i] = R() * 2 - 1;
  lowpass(lowpass(rumble, sr, 130, true), sr, 190, true);
  normalize(rumble, 0.3);
  normalize(out, 0.75);
  for (let i = 0; i < n; i++) out[i] += rumble[i];
  return normalize(out, 0.85);
}

// Ruído rosa emendado por cruzamento de potência constante.
export function windLoop(sr, seconds = 9, seed = 3, brightness = 900) {
  const R = rng(seed), n = (sr * seconds) | 0, x = sr | 0, raw = new Float32Array(n + x);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = R() * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913;
    raw[i] = b0 + b1 + b2 + w * 0.1848;
  }
  lowpass(raw, sr, brightness);
  highpass(raw, sr, 60);
  const out = raw.slice(0, n);
  for (let i = 0; i < x; i++) { const t = i / x; out[i] = raw[n + i] * Math.cos((t * Math.PI) / 2) + raw[i] * Math.sin((t * Math.PI) / 2); }
  return normalize(out, 0.8);
}

// Grilos: cada um canta em trincas curtas com a própria altura e o próprio ritmo.
export function cricketLoop(sr, seconds = 8, seed = 4) {
  const R = rng(seed), n = (sr * seconds) | 0, out = new Float32Array(n);
  for (const [hz, every, amp] of [[4350, 0.62, 1], [4880, 0.83, 0.55], [3920, 1.14, 0.35]]) {
    const chirps = Math.round(seconds / every);
    for (let c = 0; c < chirps; c++) {
      const start = ((c + R() * 0.25) * n) / chirps, pulses = 3 + ((R() * 2) | 0), f = hz * (0.99 + R() * 0.02);
      for (let p = 0; p < pulses; p++) {
        const at = (start + p * 0.031 * sr) | 0, len = (0.018 * sr) | 0;
        for (let i = 0; i < len; i++) addWrap(out, at, i, amp * Math.sin((Math.PI * i) / len) ** 2 * Math.sin((TAU * f * i) / sr));
      }
    }
  }
  return normalize(out, 0.7);
}

// Corda dedilhada (Karplus-Strong): a base do violão da trilha.
export function pluck(sr, hz, seconds = 3.2, seed = 5) {
  const R = rng(seed), n = (sr * seconds) | 0, out = new Float32Array(n);
  const period = sr / hz - 0.5, len = Math.floor(period), frac = period - len, line = new Float32Array(len);
  for (let i = 0; i < len; i++) line[i] = R() * 2 - 1;
  lowpass(line, sr, 2600, true);
  const pick = Math.max(1, (len * 0.18) | 0), shaped = line.map((v, i) => v - line[(i + pick) % len]);
  line.set(shaped);
  const decay = Math.pow(0.001, 1 / (hz * seconds * 1.15));
  let pos = 0, last = 0, ap = 0;
  const c = (1 - frac) / (1 + frac); // filtro passa-tudo afina a fração de amostra
  for (let i = 0; i < n; i++) {
    const v = line[pos];
    const avg = decay * 0.5 * (v + last);
    last = v;
    const tuned = c * avg + ap;
    ap = avg - c * tuned;
    line[pos] = tuned;
    out[i] = v;
    pos = (pos + 1) % len;
  }
  const fade = (sr * 0.08) | 0;
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade;
  return normalize(out, 0.8);
}

// Metal batido: parciais que não são harmônicas, cada uma morrendo no seu tempo.
export function clank(sr, base = 520, seconds = 0.6, seed = 6) {
  const R = rng(seed), n = (sr * seconds) | 0, out = new Float32Array(n);
  for (const [ratio, amp, tau] of [[1, 1, 0.16], [1.61, 0.7, 0.11], [2.63, 0.5, 0.08], [4.02, 0.35, 0.05], [5.74, 0.2, 0.03]]) {
    const f = base * ratio * (0.98 + R() * 0.04);
    for (let i = 0; i < n; i++) out[i] += amp * Math.exp(-i / sr / tau) * Math.sin((TAU * f * i) / sr);
  }
  grain(out, sr, R, 0, 3200, 0.004, 1.4, 2);
  return normalize(out, 0.8);
}

export function crash(sr, seed = 7) {
  const R = rng(seed), n = (sr * 0.9) | 0, out = new Float32Array(n);
  let phase = 0, noise = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (TAU * (42 + 60 * Math.exp(-t / 0.05))) / sr;
    noise += 0.25 * (R() * 2 - 1 - noise);
    out[i] = Math.sin(phase) * Math.exp(-t / 0.13) + noise * 1.6 * Math.exp(-t / 0.07);
  }
  const metal = clank(sr, 230, 0.6, seed + 1);
  for (let i = 0; i < metal.length; i++) out[i] += metal[i] * 0.4;
  for (let k = 0; k < 70; k++) {
    const t = R() * R() * 0.55;
    grain(out, sr, R, (t * sr) | 0, 900 + R() * 3200, 0.004, 0.5 * (1 - t / 0.6), 4);
  }
  for (let i = n - 800; i < n; i++) out[i] *= (n - i) / 800;
  return normalize(out, 0.95);
}

export function thunder(sr, seed = 8) {
  const R = rng(seed), n = (sr * 4.5) | 0, out = new Float32Array(n);
  const peaks = [[0, 1], [0.22 + R() * 0.2, 0.8], [0.7 + R() * 0.4, 0.6], [1.5 + R() * 0.4, 0.35]];
  let brown = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let env = 0;
    for (const [at, a] of peaks) if (t >= at) env += a * Math.min(1, (t - at) / 0.02) * Math.exp(-(t - at) / 0.75);
    brown = 0.985 * brown + 0.17 * (R() * 2 - 1);
    out[i] = brown * env;
  }
  lowpass(out, sr, 420);
  for (let k = 0; k < 90; k++) grain(out, sr, R, (R() * R() * 0.4 * sr) | 0, 1200 + R() * 2500, 0.003, 0.3, 2);
  for (let i = n - sr; i < n; i++) out[i] *= (n - i) / sr;
  return normalize(out, 0.9);
}

// Interruptor mecânico (no lugar do bipe).
export function click(sr, seed = 9) {
  const R = rng(seed), out = new Float32Array((sr * 0.05) | 0);
  grain(out, sr, R, 0, 2100, 0.003, 1, 3);
  for (let i = 0; i < out.length; i++) out[i] += 0.3 * Math.exp(-i / sr / 0.006) * Math.sin((TAU * 190 * i) / sr);
  return normalize(out, 0.6);
}

// Passo em cascalho: calcanhar e ponta.
export function footstep(sr, seed = 10) {
  const R = rng(seed), out = new Float32Array((sr * 0.28) | 0);
  for (const [t0, a] of [[0, 1], [0.09, 0.55]])
    for (let k = 0; k < 45; k++) {
      const t = t0 + R() * R() * 0.07;
      grain(out, sr, R, (t * sr) | 0, 500 * Math.pow(7, R()), 0.003 + R() * 0.006, a * (0.1 + R() ** 3), 3);
    }
  return normalize(out, 0.7);
}

// Chiado de rádio com estalos.
export function staticLoop(sr, seconds = 3, seed = 11) {
  const R = rng(seed), n = (sr * seconds) | 0, out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (R() * 2 - 1) * 0.35;
  for (let k = 0; k < seconds * 40; k++) grain(out, sr, R, (R() * n) | 0, 800 + R() * 4000, 0.002 + R() * 0.004, R() ** 2 * 1.5, 2);
  highpass(out, sr, 250, true);
  return normalize(out, 0.7);
}

// Onda do pulso: golpe grave e crepitar que se afasta.
// Chuva: chiado de fundo mais gotas soltas, cada uma um grão ressonante.
export function rainLoop(sr, seconds = 3, seed = 14) {
  const R = rng(seed), n = Math.round(seconds * sr), out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = (R() * 2 - 1) * 0.3;
  highpass(out, sr, 600, true);
  lowpass(out, sr, 5200, true);
  for (let k = 0; k < seconds * 460; k++) { const a = R(); grain(out, sr, R, (R() * n) | 0, 800 + a * a * 3800, 0.0015 + R() * 0.006, 0.03 + R() * R() * 0.22, 8); }
  return normalize(out, 0.8);
}
export function pulseBurst(sr, seed = 12) {
  const R = rng(seed), n = (sr * 1.4) | 0, out = new Float32Array(n);
  let phase = 0, noise = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    phase += (TAU * (38 + 70 * Math.exp(-t / 0.09))) / sr;
    noise += (0.04 + 0.5 * Math.min(1, t / 0.6)) * (R() * 2 - 1 - noise);
    out[i] = Math.sin(phase) * Math.exp(-t / 0.3) + noise * 0.75 * Math.min(1, t / 0.05) * Math.exp(-t / 0.35);
  }
  for (let k = 0; k < 120; k++) { const t = R() * 0.9; grain(out, sr, R, (t * sr) | 0, 1800 + R() * 3500, 0.003, 0.25 * (1 - t), 8); }
  for (let i = n - 2000; i < n; i++) out[i] *= (n - i) / 2000;
  return normalize(out, 0.9);
}

// Eco do planalto: ruído que decai, um canal de cada lado.
export function impulse(sr, seconds = 1.8, seed = 13) {
  const R = rng(seed), n = (sr * seconds) | 0;
  return [0, 1].map(() => {
    const out = new Float32Array(n);
    for (let i = (sr * 0.025) | 0; i < n; i++) out[i] = (R() * 2 - 1) * Math.exp((-4.5 * i) / n);
    return lowpass(out, sr, 3200);
  });
}

// Marchas: a rotação sobe dentro de cada marcha e cai na troca.
const GEARS = [0, 6, 11, 16.5, 23, 40];
export function engineRpm(speed, throttle) {
  const v = Math.abs(speed);
  if (v < 0.6) return 820 + throttle * 1500;
  let g = 0;
  while (g < GEARS.length - 2 && v > GEARS[g + 1]) g++;
  const k = Math.min(1, (v - GEARS[g]) / (GEARS[g + 1] - GEARS[g]));
  return (g ? 1500 + k * 1400 : 900 + k * 2000) + throttle * 300;
}

// Pesos da mistura entre as rotações gravadas (só duas vizinhas soam).
export const ENGINE_POINTS = [850, 1400, 2200, 3200];
export function engineMix(rpm) {
  const p = ENGINE_POINTS, w = p.map(() => 0);
  if (rpm <= p[0]) w[0] = 1;
  else if (rpm >= p[p.length - 1]) w[p.length - 1] = 1;
  else {
    let i = 0;
    while (rpm > p[i + 1]) i++;
    const t = (rpm - p[i]) / (p[i + 1] - p[i]);
    w[i] = Math.cos((t * Math.PI) / 2); w[i + 1] = Math.sin((t * Math.PI) / 2);
  }
  return w;
}
