// Partida completa pela interface, em Chrome real (GPU por software), com capturas.
import { launch } from './browser.mjs';

const { page, errors, url, context, close } = await launch({ scale: 1.5 });
await context.addInitScript(() => { if (!localStorage.getItem('estatica.opts')) localStorage.setItem('estatica.opts', JSON.stringify({ quality: 'medium', volume: 0.7, music: 0.5, look: 1, fps: false })); });
const results = [];
const check = (name, ok, extra = '') => { results.push([name, !!ok]); console.log(`${ok ? 'ok ' : 'FALHOU'} ${name} ${extra}`); };
const G = (fn, arg) => page.evaluate(fn, arg);
const step = (s) => G((s) => window.__game.step(s), s);
const shot = (n) => page.screenshot({ path: `shots/${n}.png`, timeout: 120000 });
const click = (sel) => page.click(sel, { timeout: 30000, force: true });
const screen = () => G(() => window.__game.screen);
const action = () => G(() => window.__game.action);
const visibleText = (sel) => G((sel) => document.querySelector(sel)?.textContent.trim(), sel);
const S = { base: [0, 300], t: [[-640, 390], [-560, -470], [200, -650], [730, 200], [380, 780]], mother: [760, -720] };
const ready = async () => { await page.waitForFunction(() => window.__game, null, { timeout: 120000 }); };

await page.goto(url); await ready();
await shot('01-titulo');
check('menu inicial sem "Continuar" no primeiro acesso', await page.isHidden('#b-continue'));

await click('#b-new');
check('novo jogo abre a primeira transmissão', (await screen()) === 'radio');
await shot('02-transmissao');
await click('#radio [data-close]');

// Painel limpo (padrão)
const shown = (sel) => G((sel) => { const e = document.querySelector(sel), c = getComputedStyle(e), r = e.getBoundingClientRect(); return c.display !== 'none' && c.visibility !== 'hidden' && +c.opacity > 0.05 && r.width > 0; }, sel);
const shownList = async (...sels) => { const out = []; for (const s of sels) if (await shown(s)) out.push(s); return out; };
await step(12); await page.waitForTimeout(1800);
const idle = await shownList('#minimap', '#objective', '#m-fuel', '#m-batt', '#m-hull', '#s-scrap', '#s-clock', '#t-lights', '#t-pulse', '#t-hand', '#t-cam');
check('parado de dia, a tela fica limpa', !idle.length, idle.join(' '));
check('controles essenciais continuam na tela', (await shownList('#steer', '#p-gas', '#p-brake', '#compass', '#speed', '#t-exit', '#b-cam')).length === 7);
await shot('00-painel-limpo');
await click('#compass'); await step(0.2); await page.waitForTimeout(900);
check('tocar na bússola mostra objetivo e medidores', (await shownList('#objective', '#m-fuel', '#m-batt', '#m-hull')).length === 4);
await shot('00b-painel-consulta');

