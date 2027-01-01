// Missões secundárias. Puro: cada recompensa é paga uma única vez.
import { PLACES, SENSORS, LOOSE_PARTS, PART_NAMES, CARGO_PICKUP, toWorld, HOUSE } from '../world/places.js';
import { SITES } from '../world/map.js';
import { DOCS, DOC_IDS } from './story.js';
import { REWARD } from './puzzles.js';
import { clamp } from '../core/util.js';

export const HUNT_GOAL = 6;
export const CARGO_TIME = 180;
export const PARTS = ['vela', 'bobina', 'correia'];

export const MISSIONS = {
  arquivo: { name: 'Arquivo do Projeto Escuta', brief: 'Há papéis nas casas e ruínas. Junte os 14 e descubra o que calou o planalto.', reward: '20 sucatas e a última folha', pay: 20 },
  luz: { name: 'Luz na casa dos Sobral', brief: 'O gerador dos Sobral parou. Ache três peças e conserte: a casa vira abrigo.', reward: '20 sucatas e um abrigo novo', pay: 20 },
  caca: { name: 'Noite de caça', brief: 'Desfaça 6 Ecos com o pulso. Eles saem à noite, depois da primeira repetidora.', reward: '15 sucatas e o pulso gasta menos', pay: 15 },
  carga: { name: 'Carga frágil', brief: 'Leve a célula de energia do Posto Arenito ao Laboratório de Campo em 3 minutos, sem bater forte.', reward: '25 sucatas', pay: 25 },
  marcos: { name: 'Marcos sísmicos', brief: 'Religue os quatro sensores do Projeto Escuta espalhados pelo planalto.', reward: '18 sucatas e o mapa inteiro', pay: 18 },
};
export const MISSION_IDS = Object.keys(MISSIONS);

export const newSide = () => ({ docs: [], puzzles: [], parts: [], generator: false, hunt: 0, cargo: null, sensors: [], done: [], seen: [] });

export const isDone = (s, id) => s.side.done.includes(id);
function claim(s, id) {
  if (isDone(s, id)) return false;
  s.side.done.push(id);
  s.sucata += MISSIONS[id].pay;
  if (s.track === id) s.track = null;
  return true;
}

export const pulseCost = (s) => (isDone(s, 'caca') ? 12 : 18);

export function readDoc(s, id) {
  if (!DOCS[id]) return { fresh: false, mission: null };
  const fresh = !s.side.docs.includes(id);
  if (fresh) s.side.docs.push(id);
  const mission = s.side.docs.length === DOC_IDS.length && claim(s, 'arquivo') ? 'arquivo' : null;
  return { fresh, mission };
}

export function takePart(s, id) {
  if (!PARTS.includes(id) || s.side.parts.includes(id) || s.side.generator) return false;
  s.side.parts.push(id);
  return true;
}
export function fixGenerator(s) {
  if (s.side.generator || s.side.parts.length < PARTS.length) return false;
  s.side.generator = true;
  claim(s, 'luz');
  return true;
}

export function addHunts(s, n) {
  if (isDone(s, 'caca') || n <= 0) return false;
  s.side.hunt = Math.min(HUNT_GOAL, s.side.hunt + n);
  return s.side.hunt >= HUNT_GOAL && claim(s, 'caca');
}

export function loadCargo(s) {
  if (isDone(s, 'carga') || s.side.cargo) return false;
  s.side.cargo = { left: CARGO_TIME, hp: 100 };
  s.track = 'carga';
  return true;
}
export function cargoTick(s, dt, impact = 0) {
  const c = s.side.cargo;
  if (!c) return null;
  c.left -= dt;
  c.hp = clamp(c.hp - impact * 11, 0, 100);
  const fail = c.hp <= 0 ? 'damage' : c.left <= 0 ? 'time' : null;
  if (fail) s.side.cargo = null;
  return fail;
}
export function deliverCargo(s) {
  if (!s.side.cargo) return false;
  s.side.cargo = null;
  return claim(s, 'carga');
}

