// Regras do jogo: recursos, melhorias, missões, clima e Ecos. Puro.
import { clamp, rng } from '../core/util.js';
import { SITES, TOWERS, wrecks } from '../world/map.js';
import { PLACES } from '../world/places.js';
import { newSide, pulseCost, status, MISSIONS, isDone } from './missions.js';

export const UPGRADES = {
  engine:     { name: 'Motor',     info: 'Mais força nas subidas e maior velocidade.' },
  suspension: { name: 'Suspensão', info: 'Estabilidade e menos dano em impactos.' },
  tank:       { name: 'Tanque',    info: 'Mais combustível.' },
  battery:    { name: 'Bateria',   info: 'Mais carga para faróis, pulso e sintonia.' },
  lamps:      { name: 'Faróis',    info: 'Alcance maior e Ecos mais lentos.' },
};
export const COSTS = [6, 12, 20];
export const DAY_SECONDS = 900;

export const LOGS = {
  intro: ['Operadora, dia 1', 'Faz dezenove dias que o planalto ficou mudo. Se você ouve isto, ligue a caminhonete. Cinco repetidoras. Uma por vez.'],
  t1: ['Salina, gravação 07', 'O sal guarda tudo. Os relógios daqui pararam no mesmo minuto: 03h17. O sinal não caiu. Alguém mandou calar.'],
  t2: ['Cânion, gravação 12', 'Ouvi minha própria voz voltar da parede, onze segundos atrasada. Eu ainda não tinha dito a frase.'],
  t3: ['Basalto, gravação 19', 'As luzes aparecem à noite e procuram bateria. Um pulso forte as desfaz. Não deixe chegarem perto.'],
  t4: ['Capinzal, gravação 23', 'A rede foi feita para medir solo. Passou a medir outra coisa: algo que responde de baixo, na mesma frequência.'],
  t5: ['Represa, gravação 30', 'Se as cinco voltarem, a Antena-Mãe acorda. Lá em cima você decide se o mundo escuta isso.'],
  transmit: ['Fim: Transmissão', 'O planalto inteiro volta ao ar. Em algum lugar, milhares de rádios repetem, atrasadas onze segundos, uma voz que não é a sua.'],
  silence: ['Fim: Silêncio', 'Você corta a alimentação da Antena-Mãe. Pela primeira vez em semanas, o rádio não chia. Lá embaixo, algo espera outra pessoa.'],
};

export function newState() {
  return {
    v: 1, time: 16.6, days: 0, sucata: 4, fuel: 100, battery: 100, hull: 100,
    upg: { engine: 0, suspension: 0, tank: 0, battery: 0, lamps: 0 },
    towers: [false, false, false, false, false], looted: [], logs: ['intro'], discovered: [],
    ending: null, played: 0, tows: 0, side: newSide(), track: null,
    truck: { x: SITES.base.x, z: SITES.base.z + 4, yaw: Math.PI }, foot: null, waypoint: null,
  };
}

export const maxFuel = (s) => 100 + s.upg.tank * 35;
export const maxBattery = (s) => 100 + s.upg.battery * 35;
export const towersOn = (s) => s.towers.filter(Boolean).length;
export const isNight = (t) => t >= 19.2 || t < 5.4;

export function buy(s, id) {
  const lvl = s.upg[id];
  if (lvl === undefined || lvl >= 3 || s.sucata < COSTS[lvl]) return false;
  s.sucata -= COSTS[lvl];
  s.upg[id] = lvl + 1;
  if (id === 'tank') s.fuel = maxFuel(s);
  if (id === 'battery') s.battery = maxBattery(s);
  return true;
}
export function repairCost(s) { return Math.ceil((100 - s.hull) / 20); }
export function repair(s) {
  const c = Math.min(repairCost(s), s.sucata);
  if (c <= 0) return false;
  s.sucata -= c;
  s.hull = Math.min(100, s.hull + c * 20);
  return true;
}
export function refuel(s) { s.fuel = maxFuel(s); s.battery = maxBattery(s); }

export function loot(s, id) {
  const w = wrecks[id];
  if (!w || s.looted.includes(id)) return 0;
  s.looted.push(id);
  s.sucata += w.loot;
  return w.loot;
}

export function activateTower(s, i) {
  if (s.towers[i] || s.battery < 10) return false;
  s.battery -= 10;
  s.towers[i] = true;
  s.sucata += 8;
  s.logs.push(TOWERS[i]);
  return true;
}
export const motherReady = (s) => towersOn(s) === 5;
export function finish(s, choice) {
  if (!motherReady(s) || !['transmit', 'silence'].includes(choice)) return false;
  s.ending = choice;
  if (!s.logs.includes(choice)) s.logs.push(choice);
  return true;
}

export function objective(s, pos) {
  // Missão escolhida pelo jogador manda no objetivo e na bússola (o marcador do mapa ainda vence).
  if (s.track && MISSIONS[s.track] && !isDone(s, s.track)) {
    const m = status(s, s.track, pos);
    return { text: m.step, target: s.waypoint || m.target, mission: true };
  }
  if (s.ending) return { text: 'Planalto livre para explorar', target: s.waypoint };
  if (motherReady(s)) return { text: 'Suba a serra até a Antena-Mãe', target: s.waypoint || SITES.mother };
  let best = null, d = Infinity;
  TOWERS.forEach((id, i) => {
    if (s.towers[i]) return;
    const t = SITES[id], k = Math.hypot(t.x - pos[0], t.z - pos[1]);
    if (k < d) { d = k; best = t; }
  });
  const wp = s.waypoint;
  return { text: `Religue as repetidoras (${towersOn(s)}/5)`, target: wp || best };
}

