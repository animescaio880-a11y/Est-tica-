// Corpo rígido próprio com 4 suspensões sobre o mapa de alturas. Puro.
import { V, Q, clamp } from '../core/util.js';
import { heightAt, normalAt, solidsNear, roadDistanceAt, waterDepth } from '../world/map.js';

export const WHEELS = [[0.92, -0.25, 1.45], [-0.92, -0.25, 1.45], [0.92, -0.25, -1.4], [-0.92, -0.25, -1.4]];
export const RADIUS = 0.46;
const REST = 0.5, MASS = 1700, G = 9.81;
const INERTIA = [3200, 3600, 1400]; // x (arfagem), y (guinada), z (rolagem)
const HULL = [[1, -0.2, 2.2], [-1, -0.2, 2.2], [1, -0.2, -2.2], [-1, -0.2, -2.2], [0.9, 1.1, 0.4], [-0.9, 1.1, 0.4], [0.9, 1.1, -0.9], [-0.9, 1.1, -0.9]];

export class Vehicle {
  constructor(x = 0, z = 0, yaw = 0) {
    this.engine = 1; this.damping = 1;
    this.reset(x, z, yaw);
  }
  reset(x, z, yaw = 0) {
    this.pos = [x, heightAt(x, z) + 1.05, z];
    this.q = Q.fromYaw(yaw);
    this.vel = [0, 0, 0]; this.ang = [0, 0, 0];
    this.steer = 0; this.spin = 0; this.compression = [0, 0, 0, 0];
    this.grounded = 0; this.impact = 0; this.flippedFor = 0; this.slip = 0; this.wading = 0;
  }
  get forward() { return Q.rotate(this.q, [0, 0, 1]); }
  get up() { return Q.rotate(this.q, [0, 1, 0]); }
  get speed() { return V.dot(this.vel, this.forward); } // m/s, positivo para a frente
  get yaw() { const f = this.forward; return Math.atan2(f[0], f[2]); }

