// Rodada 3 pela interface, em Chrome real: casas e ruínas, papéis, enigmas, missões e a criatura nova.
import { launch } from './browser.mjs';

const { page, errors, url, context, close } = await launch({ scale: 1.5 });
await context.addInitScript(() => { if (!localStorage.getItem('estatica.opts')) localStorage.setItem('estatica.opts', JSON.stringify({ quality: 'medium', volume: 0.7, music: 0.5, look: 1, fps: false, hud: 'clean' })); });
const results = [];
const check = (name, ok, extra = '') => { results.push([name, !!ok]); console.log(`${ok ? 'ok ' : 'FALHOU'} ${name} ${extra}`); };
const G = (fn, arg) => page.evaluate(fn, arg);
const step = (s) => G((s) => window.__game.step(s), s);
const shot = (n) => page.screenshot({ path: `shots/r3-${n}.png`, timeout: 120000 });
const click = (sel) => page.click(sel, { timeout: 30000, force: true });
const screen = () => G(() => window.__game.screen);
const action = () => G(() => window.__game.action);
const text = (sel) => G((sel) => document.querySelector(sel)?.textContent.trim(), sel);
const sucata = () => G(() => window.__game.state.sucata);
const side = () => G(() => window.__game.state.side);
const ready = () => page.waitForFunction(() => window.__game, null, { timeout: 120000 });
// Elementos inteiros dentro da janela, sem precisar rolar.
const inside = (sel) => G((sel) => [...document.querySelectorAll(sel)].every((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left >= -1 && r.top >= -1 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1; }), sel);

// Põe o jogador a pé num ponto local de um lugar, olhando para um ponto local.
const standAt = (id, from, look, pitch = -0.2) => G(async ({ id, from, look, pitch }) => {
  const { PLACES, toWorld } = await import('/js/world/places.js');
  const p = PLACES[id], a = toWorld(p, ...from), b = toWorld(p, ...look), g = window.__game;
  g.stand(a[0], a[1], Math.atan2(b[0] - a[0], b[1] - a[1])); g.foot.pitch = pitch; g.step(0.3);
}, { id, from, look, pitch });
// Leva a caminhonete para um ponto local de um lugar, de frente para a construção.
const truckAt = (id, at) => G(async ({ id, at }) => {
  const { PLACES, toWorld } = await import('/js/world/places.js');
  const p = PLACES[id], [x, z] = toWorld(p, ...at), g = window.__game;
  g.teleport(x, z, p.a + Math.PI); g.step(1.5);
}, { id, at });

await page.goto(url); await ready();
await click('#b-new'); await click('#radio [data-close]');
await step(0.5);

// ---- Tela de missões ----
await click('#top-buttons [data-open="missions"]');
check('botão Missões abre a lista', (await screen()) === 'missions');
check('missão principal e 5 secundárias', (await G(() => document.querySelectorAll('#mission-list .mission').length)) === 6);
await shot('01-missoes');
await click('#mission-list [data-track="arquivo"]');
check('rastrear muda o estado', await G(() => window.__game.state.track === 'arquivo'));
await click('#mission-list [data-track="arquivo"]');
check('tocar de novo solta o rastreio', await G(() => window.__game.state.track === null));
await click('#mission-list [data-track="arquivo"]');
await click('#missions [data-close]');
await click('#compass'); await step(0.2);
check('objetivo mostra a missão rastreada', /papéis/i.test(await text('#obj-text')), `(${await text('#obj-text')})`);
await click('#top-buttons [data-open="map"]'); await shot('02-mapa-com-alvo'); await click('#map [data-close]');

