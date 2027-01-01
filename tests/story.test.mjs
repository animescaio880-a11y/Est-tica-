import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../src/js/world/map.js';
import { PLACES, HOUSE, RUIN, SENSORS, toWorld, collidersOf } from '../src/js/world/places.js';
import { DOCS, DOC_IDS } from '../src/js/game/story.js';
import * as Q from '../src/js/game/missions.js';
import * as P from '../src/js/game/puzzles.js';
import * as G from '../src/js/game/state.js';
import * as S from '../src/js/game/save.js';

M.buildWorld();
const PLAYER = 0.35;
const blocked = (x, z) => M.solidsNear(x, z).some((s) => Math.hypot(x - s.x, z - s.z) < s.r + PLAYER);

// Inunda o chão livre a partir de um ponto de fora: o que o jogador a pé alcança.
function reachable(cx, cz, start, half = 24, cell = 0.25) {
  const n = Math.round((half * 2) / cell), seen = new Uint8Array(n * n), out = [];
  const at = (i, j) => [cx - half + i * cell, cz - half + j * cell];
  const first = [Math.round((start[0] - cx + half) / cell), Math.round((start[1] - cz + half) / cell)];
  assert.ok(!blocked(...at(...first)), 'ponto de partida ocupado');
  const queue = [first]; seen[first[1] * n + first[0]] = 1;
  while (queue.length) {
    const [i, j] = queue.pop(); out.push(at(i, j));
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]])
      if (a >= 0 && b >= 0 && a < n && b < n && !seen[b * n + a]) { seen[b * n + a] = 1; if (!blocked(...at(a, b))) queue.push([a, b]); }
  }
  return out;
}
const within = (cells, x, z, r) => cells.some(([a, b]) => Math.hypot(a - x, b - z) < r);

test('locais: chão plano, fora da pista, longe de carcaças e dos outros locais', () => {
  for (const [id, p] of Object.entries(PLACES)) {
    for (let a = 0; a < 6.28; a += 0.5) assert.ok(M.normalAt(p.x + Math.cos(a) * 9, p.z + Math.sin(a) * 9)[1] > 0.985, `${id} inclinado`);
    assert.ok(M.roadClearance(p.x, p.z) > 40, `${id} perto da pista`);
    assert.ok(M.wrecks.every((w) => Math.hypot(w.x - p.x, w.z - p.z) > 20), `${id} sobre carcaça`);
    assert.ok(Object.values(M.SITES).every((s) => Math.hypot(s.x - p.x, s.z - p.z) > s.r + p.r), `${id} sobre outro local`);
  }
});

test('locais: dá para entrar a pé e alcançar papéis, enigma, peças e gerador', () => {
  for (const [id, p] of Object.entries(PLACES)) {
    const plan = p.kind === 'ruin' ? RUIN : HOUSE;
    const cells = reachable(p.x, p.z, toWorld(p, 0, 18));
    p.docs.forEach((doc, i) => assert.ok(within(cells, ...toWorld(p, ...plan.docs[i]), 2.1), `${id}: ${doc} inalcançável`));
    if (p.puzzle) assert.ok(within(cells, ...toWorld(p, ...RUIN.puzzle), 2.4), `${id}: enigma inalcançável`);
    if (p.generator) { const g = Q.generatorSpot(); assert.ok(within(cells, g.x, g.z, 2.6), 'gerador inalcançável'); }
    if (p.part) { const s = Q.partSpot(p.part); assert.ok(within(cells, s.x, s.z, 2.2), `${id}: peça inalcançável`); }
    assert.ok(collidersOf(id).length > 40, 'paredes têm colisão');
  }
  for (const s of [Q.partSpot('bobina'), Q.pickupSpot(), Q.dropSpot()]) assert.ok(within(reachable(s.x, s.z, [s.x, s.z]), s.x, s.z, 1), `${s.name} ocupado`);
  for (const [x, z] of Object.values(SENSORS)) assert.ok(M.roadClearance(x, z) > 6 && within(reachable(x, z, [x, z + 4], 6), x, z, 2.6), 'sensor inalcançável');
});

test('papéis: 14, cada um num lugar só, e a senha do cofre está escrita neles', () => {
  const placed = Object.values(PLACES).flatMap((p) => p.docs);
  assert.equal(DOC_IDS.length, 14);
  assert.deepEqual([...placed].sort(), [...DOC_IDS].sort());
  assert.equal(P.CODE, '0317');
  assert.ok(Object.values(DOCS).filter((d) => d.text.includes('03h17')).length >= 3);
});

test('disjuntores: começam desligados em parte e sempre têm solução', () => {
  for (let seed = 1; seed < 300; seed++) {
    const start = P.makeBreakers(seed);
    assert.ok(!P.breakersSolved(start), `semente ${seed} já resolvida`);
    let found = false;
    for (let mask = 1; mask < 512 && !found; mask++) {
      let c = start;
      for (let i = 0; i < 9; i++) if (mask & (1 << i)) c = P.toggle(c, i);
      found = P.breakersSolved(c);
    }
    assert.ok(found, `semente ${seed} sem solução`);
  }
});

