// Verificação gráfica no navegador: os quatro níveis, o clima, a água, a otimização e os ajustes.
import { launch } from './browser.mjs';

let passed = 0, failed = 0;
const check = (name, ok, extra = '') => { ok ? passed++ : failed++; console.log(`${ok ? 'ok ' : 'FALHOU '} ${name} ${extra}`); };
const { page, errors, url, close } = await launch({ width: 640, height: 320, scale: 1 });
page.setDefaultTimeout(240000);
await page.goto(url);
await page.waitForFunction(() => window.__game, null, { timeout: 240000 });
await page.click('#b-new');
await page.waitForTimeout(400);
await page.getByRole('button', { name: 'Continuar', exact: true }).click().catch(() => {});

const run = (fn, arg) => page.evaluate(fn, arg);
const clean = () => errors.filter((e) => !/accounts\.google|GPU stall/.test(e));

for (const tier of ['low', 'medium', 'high', 'ultra']) {
  const info = await run((tier) => {
    const g = window.__game;
    g.setQuality(tier); g.setWeather('auto'); g.state.time = 13; g.teleport(0, 310, 3.14); g.step(1.2);
    return { q: g.quality.tier, post: g.quality.post, tris: g.renderer().render.triangles, calls: g.renderer().render.calls };
  }, tier);
  check(`${tier}: desenha a cena`, info.q === tier && info.tris > 20000, `(${info.calls} chamadas, ${info.tris} triângulos)`);
  for (const kind of ['rain', 'snow', 'ash', 'fog']) {
    const w = await run((kind) => { const g = window.__game; g.setWeather(kind); g.step(1.5); const c = g.climate; return { kind: c.kind, rain: c.rain, snow: c.snow, ash: c.ash, fog: c.fog, wet: c.wet, cover: c.snowCover, parts: g.particles }; }, kind);
    check(`${tier}: clima ${kind}`, w.kind === kind && w[kind] > 0.9, kind === 'rain' ? `(chão ${w.wet.toFixed(2)}, ${w.parts} partículas)` : '');
  }
  check(`${tier}: sem erro de sombreador ou de script`, !clean().length, clean().slice(0, 3).join(' | ').slice(0, 600));
}

// Água: reflexo só no Alto e no Ultra, e a caminhonete anda mais devagar dentro dela.
const water = await run(() => {
  const g = window.__game, out = {};
  for (const tier of ['medium', 'high']) {
    g.setQuality(tier); g.setWeather('clear'); g.state.time = 16;
    g.teleport(372, 930, Math.PI / 2); g.step(1.2);
    out[tier] = g.water.uPlanar.value;
  }
  g.teleport(460, 930, 0); g.step(0.6);
  out.wading = g.vehicle.wading;
  return out;
});
check('água: reflexo planar ligado no Alto e desligado no Médio', water.high === 1 && water.medium === 0, `(${water.medium}/${water.high})`);
check('água: a caminhonete entra na represa', water.wading > 0.8, `(${water.wading.toFixed(2)} m)`);

const eye = await run(() => { const g = window.__game; g.stand(460, 930, 0); g.step(0.5); const y = g.camera().position.y; g.teleport(0, 310, 3.14); g.step(0.3); return y; });
check('a pé na represa, os olhos ficam acima da água', eye > -2.5 + 0.2, `(olhos em ${eye.toFixed(2)}, água em -2.50)`);

const drive = async (x, z) => run(([x, z]) => { const g = window.__game; g.teleport(x, z, Math.PI / 2); g.step(0.5); for (let i = 0; i < 60; i++) g.vehicle.advance({ throttle: 1, brake: 0, steer: 0, handbrake: false }, 0.05); return g.vehicle.speed; }, [x, z]);
const dry = await drive(-200, 340), deep = await drive(440, 930);
check('água freia a caminhonete', deep < dry * 0.75, `(${deep.toFixed(1)} contra ${dry.toFixed(1)} m/s)`);

// Partículas ligadas às regras do jogo.
const fx = await run(() => {
  const g = window.__game;
  g.setQuality('medium'); g.setWeather('clear'); g.teleport(0, 310, 3.14); g.state.hull = 100; g.step(4);
  const healthy = g.particles;
  g.state.hull = 12; g.step(3);
  const broken = g.particles;
  g.state.hull = 100;
  return { healthy, broken };
});
check('chassi avariado solta fumaça e faíscas', fx.broken > fx.healthy + 10, `(${fx.healthy} → ${fx.broken})`);

// Otimização: construções distantes usam menos detalhe ou somem atrás de morros.
const cull = await run(() => { const g = window.__game; g.setQuality('medium'); g.teleport(0, 310, 3.14); g.step(1.5); return { ...g.culling }; });
check('LOD ou oclusão atuam ao longe', cull.low + cull.hidden > 0, `(LOD ${cull.low}, ocultas ${cull.hidden})`);

// Trocar de nível várias vezes não acumula memória de vídeo.
const mem = await run(() => {
  const g = window.__game, read = () => ({ ...g.renderer().memory });
  const cycle = () => { for (const t of ['low', 'medium', 'high', 'ultra', 'medium']) { g.setQuality(t); g.state.time = 13; g.step(0.4); } };
  cycle(); cycle();
  const a = read(); cycle(); cycle();
  return { a, b: read() };
});
check('trocar de nível não vaza memória', mem.b.textures <= mem.a.textures + 3 && mem.b.geometries <= mem.a.geometries + 6, `(texturas ${mem.a.textures}→${mem.b.textures}, geometrias ${mem.a.geometries}→${mem.b.geometries})`);

// Ajustes na tela: clima e efeitos existem, cabem e ficam gravados.
await run(() => window.__game.setQuality('low'));
await page.click('#hud [data-open="pause"]');
await page.locator('#pause [data-open="settings"]').click();
await page.locator('#settings details.fx summary').click();
await page.selectOption('#o-weather', 'rain');
await page.waitForTimeout(400);
const saved = await run(() => JSON.parse(localStorage.getItem('estatica.opts')));
check('ajuste de clima fica gravado', saved.weather === 'rain', `(${saved.weather})`);
await page.locator('#settings [data-fx="grain"]').check();
check('efeito de câmera fica gravado', (await run(() => JSON.parse(localStorage.getItem('estatica.opts')).fx.grain)) === true);
const reach = await run(() => {
  const p = document.querySelector('#settings .panel');
  const all = [...p.querySelectorAll('button, select, input')].filter((e) => e.getClientRects().length);
  const low = all.reduce((a, e) => (e.getBoundingClientRect().bottom > a.getBoundingClientRect().bottom ? e : a));
  low.scrollIntoView({ block: 'end' });
  const b = low.getBoundingClientRect();
  return { top: b.top, bottom: b.bottom, h: innerHeight };
});
check('ajustes: o controle mais baixo continua alcançável', reach.top >= 0 && reach.bottom <= reach.h + 1, `(${Math.round(reach.top)}–${Math.round(reach.bottom)} de ${reach.h})`);

check('sem erros no fim', !clean().length, clean().slice(0, 3).join(' | ').slice(0, 600));
console.log(`\n${passed}/${passed + failed} verificações passaram`);
await close();
process.exit(failed ? 1 : 0);
