// Salvamento versionado com validação; o armazenamento é injetado (testável).
import { newState } from './state.js';
import { newSide, MISSION_IDS, PARTS, CARGO_TIME } from './missions.js';
import { DOC_IDS } from './story.js';
import { PLACES, SENSORS } from '../world/places.js';

export const KEY = 'estatica.save.v1';

export function validate(data) {
  if (!data || data.v !== 1 || !Array.isArray(data.towers) || data.towers.length !== 5) return null;
  const base = newState();
  for (const k of ['time', 'sucata', 'fuel', 'battery', 'hull', 'played', 'days', 'tows'])
    if (data[k] !== undefined) { if (!Number.isFinite(data[k])) return null; base[k] = data[k]; }
  if (data.upg) for (const k of Object.keys(base.upg)) base.upg[k] = Math.max(0, Math.min(3, data.upg[k] | 0));
  base.towers = data.towers.map(Boolean);
  for (const k of ['looted', 'logs', 'discovered']) if (Array.isArray(data[k])) base[k] = data[k].slice(0, 2000);
  base.side = validSide(data.side);
  base.track = MISSION_IDS.includes(data.track) ? data.track : null;
  base.ending = data.ending === 'transmit' || data.ending === 'silence' ? data.ending : null;
  const point = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.z);
  if (point(data.truck)) base.truck = { x: data.truck.x, z: data.truck.z, yaw: +data.truck.yaw || 0 };
  base.foot = point(data.foot) ? { x: data.foot.x, z: data.foot.z, yaw: +data.foot.yaw || 0 } : null;
  base.waypoint = point(data.waypoint) ? { x: data.waypoint.x, z: data.waypoint.z, name: 'Marcador' } : null;
  return base;
}

// Salvamentos anteriores não têm "side": entram com tudo zerado.
function validSide(d) {
  const side = newSide();
  if (!d || typeof d !== 'object') return side;
  const list = (v, ok) => (Array.isArray(v) ? [...new Set(v.filter((x) => ok.includes(x)))] : []);
  const places = Object.keys(PLACES);
  side.docs = list(d.docs, DOC_IDS);
  side.puzzles = list(d.puzzles, places);
  side.parts = list(d.parts, PARTS);
  side.sensors = list(d.sensors, Object.keys(SENSORS));
  side.done = list(d.done, MISSION_IDS);
  side.seen = list(d.seen, places);
  side.generator = d.generator === true;
  side.hunt = Math.max(0, Math.min(6, d.hunt | 0));
  if (d.cargo && Number.isFinite(d.cargo.left) && Number.isFinite(d.cargo.hp))
    side.cargo = { left: Math.max(1, Math.min(CARGO_TIME, d.cargo.left)), hp: Math.max(1, Math.min(100, d.cargo.hp)) };
  return side;
}

export function save(storage, state) {
  try { storage.setItem(KEY, JSON.stringify(state)); return true; } catch { return false; }
}
export function load(storage) {
  try { return validate(JSON.parse(storage.getItem(KEY))); } catch { return null; }
}
export const exportCode = (state) => btoa(unescape(encodeURIComponent(JSON.stringify(state))));
export function importCode(code) {
  try { return validate(JSON.parse(decodeURIComponent(escape(atob(code.trim()))))); } catch { return null; }
}
