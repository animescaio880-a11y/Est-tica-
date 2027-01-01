// Teclado, volante, pedais, alavanca a pé e arrasto para olhar (multitoque).
import { clamp } from './core/util.js';

export function createInput(onKey) {
  const keys = new Set();
  const touch = { steer: 0, gas: false, brake: false, hand: false, run: false, far: false, mx: 0, my: 0 };
  const look = { dx: 0, dy: 0 };
  const $ = (id) => document.getElementById(id);

  addEventListener('keydown', (e) => {
    if (e.target.tagName === 'TEXTAREA') return;
    if (e.code.startsWith('Arrow') || e.code === 'Space') {
      if (e.target.tagName !== 'INPUT') e.preventDefault();
    }
    if (!e.repeat) onKey(e.code);
    keys.add(e.code);
  });
  addEventListener('keyup', (e) => keys.delete(e.code));

  const releases = [];
  function drag(el, onMove, onEnd) {
    let id = null;
    const end = () => { id = null; onEnd?.(); };
    el.addEventListener('pointerdown', (e) => {
      if (id !== null) return;
      id = e.pointerId; try { el.setPointerCapture(id); } catch {}
      e.preventDefault(); onMove(e, true);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === id) onMove(e, false); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, (e) => { if (e.pointerId === id) end(); });
    releases.push(end);
  }
  const hold = (el, name) => drag(el, () => { touch[name] = true; el.classList.add('held'); }, () => { touch[name] = false; el.classList.remove('held'); });
  hold($('p-gas'), 'gas'); hold($('p-brake'), 'brake'); hold($('t-hand'), 'hand'); hold($('f-run'), 'run');

  const steer = $('steer'), knob = steer.querySelector('i');
  drag(steer, (e) => {
    const r = steer.getBoundingClientRect();
    const v = clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 0.34), -1, 1);
    touch.steer = -v; knob.style.transform = `translateX(${v * (r.width / 2 - 36)}px)`;
  }, () => { touch.steer = 0; knob.style.transform = ''; });

  const stick = $('stick'), dot = stick.querySelector('i');
  drag(stick, (e) => {
    const r = stick.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / 44, y = (e.clientY - r.top - r.height / 2) / 44;
    const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    touch.far = l > 1.4; // dedo bem além do círculo: correr
    touch.mx = x; touch.my = -y; dot.style.transform = `translate(${x * 36}px,${y * 36}px)`;
  }, () => { touch.mx = touch.my = 0; touch.far = false; dot.style.transform = ''; });

  let px = 0, py = 0;
  drag($('view'), (e, first) => {
    if (!first) { look.dx += e.clientX - px; look.dy += e.clientY - py; }
    px = e.clientX; py = e.clientY;
  });

  const down = (...c) => c.some((k) => keys.has(k));
  return {
    look,
    releaseAll() { keys.clear(); releases.forEach((f) => f()); look.dx = look.dy = 0; },
    drive() {
      const k = (down('KeyA', 'ArrowLeft') ? 1 : 0) - (down('KeyD', 'ArrowRight') ? 1 : 0);
      return {
        steer: k || touch.steer,
        throttle: down('KeyW', 'ArrowUp') || touch.gas ? 1 : 0,
        brake: down('KeyS', 'ArrowDown') || touch.brake ? 1 : 0,
        handbrake: down('Space') || touch.hand,
      };
    },
    walk() {
      const x = (down('KeyD', 'ArrowRight') ? 1 : 0) - (down('KeyA', 'ArrowLeft') ? 1 : 0);
      const y = (down('KeyW', 'ArrowUp') ? 1 : 0) - (down('KeyS', 'ArrowDown') ? 1 : 0);
      return { x: x || touch.mx, y: y || touch.my, run: down('ShiftLeft', 'ShiftRight') || touch.run, far: touch.far };
    },
  };
}
