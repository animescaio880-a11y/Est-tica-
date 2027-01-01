// Clima visual: muda sozinho com o tempo de jogo, o lugar e a hora. Não altera regras nem o salvamento.
// A tempestade de estática continua sendo a única com efeito nas regras e cobre o clima quando chega. Puro.
import { rng, clamp, lerp } from '../core/util.js';

export const KINDS = ['clear', 'cloudy', 'rain', 'fog', 'ash', 'snow'];
export const KIND_NAMES = { auto: 'Automático', clear: 'Limpo', cloudy: 'Nublado', rain: 'Chuva', fog: 'Neblina', ash: 'Cinzas', snow: 'Neve' };
export const LOOKS = {
  clear:  { overcast: 0,    rain: 0, snow: 0, ash: 0, fog: 0,    wind: 1,    leaves: 0.4, dust: 1 },
  cloudy: { overcast: 0.6,  rain: 0, snow: 0, ash: 0, fog: 0.1,  wind: 1.7,  leaves: 1,   dust: 0.5 },
  rain:   { overcast: 0.95, rain: 1, snow: 0, ash: 0, fog: 0.35, wind: 1.9,  leaves: 0.3, dust: 0 },
  fog:    { overcast: 0.35, rain: 0, snow: 0, ash: 0, fog: 1,    wind: 0.35, leaves: 0,   dust: 0.2 },
  ash:    { overcast: 0.6,  rain: 0, snow: 0, ash: 1, fog: 0.45, wind: 1.1,  leaves: 0,   dust: 0.2 },
  snow:   { overcast: 0.8,  rain: 0, snow: 1, ash: 0, fog: 0.35, wind: 0.8,  leaves: 0,   dust: 0 },
};
export const SLOT = 200; // segundos de jogo em cada período

// Mesmo jogo, mesmo período e mesmo lugar dão sempre o mesmo tempo. O primeiro período é limpo.
export function forecast(seed, slot, { hour = 12, region = null } = {}) {
  if (slot <= 0) return 'clear';
  const R = rng((Math.imul(seed, 7919) + Math.imul(slot, 104729)) >>> 0);
  R(); R();
  const local = R(), general = R();
  const night = hour >= 20 || hour < 5.5, dawn = hour >= 4.5 && hour < 8.5;
  if (region === 'basalt' && local < 0.6) return 'ash';
  if (region === 'mount' && (night || dawn) && local < 0.6) return 'snow';
  if (dawn && local < 0.4) return 'fog';
  if (general < 0.5) return 'clear';
  if (general < 0.74) return 'cloudy';
  if (general < 0.93) return 'rain';
  return night ? 'snow' : 'cloudy';
}

export class Climate {
  constructor(seed = 5) {
    this.seed = seed; this.kind = 'clear'; this.choice = null;
    this.now = { ...LOOKS.clear };
    this.wet = 0; this.snowCover = 0; this.ashCover = 0;
  }

  update(dt, { choice = 'auto', played = 0, hour = 12, region = null, storm = 0 } = {}) {
    // Escolha feita nos ajustes vale na hora; no automático a troca é gradual.
    const forced = choice !== this.choice && choice !== 'auto' && !!LOOKS[choice];
    this.choice = choice;
    this.kind = LOOKS[choice] ? choice : forecast(this.seed, Math.floor(played / SLOT), { hour, region });
    const goal = LOOKS[this.kind], k = forced ? 1 : 1 - Math.exp(-dt / 7);
    for (const key in goal) this.now[key] = lerp(this.now[key], goal[key], k);
    const calm = 1 - storm, n = this.now;
    this.rain = n.rain * calm; this.snow = n.snow * calm; this.ash = n.ash * calm;
    this.leaves = Math.max(n.leaves * calm, storm); this.dust = Math.max(n.dust * calm, storm);
    this.fog = n.fog * calm; this.overcast = n.overcast * calm; this.wind = lerp(n.wind, 3.5, storm);
    // Chão molhado, neve e cinza acumulam enquanto caem e somem aos poucos depois.
    const day = hour > 8 && hour < 18;
    this.wet = clamp(this.wet + (this.rain > 0.15 ? (dt * this.rain) / 18 : -dt / 80), 0, 1);
    this.snowCover = clamp(this.snowCover + (this.snow > 0.15 ? (dt * this.snow) / 35 : -dt / (day ? 30 : 100)), 0, 1);
    this.ashCover = clamp(this.ashCover + (this.ash > 0.15 ? (dt * this.ash) / 40 : -dt / 70), 0, 1);
    if (forced) { this.wet = n.rain ? 1 : 0; this.snowCover = n.snow ? 1 : 0; this.ashCover = n.ash ? 1 : 0; }
    return this;
  }
}