// ---- Ler um papel na Casa dos Sobral ----
await G(() => { window.__game.state.time = 16; });
await truckAt('h_sobral', [0, 14]);
await shot('03-casa-da-estrada');
await standAt('h_sobral', [2.6, 7.5], [0, 0], -0.05); await shot('04-casa-frente');
await standAt('h_sobral', [-2.0, -0.4], [-2.6, -2.3], -0.45);
check('perto do papel aparece "Ler documento"', (await action()) === 'Ler documento', `(${await action()})`);
await shot('05-papel-na-mesa');
await click('#action');
check('o papel abre com título e texto', (await screen()) === 'paper' && (await text('#paper-title')).length > 3 && (await text('#paper-text')).length > 60);
await shot('06-papel');
check('papel conta para o arquivo', (await side()).docs.length === 1);
await click('#paper [data-close]');
await step(0.2);
check('o mesmo papel passa a "Reler documento"', (await action()) === 'Reler documento', `(${await action()})`);

// ---- Enigma 1: disjuntores ----
await G(() => { window.__game.state.time = 17; });
await truckAt('r_sub', [0, 16]);
await shot('07-ruina-da-estrada');
await standAt('r_sub', [0, -3.6], [0, -6.1], -0.25);
check('o quadro da Subestação é oferecido', (await action()) === 'Mexer nos disjuntores', `(${await action()})`);
await shot('08-quadro-no-mundo');
await click('#action');
check('tela do enigma dos disjuntores', (await screen()) === 'puzzle' && (await G(() => document.querySelectorAll('.breaker').length)) === 9);
await shot('09-disjuntores');
check('os 9 disjuntores cabem na tela', await inside('.breaker, #puzzle-close'));
let before = await sucata();
const presses = await G(async () => {
  const { toggle, breakersSolved } = await import('/js/game/puzzles.js');
  const cells = window.__game.puzzle.cells;
  let best = null;
  for (let m = 0; m < 512; m++) {
    let c = cells; const list = [];
    for (let i = 0; i < 9; i++) if (m >> i & 1) { c = toggle(c, i); list.push(i); }
    if (breakersSolved(c) && (!best || list.length < best.length)) best = list;
  }
  return best;
});
for (const i of presses) await click(`.breaker[data-i="${i}"]`);
check('disjuntores resolvidos pagam 22 sucatas', (await sucata()) === before + 22, `(${presses.length} toques)`);
await shot('10-disjuntores-abertos');
await click('#puzzle-board .primary'); await step(0.2);
check('enigma resolvido não é oferecido de novo', (await action()) !== 'Mexer nos disjuntores', `(${await action()})`);

// ---- Enigma 2: cofre ----
await standAt('r_sismica', [0, -3.6], [0, -6.1], -0.25);
check('o cofre é oferecido na Estação Sísmica', (await action()) === 'Abrir cofre', `(${await action()})`);
await click('#action');
await shot('11-cofre');
check('o cofre cabe na tela', await inside('.dial button, #safe-open, #puzzle-close'));
before = await sucata();
await click('#safe-open');
check('senha errada não abre nem paga', (await text('#puzzle-status')) === 'SENHA ERRADA' && (await sucata()) === before);
const dial = async (i, n) => { for (let k = 0; k < n; k++) await click(`.dial button[data-up="${i}"]`); };
await dial(1, 3); await dial(2, 1); await dial(3, 7);
await click('#safe-open');
check('a senha 03:17 abre e paga 25', (await sucata()) === before + 25);
await click('#puzzle-close');

// ---- Enigma 3: cabos ----
await standAt('r_lab', [0, -3.6], [0, -6.1], -0.25);
check('o circuito é oferecido no Laboratório', (await action()) === 'Religar circuito', `(${await action()})`);
await click('#action');
await shot('12-cabos');
check('os 16 trechos cabem na tela', await inside('.tile, #puzzle-close'));
before = await sucata();
await click('.tile[data-i="5"]'); await click('#puzzle-close'); await step(0.2);
const kept = await G(() => window.__game.puzzle.grid.tiles.map((t) => t.rot).join(''));
await click('#action');
check('sair e voltar guarda o que já foi girado', (await G(() => window.__game.puzzle.grid.tiles.map((t) => t.rot).join(''))) === kept);
const turns = await G(() => { const b = window.__game.puzzle.grid; return b.tiles.map((t, i) => (b.solution[i] - t.rot + 4) % 4); });
for (let i = 0; i < 16; i++) {
  for (let k = 0; k < turns[i]; k++) {
    if (await G(() => !!document.querySelector('#puzzle-board.solved'))) break;
    await click(`.tile[data-i="${i}"]`);
  }
}
check('circuito fechado paga 30 sucatas', (await sucata()) === before + 30);
await shot('13-cabos-fechados');
await click('#puzzle-close');