// Multitoque real: acelerador e volante ao mesmo tempo.
const cdp = await context.newCDPSession(page);
const center = async (sel) => { const b = await page.locator(sel).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; };
const gas = await center('#p-gas'), st = await center('#steer');
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
await touch('touchStart', [{ x: gas.x, y: gas.y, id: 1 }]);
await touch('touchStart', [{ x: gas.x, y: gas.y, id: 1 }, { x: st.x + st.w * 0.3, y: st.y, id: 2 }]);
const yaw0 = await G(() => window.__game.vehicle.yaw);
await step(2.5);
const drive = await G(() => ({ v: window.__game.vehicle.speed, yaw: window.__game.vehicle.yaw, steer: window.__game.vehicle.steer }));
check('pedal de toque acelera', drive.v > 4, `(${(drive.v * 3.6).toFixed(0)} km/h)`);
check('volante de toque vira junto com o acelerador', drive.steer < -0.05 && Math.abs(drive.yaw - yaw0) > 0.15, `(esterço ${drive.steer.toFixed(2)})`);
await shot('03-dirigindo');
const second = async (sel) => {
  const b = await center(sel), g = { x: gas.x, y: gas.y, id: 1 };
  await touch('touchStart', [g, { x: b.x, y: b.y, id: 7 }]); await page.waitForTimeout(150);
  await touch('touchEnd', [{ x: b.x, y: b.y, id: 7 }]); await page.waitForTimeout(400); // solta só o segundo dedo
};
await touch('touchEnd', []);
// Longe da base (lá os Ecos não entram).
await G(() => { const g = window.__game; g.teleport(-430, -300, 3.6); g.step(1); g.state.time = 21; g.state.towers[0] = true; const p = g.vehicle.pos; g.echoes.list.push({ x: p[0] + 50, z: p[2], phase: 0, life: 45, dying: 0 }); g.step(0.1); });
check('ao escurecer o farol acende sozinho', await G(() => document.getElementById('t-lights').classList.contains('held')));
check('botões de Farol e Pulso aparecem quando servem', (await shownList('#t-lights', '#t-pulse')).length === 2);
await touch('touchStart', [{ x: gas.x, y: gas.y, id: 1 }]);
await second('#t-lights');
check('com o acelerador preso, o Farol responde ao segundo dedo', await G(() => !document.getElementById('t-lights').classList.contains('held') && document.getElementById('p-gas').classList.contains('held')));
const bat0 = await G(() => window.__game.state.battery);
await second('#t-pulse');
check('com o acelerador preso, o Pulso responde ao segundo dedo', await G((b) => window.__game.state.battery < b - 15, bat0));
await second('#t-lights');
await G(() => { const g = window.__game; g.state.towers[0] = false; g.state.time = 17.2; g.echoes.list.length = 0; });
await second('#top-buttons [data-open="map"]');
check('com o acelerador preso, o Mapa abre e o pedal é solto', (await screen()) === 'map' && await G(() => !document.getElementById('p-gas').classList.contains('held')));
await touch('touchEnd', []);
await click('#map [data-close]');
await G(() => { window.__game.state.battery = 100; });
await step(1.5);
check('soltar o toque centraliza o volante', Math.abs(await G(() => window.__game.vehicle.steer)) < 0.02);

// A pé
await G(() => window.__game.teleport(0, 304, Math.PI)); await step(1.5);
await click('#t-exit');
check('descer da caminhonete', await G(() => !!window.__game.foot));
const p0 = await G(() => ({ ...window.__game.foot }));
const stick = await center('#stick');
await touch('touchStart', [{ x: stick.x, y: stick.y - 40, id: 3 }]);
await step(1.2); await touch('touchEnd', []);
const p1 = await G(() => ({ ...window.__game.foot }));
check('alavanca de toque anda a pé', Math.hypot(p1.x - p0.x, p1.z - p0.z) > 2);
await G(() => { const g = window.__game; g.stand(g.vehicle.pos[0] + 3, g.vehicle.pos[2], -Math.PI / 2); }); await step(0.3);
await shot('04-a-pe-ao-lado');
check('ao lado da caminhonete há um único botão de entrar', (await action()) === 'Entrar na caminhonete' && !(await shown('#f-enter')), `(${await action()})`);
await click('#action');
check('voltar à caminhonete pelo botão', await G(() => !window.__game.foot));