  // input: {throttle 0..1, brake 0..1, steer -1..1 (positivo = esquerda), handbrake}
  step(input, dt) {
    const up = this.up, fwd = this.forward, speed = this.speed;
    const maxSteer = 0.56 / (1 + Math.abs(speed) * 0.055);
    this.steer += clamp(clamp(input.steer, -1, 1) * maxSteer - this.steer, -2.2 * dt, 2.2 * dt);

    let force = [0, -MASS * G, 0], torque = [0, 0, 0];
    const apply = (f, p) => { force = V.add(force, f); torque = V.add(torque, V.cross(V.sub(p, this.pos), f)); };

    let drive = 0, brake = input.brake;
    if (input.throttle > 0) {
      if (speed < -1) brake = Math.max(brake, input.throttle);
      else drive = input.throttle * 11500 * this.engine * clamp(1 - speed / (34 * this.engine), 0, 1);
    }
    if (input.brake > 0 && speed < 0.8 && !input.throttle) { // ré
      drive = -input.brake * 6000 * clamp(1 + speed / 9, 0, 1);
      brake = 0;
    }

    this.grounded = 0;
    let slip = 0;
    for (let i = 0; i < 4; i++) {
      const mount = V.add(this.pos, Q.rotate(this.q, WHEELS[i]));
      const gh = heightAt(mount[0], mount[2]);
      const dist = up[1] > 0.35 ? (mount[1] - gh) / up[1] : 99;
      const comp = clamp(REST + RADIUS - dist, 0, REST + 0.3);
      this.compression[i] = comp;
      if (comp <= 0) continue;
      this.grounded++;
      const contact = V.sub(mount, V.mul(up, dist));
      const n = normalAt(contact[0], contact[2]);
      const r = V.sub(contact, this.pos);
      const pv = V.add(this.vel, V.cross(this.ang, r));
      const load = Math.max(0, 27000 * comp - 3600 * this.damping * V.dot(pv, n));
      apply(V.mul(n, load), mount);

      const front = i < 2;
      let wf = front ? V.add(V.mul(fwd, Math.cos(this.steer)), V.mul(Q.rotate(this.q, [1, 0, 0]), Math.sin(this.steer))) : fwd;
      wf = V.norm(V.sub(wf, V.mul(n, V.dot(wf, n))));
      const side = V.cross(n, wf);
      const vf = V.dot(pv, wf), vs = V.dot(pv, side);

      const offroad = roadDistanceAt(contact[0], contact[2]) > 5;
      let mu = offroad ? 0.92 : 1.08;
      let lat = -vs * MASS * 2.3;
      let lon = drive / 4;
      if (brake > 0) lon -= clamp(vf * 3000, -1, 1) * brake * 4300;
      lon -= vf * (offroad ? 34 : 18);
      if (input.handbrake && !front) { mu *= 0.45; lon -= clamp(vf * 3000, -1, 1) * 3200; }
      if (!drive && !input.throttle && Math.abs(speed) < 0.6) lon -= vf * MASS * 2;
      const limit = mu * load, mag = Math.hypot(lat, lon);
      if (mag > limit && mag > 0) { lat *= limit / mag; lon *= limit / mag; }
      slip += Math.abs(vs);
      // Força aplicada perto da altura do centro de massa para evitar capotagem artificial.
      const at = V.add(contact, V.mul(up, 0.55));
      apply(V.add(V.mul(wf, lon), V.mul(side, lat)), at);
    }
    this.slip = slip / 4;

    // Carroceria tocando o chão (capotagem, saltos).
    for (const c of HULL) {
      const p = V.add(this.pos, Q.rotate(this.q, c));
      const depth = heightAt(p[0], p[2]) - p[1];
      if (depth <= 0) continue;
      const pv = V.add(this.vel, V.cross(this.ang, V.sub(p, this.pos)));
      const n = normalAt(p[0], p[2]);
      const vn = V.dot(pv, n);
      const load = Math.max(0, Math.min(depth, 0.5) * 42000 - vn * 3500);
      const tangent = V.sub(pv, V.mul(n, vn)), tl = V.len(tangent);
      apply(V.add(V.mul(n, load), tl > 0.01 ? V.mul(tangent, -Math.min(load * 0.5, tl * 1500) / tl) : [0, 0, 0]), p);
      if (vn < -5) this.impact = Math.max(this.impact, -vn - 3);
    }

    force = V.add(force, V.mul(this.vel, -0.9 * V.len(this.vel)));
    this.vel = V.add(this.vel, V.mul(force, dt / MASS));
    const local = Q.unrotate(this.q, torque);
    const wl = Q.unrotate(this.q, this.ang);
    for (let k = 0; k < 3; k++) wl[k] += (local[k] / INERTIA[k]) * dt;
    const damp = this.grounded ? 2.2 : 0.5;
    wl[0] *= 1 - damp * dt; wl[2] *= 1 - damp * dt; wl[1] *= 1 - 0.6 * dt;
    this.ang = Q.rotate(this.q, wl);
    // Atrito estático: sem comando e quase parada, não escorrega nas rampas.
    if (!input.throttle && !input.brake && this.grounded >= 3 && Math.hypot(this.vel[0], this.vel[2]) < 0.35) { this.vel[0] = 0; this.vel[2] = 0; }
    this.pos = V.add(this.pos, V.mul(this.vel, dt));
    this.q = Q.integrate(this.q, this.ang, dt);

    // Na represa a água freia: quanto mais funda, mais devagar.
    this.wading = waterDepth(this.pos[0], this.pos[2]);
    if (this.wading > 0.15) {
      const k = 1 - Math.min(1.3, this.wading) * 0.8 * dt;
      this.vel[0] *= k; this.vel[2] *= k;
    }
    this.collide();
    const floor = heightAt(this.pos[0], this.pos[2]);
    if (this.pos[1] < floor + 0.1) { this.pos[1] = floor + 0.6; this.vel[1] = Math.max(0, this.vel[1]); }
    this.pos[0] = clamp(this.pos[0], -1180, 1180);
    this.pos[2] = clamp(this.pos[2], -1180, 1180);
    this.spin += (speed / RADIUS) * dt;
    this.flippedFor = this.up[1] < 0.35 ? this.flippedFor + dt : 0;
  }

  collide() {
    const fwd = this.forward;
    for (const off of [1.6, 0, -1.6]) {
      const cx = this.pos[0] + fwd[0] * off, cz = this.pos[2] + fwd[2] * off;
      for (const s of solidsNear(cx, cz)) {
        const dx = cx - s.x, dz = cz - s.z, d = Math.hypot(dx, dz), min = s.r + 1.05;
        if (d >= min || d === 0) continue;
        const nx = dx / d, nz = dz / d, pen = min - d;
        this.pos[0] += nx * pen; this.pos[2] += nz * pen;
        const vn = this.vel[0] * nx + this.vel[2] * nz;
        if (vn < 0) {
          this.vel[0] -= nx * vn * 1.2; this.vel[2] -= nz * vn * 1.2;
          this.ang[1] += (fwd[2] * nx - fwd[0] * nz) * off * -vn * 0.06;
          if (-vn > 3.5) this.impact = Math.max(this.impact, -vn - 2.5);
        }
      }
    }
  }

  // Avança o tempo com passo fixo.
  advance(input, seconds) {
    const h = 1 / 120;
    this._acc = Math.min((this._acc || 0) + seconds, 0.1);
    while (this._acc >= h) { this.step(input, h); this._acc -= h; }
  }
}