// ---- Gerador dos Sobral ----
for (const part of ['vela', 'bobina', 'correia']) {
  await G(async (part) => {
    const Q = await import('/js/game/missions.js'), s = Q.partSpot(part), g = window.__game;
    g.stand(s.x + 1.3, s.z, -Math.PI / 2); g.foot.pitch = -0.6; g.step(0.3);
  }, part);
  const a = await action();
  if (part === 'vela') await shot('14-peca');
  if (a?.startsWith('Pegar ')) await click('#action');
  check(`peça "${part}" pode ser pega`, (await side()).parts.includes(part), `(ação: ${a})`);
}
await standAt('h_sobral', [8.6, 1.2], [6.4, 1.2], -0.4);
check('gerador pronto para conserto', (await action()) === 'Consertar gerador', `(${await action()})`);
before = await sucata();
await click('#action'); await step(0.5);
check('gerador consertado paga 20 sucatas', (await side()).generator && (await sucata()) === before + 20);
await G(() => { window.__game.state.time = 21.5; window.__game.state.towers[0] = true; });
await standAt('h_sobral', [6, 12], [0, 0], 0);
await G(() => { const g = window.__game, f = g.foot; g.echoes.list.push({ x: f.x + 6, z: f.z, phase: 0, life: 45, dying: 0 }); g.step(1.5); });
check('casa com gerador é abrigo: o Eco some', await G(() => window.__game.echoes.safe && !window.__game.echoes.list.length));
await shot('15-casa-acesa-noite');
await G(() => { window.__game.state.towers[0] = false; window.__game.state.time = 12; });

// ---- Sensores ----
before = await sucata();
for (const id of ['s1', 's2', 's3', 's4']) {
  await G(async (id) => {
    const { SENSORS } = await import('/js/world/places.js'), [x, z] = SENSORS[id], g = window.__game;
    g.stand(x + 2, z, -Math.PI / 2); g.foot.pitch = -0.2; g.step(0.3);
  }, id);
  const a = await action();
  if (id === 's1') await shot('16-sensor');
  if (a === 'Religar sensor') await click('#action');
  check(`sensor ${id} religado`, (await side()).sensors.includes(id), `(ação: ${a})`);
}
check('quatro sensores pagam 18 e revelam o mapa', (await sucata()) === before + 18 && (await G(() => window.__game.state.discovered.length)) === 400);