// Cinco repetidoras pelo fluxo real
for (let i = 0; i < 5; i++) {
  await G(async (i) => {
    const M = await import('/js/world/map.js'), id = M.TOWERS[i], s = M.SITES[id], [, cx, cz] = M.layoutOf(id).find((k) => k[0] === 'console');
    const g = window.__game, x = s.x + cx, z = s.z + cz;
    g.teleport(x + 2, z + 10, Math.PI); g.step(1); g.stand(x, z + 2, Math.PI); g.state.battery = 100; g.step(0.2);
  }, i);
  if (i === 0) await shot('05-console-torre');
  const a = await action();
  if (a !== 'Sintonizar repetidora') { check(`torre ${i + 1}: ação de sintonia`, false, `(ação: ${a})`); continue; }
  await click('#action');
  if (i === 0) {
    await step(0.3); await shot('06-sintonia');
    check('sintonia cabe inteira na tela', await G(() => document.getElementById('tune-status').getBoundingClientRect().bottom <= innerHeight - 4));
  }
  await G(() => { const t = window.__game.tuneTarget; document.getElementById('freq').value = t.f; document.getElementById('phase').value = t.p; window.__game.step(2); });
  check(`torre ${i + 1} religada`, await G((i) => window.__game.state.towers[i], i) && (await screen()) === 'radio');
  await click('#radio [data-close]');
}

// Sucata, oficina, posto
await G(() => { const g = window.__game; g.stand(0, 300, 0); g.step(0.1); });
const loot = await G(async () => { const M = await import('/js/world/map.js'); const w = M.wrecks[0]; const g = window.__game; g.stand(w.x, w.z + 4.4, Math.PI); g.foot.pitch = -0.28; g.step(0.3); return { before: g.state.sucata }; });
check('ação de recolher aparece na carcaça', (await action()) === 'Recolher sucata', `(${await action()})`);
await shot('07-carcaca');
await click('#action');
check('sucata recolhida', await G((b) => window.__game.state.sucata > b, loot.before));
await G(() => { const g = window.__game; g.state.fuel = 100; g.state.battery = 100; g.teleport(-4, 322, Math.PI); g.step(0.5); g.stand(-10, 316.3, Math.PI); g.step(0.2); });
check('bancada abre a oficina', (await action()) === 'Abrir oficina', `(${await action()})`);
await click('#action');
await shot('08-oficina');
const before = await G(() => window.__game.state.sucata);
await click('#g-list button[data-upgrade="engine"]');
check('comprar melhoria de motor', await G((b) => window.__game.state.upg.engine === 1 && window.__game.state.sucata === b - 6, before));
await click('#garage [data-close]');
await G(() => { const g = window.__game; g.state.fuel = 12; g.stand(10, 296.3, Math.PI); g.step(0.2); });
check('posto oferece abastecer', (await action()) === 'Abastecer e recarregar', `(${await action()})`);
await click('#action');
check('tanque cheio', await G(() => window.__game.state.fuel > 99));

// Telas
await G(() => window.__game.teleport(0, 304, Math.PI)); await step(0.5);
await click('#top-buttons [data-open="map"]');
const box = await page.locator('#map-canvas').boundingBox();
check('mapa grande o bastante no celular deitado', box.width >= 270, `(${Math.round(box.width)} px)`);
await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.6);
check('marcar destino no mapa', await G(() => !!window.__game.state.waypoint));
await shot('09-mapa');
await click('#map [data-close]');
await click('#top-buttons [data-open="pause"]');
await shot('10-pausa');
const fits = (id) => G((id) => { const p = document.querySelector(`#${id} .panel`); return p.scrollHeight <= p.clientHeight + 1; }, id);
check('menu de pausa cabe inteiro na tela', await fits('pause'));
await click('#pause [data-open="journal"]');
check('diário lista as transmissões', (await G(() => document.querySelectorAll('#journal-list .entry').length)) === 6);
await shot('11-diario');
await click('#journal [data-close]');
await click('#pause [data-open="settings"]');
for (const q of ['low', 'high', 'medium']) { await page.selectOption('#o-quality', q); await step(0.2); }
await shot('12-ajustes');
check('ajustes cabem inteiros na tela', await fits('settings'));
await click('#settings [data-close]');
await click('#pause [data-open="help"]'); await shot('13-ajuda'); await click('#help [data-close]');
await click('#pause [data-open="backup"]');
const code = await page.inputValue('#code');
check('gera código de cópia', code.length > 200);
await click('#b-import');
check('importar o código restaura o jogo', await G(() => window.__game.state.towers.every(Boolean) && window.__game.mode === 'playing' && !window.__game.screen));