test('cabos: nunca começam resolvidos e a solução fecha o circuito', () => {
  for (let seed = 1; seed < 600; seed++) {
    const g = P.makeCables(seed);
    assert.ok(!P.powered(g).solved, `semente ${seed} já resolvida`);
    g.tiles.forEach((t, i) => { t.rot = g.solution[i]; });
    assert.ok(P.powered(g).solved, `semente ${seed} sem solução`);
  }
});

test('enigmas pagam 20 ou mais, uma vez só', () => {
  const s = G.newState();
  for (const [id, p] of Object.entries(PLACES).filter(([, p]) => p.puzzle)) {
    const before = s.sucata, n = Q.solvePuzzle(s, id);
    assert.ok(n >= 20, `${p.puzzle} paga ${n}`);
    assert.equal(s.sucata, before + n);
    assert.equal(Q.solvePuzzle(s, id), 0);
  }
});

test('missões: completam, pagam uma única vez e largam o rastreio', () => {
  const s = G.newState();
  const pays = (id, run) => { const before = s.sucata; run(); assert.ok(Q.isDone(s, id), id); assert.equal(s.sucata, before + Q.MISSIONS[id].pay, id); };

  s.track = 'arquivo';
  pays('arquivo', () => DOC_IDS.forEach((d) => Q.readDoc(s, d)));
  assert.equal(s.track, null);
  assert.equal(Q.readDoc(s, 'd01').mission, null);

  assert.equal(Q.fixGenerator(s), false);
  pays('luz', () => { Q.PARTS.forEach((p) => Q.takePart(s, p)); Q.fixGenerator(s); });

  assert.equal(Q.pulseCost(s), 18);
  pays('caca', () => { Q.addHunts(s, 4); Q.addHunts(s, 4); });
  assert.equal(Q.pulseCost(s), 12);
  assert.equal(Q.addHunts(s, 3), false);

  Q.loadCargo(s);
  assert.equal(Q.cargoTick(s, 1, 4), null);
  assert.ok(s.side.cargo.hp < 60);
  assert.equal(Q.cargoTick(s, 1, 9), 'damage');
  Q.loadCargo(s);
  assert.equal(Q.cargoTick(s, Q.CARGO_TIME + 1), 'time');
  assert.equal(Q.deliverCargo(s), false);
  pays('carga', () => { Q.loadCargo(s); Q.deliverCargo(s); });
  assert.equal(Q.loadCargo(s), false);

  pays('marcos', () => Object.keys(SENSORS).forEach((k) => Q.useSensor(s, k)));
  assert.equal(new Set(s.discovered).size, 400);
  for (const id of Q.MISSION_IDS) assert.ok(Q.status(s, id).done);
});

test('objetivo segue a missão rastreada', () => {
  const s = G.newState();
  s.track = 'luz';
  const o = G.objective(s, [0, 300]);
  assert.ok(o.mission && o.text.includes('peças') && Number.isFinite(o.target.x));
  s.track = null;
  assert.ok(G.objective(s, [0, 300]).text.includes('repetidoras'));
});

test('casa dos Sobral vira abrigo depois do gerador', () => {
  const s = G.newState(), h = PLACES.h_sobral;
  s.towers[0] = true; s.time = 22;
  const near = (state) => {
    const e = new G.Echoes();
    e.list.push({ x: h.x + 8, z: h.z, phase: 0, life: 45, dying: 0 });
    return e.update(0.1, state, [h.x, h.z], 0);
  };
  assert.ok(near(s) > 0);
  s.side.generator = true;
  assert.equal(near(s), 0);
});

test('salvamento: jogo antigo carrega; dados estranhos são limpos; volta inteiro', () => {
  const old = G.newState(); delete old.side; delete old.track; old.sucata = 31; old.towers[1] = true;
  const a = S.validate(JSON.parse(JSON.stringify(old)));
  assert.equal(a.sucata, 31); assert.ok(a.towers[1]);
  assert.deepEqual(a.side, Q.newSide()); assert.equal(a.track, null);

  const bad = G.newState();
  bad.side = { docs: ['d01', 'd01', 'xx'], parts: 'vela', hunt: 99, cargo: { left: 'a' }, done: ['nada'], generator: 'sim' };
  bad.track = 'nada';
  const b = S.validate(bad);
  assert.deepEqual(b.side.docs, ['d01']);
  assert.deepEqual([b.side.parts, b.side.done, b.side.cargo, b.side.generator, b.side.hunt, b.track], [[], [], null, false, 6, null]);

  const full = G.newState();
  Q.readDoc(full, 'd05'); Q.takePart(full, 'vela'); Q.loadCargo(full);
  const c = S.importCode(S.exportCode(full));
  assert.deepEqual(c.side, full.side); assert.equal(c.track, 'carga');
});

test('depois do final, os Ecos saem só até a Noite de caça ser concluída', () => {
  const run = (done) => {
    const s = G.newState();
    s.towers = [true, true, true, true, true]; s.ending = 'transmit'; s.time = 23;
    if (done) s.side.done.push('caca');
    const e = new G.Echoes();
    e.cool = 0; e.update(0.1, s, [-430, -300], 0);
    return e.list.length;
  };
  assert.equal(run(false), 1);
  assert.equal(run(true), 0);
});