// ---- Carga frágil ----
const pickup = () => G(async () => { const Q = await import('/js/game/missions.js'), s = Q.pickupSpot(), g = window.__game; g.teleport(s.x + 3, s.z + 3, 0); g.step(1); });
await G(() => { window.__game.state.fuel = 100; window.__game.state.battery = 100; window.__game.state.hull = 100; });
// Perto da bomba, abastecer vem antes de carregar.
await G(async () => {
  const M = await import('/js/world/map.js'), Q = await import('/js/game/missions.js'), s = M.SITES.p1, it = M.layoutOf('p1').find((i) => i[0] === 'pump'), c = Q.pickupSpot(), g = window.__game;
  const px = s.x + it[1], pz = s.z + it[2];
  g.state.fuel = 30; g.teleport(px + (c.x - px) * 0.3, pz + (c.z - pz) * 0.3, 0); g.step(0.3);
});
check('perto da bomba, abastecer vem primeiro', (await action()) === 'Abastecer e recarregar', `(${await action()})`);
// A pé ao lado da célula com a caminhonete longe: o botão explica o que falta.
await G(async () => {
  const Q = await import('/js/game/missions.js'), c = Q.pickupSpot(), g = window.__game;
  g.state.fuel = 100; g.teleport(c.x + 40, c.z + 40, 0); g.step(0.3); g.stand(c.x + 1.5, c.z, -Math.PI / 2); g.step(0.2);
});
check('a pé, com a caminhonete longe, o botão continua visível', (await action()) === 'Carregar célula', `(${await action()})`);
await click('#action'); await step(0.2);
check('e avisa para trazer a caminhonete', /mais perto/.test(await text('#toast')) && (await G(() => !window.__game.state.side.cargo)), `(${await text('#toast')})`);
await pickup();
check('Posto Arenito oferece a célula', (await action()) === 'Carregar célula', `(${await action()})`);
await click('#action'); await step(0.5);
check('célula embarca e o relógio aparece', await G(() => !!window.__game.state.side.cargo && !document.getElementById('mission-bar').hidden));
await shot('17-carga');
await G(() => { window.__game.state.side.cargo.left = 0.2; window.__game.step(1); });
check('estourar o tempo perde a célula sem pagar', await G(() => !window.__game.state.side.cargo && !window.__game.state.side.done.includes('carga')));
await pickup();
if ((await action()) === 'Carregar célula') await click('#action');
check('dá para tentar de novo', await G(() => !!window.__game.state.side.cargo));
before = await sucata();
await truckAt('r_lab', [0, 11]);
check('no Laboratório aparece "Entregar célula"', (await action()) === 'Entregar célula', `(${await action()})`);
if ((await action()) === 'Entregar célula') await click('#action');
check('entrega paga 25 sucatas', (await sucata()) === before + 25);