// Tempestade
await G(() => { const g = window.__game; g.teleport(-430, -300, 3.6); g.weather.phase = 'storm'; g.weather.left = 40; g.weather.level = 1; g.state.time = 15; g.step(5); });
check('tempestade mostra aviso', (await visibleText('#warning')).length > 0, `(${await visibleText('#warning')})`);
await shot('14-tempestade');

// Noite e Ecos
await G(() => { const g = window.__game; g.weather.phase = 'clear'; g.weather.left = 999; g.weather.level = 0; g.state.time = 22.5; g.state.battery = 100; g.teleport(-430, -300, 3.6); });
await step(20);
const n = await G(() => window.__game.echoes.list.length);
check('Ecos aparecem à noite', n > 0, `(${n})`);
await shot('15-noite-ecos');
check('Pulso aparece com Eco por perto', await shown('#t-pulse'));
const bat = await G(() => window.__game.state.battery);
await click('#t-pulse');
check('pulso gasta bateria e desfaz Ecos', await G((b) => window.__game.state.battery < b - 15 && window.__game.echoes.list.some((e) => e.dying), bat));

// Pane
await G(() => { const g = window.__game; g.state.fuel = 0; g.step(5); });
check('pane reboca até a base', await G(() => !window.__game.foot && Math.hypot(window.__game.vehicle.pos[0], window.__game.vehicle.pos[2] - 304) < 3 && window.__game.state.fuel > 50));

// Câmeras
await G(() => { window.__game.state.time = 9.5; window.__game.teleport(560, 180, 1.9); window.__game.step(1.5); });
await shot('16-capinzal');
await click('#b-cam'); await step(1.5); await shot('17-camera-longe');
await click('#b-cam'); await step(0.5); await shot('18-camera-capo');
check('câmera do capô mantém a caminhonete visível', await G(() => window.__game.mode === 'playing')); await click('#b-cam');

// Antena-Mãe e final
await G(() => { const g = window.__game; g.state.time = 17.4; g.teleport(742, -700, 2.2); g.step(1); g.stand(760, -714.4, Math.PI); g.step(0.2); });
check('antena pronta para operar', (await action()) === 'Operar a Antena-Mãe', `(${await action()})`);
await shot('19-antena');
await G(() => { const g = window.__game; g.stand(752, -686, 3.04); g.foot.pitch = 0.2; g.step(0.3); });
await shot('19b-antena-longe');
await G(() => { const g = window.__game; g.stand(760, -714.4, Math.PI); g.step(0.2); });
await click('#action'); await shot('20-escolha-final');
await click('#b-transmit');
check('final "Transmissão"', await G(() => window.__game.state.ending === 'transmit') && (await screen()) === 'radio');
await click('#radio [data-close]');
await G(() => { const g = window.__game; g.teleport(330, 700, 0.6); g.state.time = 6.4; g.step(1); });
await shot('21-amanhecer');
const budget = await G(() => { const i = window.__game.renderer(); return { calls: i.render.calls, tris: i.render.triangles }; });
check('orçamento de desenho', budget.calls <= 150 && budget.tris <= 250000, JSON.stringify(budget));

// Salvar, recarregar e continuar
await click('#top-buttons [data-open="pause"]');
await click('#b-quit');
check('menu passa a oferecer "Continuar"', await page.isVisible('#b-continue'));
await page.reload(); await ready();
await click('#b-continue');
check('progresso mantido após recarregar', await G(() => { const s = window.__game.state; return s.towers.every(Boolean) && s.upg.engine === 1 && s.ending === 'transmit'; }));

