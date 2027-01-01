// HUD: objetivo, bússola, minimapa, medidores, avisos.
import { SITES, TOWERS, HALF, SIZE } from '../world/map.js';
import { PLACES } from '../world/places.js';
import { maxFuel, maxBattery } from '../game/state.js';

const $ = (id) => document.getElementById(id);
const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };

export function createHud(mapCanvas) {
  const compass = $('compass').getContext('2d'), mini = $('minimap').getContext('2d');
  let toastTimer = 0, miniT = 0, objText = '', objT = 0, peekT = 0;
  const seen = {};

  // No painel limpo a barra só aparece quando está baixa, mudou bastante ou foi pedida.
  function meter(id, v, max, step, dt) {
    const el = $(id), p = Math.max(0, Math.min(1, v / max));
    el.querySelector('u').style.width = `${p * 100}%`;
    el.classList.toggle('low', p < 0.22);
    const m = (seen[id] ||= { p, t: 0 });
    if (Math.abs(p - m.p) >= step) { m.p = p; m.t = 5; }
    m.t -= dt;
    el.classList.toggle('show', p < 0.35 || m.t > 0 || peekT > 0);
  }

  function drawCompass(heading, pos, target, s, clean, distance) {
    const w = 520, h = 66;
    compass.clearRect(0, 0, w, h);
    compass.textAlign = 'center';
    const span = Math.PI * 0.9;
    // norte = -z
    const rel = (bearing) => Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading));
    const xOf = (d) => w / 2 + (d / span) * w;
    const labels = ['N', '', 'L', '', 'S', '', 'O', ''];
    for (let i = 0; i < 24; i++) {
      const d = rel((i / 24) * Math.PI * 2);
      const major = i % 3 === 0, x = xOf(d);
      if (Math.abs(d) > span / 2 || (clean && !major)) continue;
      compass.globalAlpha = (1 - (Math.abs(d) / (span / 2)) * 0.7) * (clean ? 0.7 : 1);
      compass.fillStyle = '#ece6da';
      compass.fillRect(x - 1, 26, 2, major ? 10 : 6);
      const name = major ? labels[i / 3] : '';
      if (name) { compass.font = '700 20px "Barlow Condensed", sans-serif'; compass.fillText(name, x, 20); }
    }
    compass.globalAlpha = 1;
    const mark = (site, color) => {
      const d = rel(Math.atan2(site.x - pos[0], -(site.z - pos[1])));
      const x = xOf(Math.max(-span / 2 + 0.05, Math.min(span / 2 - 0.05, d)));
      compass.fillStyle = color;
      compass.beginPath(); compass.moveTo(x, 30); compass.lineTo(x + 7, 37); compass.lineTo(x, 44); compass.lineTo(x - 7, 37); compass.fill();
      return x;
    };
    if (!clean) TOWERS.forEach((id, i) => { if (!s.towers[i] && SITES[id] !== target) mark(SITES[id], 'rgba(228,87,61,.65)'); });
    if (target) {
      const x = mark(target, '#f0a531');
      if (distance) {
        compass.font = '600 22px "IBM Plex Mono", monospace';
        compass.fillText(`${Math.round(Math.hypot(target.x - pos[0], target.z - pos[1]))} m`, Math.max(48, Math.min(w - 48, x)), 63);
      }
    }
    compass.fillStyle = '#f0a531'; compass.fillRect(w / 2 - 1, 0, 2, 7);
  }

  function drawMini(pos, heading, target, truck) {
    const sc = mapCanvas.width / SIZE, view = 300;
    mini.save();
    mini.clearRect(0, 0, 200, 200);
    mini.translate(100, 100);
    mini.rotate(-heading);
    mini.scale(200 / (view * sc), 200 / (view * sc));
    mini.drawImage(mapCanvas, -(pos[0] + HALF) * sc, -(pos[1] + HALF) * sc);
    const dot = (p, color, r) => {
      mini.fillStyle = color; mini.beginPath();
      mini.arc((p.x - pos[0]) * sc, (p.z - pos[1]) * sc, r * sc, 0, 7); mini.fill();
    };
    for (const site of Object.values(SITES)) dot(site, '#ece6da', 6);
    for (const place of Object.values(PLACES)) dot(place, '#cdb48a', 5);
    if (truck) dot(truck, '#52ffc8', 7);
    if (target) dot(target, '#f0a531', 9);
    mini.restore();
    mini.fillStyle = '#fff'; mini.strokeStyle = '#111'; mini.lineWidth = 3;
    mini.beginPath(); mini.moveTo(100, 86); mini.lineTo(110, 112); mini.lineTo(100, 105); mini.lineTo(90, 112); mini.closePath(); mini.stroke(); mini.fill();
  }

  return {
    toast(text, seconds = 4) { set($('toast'), text); $('toast').classList.add('on'); toastTimer = seconds; },
    peek() { peekT = 6; },
    reset() { objText = ''; peekT = 0; for (const k of Object.keys(seen)) delete seen[k]; toastTimer = 0; $('toast').classList.remove('on'); },
    update(dt, { state, pos, heading, target, objective, mission, speed, truck, warning, action, fps, clean }) {
      if (toastTimer > 0 && (toastTimer -= dt) <= 0) $('toast').classList.remove('on');
      if (objective !== objText) { objText = objective; objT = 7; }
      objT -= dt; peekT -= dt;
      $('objective').classList.toggle('faded', clean && objT <= 0 && peekT <= 0);
      set($('obj-text'), objective);
      set($('objective').firstElementChild, mission ? 'Missão' : 'Objetivo');
      set($('obj-dist'), target ? `${target.name ?? 'Destino'} · ${Math.round(Math.hypot(target.x - pos[0], target.z - pos[1]))} m` : '');
      set($('speed').firstElementChild, String(Math.round(Math.abs(speed) * 3.6)));
      meter('m-fuel', state.fuel, maxFuel(state), 0.12, dt);
      meter('m-batt', state.battery, maxBattery(state), 0.12, dt);
      meter('m-hull', state.hull, 100, 0.015, dt);
      set($('s-scrap'), `SUCATA ${state.sucata}`);
      set($('s-clock'), clockText(state.time));
      set($('s-fps'), fps ? `${fps} q/s` : '');
      set($('warning'), warning);
      $('action').hidden = !action;
      if (action) set($('action'), action.label);
      // A distância vai na bússola só quando o bloco do objetivo está escondido.
      drawCompass(heading, pos, target, state, clean, clean && $('objective').classList.contains('faded'));
      if (!clean && (miniT -= dt) <= 0) { miniT = 0.1; drawMini(pos, heading, target, truck); }
    },
  };
}

export const clockText = (time) => {
  const h = Math.floor(time), m = Math.floor((time - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};