export function useSensor(s, id) {
  if (!SENSORS[id] || s.side.sensors.includes(id)) return false;
  s.side.sensors.push(id);
  if (s.side.sensors.length === Object.keys(SENSORS).length && claim(s, 'marcos'))
    for (let k = 0; k < 400; k++) if (!s.discovered.includes(k)) s.discovered.push(k);
  return true;
}

export function solvePuzzle(s, place) {
  const p = PLACES[place];
  if (!p?.puzzle || s.side.puzzles.includes(place)) return 0;
  s.side.puzzles.push(place);
  s.sucata += REWARD[p.puzzle];
  return REWARD[p.puzzle];
}

// ---- Onde ficam as coisas ----
const local = (id, at, name) => { const [x, z] = toWorld(PLACES[id], ...at); return { x, z, name }; };
export const atSite = ({ site, dx, dz }, name) => ({ x: SITES[site].x + dx, z: SITES[site].z + dz, name });

export function partSpot(id) {
  if (LOOSE_PARTS[id]) return atSite(LOOSE_PARTS[id], PART_NAMES[id]);
  const place = Object.keys(PLACES).find((k) => PLACES[k].part === id);
  return local(place, HOUSE.part, PART_NAMES[id]);
}
export const generatorSpot = () => local('h_sobral', PLACES.h_sobral.generator, 'Gerador dos Sobral');
export const pickupSpot = () => atSite(CARGO_PICKUP, 'Célula de energia');
export const dropSpot = () => local('r_lab', [0, 3.6], 'Laboratório de Campo');

const nearest = (pos, list) => list.reduce((best, p) => (!best || Math.hypot(p.x - pos[0], p.z - pos[1]) < Math.hypot(best.x - pos[0], best.z - pos[1]) ? p : best), null);
export const clockLeft = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// Situação de uma missão: andamento, próximo passo e para onde ir.
export function status(s, id, pos = [0, 0]) {
  if (isDone(s, id)) return { done: true, progress: 'Concluída', step: 'Concluída', target: null };
  if (id === 'arquivo') {
    const left = Object.values(PLACES).filter((p) => p.docs.some((d) => !s.side.docs.includes(d)));
    return { done: false, progress: `${s.side.docs.length}/${DOC_IDS.length} papéis`, step: `Procure papéis nas casas e ruínas (${s.side.docs.length}/${DOC_IDS.length})`, target: nearest(pos, left) };
  }
  if (id === 'luz') {
    const missing = PARTS.filter((p) => !s.side.parts.includes(p));
    return missing.length
      ? { done: false, progress: `${PARTS.length - missing.length}/3 peças`, step: `Ache as peças do gerador (${3 - missing.length}/3)`, target: nearest(pos, missing.map(partSpot)) }
      : { done: false, progress: 'Peças completas', step: 'Conserte o gerador dos Sobral', target: generatorSpot() };
  }
  if (id === 'caca') return { done: false, progress: `${s.side.hunt}/${HUNT_GOAL} Ecos`, step: s.towers.some(Boolean) ? `À noite, desfaça Ecos com o pulso (${s.side.hunt}/${HUNT_GOAL})` : 'Religue uma repetidora para os Ecos saírem', target: null };
  if (id === 'carga') {
    const c = s.side.cargo;
    return c
      ? { done: false, progress: `${clockLeft(c.left)} · célula ${Math.round(c.hp)}%`, step: 'Entregue a célula no Laboratório', target: dropSpot() }
      : { done: false, progress: 'Aguardando no Posto Arenito', step: 'Carregue a célula no Posto Arenito', target: pickupSpot() };
  }
  const left = Object.entries(SENSORS).filter(([k]) => !s.side.sensors.includes(k)).map(([, [x, z]]) => ({ x, z, name: 'Sensor sísmico' }));
  return { done: false, progress: `${s.side.sensors.length}/4 sensores`, step: `Religue os sensores sísmicos (${s.side.sensors.length}/4)`, target: nearest(pos, left) };
}