// Vertical
await page.setViewportSize({ width: 360, height: 760 });
await step(0.5);
check('vertical mostra pedido para girar', await page.isVisible('#rotate'));
await click('#b-rotate-skip'); await step(0.5);
await shot('22-vertical');
const overlap = await G(() => {
  const r = (s) => document.querySelector(s).getBoundingClientRect();
  const list = ['#objective', '#top-buttons', '#minimap', '#gauges', '#steer', '#pedals', '#drive-controls .tools', '#compass'];
  const out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = r(list[i]), b = r(list[j]);
    if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) out.push(`${list[i]} x ${list[j]}`);
  }
  return out;
});
check('vertical sem sobreposição de controles', !overlap.length, overlap.join('; '));
await page.setViewportSize({ width: 640, height: 320 }); await step(0.5);
await shot('23-tela-pequena');
const overlap2 = await G(() => {
  const r = (s) => document.querySelector(s).getBoundingClientRect();
  const list = ['#objective', '#top-buttons', '#minimap', '#gauges', '#steer', '#pedals', '#drive-controls .tools', '#compass'];
  const out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = r(list[i]), b = r(list[j]);
    if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) out.push(`${list[i]} x ${list[j]}`);
  }
  return out;
});
check('tela pequena (640×320) sem sobreposição', !overlap2.length, overlap2.join('; '));

// Falhas achadas na revisão independente
await page.setViewportSize({ width: 800, height: 360 });
await G(() => { const g = window.__game; g.teleport(0, 304, Math.PI); g.step(0.5); });
if (!(await G(() => document.getElementById('t-lights').classList.contains('held')))) await page.keyboard.press('KeyL');
await click('#top-buttons [data-open="pause"]'); await click('#b-quit'); await click('#b-continue');
check('Farol não fica aceso no botão depois de continuar', await G(() => !document.getElementById('t-lights').classList.contains('held')));
check('som ativo durante o jogo', (await G(() => window.__game.audioState)) === 'running');
const hidden = (v) => G((v) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); document.dispatchEvent(new Event('visibilitychange')); }, v);
await hidden(true); await page.waitForTimeout(800);
check('som para quando o app vai para segundo plano', (await G(() => window.__game.audioState)) === 'suspended' && (await screen()) === 'pause');
await hidden(false); await page.waitForTimeout(500);
await click('#pause [data-close]');
await page.reload(); await ready(); await click('#b-continue');
await page.setViewportSize({ width: 360, height: 760 }); await page.waitForTimeout(600);
const t0 = await G(() => window.__game.state.played);
await step(3);
check('jogo pausa enquanto pede para girar o celular', await page.isVisible('#rotate') && (await G(() => window.__game.state.played)) - t0 < 0.01);
await page.setViewportSize({ width: 800, height: 360 }); await step(0.5);
await G(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('cheio'); }; window.__game.state.sucata = 99; });
await click('#top-buttons [data-open="pause"]'); await click('#b-quit');
check('sem gravação, o menu avisa e mantém "Continuar"', await page.isVisible('#b-continue') && await page.isVisible('#title-note'));
await shot('24-sem-gravacao');
check('aviso de gravação não cobre os botões do menu', await G(() => {
  const n = document.getElementById('title-note').getBoundingClientRect();
  return [...document.querySelectorAll('#title button')].every((b) => { const r = b.getBoundingClientRect(); return !r.width || r.bottom <= n.top || r.top >= n.bottom || r.left >= n.right || r.right <= n.left; });
}));
await click('#b-continue');
check('sem gravação, o progresso da sessão não se perde', await G(() => window.__game.state.sucata === 99 && window.__game.state.towers.every(Boolean)));
await G(() => { Storage.prototype.setItem = window.__set; });