// ---- Criatura e caça ----
await G(() => { const g = window.__game; g.state.towers[0] = true; g.state.time = 22.5; g.state.battery = 100; g.state.track = null; g.teleport(-430, -300, 3.6); g.step(1); g.echoes.list.length = 0; g.echoes.cool = 999; });
const spawn = (d, lateral) => G(({ d, lateral }) => {
  const g = window.__game, v = g.vehicle, f = v.forward;
  g.echoes.list.push({ x: v.pos[0] + f[0] * d + f[2] * lateral, z: v.pos[2] + f[2] * d - f[0] * lateral, phase: lateral, life: 45, dying: 0 });
}, { d, lateral });
await spawn(30, 6); await spawn(26, -7);
await step(3); await shot('18-criaturas-chegando');
let bat = await G(() => window.__game.state.battery);
await step(5);
check('a criatura perto drena a bateria', (bat - (await G(() => window.__game.state.battery))) > 8, `(−${(bat - await G(() => window.__game.state.battery)).toFixed(1)}%)`);
check('o aviso explica o que está acontecendo', /sugando/i.test(await text('#warning')), `(${await text('#warning')})`);
await shot('19-criaturas-sugando');
// Vista de lado, a pé, para conferir o desenho.
await G(() => {
  const g = window.__game, e = g.echoes.list[0], v = g.vehicle;
  const mx = (e.x + v.pos[0]) / 2, mz = (e.z + v.pos[2]) / 2, dx = e.x - v.pos[0], dz = e.z - v.pos[2], d = Math.hypot(dx, dz) || 1;
  const x = mx - (dz / d) * 5.5, z = mz + (dx / d) * 5.5;
  g.stand(x, z, Math.atan2(mx - x, mz - z)); g.foot.pitch = -0.08; g.step(0.1);
});
await shot('20-criatura-de-lado');
await G(() => { const g = window.__game, v = g.vehicle; g.teleport(v.pos[0], v.pos[2], v.yaw); g.step(0.1); });
await G(() => { window.__game.state.battery = 100; });
let total = 0;
for (let round = 0; round < 3 && total < 6; round++) {
  await G(() => { window.__game.echoes.list.length = 0; });
  await spawn(14, 4); await spawn(16, -5);
  await step(0.3);
  before = await sucata(); bat = await G(() => window.__game.state.battery);
  if (round === 0) { await click('#t-pulse'); await step(0.25); await shot('21-criaturas-desfeitas'); }
  else await G(() => document.getElementById('t-pulse') && dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' })));
  await step(1.2);
  total = (await side()).hunt;
}
check('6 Ecos desfeitos concluem a Noite de caça', (await G(() => window.__game.state.side.done.includes('caca'))), `(${total}/6)`);
bat = await G(() => window.__game.state.battery);
await G(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyQ' })));
check('depois da missão o pulso gasta 12', Math.abs(bat - (await G(() => window.__game.state.battery)) - 12) < 0.5);
await G(() => { const g = window.__game; g.echoes.list.length = 0; g.state.time = 12; g.state.towers[0] = false; });

// ---- Os 14 papéis, andando até cada um ----
const spots = await G(async () => {
  const { PLACES, HOUSE, RUIN, toWorld } = await import('/js/world/places.js');
  return Object.values(PLACES).flatMap((p) => p.docs.map((doc, i) => {
    const local = (p.kind === 'ruin' ? RUIN : HOUSE).docs[i], [x, z] = toWorld(p, ...local), [fx, fz] = toWorld(p, local[0] * 0.75, local[1] * 0.75);
    return { doc, x, z, fx, fz };
  }));
});
const missed = [];
before = await sucata();
for (const s of spots) {
  if ((await side()).docs.includes(s.doc)) continue;
  await G((s) => { const g = window.__game; g.stand(s.fx, s.fz, Math.atan2(s.x - s.fx, s.z - s.fz)); g.foot.pitch = -0.6; g.step(0.2); }, s);
  if ((await action()) === 'Ler documento') { await click('#action'); if ((await screen()) === 'paper') await click('#paper [data-close]'); }
  if (!(await side()).docs.includes(s.doc)) missed.push(`${s.doc} (${await action()})`);
}
check('os 14 papéis podem ser lidos', !missed.length && (await side()).docs.length === 14, missed.join(', '));
check('arquivo completo paga 20', (await sucata()) === before + 20);
check('cinco missões secundárias concluídas', (await side()).done.length === 5, (await side()).done.join(','));
await G(() => window.__game.step(0.2));
await click('#top-buttons [data-open="pause"]'); await click('#pause [data-open="journal"]');
check('diário lista 14 papéis e a última folha', (await G(() => document.querySelectorAll('#paper-list button:not(:disabled)').length)) === 15);
await shot('22-diario');
await click('#paper-list button:last-child');
check('a última folha abre', (await screen()) === 'paper' && /Última/i.test(await text('#paper-count')));
await shot('23-ultima-folha');
await click('#paper [data-close]'); await click('#journal [data-close]'); await click('#pause [data-close]');
await click('#top-buttons [data-open="missions"]');
check('lista mostra as concluídas sem botão', (await G(() => document.querySelectorAll('#mission-list .mission.done').length)) === 5);
await shot('24-missoes-feitas');
await click('#missions [data-close]');

// ---- Salvar, recarregar ----
const snap = await G(() => ({ sucata: window.__game.state.sucata, side: JSON.stringify(window.__game.state.side) }));
await click('#top-buttons [data-open="pause"]'); await click('#b-quit');
await page.reload(); await ready(); await click('#b-continue');
const back = await G(() => ({ sucata: window.__game.state.sucata, side: JSON.stringify(window.__game.state.side) }));
check('papéis, enigmas e missões voltam depois de recarregar', back.sucata === snap.sucata && back.side === snap.side);

// Jogo salvo da rodada anterior (sem os campos novos) continua funcionando.
await click('#top-buttons [data-open="pause"]'); await click('#b-quit');
await G(() => { const s = JSON.parse(localStorage.getItem('estatica.save.v1')); delete s.side; delete s.track; s.towers = [true, true, false, false, false]; s.sucata = 41; localStorage.setItem('estatica.save.v1', JSON.stringify(s)); });
await page.reload(); await ready(); await click('#b-continue');
check('salvamento antigo mantém torres e sucata', await G(() => { const s = window.__game.state; return s.sucata === 41 && s.towers.filter(Boolean).length === 2 && s.side.docs.length === 0 && s.track === null; }));

// ---- Telas menores ----
for (const [w, h] of [[640, 320], [780, 300], [360, 760]]) {
  await page.setViewportSize({ width: w, height: h }); await step(0.3);
  if (h > w && (await page.isVisible('#rotate'))) await click('#b-rotate-skip');
  await G(() => { window.__game.state.side.puzzles = []; });
  const bad = [];
  for (const [place, label] of [['r_sub', 'Mexer nos disjuntores'], ['r_sismica', 'Abrir cofre'], ['r_lab', 'Religar circuito']]) {
    await standAt(place, [0, -3.6], [0, -6.1], -0.25);
    if ((await action()) !== label) { bad.push(`${place}: ${await action()}`); continue; }
    await click('#action');
    if (!(await inside('.breaker, .tile, .dial button, #safe-open, #puzzle-close'))) bad.push(place);
    await shot(`25-${place}-${w}x${h}`);
    await click('#puzzle-close');
  }
  check(`os três enigmas cabem sem rolar (${w}×${h})`, !bad.length, bad.join('; '));
  await click('#top-buttons [data-open="missions"]');
  await shot(`26-missoes-${w}x${h}`);
  check(`dá para fechar e rolar as missões (${w}×${h})`, (await inside('#missions [data-close]')) && (await G(() => { const p = document.querySelector('#missions .panel'); p.scrollTop = p.scrollHeight; const r = p.querySelector('.mission:last-child').getBoundingClientRect(); const ok = r.bottom <= innerHeight + 1; p.scrollTop = 0; return ok; })));
  await click('#missions [data-close]');
  await standAt('h_sobral', [-2.0, -0.4], [-2.6, -2.3], -0.45);
  if ((await action())?.includes('documento')) {
    await click('#action'); await shot(`27-papel-${w}x${h}`);
    check(`papel: botão Guardar alcançável (${w}×${h})`, await G(() => { const s = document.querySelector('#paper .sheet'); s.scrollTop = s.scrollHeight; const r = s.querySelector('button').getBoundingClientRect(); return r.bottom <= innerHeight + 1 && r.top >= 0; }));
    await click('#paper [data-close]');
  } else check(`papel abre (${w}×${h})`, false, `(${await action()})`);
}
await page.setViewportSize({ width: 800, height: 360 }); await step(0.3);

// ---- Orçamento de desenho perto das construções ----
const heavy = [];
for (const id of ['h_sobral', 'r_lab', 'r_sub', 'h_fazenda']) {
  await truckAt(id, [6, 24]); await G(() => window.__game.step(0.1));
  const b = await G(() => { const i = window.__game.renderer(); return { calls: i.render.calls, tris: i.render.triangles }; });
  heavy.push(`${id} ${b.calls}/${Math.round(b.tris / 1000)}k`);
  if (b.calls > 170 || b.tris > 260000) heavy.push('ACIMA');
}
check('orçamento de desenho perto das construções', !heavy.includes('ACIMA'), heavy.join(' · '));

const real = errors.filter((e) => !e.includes('GPU stall'));
check('console sem erros', !real.length, real.slice(0, 6).join(' | '));
console.log(`\n${results.filter((r) => r[1]).length}/${results.length} verificações passaram`);
await close();
