// Mistura do som com WebAudio. As amostras vêm de audio/synth.js. Só inicia após um toque.
import * as Y from './audio/synth.js';

const SR = 32000; // taxa das amostras geradas (o navegador converte na reprodução)
// Violão: mi menor pentatônico, grave a médio.
const NOTES = [82.41, 110, 123.47, 146.83, 164.81, 196, 220, 246.94, 293.66, 329.63];
const PHRASES = [[0, 4, 6, 7], [1, 4, 6, 8], [0, 3, 5, 7], [2, 5, 7, 9], [4, 6], [1, 6, 7], [0, 5]];

export function createAudio({ context = null } = {}) {
  let ctx = null, master, sfx, music, verbSend, musicSend, layers = null;
  const raw = {}, samples = {};
  const vol = { master: 0.7, music: 0.5 };
  let nextPhrase = 4, clock = 0, gust = 0.5, gustT = 0, rpm = 820, lastStep = 0, phraseN = 0;

  // As amostras são geradas na tela de carregamento, em pedaços, antes de existir som.
  const jobs = [
    ...Y.ENGINE_POINTS.map((r, i) => () => (raw['engine' + i] = Y.engineLoop(SR, r, 20 + i))),
    () => (raw.gravel = Y.gravelLoop(SR)),
    () => (raw.wind = Y.windLoop(SR)),
    () => (raw.crickets = Y.cricketLoop(SR)),
    () => (raw.static = Y.staticLoop(SR)),
    ...[0, 1].map((half) => () => NOTES.forEach((f, i) => { if (i % 2 === half) raw['note' + i] = Y.pluck(SR, f, 3.4, 40 + i); })),
    () => { raw.click = Y.click(SR); raw.step = Y.footstep(SR); raw.step2 = Y.footstep(SR, 31); raw.clank = Y.clank(SR); },
    () => { raw.crash = Y.crash(SR); raw.pulse = Y.pulseBurst(SR); },
    () => (raw.thunder = Y.thunder(SR)),
    () => (raw.rain = Y.rainLoop(SR)),
  ];
  const prepare = () => { while (jobs.length) jobs.shift()(); };

  const gain = (v, dest) => { const g = ctx.createGain(); g.gain.value = v; g.connect(dest); return g; };
  const filter = (type, f, dest, q) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q) n.Q.value = q; n.connect(dest); return n; };
  const buffer = (channels, rate = SR) => { const b = ctx.createBuffer(channels.length, channels[0].length, rate); channels.forEach((d, i) => b.getChannelData(i).set(d)); return b; };
  const loop = (buf, dest, offset = 0) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(dest); s.start(0, offset); return s; };
  const to = (param, v, t = 0.08) => param.setTargetAtTime(v, ctx.currentTime, t);

  function play(name, { volume = 1, rate = 1, delay = 0, wet = 0, bus = null, pan = 0 } = {}) {
    const buf = samples[name];
    if (!ctx || !buf) return;
    const s = ctx.createBufferSource(), nodes = [];
    s.buffer = buf; s.playbackRate.value = rate;
    let out = bus || sfx;
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; p.connect(out); nodes.push(p); out = p; }
    const g = gain(volume, out);
    s.connect(g); nodes.push(g);
    if (wet) { const send = gain(wet, bus === music ? musicSend : verbSend); g.connect(send); nodes.push(send); }
    s.start(ctx.currentTime + delay);
    s.onended = () => nodes.forEach((n) => n.disconnect());
  }
  const note = (i, delay, volume, pan = 0) => play('note' + i, { volume, delay, pan, wet: 0.55, bus: music });

  function build() {
    prepare();
    for (const [name, data] of Object.entries(raw)) samples[name] = buffer([data]);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12; limiter.knee.value = 12; limiter.ratio.value = 6; limiter.release.value = 0.3;
    limiter.connect(ctx.destination);
    master = gain(vol.master, limiter);
    sfx = gain(1, master);
    music = gain(vol.music, master);
    const verb = ctx.createConvolver();
    verb.buffer = buffer(Y.impulse(ctx.sampleRate), ctx.sampleRate); // o convolvedor exige a taxa do aparelho
    verb.connect(gain(0.5, master));
    verbSend = gain(1, verb);
    musicSend = gain(vol.music, verbSend); // o eco da música também obedece ao volume da música

    // Motor: quatro rotações em laço, cruzadas conforme o giro.
    const engine = { out: gain(0, sfx) };
    engine.tone = filter('lowpass', 1500, engine.out);
    const presence = filter('peaking', 620, engine.tone, 0.8);
    presence.gain.value = 8;
    engine.parts = Y.ENGINE_POINTS.map((r, i) => { const g = gain(0, presence); return { g, src: loop(samples['engine' + i], g), rpm: r }; });
    const gravel = { g: gain(0, sfx) };
    gravel.tone = filter('lowpass', 3000, gravel.g);
    gravel.src = loop(samples.gravel, gravel.tone);
    // Duas leituras defasadas do mesmo vento escondem a repetição.
    const wind = { g: gain(0, sfx) };
    wind.tone = filter('lowpass', 500, wind.g);
    loop(samples.wind, wind.tone); loop(samples.wind, wind.tone, 4.3);
    const crickets = gain(0, sfx);
    loop(samples.crickets, crickets);
    const osc = (f, dest) => { const o = ctx.createOscillator(); o.frequency.value = f; o.connect(dest); o.start(); return o; };
    const radio = { storm: gain(0, sfx), eco: gain(0, sfx), tune: gain(0, sfx), low: gain(0, sfx), carrier: gain(0, sfx) };
    loop(samples.static, filter('bandpass', 2200, radio.storm, 0.6));
    radio.band = filter('bandpass', 1400, radio.eco, 7); loop(samples.static, radio.band, 1.1);
    radio.dial = filter('bandpass', 900, radio.tune, 2); loop(samples.static, radio.dial, 2.2);
    osc(97, radio.low); osc(101.5, radio.low); // batimento grave do Eco
    radio.voice = osc(440, radio.carrier);
    const rain = { g: gain(0, sfx) };
    rain.tone = filter('lowpass', 6000, rain.g);
    loop(samples.rain, rain.tone); loop(samples.rain, rain.tone, 1.37);
    layers = { engine, gravel, wind, crickets, radio, rain };
  }

  function start() {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (ctx) { ctx.resume?.()?.catch(() => {}); return; }
    if (context) ctx = context;
    else {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
    }
    // Uma falha de som nunca pode parar o jogo: segue mudo.
    try { build(); } catch (e) { console.error(e); layers = null; }
  }

  return {
    jobs, start,
    click: () => play('click', { volume: 0.5 }),
    door: () => { play('clank', { volume: 0.28, rate: 0.42 }); play('click', { volume: 0.5, rate: 0.6, delay: 0.07 }); },
    success: () => [4, 6, 7, 9].forEach((n, i) => note(n, i * 0.13, 0.9, (i - 1.5) * 0.2)),
    pickup: () => { play('clank', { volume: 0.45, rate: 1.5, wet: 0.2 }); play('clank', { volume: 0.3, rate: 2.1, delay: 0.09, wet: 0.2 }); },
    crash: (k) => play('crash', { volume: Math.min(1, 0.25 + k * 0.12), rate: 0.9 + Math.random() * 0.2, wet: 0.25 }),
    thunder: () => play('thunder', { volume: 0.9, rate: 0.8 + Math.random() * 0.35, delay: 0.3 + Math.random() * 0.6, wet: 0.4 }),
    pulse: () => play('pulse', { volume: 0.9, wet: 0.5 }),
    // Aviso de tempestade: trovão distante e duas notas graves.
    warn: () => { play('thunder', { volume: 0.35, rate: 1.3, wet: 0.3 }); note(1, 0, 0.9); note(0, 0.45, 0.9); },
    setVolume(m, mu) { vol.master = m; vol.music = mu; if (layers) { to(master.gain, m); to(music.gain, mu); to(musicSend.gain, mu); } },
    suspend() { ctx?.suspend?.()?.catch(() => {}); },
    get state() { return ctx?.state || 'none'; },
    tuning(active, match = 0, freq = 3) {
      if (!layers) return;
      const r = layers.radio;
      to(r.tune.gain, active ? 0.2 * (1 - match * 0.92) : 0, 0.05);
      to(r.dial.frequency, 300 + freq * 380, 0.05);
      to(r.carrier.gain, active ? 0.05 * match * match : 0, 0.05);
      to(r.voice.frequency, 190 + freq * 62 * (match > 0.9 ? 1 : 1.035), 0.05);
    },
    update(dt, { driving, speed, throttle, offroad, storm, danger, playing, night = 0, stride = null, rain = 0 }) {
      if (!layers) return;
      clock += dt;
      const s = Math.abs(speed), on = playing && driving;
      const { engine, gravel, wind, crickets, radio } = layers;
      // Dentro da cabine a chuva soa mais abafada que a pé.
      to(layers.rain.g.gain, playing ? rain * (on ? 0.17 : 0.24) : 0, 0.6);
      to(layers.rain.tone.frequency, on ? 3200 : 6500, 0.3);

      rpm += (Y.engineRpm(speed, throttle) - rpm) * Math.min(1, dt * 7);
      const w = Y.engineMix(rpm);
      engine.parts.forEach((p, i) => { to(p.g.gain, w[i], 0.05); to(p.src.playbackRate, Math.max(0.7, Math.min(1.45, rpm / p.rpm)), 0.05); });
      to(engine.tone.frequency, 1100 + throttle * 2200 + rpm * 0.3, 0.1);
      to(engine.out.gain, on ? 0.19 + throttle * 0.11 : 0, 0.12);

      to(gravel.g.gain, on ? Math.min(offroad ? 0.34 : 0.22, s * (offroad ? 0.022 : 0.012)) : 0);
      to(gravel.src.playbackRate, 0.55 + Math.min(0.85, s * 0.036), 0.15);
      to(gravel.tone.frequency, 1100 + s * 130 + (offroad ? 900 : 0), 0.2);

      if ((gustT -= dt) <= 0) { gustT = 1.5 + Math.random() * 3; gust = Math.random(); }
      to(wind.g.gain, 0.05 + gust * 0.08 + storm * 0.55 + (on ? s * 0.0035 : 0), 0.9);
      to(wind.tone.frequency, 260 + gust * 420 + storm * 900 + (on ? s * 14 : 0), 0.9);
      to(crickets.gain, playing ? night * (1 - storm) * (1 - rain) * 0.055 * (s > 6 ? 0.35 : 1) : 0, 0.8);

      to(radio.storm.gain, playing ? storm * storm * 0.1 : 0, 0.4);
      to(radio.eco.gain, playing ? Math.min(0.3, danger * 0.25) : 0, 0.15);
      to(radio.band.frequency, 900 + Math.sin(clock * 2.3) * 500 + Math.sin(clock * 5.7) * 250, 0.08);
      to(radio.low.gain, playing ? Math.min(0.11, danger * 0.09) : 0, 0.3);

      // Passos a pé, no ritmo do balanço da câmera.
      if (stride !== null && playing) {
        const k = Math.floor(stride / Math.PI);
        if (k !== lastStep) { lastStep = k; play(k % 2 ? 'step' : 'step2', { volume: 0.32, rate: 0.9 + Math.random() * 0.2 }); }
      }
      // Trilha esparsa: frases curtas de violão separadas por silêncio.
      if ((nextPhrase -= dt) <= 0) {
        const tense = danger > 0.2 || storm > 0.5;
        const phrase = tense ? [0, 0] : PHRASES[(phraseN++ * 3 + ((Math.random() * PHRASES.length) | 0)) % PHRASES.length];
        phrase.forEach((n, i) => note(n, i * (tense ? 0.8 : 0.32 + Math.random() * 0.2), tense ? 0.6 : 0.34, (Math.random() - 0.5) * 0.5));
        nextPhrase = tense ? 3 : (playing ? 11 : 6) + Math.random() * 8;
      }
    },
  };
}