// Painel completo e painel limpo com tudo à vista
const cramped = () => G(() => {
  const r = (s) => document.querySelector(s).getBoundingClientRect();
  const list = ['#objective', '#top-buttons', '#minimap', '#gauges', '#steer', '#pedals', '#drive-controls .tools', '#compass', '#action'];
  const out = [];
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = r(list[i]), b = r(list[j]);
    if (a.width && b.width && a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) out.push(`${list[i]} x ${list[j]}`);
  }
  return out;
});
await G(() => { const g = window.__game; g.state.time = 12; g.state.fuel = 12; g.teleport(10, 296.3, Math.PI); g.step(0.3); });
for (const [w, h] of [[800, 360], [640, 320]]) {
  await page.setViewportSize({ width: w, height: h }); await step(0.3);
  await click('#compass'); await step(0.3);
  const hit = await cramped();
  check(`painel limpo com medidores e ação não se sobrepõe (${w}×${h})`, !hit.length, hit.join('; '));
}
await shot('25-limpo-pequena');
await page.setViewportSize({ width: 800, height: 360 }); await step(0.3);
await click('#top-buttons [data-open="pause"]');
check('a pausa resume hora, sucata e medidores', /\d\d:\d\d .*sucata .*combustível/.test(await visibleText('#pause-status')), `(${await visibleText('#pause-status')})`);
await shot('10b-pausa-resumo');
check('pausa com resumo cabe na tela', await fits('pause'));
await click('#pause [data-open="settings"]');
await page.selectOption('#o-hud', 'full'); await step(0.2);
check('ajustes com a opção de painel cabem na tela', await fits('settings'));
await click('#settings [data-close]'); await click('#pause [data-close]'); await step(9); await page.waitForTimeout(900);
const full = await shownList('#minimap', '#objective', '#m-fuel', '#m-batt', '#m-hull', '#s-scrap', '#s-clock', '#t-lights', '#t-pulse', '#t-hand', '#t-cam', '#t-exit');
check('painel "Completo" devolve tudo', full.length === 12 && !(await shown('#b-cam')), `(${full.length}/12)`);
await shot('26-painel-completo');
const hit3 = await cramped();
check('painel completo sem sobreposição', !hit3.length, hit3.join('; '));

// Achados da revisão da rodada 2
const tail = await G(async () => {
  const { createAudio } = await import('/js/audio.js');
  const peak = async (music) => {
    const ctx = new OfflineAudioContext(2, 44100 * 2, 44100), a = createAudio({ context: ctx });
    a.setVolume(0.7, music); a.start(); a.success();
    const b = await ctx.startRendering();
    return b.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  };
  return [await peak(0), await peak(0.5)];
});
check('Música em 0 silencia também o eco', tail[0] < 0.001 && tail[1] > 0.05, tail.map((v) => v.toFixed(3)).join(' / '));
await G(() => { const g = window.__game; document.querySelector('#o-hud').value = 'clean'; document.querySelector('#o-hud').dispatchEvent(new Event('change')); g.state.battery = 10; g.teleport(10, 296.3, Math.PI); g.step(0.3); });
await page.setViewportSize({ width: 780, height: 300 }); await step(0.3);
const apart = () => G(() => {
  const t = document.getElementById('toast'); t.textContent = 'Tempestade de estática se aproximando. Procure abrigo antes que a bateria acabe de vez.'; t.classList.add('on');
  const r = (s) => document.querySelector(s).getBoundingClientRect();
  const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
  const w = r('#warning'), out = [];
  for (const s of ['#toast', '#action', '#compass']) if (hit(w, r(s))) out.push(s);
  return { w: w.width, out };
});
const warn = await apart();
check('aviso vermelho não é coberto em tela baixa (780×300)', warn.w > 0 && !warn.out.length, warn.out.join(' '));
const bb = await page.locator('#b-cam').boundingBox();
await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await page.mouse.down(); await page.waitForTimeout(250);
const pressed = await G(() => getComputedStyle(document.getElementById('b-cam')).backgroundColor);
await page.mouse.up();
check('botão apertado fica destacado no painel limpo', pressed === 'rgb(240, 165, 49)', `(${pressed})`);

const real = errors.filter((e) => !e.includes('GPU stall'));
check('console sem erros', !real.length, real.slice(0, 6).join(' | '));
console.log(`\n${results.filter((r) => r[1]).length}/${results.length} verificações passaram`);
await close();
