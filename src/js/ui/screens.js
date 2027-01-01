// Telas: mapa, diário, oficina e sintonia.
import { SITES, TOWERS, HALF, SIZE, wrecks } from '../world/map.js';
import { UPGRADES, COSTS, LOGS, buy, repair, repairCost } from '../game/state.js';
import { clamp } from '../core/util.js';
import { PLACES, SENSORS } from '../world/places.js';
import { status, isDone } from '../game/missions.js';

const $ = (id) => document.getElementById(id);
export const FOG_CELLS = 20, FOG_SIZE = SIZE / FOG_CELLS;

export function discover(s, x, z, radius = 140) {
  const seen = new Set(s.discovered);
  let added = false;
  for (let i = 0; i < FOG_CELLS; i++)
    for (let j = 0; j < FOG_CELLS; j++) {
      const k = j * FOG_CELLS + i;
      if (!seen.has(k) && Math.hypot(-HALF + (i + 0.5) * FOG_SIZE - x, -HALF + (j + 0.5) * FOG_SIZE - z) < radius) { s.discovered.push(k); added = true; }
    }
  return added;
}
const known = (s, x, z) => s.discovered.includes(Math.floor((z + HALF) / FOG_SIZE) * FOG_CELLS + Math.floor((x + HALF) / FOG_SIZE));

export function drawMap(mapCanvas, s, pos, heading) {
  const c = $('map-canvas'), g = c.getContext('2d'), W = c.width, sc = W / SIZE;
  g.drawImage(mapCanvas, 0, 0, W, W);
  const seen = new Set(s.discovered), cell = W / FOG_CELLS;
  for (let i = 0; i < FOG_CELLS; i++)
    for (let j = 0; j < FOG_CELLS; j++)
      if (!seen.has(j * FOG_CELLS + i)) { g.fillStyle = 'rgba(12,14,17,.8)'; g.fillRect(i * cell, j * cell, cell + 0.6, cell + 0.6); }
  const X = (x) => (x + HALF) * sc;
  g.textAlign = 'center';
  const shape = (x, z, n, r, color, rot = 0) => {
    g.beginPath();
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * Math.PI * 2;
      const rr = n === 10 ? (i % 2 ? r * 0.45 : r) : r;
      g[i ? 'lineTo' : 'moveTo'](X(x) + Math.sin(a) * rr, X(z) - Math.cos(a) * rr);
    }
    g.closePath(); g.fillStyle = color; g.strokeStyle = '#101214'; g.lineWidth = 3; g.stroke(); g.fill();
  };
  for (const w of wrecks) if (!s.looted.includes(w.id) && known(s, w.x, w.z)) shape(w.x, w.z, 3, 6, '#c9a15a');
  for (const [id, site] of Object.entries(SITES)) {
    if (id === 'base') shape(site.x, site.z, 4, 14, '#ece6da', Math.PI / 4);
    else if (id === 'mother') shape(site.x, site.z, 10, 17, s.towers.every(Boolean) ? '#52ffc8' : '#8b8f94');
    else if (site.fuel) shape(site.x, site.z, 16, 9, '#ece6da');
    else shape(site.x, site.z, 4, 14, s.towers[site.tower] ? '#52ffc8' : '#e4573d');
    g.font = '600 25px "Barlow Condensed", sans-serif';
    g.lineWidth = 5; g.strokeStyle = 'rgba(10,11,13,.85)'; g.fillStyle = '#ece6da';
    const label = site.name.replace('Repetidora', 'Rep.');
    const lx = clamp(X(site.x), 100, W - 100);
    g.strokeText(label, lx, X(site.z) + 40); g.fillText(label, lx, X(site.z) + 40);
  }
  // Casas (telhado), ruínas (quadrado vazado) e sensores. O nome só depois de avistar.
  g.font = '600 21px "Barlow Condensed", sans-serif';
  for (const [id, p] of Object.entries(PLACES)) {
    const x = X(p.x), y = X(p.z);
    g.beginPath();
    if (p.kind === 'house') { g.moveTo(x - 9, y + 8); g.lineTo(x - 9, y - 2); g.lineTo(x, y - 11); g.lineTo(x + 9, y - 2); g.lineTo(x + 9, y + 8); g.closePath(); g.lineWidth = 3; g.strokeStyle = '#101214'; g.fillStyle = '#cdb48a'; g.stroke(); g.fill(); }
    else { g.rect(x - 8, y - 8, 16, 16); g.lineWidth = 8; g.strokeStyle = '#101214'; g.stroke(); g.lineWidth = 4; g.strokeStyle = '#cdb48a'; g.stroke(); }
    const label = s.side.seen.includes(id) ? p.name : '?';
    const lx = clamp(x, 90, W - 90);
    g.lineWidth = 5; g.strokeStyle = 'rgba(10,11,13,.85)'; g.fillStyle = '#cdb48a';
    g.strokeText(label, lx, y - 16); g.fillText(label, lx, y - 16);
  }
  for (const [id, [x, z]] of Object.entries(SENSORS))
    if (known(s, x, z) || s.track === 'marcos') shape(x, z, 12, 6, s.side.sensors.includes(id) ? '#52ffc8' : '#e4573d');
  if (s.track && !isDone(s, s.track)) {
    const t = status(s, s.track, pos).target;
    if (t) { shape(t.x, t.z, 4, 17, 'rgba(240,165,49,.35)'); shape(t.x, t.z, 4, 7, '#f0a531'); }
  }
  if (s.waypoint) shape(s.waypoint.x, s.waypoint.z, 4, 10, '#f0a531');
  shape(pos[0], pos[1], 3, 14, '#f0a531', heading);
}