// Consumo e danos por segundo. ctx: {throttle, driving, lights, storm, ecoNear, speed, sheltered}
export function tick(s, ctx, dt) {
  s.played += dt;
  s.time += (dt * 24) / DAY_SECONDS;
  if (s.time >= 24) { s.time -= 24; s.days++; }
  if (ctx.driving) s.fuel -= (0.018 + 0.11 * Math.abs(ctx.throttle)) * dt;
  let drain = 0;
  if (ctx.lights) drain += 0.22;
  if (ctx.storm > 0.3 && !ctx.sheltered) drain += 0.7 * ctx.storm;
  drain += ctx.ecoNear * 3.2;
  const charge = ctx.driving && s.fuel > 0 ? 0.35 : 0.05;
  s.battery += (charge - drain) * dt;
  if (ctx.storm > 0.6 && !ctx.sheltered) s.hull -= 0.12 * dt;
  s.fuel = clamp(s.fuel, 0, maxFuel(s));
  s.battery = clamp(s.battery, 0, maxBattery(s));
  s.hull = clamp(s.hull, 0, 100);
}
export function damage(s, impact) {
  const d = impact * 3.2 * (1 - 0.2 * s.upg.suspension);
  s.hull = clamp(s.hull - d, 0, 100);
  return d;
}
export const stranded = (s) => s.hull <= 0 || s.fuel <= 0;
export function tow(s) {
  const lost = Math.floor(s.sucata * 0.3);
  s.sucata -= lost; s.tows++;
  s.hull = Math.max(s.hull, 60); refuel(s);
  s.truck = { x: SITES.base.x, z: SITES.base.z + 4, yaw: Math.PI };
  s.foot = null;
  return lost;
}

export class Weather {
  constructor(seed = 7) {
    this.R = rng(seed); this.phase = 'clear'; this.left = 240; this.level = 0;
  }
  update(dt) {
    this.left -= dt;
    let event = null;
    if (this.left <= 0) {
      if (this.phase === 'clear') { this.phase = 'warning'; this.left = 22; event = 'warning'; }
      else if (this.phase === 'warning') { this.phase = 'storm'; this.left = 55 + this.R() * 30; event = 'storm'; }
      else { this.phase = 'clear'; this.left = 210 + this.R() * 160; event = 'clear'; }
    }
    const goal = this.phase === 'storm' ? 1 : this.phase === 'warning' ? 0.25 : 0;
    this.level += clamp(goal - this.level, -dt / 8, dt / 8);
    return event;
  }
}

export class Echoes {
  constructor(seed = 3) { this.R = rng(seed); this.list = []; this.cool = 12; }
  // Retorna a intensidade de drenagem (0..n) conforme a proximidade.
  update(dt, s, pos, storm) {
    // Depois do final os Ecos só continuam enquanto a Noite de caça não foi concluída.
    const active = towersOn(s) >= 1 && (!s.ending || !isDone(s, 'caca')) && (isNight(s.time) || storm > 0.6);
    const house = PLACES.h_sobral;
    const safe = Math.hypot(pos[0] - SITES.base.x, pos[1] - SITES.base.z) < 90 ||
      (s.side.generator && Math.hypot(pos[0] - house.x, pos[1] - house.z) < 45);
    this.safe = safe;
    this.cool -= dt;
    if (active && !safe && this.cool <= 0 && this.list.length < 3 + (towersOn(s) >> 1)) {
      const a = this.R() * Math.PI * 2, d = 55 + this.R() * 30;
      this.list.push({ x: pos[0] + Math.cos(a) * d, z: pos[1] + Math.sin(a) * d, phase: this.R() * 6, life: 45, dying: 0 });
      this.cool = 7 + this.R() * 8;
    }
    let near = 0;
    const speed = 5.2 * (1 - 0.18 * s.upg.lamps);
    for (const e of this.list) {
      e.life -= dt;
      if (!active || safe || e.life <= 0) e.dying = e.dying || 0.001;
      if (e.dying) { e.dying += dt; continue; }
      const dx = pos[0] - e.x, dz = pos[1] - e.z, d = Math.hypot(dx, dz) || 1;
      if (d > 4.8) { e.x += (dx / d) * speed * dt; e.z += (dz / d) * speed * dt; }
      if (d < 13) near += 1 - d / 26;
    }
    // Um não ocupa o lugar do outro.
    for (let i = 0; i < this.list.length; i++)
      for (let j = i + 1; j < this.list.length; j++) {
        const a = this.list[i], b = this.list[j];
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || 0.01;
        if (d >= 4 || a.dying || b.dying) continue;
        const k = (4 - d) / 2 / d;
        a.x -= dx * k; a.z -= dz * k; b.x += dx * k; b.z += dz * k;
      }
    this.list = this.list.filter((e) => e.dying < 1);
    return near;
  }
  pulse(s, pos) {
    const cost = pulseCost(s);
    if (s.battery < cost) return -1;
    s.battery -= cost;
    let n = 0;
    for (const e of this.list) if (!e.dying && Math.hypot(e.x - pos[0], e.z - pos[1]) < 42) { e.dying = 0.001; n++; }
    return n;
  }
}
