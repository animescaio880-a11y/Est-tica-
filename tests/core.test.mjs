import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/js/world/map.js';
import { Vehicle } from '../src/js/vehicle/physics.js';
import * as G from '../src/js/game/state.js';
import * as S from '../src/js/game/save.js';
import { createScaler } from '../src/js/core/util.js';

M.buildWorld();
const idle = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const flat = () => new Vehicle(M.SITES.base.x, M.SITES.base.z + 6, Math.PI / 2);

test('mundo: alturas finitas e locais planos', () => {
  assert.ok(M.heights.every(Number.isFinite));
  for (const [id, s] of Object.entries(M.SITES)) assert.ok(M.normalAt(s.x, s.z)[1] > 0.96, `${id} inclinado`);
});

test('estradas: inclinação dirigível', () => {
  let worst = 0, where;
  M.ROADS.forEach((road, r) => {
    for (let i = 3; i < road.length; i += 3) {
      const a = road[i - 3], b = road[i];
      const g = Math.abs(M.heightAt(...b) - M.heightAt(...a)) / Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (g > worst) { worst = g; where = [r, b.map(Math.round)]; }
    }
  });
  console.log('  pior inclinação em estrada:', worst.toFixed(3), JSON.stringify(where));
  assert.ok(worst < 0.32);
});

test('veículo: repousa sem tremer nem afundar', () => {
  const v = flat(); v.advance(idle, 0.1); for (let i = 0; i < 50; i++) v.advance(idle, 0.1);
  assert.equal(v.grounded, 4);
  assert.ok(Math.hypot(...v.vel) < 0.15, `vel ${Math.hypot(...v.vel)}`);
  assert.ok(v.up[1] > 0.98);
  const h = v.pos[1] - M.heightAt(v.pos[0], v.pos[2]);
  assert.ok(h > 0.5 && h < 1.3, `altura ${h}`);
});

test('veículo: acelera, freia e dá ré', () => {
  const v = flat();
  for (let i = 0; i < 25; i++) v.advance({ ...idle, throttle: 1 }, 0.1);
  const top = v.speed;
  assert.ok(top > 8, `velocidade ${top}`);
  for (let i = 0; i < 30; i++) v.advance({ ...idle, brake: 1 }, 0.1);
  assert.ok(v.speed < 1, `freio ${v.speed}`);
  for (let i = 0; i < 20; i++) v.advance({ ...idle, brake: 1 }, 0.1);
  assert.ok(v.speed < -1, `ré ${v.speed}`);
});

test('veículo: direção positiva vira à esquerda sem capotar', () => {
  const v = flat(); const y0 = v.yaw;
  for (let i = 0; i < 20; i++) v.advance({ ...idle, throttle: 0.6, steer: 1 }, 0.1);
  let d = v.yaw - y0; d = Math.atan2(Math.sin(d), Math.cos(d));
  assert.ok(d > 0.4, `guinada ${d}`);
  assert.ok(v.up[1] > 0.85);
});

test('veículo: colisão forte gera dano e não atravessa', () => {
  M.addSolid(30, 306, 2);
  const v = new Vehicle(2, 306, Math.PI / 2);
  let max = 0;
  for (let i = 0; i < 60; i++) { v.advance({ ...idle, throttle: 1 }, 0.1); max = Math.max(max, v.impact); }
  assert.ok(max > 1, `impacto ${max}`);
  assert.ok(Math.hypot(v.pos[0] - 30, v.pos[2] - 306) > 2.5);
});

test('veículo: queda de cabeça para baixo é detectada e não atravessa o chão', () => {
  const v = flat(); v.q = [0, 0, 1, 0]; v.pos[1] += 3;
  for (let i = 0; i < 40; i++) v.advance(idle, 0.1);
  assert.ok(v.flippedFor > 2);
  assert.ok(v.pos[1] > M.heightAt(v.pos[0], v.pos[2]));
});