export function mapClick(e, s) {
  const c = $('map-canvas'), r = c.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * SIZE - HALF, z = ((e.clientY - r.top) / r.height) * SIZE - HALF;
  if (s.waypoint && Math.hypot(s.waypoint.x - x, s.waypoint.z - z) < 90) { s.waypoint = null; return; }
  const snap = [...Object.values(SITES), ...Object.values(PLACES)].find((p) => Math.hypot(p.x - x, p.z - z) < 70);
  s.waypoint = snap ? { x: snap.x, z: snap.z, name: snap.name } : { x, z, name: 'Marcador' };
}

export function drawJournal(s) {
  const list = $('journal-list');
  list.replaceChildren(...[...s.logs].reverse().filter((id) => LOGS[id]).map((id) => {
    const div = document.createElement('div'); div.className = 'entry';
    const b = document.createElement('b'); b.textContent = LOGS[id][0];
    const p = document.createElement('p'); p.textContent = LOGS[id][1];
    div.append(b, p); return div;
  }));
}

export function drawGarage(s, onChange) {
  $('g-scrap').textContent = s.sucata;
  $('g-list').replaceChildren(...Object.entries(UPGRADES).map(([id, u]) => {
    const lvl = s.upg[id];
    const row = document.createElement('div'); row.className = 'upgrade';
    const info = document.createElement('div');
    info.innerHTML = `<b>${u.name}</b><b class="pips">${'■'.repeat(lvl)}${'□'.repeat(3 - lvl)}</b><span>${u.info}</span>`;
    const b = document.createElement('button');
    b.textContent = lvl >= 3 ? 'Máximo' : `${COSTS[lvl]} sucata`;
    b.disabled = lvl >= 3 || s.sucata < COSTS[lvl];
    b.dataset.upgrade = id;
    b.onclick = () => { if (buy(s, id)) { onChange(); drawGarage(s, onChange); } };
    row.append(info, b); return row;
  }));
  const r = $('g-repair'), cost = repairCost(s);
  r.textContent = cost ? `Reparar chassi (${Math.min(cost, s.sucata)} sucata)` : 'Chassi inteiro';
  r.disabled = !cost || !s.sucata;
  r.onclick = () => { if (repair(s)) { onChange(); drawGarage(s, onChange); } };
}

export function createTuning(audio, onDone) {
  const c = $('wave'), g = c.getContext('2d'), freq = $('freq'), phase = $('phase');
  let target = null, hold = 0, tower = -1, clock = 0;
  return {
    get target() { return target; },
    open(i) {
      tower = i; hold = 0;
      target = { f: 2.6 + Math.random() * 3.8, p: 0.6 + Math.random() * 5 };
      freq.value = target.f > 4.5 ? 2.4 : 6.4; phase.value = 0.2;
      $('tune-name').textContent = SITES[TOWERS[i]].name;
      $('lock-bar').style.width = '0';
    },
    close() { tower = -1; audio.tuning(false); },
    update(dt) {
      if (tower < 0) return;
      clock += dt;
      const f = +freq.value, p = +phase.value;
      const df = Math.abs(f - target.f), dp = Math.abs(Math.atan2(Math.sin(p - target.p), Math.cos(p - target.p)));
      const match = clamp(1 - df / 2 - dp / 4, 0, 1), ok = df < 0.16 && dp < 0.32;
      g.clearRect(0, 0, 640, 220);
      g.strokeStyle = 'rgba(236,230,218,.08)'; g.lineWidth = 1;
      for (let x = 0; x <= 640; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 220); g.stroke(); }
      for (let y = 30; y <= 200; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(640, y); g.stroke(); }
      const wave = (ff, pp, color, w, noise) => {
        g.strokeStyle = color; g.lineWidth = w; g.beginPath();
        for (let x = 0; x <= 640; x += 4) {
          const y = 110 + Math.sin((x / 640) * ff * Math.PI * 2 + pp) * 72 + (Math.random() - 0.5) * noise;
          g[x ? 'lineTo' : 'moveTo'](x, y);
        }
        g.stroke();
      };
      wave(target.f, target.p, 'rgba(240,165,49,.55)', 9, 0);
      wave(f, p, ok ? '#52ffc8' : '#ece6da', 3, (1 - match) * 26);
      hold = clamp(hold + (ok ? dt : -dt * 2), 0, 1.4);
      $('lock-bar').style.width = `${(hold / 1.4) * 100}%`;
      $('tune-status').textContent = ok ? 'SINAL TRAVADO — SEGURE' : `SINAL ${Math.round(match * 100)}%`;
      audio.tuning(true, match, f);
      if (hold >= 1.4) { const i = tower; this.close(); onDone(i); }
    },
  };
}