// Piloto automático: segue as estradas com a física real.
function drive(route) {
  const v = new Vehicle(route[0][0], route[0][1], Math.atan2(route[8][0] - route[0][0], route[8][1] - route[0][1]));
  let k = 0, t = 0, stuck = 0, last = 0, hits = [];
  while (k < route.length - 1 && t < 600) {
    while (k < route.length - 1 && Math.hypot(route[k][0] - v.pos[0], route[k][1] - v.pos[2]) < 8) k++;
    const tg = route[k];
    let a = Math.atan2(tg[0] - v.pos[0], tg[1] - v.pos[2]) - v.yaw;
    a = Math.atan2(Math.sin(a), Math.cos(a));
    const want = Math.abs(a) > 0.5 ? 6 : 13;
    v.advance({ ...idle, steer: a * 2.2, throttle: v.speed < want ? 0.8 : 0, brake: v.speed > want + 3 ? 0.5 : 0 }, 0.05);
    t += 0.05; stuck += 0.05;
    if (v.impact > 0) { hits.push([v.pos[0] | 0, v.pos[2] | 0, +v.impact.toFixed(1)]); v.impact = 0; }
    if (k > last) { last = k; stuck = 0; }
    if (stuck > 15 || v.flippedFor > 2) return { ok: false, k, t, at: [v.pos[0] | 0, v.pos[2] | 0], next: tg.map(Math.round) };
  }
  return { ok: k >= route.length - 1, t, hits };
}

test('piloto automático percorre todas as estradas, ida e volta, sem bater', () => {
  M.ROADS.forEach((road, i) => {
    for (const [dir, route] of [['ida', road], ['volta', road.slice().reverse()]]) {
      const r = drive(route);
      assert.ok(r.ok, `estrada ${i} ${dir}: ${JSON.stringify(r)}`);
      assert.deepEqual(r.hits, [], `estrada ${i} ${dir}: batidas`);
      console.log(`  estrada ${i} ${dir}: ${r.t.toFixed(0)} s`);
    }
  });
});

test('estruturas não invadem a pista e continuam alcançáveis', () => {
  for (const [id, s] of Object.entries(M.SITES)) {
    const items = M.layoutOf(id);
    const gap = ([, x, z]) => M.roadClearance(s.x + x, s.z + z);
    for (const it of items) assert.ok(gap(it) - it[4] >= 2.5, `${id} ${it[0]}: folga ${(gap(it) - it[4]).toFixed(1)}`);
    for (const it of items.filter((i) => i[0] === 'pump')) assert.ok(gap(it) <= 6.5, `${id}: bomba longe da estrada`);
    // A oficina fica no pátio: basta poder encostar saindo alguns metros da pista.
    for (const it of items.filter((i) => i[0] === 'bench')) assert.ok(gap(it) <= 12, `${id}: oficina longe da estrada`);
    const tower = items.find((i) => i[0] === 'tower'), con = items.find((i) => i[0] === 'console');
    if (tower) assert.ok(Math.hypot(tower[1] - con[1], tower[2] - con[2]) < 9, `${id}: console longe da torre`);
  }
});

test('resolução automática ignora a volta do segundo plano', () => {
  const sc = createScaler();
  const run = (fps, secs) => { for (let i = 0; i < fps * secs; i++) sc.sample(1 / fps); };
  for (let i = 0; i < 6; i++) { run(40, 6); sc.sample(30); }
  assert.equal(sc.scale, 1);
  run(20, 10); assert.ok(sc.scale < 0.95, 'reduz quando o aparelho é lento de verdade');
  run(60, 60); assert.equal(sc.scale, 1.25);
});

test('campanha: cinco repetidoras, final e bloqueios', () => {
  const s = G.newState();
  assert.equal(G.finish(s, 'transmit'), false);
  for (let i = 0; i < 5; i++) { assert.ok(G.activateTower(s, i)); assert.equal(G.activateTower(s, i), false); }
  assert.ok(G.motherReady(s));
  assert.equal(G.objective(s, [0, 0]).target, M.SITES.mother);
  assert.ok(G.finish(s, 'silence'));
});

test('economia: sucata suficiente para melhorar, compra limitada', () => {
  const total = M.wrecks.reduce((a, w) => a + w.loot, 0) + 5 * 8 + 4;
  const all = 5 * G.COSTS.reduce((a, b) => a + b);
  console.log(`  sucata disponível ${total}, custo de tudo ${all}, carcaças ${M.wrecks.length}`);
  assert.ok(total > all * 0.6);
  const s = G.newState(); s.sucata = 100;
  assert.ok(G.buy(s, 'tank') && G.buy(s, 'tank') && G.buy(s, 'tank'));
  assert.equal(G.buy(s, 'tank'), false);
  assert.equal(s.fuel, 205);
  assert.equal(G.loot(s, 0) > 0, true);
  assert.equal(G.loot(s, 0), 0);
});

test('reparo gasta só o necessário e respeita o saldo', () => {
  const s = G.newState(); s.hull = 35; s.sucata = 2;
  assert.ok(G.repair(s)); assert.equal(s.hull, 75); assert.equal(s.sucata, 0);
  s.sucata = 50; assert.ok(G.repair(s)); assert.equal(s.hull, 100); assert.equal(s.sucata, 48);
  assert.equal(G.repair(s), false);
});

test('pane: reboque devolve à base com recursos', () => {
  const s = G.newState(); s.fuel = 0; s.sucata = 10;
  assert.ok(G.stranded(s)); G.tow(s);
  assert.equal(G.stranded(s), false); assert.equal(s.sucata, 7);
});

test('clima passa por aviso, tempestade e calmaria', () => {
  const w = new G.Weather(); const seen = [];
  for (let i = 0; i < 4000; i++) { const e = w.update(0.25); if (e) seen.push(e); }
  assert.deepEqual(seen.slice(0, 3), ['warning', 'storm', 'clear']);
});

test('Ecos: aparecem à noite, drenam e o pulso desfaz', () => {
  const s = G.newState(); s.time = 23; s.towers[0] = true;
  const e = new G.Echoes(); let near = 0;
  for (let i = 0; i < 400; i++) near = Math.max(near, e.update(0.1, s, [500, 0], 0));
  assert.ok(near > 0);
  assert.ok(e.pulse(s, [500, 0]) > 0);
});

test('salvamento: ida e volta, código de backup e arquivo corrompido', () => {
  const mem = {}; const store = { setItem: (k, v) => (mem[k] = v), getItem: (k) => mem[k] ?? null };
  const s = G.newState(); s.sucata = 33; s.towers[2] = true; s.foot = { x: 1, z: 2, yaw: 3 };
  S.save(store, s);
  assert.deepEqual(S.load(store), s);
  assert.deepEqual(S.importCode(S.exportCode(s)), s);
  mem[S.KEY] = '{quebrado'; assert.equal(S.load(store), null);
  assert.equal(S.importCode('abc'), null);
  assert.equal(S.validate({ v: 1, towers: [1, 1, 1, 1, 1], fuel: 'x' }), null);
  assert.equal(S.save({ setItem() { throw new Error('cheio'); } }, s), false);
});

test('reboque tira o jogador do modo a pé', () => {
  const s = G.newState(); s.foot = { x: 500, z: 500, yaw: 0 }; s.fuel = 0;
  G.tow(s); assert.equal(s.foot, null);
});

test('marcador do mapa vale também depois das cinco repetidoras', () => {
  const s = G.newState(); s.towers = [true, true, true, true, true]; s.waypoint = { x: 1, z: 2, name: 'Marcador' };
  assert.equal(G.objective(s, [0, 0]).target, s.waypoint);
});

test('estacionada em rampa não escorrega', () => {
  const road = M.ROADS[8];
  let best = 0;
  for (let i = 10; i < road.length - 10; i++)
    if (M.heightAt(...road[i + 3]) - M.heightAt(...road[i]) > M.heightAt(...road[best + 3]) - M.heightAt(...road[best])) best = i;
  const [x, z] = road[best], [x2, z2] = road[best + 3];
  const v = new Vehicle(x, z, Math.atan2(x2 - x, z2 - z));
  for (let i = 0; i < 30; i++) v.advance(idle, 0.1);
  const at = v.pos.slice();
  for (let i = 0; i < 300; i++) v.advance(idle, 0.1);
  const moved = Math.hypot(v.pos[0] - at[0], v.pos[2] - at[2]);
  console.log(`  deslocamento em 30 s na maior rampa: ${moved.toFixed(2)} m`);
  assert.ok(moved < 0.5);
});
