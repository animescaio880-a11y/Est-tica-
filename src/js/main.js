// Laço principal, telas, interações e câmera.
import * as THREE from 'three';
import * as M from './world/map.js';
import { Terrain, paintMap, grainTexture } from './world/terrain.js';
import { Sky } from './world/sky.js';
import { addAtmosphere } from './world/atmosphere.js';
import { buildStructures } from './world/structures.js';
import { buildPlaces, cellParts } from './world/places3d.js';
import { PLACES, HOUSE, RUIN, SENSORS, PART_NAMES, toWorld } from './world/places.js';
import { merge } from './world/geo.js';
import * as Q from './game/missions.js';
import { drawPaper, drawPapers, drawMissions, createPuzzles } from './ui/story.js';
import { Props } from './world/props.js';
import { Vehicle } from './vehicle/physics.js';
import { buildTruck } from './vehicle/model.js';
import { FX } from './fx/fx.js';
import * as G from './game/state.js';
import * as S from './game/save.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createHud, clockText } from './ui/hud.js';
import { discover, drawMap, mapClick, drawJournal, drawGarage, createTuning } from './ui/screens.js';
import { clamp, createScaler } from './core/util.js';
import { resolveQuality, detectTier, createGovernor, TOGGLES, TIER_NAMES } from './gfx/quality.js';
import { PostFX } from './gfx/post.js';
import { createSurfaces } from './gfx/surface.js';
import { upgradeScene } from './gfx/upgrade.js';
import { SkyMaps } from './gfx/clouds.js';
import { Probe } from './gfx/probe.js';
import { bakeAO } from './gfx/bake.js';
import { Climate } from './gfx/climate.js';
import { Ambience } from './gfx/ambience.js';
import { Water } from './gfx/water.js';
import { Culler } from './gfx/cull.js';

const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const touchDevice = matchMedia('(pointer: coarse)').matches;

// ---- Ajustes ----
const settings = { quality: 'auto', volume: 0.7, music: 0.5, look: 1, fps: false, hud: 'clean', weather: 'auto', fx: {} };
try { Object.assign(settings, JSON.parse(localStorage.getItem('estatica.opts') || '{}')); } catch {}
const store = { getItem: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, setItem: (k, v) => localStorage.setItem(k, v) };

settings.fx = { ...TOGGLES, ...settings.fx };
// Nível detectado pelo hardware; o jogador pode escolher outro nos ajustes.
let surfaces, materials, envMap, probe, bakeQueue = [], mapData = null;
let detected = 'medium', caps = {}, preset = resolveQuality(settings.quality, detected), post = null, windows = 0;
const scaler = createScaler(), governor = createGovernor();
let renderer, scene, camera, terrain, sky, structures, props, fx, truck, hud, tuning, input, mapCanvas, torch, places, puzzles, cargoBox;
const drainFrom = new THREE.Vector3();
const LOD = { low: 90, medium: 140, high: 230, ultra: 340 }, SHADOWED = { low: 0, medium: 60, high: 150, ultra: 320 };
let climate = new Climate(), ambience, water, culler;
const audio = createAudio();
const vehicle = { current: null };
let state = G.newState(), weather = new G.Weather(), echoes = new G.Echoes();
let mode = 'loading', stack = [], action = null, lights = false, camMode = 0, clock = 0;
let orbit = { yaw: 0, pitch: 0, idle: 0 }, foot = null, saveT = 0, warnText = '', hintStep = 0, impactCool = 0, towT = 0;
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), focus = new THREE.Vector3();

// ---- Inicialização ----
async function boot() {
  const bar = $('load-bar'), text = $('load-text');
  const stage = async (p, t) => { bar.style.width = `${p}%`; text.textContent = t; await nextFrame(); };
  await stage(8, 'Lendo o relevo…');
  M.buildWorld();
  await stage(34, 'Desenhando estradas…');
  mapCanvas = paintMap(1024);
  const grain = grainTexture();
  await stage(58, 'Erguendo as torres…');
  renderer = createRenderer();
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(62, 1, 0.15, 2600);
  sky = new Sky(scene, grain);
  terrain = new Terrain(scene, mapCanvas, grain);
  structures = buildStructures(scene);
  places = buildPlaces(scene);
  await stage(78, 'Montando a caminhonete…');
  props = new Props(scene);
  truck = buildTruck(); scene.add(truck.root);
  cargoBox = new THREE.Mesh(merge(cellParts()), new THREE.MeshLambertMaterial({ vertexColors: true }));
  cargoBox.position.set(0, 0.37, -1.62); cargoBox.castShadow = true; cargoBox.visible = false; truck.root.add(cargoBox);
  fx = new FX(scene);
  torch = new THREE.SpotLight(0xfff0d0, 0, 45, 0.6, 0.7, 1.3);
  scene.add(torch, torch.target);
  ambience = new Ambience(scene);
  water = new Water(scene);
  scene.traverse((o) => { if (o.isMesh) for (const m of [o.material].flat()) addAtmosphere(m); });
  // Reflexos da pintura: um ambiente simples de céu e chão.
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.SphereGeometry(10, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 p; void main(){ p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'varying vec3 p; void main(){ float h=normalize(p).y; vec3 c = h>0.0 ? mix(vec3(0.95,0.68,0.45), vec3(0.18,0.3,0.55), pow(h,0.5)) : vec3(0.16,0.11,0.08); gl_FragColor=vec4(c,1.0); }',
  })));
  const pm = new THREE.PMREMGenerator(renderer);
  envMap = pm.fromScene(env).texture;
  surfaces = createSurfaces(renderer);
  materials = upgradeScene(scene, surfaces, { terrain, props, truck, splat: mapCanvas.splat });
  scene.environment = envMap;
  sky.maps = new SkyMaps(renderer);
  probe = new Probe(renderer, scene, sky);
  // Construções entram na fila da luz cozida; até lá ficam com oclusão neutra.
  bakeQueue = materials.statics.slice();
  culler = new Culler(THREE, [...structures.meshes, ...places.meshes], M.heightAt);
  mapData = mapCanvas.getContext('2d').getImageData(0, 0, mapCanvas.width, mapCanvas.height).data;

  vehicle.current = new Vehicle(M.SITES.base.x, M.SITES.base.z + 4, Math.PI);
  input = createInput(onKey);
  hud = createHud(mapCanvas);
  tuning = createTuning(audio, onTuned);
  puzzles = createPuzzles(audio, onPuzzle);
  bindUI();
  applySettings();
  await stage(94, 'Calibrando o rádio…');
  // Som que falhar ao ser gerado deixa o jogo mudo, nunca parado.
  while (audio.jobs.length) { try { audio.jobs.shift()(); } catch (e) { console.error(e); } await nextFrame(); }
  showTitle();
  resize();
  // Os sombreadores compilam em paralelo quando o navegador permite; nunca trava a carga por isso.
  if (renderer.extensions.has('KHR_parallel_shader_compile'))
    await Promise.race([renderer.compileAsync(scene, camera), new Promise((r) => setTimeout(r, 8000))]).catch((e) => console.error(e));
  else renderer.compile(scene, camera);
  bar.style.width = '100%';
  $('loading').classList.remove('on');
  if (location.hash === '#teste') exposeTestHook();
  requestAnimationFrame(loop);
  // Recupera a partida se a página for atualizada enquanto se joga.
  window.claude?.hot?.snapshot?.(() => (mode === 'loading' || mode === 'title' ? {} : { game: snapshotState() }));
  const resume = (d) => { const s = d?.game && S.validate(d.game); if (s) startGame(s); };
  if (window.claude?.hot?.ready) window.claude.hot.ready(resume); else resume(window.claude?.hot?.data);
}

// Lê a placa de vídeo antes de criar o renderizador, para decidir suavização e nível.
function createRenderer() {
  const probe = document.createElement('canvas').getContext('webgl2');
  if (probe) {
    const info = probe.getExtension('WEBGL_debug_renderer_info');
    const gpu = probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER);
    caps = { floatTargets: !!probe.getExtension('EXT_color_buffer_float'), maxSamples: probe.getParameter(probe.MAX_SAMPLES) };
    detected = detectTier({ gpu, mobile: touchDevice, cores: navigator.hardwareConcurrency || 4, memory: navigator.deviceMemory || 4, floatTargets: caps.floatTargets, maxTexture: probe.getParameter(probe.MAX_TEXTURE_SIZE) });
    probe.getExtension('WEBGL_lose_context')?.loseContext();
  }
  preset = resolveQuality(settings.quality, detected, settings.fx, caps);
  return new THREE.WebGLRenderer({ canvas: $('view'), antialias: !preset.post && preset.tier !== 'low', powerPreference: 'high-performance' });
}

function applySettings() {
  preset = resolveQuality(settings.quality, detected, settings.fx, caps);
  scaler.restore(); governor.reset(); windows = scaler.windows;
  post?.dispose();
  post = preset.post ? new PostFX(renderer, preset) : null;
  surfaces.configure(preset);
  materials.apply(preset);
  renderer.shadowMap.enabled = preset.shadow > 0;
  sky.cascades.configure(preset);
  sky.pbr = preset.pbr;
  sky.maps.configure(preset);
  probe.configure(preset);
  ambience.configure(preset);
  water.configure(preset);
  scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  props.radius = preset.props; props.grassRadius = preset.grass; props.last = [1e9, 1e9]; props.lastGrass = [1e9, 1e9];
  audio.setVolume(settings.volume, settings.music);
  document.body.classList.toggle('clean', settings.hud !== 'full');
  resize();
  try { localStorage.setItem('estatica.opts', JSON.stringify(settings)); } catch {}
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, preset.dpr) * scaler.scale);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 76 : 60;
  camera.updateProjectionMatrix();
  if (post) { const size = renderer.getDrawingBufferSize(bufferSize); post.setSize(size.x, size.y); }
  checkRotate();
}
const bufferSize = new THREE.Vector2();
let rotateSkipped = false;
function checkRotate() {
  const need = touchDevice && !rotateSkipped && innerHeight > innerWidth && mode === 'playing';
  if (need && $('rotate').hidden) input.releaseAll();
  $('rotate').hidden = !need;
}
const isPaused = () => stack.length > 0 || !$('rotate').hidden;

// ---- Telas ----
const show = (id) => $(id).classList.add('on');
const hide = (id) => $(id).classList.remove('on');
function open(id) {
  input.releaseAll(); audio.start(); audio.click();
  if (stack.at(-1) === id) return;
  if (stack.length) hide(stack.at(-1));
  stack.push(id);
  const v = playerPos();
  if (id === 'map') drawMap(mapCanvas, state, v, heading());
  if (id === 'journal') { drawJournal(state); drawPapers(state, readPaper); }
  if (id === 'missions') drawMissions(state, v, track);
  if (id === 'garage') drawGarage(state, onUpgrade);
  if (id === 'backup') { $('code').value = mode === 'title' ? '' : S.exportCode(snapshotState()); $('code-note').textContent = ''; }
  if (id === 'pause') {
    const pct = (a, b) => Math.round((a / b) * 100);
    $('pause-status').textContent = `${G.objective(state, playerPos()).text} · ${clockText(state.time)} · sucata ${state.sucata} · combustível ${pct(state.fuel, G.maxFuel(state))}% · bateria ${pct(state.battery, G.maxBattery(state))}% · chassi ${Math.round(state.hull)}%`;
  }
  if (id === 'settings') {
    $('o-quality').value = settings.quality; $('o-volume').value = settings.volume; $('o-music').value = settings.music;
    $('o-look').value = settings.look; $('o-fps').checked = settings.fps; $('o-hud').value = settings.hud; $('o-weather').value = settings.weather;
    $('o-quality').options[0].textContent = `Automática (${TIER_NAMES[detected]})`;
    for (const el of document.querySelectorAll('[data-fx]')) el.checked = !!settings.fx[el.dataset.fx];
  }
  show(id);
}
function close() {
  const id = stack.pop();
  if (!id) return;
  hide(id); audio.click();
  if (id === 'tuning') tuning.close();
  if (stack.length) show(stack.at(-1));
  input.releaseAll();
}
function closeAll() { while (stack.length) close(); }

function showTitle() {
  closeAll();
  mode = 'title';
  $('hud').hidden = true; show('title');
  const saved = savedGame();
  $('title-note').hidden = !unsaved;
  $('b-continue').hidden = !saved;
  $('b-new').classList.toggle('primary', !saved);
  state = saved || G.newState();
  climate = new Climate();
  placeFromState();
  state.time = saved ? state.time : 17.2;
  checkRotate();
}

function placeFromState() {
  vehicle.current = new Vehicle(state.truck.x, state.truck.z, state.truck.yaw);
  for (let i = 0; i < 40; i++) vehicle.current.advance({ throttle: 0, brake: 0, steer: 0, handbrake: true }, 0.05);
  foot = state.foot ? { x: state.foot.x, z: state.foot.z, yaw: state.foot.yaw, pitch: 0, bob: 0 } : null;
  applyUpgrades();
  camPos.set(0, 0, 0);
  setControls();
}

function startGame(s) {
  closeAll(); hide('title');
  state = s; weather = new G.Weather(7 + (s.played | 0)); echoes = new G.Echoes(); setLights(false); wasDark = false; puzzles.reset(); climate = new Climate(); hud.reset(); hud.peek(); hintStep = s.played > 60 ? 9 : 0;
  placeFromState();
  mode = 'playing';
  $('hud').hidden = false;
  orbit = { yaw: 0, pitch: 0, idle: 0 };
  discover(state, ...playerPos(), 220);
  audio.start();
  checkRotate();
  if (s.played < 1) { showLog('intro'); }
}

function showLog(id) {
  const [title, text] = G.LOGS[id];
  $('radio-title').textContent = title; $('radio-text').textContent = text;
  open('radio');
}

const snapshotState = () => {
  const v = vehicle.current;
  return { ...state, truck: { x: v.pos[0], z: v.pos[2], yaw: v.yaw }, foot: foot ? { x: foot.x, z: foot.z, yaw: foot.yaw } : null };
};
// Cópia em memória para quando o navegador não deixa gravar.
let unsaved = null;
const savedGame = () => (unsaved ? structuredClone(unsaved) : S.load(store));
function persist() {
  if (mode !== 'playing') return;
  Object.assign(state, snapshotState());
  const ok = S.save(store, state);
  unsaved = ok ? null : S.validate(JSON.parse(JSON.stringify(state)));
  $('save-note').textContent = ok ? 'Progresso salvo automaticamente neste navegador.' : 'Este navegador não permite salvar. Use a cópia do salvamento.';
}

function applyUpgrades() {
  const v = vehicle.current;
  v.engine = 1 + state.upg.engine * 0.15;
  v.damping = 1 + state.upg.suspension * 0.22;
  truck?.setRange(state.upg.lamps);
}
function onUpgrade() { applyUpgrades(); audio.pickup(); persist(); }

function onTuned(i) {
  close();
  if (G.activateTower(state, i)) {
    audio.success();
    const t = M.SITES[M.TOWERS[i]];
    discover(state, t.x, t.z, 520);
    persist();
    showLog(M.TOWERS[i]);
  } else hud.toast('Bateria insuficiente para religar a torre. Recarregue num posto.');
}

function endGame(choice) {
  if (!G.finish(state, choice)) return;
  closeAll(); audio.success(); persist(); showLog(choice);
}

// ---- Papéis, enigmas e missões ----
function readPaper(id) {
  let finished = null;
  if (id !== 'fim') { const r = Q.readDoc(state, id); finished = r.mission; if (r.fresh) persist(); }
  drawPaper(state, id);
  open('paper');
  if (finished) { audio.success(); hud.toast('Arquivo completo: +20 sucatas. Há uma última folha em Diário e papéis.', 9); }
}
function onPuzzle(place) {
  const n = Q.solvePuzzle(state, place);
  if (n) { audio.success(); persist(); }
  return n;
}
function track(id) {
  state.track = id; state.waypoint = null;
  persist(); hud.peek(); audio.click();
  drawMissions(state, playerPos(), track);
}

const PUZZLE_LABEL = { code: 'Abrir cofre', cables: 'Religar circuito', breakers: 'Mexer nos disjuntores' };
function storyAction() {
  const [x, z] = playerPos(), v = vehicle.current;
  const near = (p, r) => Math.hypot(p.x - x, p.z - z) < r;
  const truckAt = (p, r) => Math.hypot(v.pos[0] - p.x, v.pos[2] - p.z) < r;
  const done = (text, seconds = 5) => { audio.success(); hud.toast(text, seconds); persist(); };
  // A célula só entra ou sai com a caminhonete por perto.
  const canCargo = (p) => (foot ? near(p, 3.2) && truckAt(p, 14) : truckAt(p, 9) && Math.abs(v.speed) < 3);
  if (state.side.cargo) {
    if (canCargo(Q.dropSpot())) return { label: 'Entregar célula', run: () => { if (Q.deliverCargo(state)) done('Célula entregue: +25 sucatas.'); } };
  } else if (!Q.isDone(state, 'carga') && canCargo(Q.pickupSpot()))
    return { label: 'Carregar célula', pickup: true, run: () => { if (Q.loadCargo(state)) { audio.pickup(); hud.toast('Célula na caçamba. 3 minutos até o Laboratório, sem bater forte.', 7); persist(); } } };
  if (!foot) return null;
  // A pé ao lado do ponto, com a caminhonete longe: o botão explica o que falta.
  const spot = state.side.cargo ? Q.dropSpot() : Q.isDone(state, 'carga') ? null : Q.pickupSpot();
  if (spot && near(spot, 3.2) && !truckAt(spot, 14))
    return { label: state.side.cargo ? 'Entregar célula' : 'Carregar célula', pickup: !state.side.cargo, run: () => hud.toast('Traga a caminhonete para mais perto.') };

  for (const [id, p] of Object.entries(PLACES)) {
    if (!near(p, 22)) continue;
    const plan = p.kind === 'ruin' ? RUIN : HOUSE;
    const at = (l) => { const [wx, wz] = toWorld(p, ...l); return { x: wx, z: wz }; };
    if (p.puzzle && !state.side.puzzles.includes(id) && near(at(RUIN.puzzle), 2.6))
      return { label: PUZZLE_LABEL[p.puzzle], run: () => { puzzles.open(id, state.played | 0); open('puzzle'); } };
    let best = null, d = 2.3;
    p.docs.forEach((doc, i) => { const s = at(plan.docs[i]), k = Math.hypot(s.x - x, s.z - z); if (k < d) { d = k; best = doc; } });
    if (best) return { label: state.side.docs.includes(best) ? 'Reler documento' : 'Ler documento', run: () => readPaper(best) };
  }
  if (!state.side.generator) {
    for (const id of Q.PARTS)
      if (!state.side.parts.includes(id) && near(Q.partSpot(id), 2.4))
        return { label: `Pegar ${PART_NAMES[id].toLowerCase()}`, run: () => { if (Q.takePart(state, id)) { audio.pickup(); hud.toast(`${PART_NAMES[id]} guardada (${state.side.parts.length}/3). É do gerador dos Sobral.`, 6); persist(); } } };
    if (near(Q.generatorSpot(), 2.8)) {
      return state.side.parts.length === Q.PARTS.length
        ? { label: 'Consertar gerador', run: () => { if (Q.fixGenerator(state)) done('Gerador ligado: +20 sucatas. A casa dos Sobral agora é um abrigo contra os Ecos.', 7); } }
        : { label: 'Examinar gerador', run: () => hud.toast(`Faltam peças: ${Q.PARTS.filter((p) => !state.side.parts.includes(p)).map((p) => PART_NAMES[p].toLowerCase()).join(', ')}.`, 6) };
    }
  }
  for (const [id, [sx, sz]] of Object.entries(SENSORS))
    if (!state.side.sensors.includes(id) && near({ x: sx, z: sz }, 3))
      return { label: 'Religar sensor', run: () => { if (Q.useSensor(state, id)) done(Q.isDone(state, 'marcos') ? 'Os quatro sensores respondem: +18 sucatas e o mapa inteiro revelado.' : `Sensor religado (${state.side.sensors.length}/4).`); } };
  return null;
}

// ---- Jogador ----
const playerPos = () => (foot ? [foot.x, foot.z] : [vehicle.current.pos[0], vehicle.current.pos[2]]);
const heading = () => {
  const yaw = foot ? foot.yaw : vehicle.current.yaw + orbit.yaw;
  return Math.atan2(Math.sin(yaw), -Math.cos(yaw)); // 0 = norte (-z), sentido horário
};

function setControls() {
  document.body.classList.toggle('foot', !!foot);
  $('drive-controls').hidden = !!foot;
  $('foot-controls').hidden = !foot;
}

function exitTruck() {
  const v = vehicle.current;
  if (foot || Math.abs(v.speed) > 2.5) { if (!foot) hud.toast('Pare a caminhonete para descer.'); return; }
  const f = v.forward, side = [f[2], -f[0]];
  let x = v.pos[0] + side[0] * 2.2, z = v.pos[2] + side[1] * 2.2;
  if (M.solidsNear(x, z).some((s) => Math.hypot(x - s.x, z - s.z) < s.r + 0.4)) { x = v.pos[0] - side[0] * 2.2; z = v.pos[2] - side[1] * 2.2; }
  foot = { x, z, yaw: v.yaw, pitch: -0.05, bob: 0 };
  v.vel = [0, 0, 0]; v.ang = [0, 0, 0];
  input.releaseAll(); setControls(); audio.door();
}
function enterTruck() {
  if (!foot) return;
  if (Math.hypot(foot.x - vehicle.current.pos[0], foot.z - vehicle.current.pos[2]) > 5.5) { hud.toast('Chegue mais perto da caminhonete.'); return; }
  foot = null; orbit = { yaw: 0, pitch: 0, idle: 0 };
  input.releaseAll(); setControls(); audio.door();
}

function walk(dt) {
  const w = input.walk(), run = w.run || w.far, sp = (run ? 7.5 : 4.2) * (M.waterDepth(foot.x, foot.z) > 0.5 ? 0.55 : 1) * dt;
  const s = Math.sin(foot.yaw), c = Math.cos(foot.yaw);
  let x = foot.x + (s * w.y - c * w.x) * sp, z = foot.z + (c * w.y + s * w.x) * sp;
  const v = vehicle.current, f = v.forward;
  const blockers = [...M.solidsNear(x, z), ...[-1.5, 0, 1.5].map((o) => ({ x: v.pos[0] + f[0] * o, z: v.pos[2] + f[2] * o, r: 0.9 }))];
  for (const b of blockers) {
    const d = Math.hypot(x - b.x, z - b.z), min = b.r + 0.35;
    if (d < min && d > 0) { x = b.x + ((x - b.x) / d) * min; z = b.z + ((z - b.z) / d) * min; }
  }
  foot.x = clamp(x, -1180, 1180); foot.z = clamp(z, -1180, 1180);
  foot.bob += Math.hypot(w.x, w.y) * (run ? 13 : 9) * dt;
}

function findAction() {
  const [x, z] = playerPos(), v = vehicle.current;
  const dist = (p) => Math.hypot(p.x - x, p.z - z);
  const offset = (id, kind) => {
    const site = M.SITES[id], item = M.layoutOf(id).find((i) => i[0] === kind);
    return { x: site.x + item[1], z: site.z + item[2] };
  };
  const pumpOrBench = () => {
  const full = state.fuel > G.maxFuel(state) - 2 && state.battery > G.maxBattery(state) - 2;
  for (const id of ['base', 'p1', 'p2', 'p3']) {
    if (dist(offset(id, 'pump')) < (foot ? 3 : 7) && !full) return { label: 'Abastecer e recarregar', run: () => { G.refuel(state); audio.pickup(); hud.toast('Tanque e bateria cheios.'); persist(); } };
  }
  if (dist(offset('base', 'bench')) < (foot ? 3.5 : 11) && Math.abs(v.speed) < 3) return { label: 'Abrir oficina', run: () => open('garage') };
  return null;
  };
  const story = storyAction();
  if (story) {
    // No Posto Arenito a bomba fica perto da célula: mais perto da bomba, abastecer vem primeiro.
    const pump = story.pickup && pumpOrBench();
    return pump && dist(offset('p1', 'pump')) < dist(Q.pickupSpot()) ? pump : story;
  }
  if (!foot) return pumpOrBench();
  const w = M.wrecks.find((w) => !state.looted.includes(w.id) && dist(w) < 4.6);
  if (w) return { label: 'Recolher sucata', run: () => { const n = G.loot(state, w.id); if (n) { audio.pickup(); hud.toast(`+${n} sucata (total ${state.sucata})`); persist(); } } };
  for (let i = 0; i < 5; i++)
    if (!state.towers[i] && dist(offset(M.TOWERS[i], 'console')) < 2.8)
      return { label: 'Sintonizar repetidora', run: () => { if (state.battery < 10) return hud.toast('Bateria fraca. Recarregue num posto.'); tuning.open(i); open('tuning'); } };
  if (dist(offset('mother', 'console')) < 2.8 && !state.ending) {
    return G.motherReady(state) ? { label: 'Operar a Antena-Mãe', run: () => open('mother') }
      : { label: 'Antena sem sinal', run: () => hud.toast(`Faltam repetidoras: ${5 - G.towersOn(state)}.`) };
  }
  return pumpOrBench() || (nearTruck() ? { label: 'Entrar na caminhonete', run: enterTruck } : null);
}
const nearTruck = () => !!foot && Math.hypot(foot.x - vehicle.current.pos[0], foot.z - vehicle.current.pos[2]) < 5.5;

function pulse() {
  if (mode !== 'playing' || isPaused()) return;
  const p = playerPos();
  const n = echoes.pulse(state, p);
  if (n < 0) return hud.toast('Bateria insuficiente para o pulso.');
  fx.pulse(p[0], M.heightAt(...p), p[1]); ambience.pulse(p[0], M.heightAt(...p), p[1]); audio.pulse();
  if (Q.addHunts(state, n)) { audio.success(); hud.toast('Noite de caça concluída: +15 sucatas. O pulso agora gasta menos bateria.', 7); persist(); }
}
const setLights = (on) => { lights = on; $('t-lights').classList.toggle('held', on); $('f-lights').classList.toggle('held', on); };
const toggleLights = () => { setLights(!lights); audio.click(); };
let wasDark = false;
const cycleCam = () => { camMode = (camMode + 1) % 3; orbit.yaw = orbit.pitch = 0; audio.click(); };

function tow(reason) {
  closeAll();
  state.side.cargo = null;
  const lost = G.tow(state);
  foot = null; setControls(); placeFromState(); persist();
  hud.toast(`${reason} Reboque até o Posto Zero${lost ? ` (−${lost} sucata)` : ''}.`, 6);
}

function onKey(code) {
  if (mode === 'title') { if (code === 'Escape') close(); return; }
  if (mode !== 'playing') return;
  if (code === 'Escape') return stack.length ? close() : open('pause');
  if (code === 'KeyM') return stack.at(-1) === 'map' ? close() : open('map');
  if (isPaused()) return;
  if (code === 'KeyE') action?.run();
  if (code === 'KeyF') foot ? enterTruck() : exitTruck();
  if (code === 'KeyL') toggleLights();
  if (code === 'KeyQ') pulse();
  if (code === 'KeyC') cycleCam();
  if (code === 'KeyN') open('missions');
}

function tap(el, fn) {
  let id = null;
  el.addEventListener('pointerdown', (e) => { id = e.pointerId; });
  el.addEventListener('pointercancel', () => { id = null; });
  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return;
    id = null;
    const r = el.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) fn();
  });
  // Impede o clique "fantasma" de cair na tela que o botão acabou de abrir.
  el.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
  el.addEventListener('click', (e) => { if (e.detail === 0) fn(); }); // teclado
}

function bindUI() {
  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]'); if (o) return o.closest('#hud') ? undefined : open(o.dataset.open);
    if (e.target.closest('[data-close]')) close();
  });
  const on = (id, fn) => $(id).addEventListener('click', fn);
  on('b-continue', () => { const s = savedGame(); if (s) startGame(s); });
  on('b-new', () => (savedGame() ? open('confirm') : startGame(G.newState())));
  on('b-confirm-new', () => startGame(G.newState()));
  on('b-full', () => { try { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())?.catch(() => {}); } catch {} });
  on('b-quit', () => { persist(); showTitle(); });
  on('b-unstuck', () => tow('Chamado atendido.'));
  on('b-transmit', () => endGame('transmit'));
  on('b-silence', () => endGame('silence'));
  on('b-copy', () => { $('code').select(); navigator.clipboard?.writeText($('code').value).then(() => ($('code-note').textContent = 'Copiado.'), () => ($('code-note').textContent = 'Selecione o texto e copie manualmente.')); });
  on('b-import', () => { const s = S.importCode($('code').value); if (!s) return ($('code-note').textContent = 'Código inválido.'); S.save(store, s); startGame(s); });
  on('b-rotate-skip', () => { rotateSkipped = true; checkRotate(); });
  // Botões do jogo respondem a ponteiro: o "click" não dispara com um segundo dedo.
  const press = (id, fn) => tap($(id), fn);
  press('action', () => action?.run());
  press('t-exit', exitTruck); press('f-enter', enterTruck); press('t-lights', toggleLights); press('f-lights', toggleLights);
  press('t-pulse', pulse); press('f-pulse', pulse); press('t-cam', cycleCam);
  press('b-cam', cycleCam); press('compass', () => hud.peek());
  press('flip', () => { const v = vehicle.current; v.reset(v.pos[0], v.pos[2], v.yaw); });
  for (const b of $('hud').querySelectorAll('[data-open]')) tap(b, () => open(b.dataset.open));
  $('map-canvas').addEventListener('pointerdown', (e) => { mapClick(e, state); drawMap(mapCanvas, state, playerPos(), heading()); });
  for (const [id, key] of [['o-quality', 'quality'], ['o-volume', 'volume'], ['o-music', 'music'], ['o-look', 'look'], ['o-fps', 'fps'], ['o-hud', 'hud']])
    $(id).addEventListener('change', (e) => { settings[key] = key === 'fps' ? e.target.checked : key === 'quality' || key === 'hud' ? e.target.value : +e.target.value; applySettings(); });
  $('o-weather').addEventListener('change', () => { settings.weather = $('o-weather').value; applySettings(); });
  for (const el of document.querySelectorAll('[data-fx]')) el.addEventListener('change', () => { settings.fx[el.dataset.fx] = el.checked; applySettings(); });
  addEventListener('resize', resize);
  addEventListener('blur', () => input.releaseAll());
  document.addEventListener('visibilitychange', () => {
    scaler.reset(); last = 0;
    if (!document.hidden) return audio.start();
    persist(); input.releaseAll();
    if (mode === 'playing' && !stack.length) open('pause');
    audio.suspend(); // por último: abrir a pausa não pode religar o som
  });
}

// ---- Câmera ----
function updateCamera(dt) {
  const v = vehicle.current;
  const lx = input.look.dx * 0.0052 * settings.look, ly = input.look.dy * 0.004 * settings.look;
  input.look.dx = input.look.dy = 0;
  if (mode === 'title') {
    const a = clock * 0.06 + 2.6;
    const tx = v.pos[0] + Math.cos(a) * 9, tz = v.pos[2] + Math.sin(a) * 9;
    camera.position.set(tx, Math.max(v.pos[1] + 1.4, M.heightAt(tx, tz) + 1.6), tz);
    // Desloca o alvo para a caminhonete ficar à direita do menu.
    const rx = -Math.sin(a), rz = Math.cos(a), k = camera.aspect > 1 ? 2.6 : 0;
    camera.lookAt(v.pos[0] + rx * k, v.pos[1] + 0.2, v.pos[2] + rz * k);
    return;
  }
  if (foot) {
    foot.yaw -= lx; foot.pitch = clamp(foot.pitch - ly, -1.2, 1.2);
    const y = M.heightAt(foot.x, foot.z) + Math.max(1.72, M.waterDepth(foot.x, foot.z) + 0.35) + Math.sin(foot.bob) * 0.04; // a cabeça fica fora d'água
    camera.position.set(foot.x, y, foot.z);
    camera.lookAt(foot.x + Math.sin(foot.yaw) * Math.cos(foot.pitch), y + Math.sin(foot.pitch), foot.z + Math.cos(foot.yaw) * Math.cos(foot.pitch));
    camPos.set(0, 0, 0);
    return;
  }
  if (lx || ly) { orbit.yaw -= lx; orbit.pitch = clamp(orbit.pitch + ly, -0.3, 0.9); orbit.idle = 0; }
  else if ((orbit.idle += dt) > 1.8 && Math.abs(v.speed) > 2) { orbit.yaw *= 1 - dt * 2; orbit.pitch *= 1 - dt * 2; }
  const yaw = v.yaw + orbit.yaw, fx_ = Math.sin(yaw), fz = Math.cos(yaw);
  if (camMode === 2) {
    const q = new THREE.Quaternion(...v.q);
    const p = new THREE.Vector3(0, 0.98, 0.98).applyQuaternion(q).add(truck.root.position);
    camera.position.copy(p);
    camera.lookAt(p.x + fx_ * 10, p.y + v.forward[1] * 10 - 0.8 - orbit.pitch * 8, p.z + fz * 10);
    return;
  }
  const dist = (camMode ? 13 : 7.8) * (camera.aspect < 1 ? 1.15 : 1), high = (camMode ? 4.8 : 2.5) + orbit.pitch * 7;
  const want = new THREE.Vector3(v.pos[0] - fx_ * dist, v.pos[1] + high, v.pos[2] - fz * dist);
  if (camPos.lengthSq() === 0) camPos.copy(want);
  camPos.lerp(want, 1 - Math.exp(-dt * 7));
  camPos.y = Math.max(camPos.y, M.heightAt(camPos.x, camPos.z) + 1.1);
  camera.position.copy(camPos);
  camLook.set(v.pos[0] + fx_ * 3, v.pos[1] + 0.7, v.pos[2] + fz * 3);
  camera.lookAt(camLook);
}

const HINTS = [
  'Arraste o volante à esquerda e segure o acelerador à direita. No teclado: WASD.',
  'Siga o losango âmbar na bússola. Toque nela para rever objetivo e medidores.',
  'Ao chegar, pare e toque em Descer. O console fica ao pé da torre.',
  'Carcaças na beira da estrada guardam sucata para a oficina.',
];

function simulate(dt) {
  const v = vehicle.current;
  const driving = !foot;
  const drive = driving ? input.drive() : { throttle: 0, brake: 0, steer: 0, handbrake: true };
  if (driving && state.fuel <= 0) drive.throttle = 0;
  if (driving) v.advance(drive, dt); // estacionada: fica imóvel
  else walk(dt);

  impactCool -= dt;
  let hit = 0;
  if (v.impact > 0) {
    if (impactCool <= 0) {
      hit = v.impact; G.damage(state, hit); audio.crash(hit); impactCool = 0.4;
      const nose = v.speed < 0 ? -2 : 2, f = v.forward;
      ambience.impact(v.pos[0] + f[0] * nose, v.pos[1] + 0.6, v.pos[2] + f[2] * nose, Math.min(8, hit));
    }
    v.impact = 0;
  }
  const lostCargo = Q.cargoTick(state, dt, hit);
  if (lostCargo) { audio.warn(); hud.toast(`${lostCargo === 'time' ? 'A célula descarregou' : 'A célula rachou'}. Há outra no Posto Arenito.`, 6); }
  const ev = weather.update(dt);
  if (ev === 'warning') { hud.toast('Tempestade de estática se aproximando. Procure abrigo.', 6); audio.warn(); }
  if (ev === 'clear') hud.toast('A tempestade passou.');

  const pos = playerPos();
  const sheltered = Math.hypot(pos[0] - M.SITES.base.x, pos[1] - M.SITES.base.z) < 60 ||
    (state.side.generator && Math.hypot(pos[0] - PLACES.h_sobral.x, pos[1] - PLACES.h_sobral.z) < 45) ||
    M.TOWERS.some((id, i) => state.towers[i] && Math.hypot(pos[0] - M.SITES[id].x, pos[1] - M.SITES[id].z) < 60);
  const near = echoes.update(dt, state, pos, weather.level);
  G.tick(state, { driving, throttle: drive.throttle || drive.brake * 0.5, lights, storm: weather.level, ecoNear: near, sheltered }, dt);

  for (const [id, p] of Object.entries(PLACES))
    if (!state.side.seen.includes(id) && Math.hypot(pos[0] - p.x, pos[1] - p.z) < 70) {
      state.side.seen.push(id);
      hud.toast(`${p.kind === 'ruin' ? 'Ruína' : 'Casa abandonada'}: ${p.name}. Desça para entrar.`, 5);
      persist();
    }
  const cargo = state.side.cargo, bar = $('mission-bar');
  bar.hidden = !cargo;
  if (cargo) {
    const text = `CARGA ${Q.clockLeft(cargo.left)} · CÉLULA ${Math.round(cargo.hp)}%`;
    if (bar.textContent !== text) bar.textContent = text;
    bar.classList.toggle('low', cargo.left < 30 || cargo.hp < 40);
  }

  if (state.waypoint && Math.hypot(pos[0] - state.waypoint.x, pos[1] - state.waypoint.z) < 16) { state.waypoint = null; hud.toast('Destino alcançado.'); }
  if (discover(state, pos[0], pos[1], 150) && Math.random() < 0.1) persist();
  if ((saveT += dt) > 15) { saveT = 0; persist(); }

  // Pane: aguarda um instante e reboca.
  if (G.stranded(state)) {
    if ((towT += dt) > 3) { towT = 0; return tow(state.hull <= 0 ? 'Caminhonete avariada.' : 'Sem combustível.'); }
  } else towT = 0;

  if (hintStep < HINTS.length && !stack.length) {
    const due = [1, 14, 30, 55][hintStep];
    if (state.played > due) hud.toast(HINTS[hintStep++], 7);
  }

  warnText = state.fuel <= 0 ? 'Tanque vazio' : state.hull <= 0 ? 'Chassi destruído' : state.battery < 20 ? 'Bateria crítica'
    : state.fuel < 20 ? 'Combustível baixo' : near > 0.2 ? 'Eco sugando a bateria — use o pulso' : weather.phase === 'storm' ? (sheltered ? 'Abrigado da tempestade' : 'Tempestade de estática') : '';
  action = findAction();
  // No painel limpo, "Entrar" só aparece quando o botão de ação está ocupado com outra coisa.
  $('f-enter').hidden = !nearTruck() || (settings.hud !== 'full' && action?.label === 'Entrar na caminhonete');
  // Farol automático ao anoitecer (o botão continua mandando). Na tempestade o botão só aparece:
  // acender sozinho gastaria a bateria sem o jogador pedir.
  const night = nightness() > 0.3, body = document.body.classList;
  if (night !== wasDark) { wasDark = night; setLights(night); }
  body.toggle('dark', night || weather.level > 0.6 || lights);
  body.toggle('threat', echoes.list.some((e) => !e.dying && Math.hypot(e.x - pos[0], e.z - pos[1]) < 60));
  body.toggle('moving', driving && Math.abs(v.speed) >= 2.5);
  $('flip').hidden = !(driving && v.flippedFor > 1.5);
  audio.update(dt, { driving, speed: v.speed, throttle: drive.throttle, offroad: M.roadDistanceAt(v.pos[0], v.pos[2]) > 5, storm: weather.level, danger: near, playing: true, night: nightness(), stride: foot ? foot.bob : null, rain: climate.rain || 0 });
  return drive;
}

// 0 de dia, 1 à noite, com transição de meia hora.
const nightness = () => clamp(Math.max((state.time - 18.8) * 2, (5.8 - state.time) * 2), 0, 1);

let last = 0, lastDrive = { throttle: 0, brake: 0 };
function loop(now) {
  requestAnimationFrame(loop);
  const seconds = last ? Math.max(0, (now - last) / 1000) : 0;
  last = now;
  step(Math.min(0.05, seconds));
  if (seconds && scaler.sample(seconds, settings.quality === 'auto')) resize();
  // Se nem com a resolução no mínimo o jogo fica fluido, desce um nível sozinho.
  if (settings.quality === 'auto' && scaler.windows !== windows) {
    windows = scaler.windows;
    const lower = mode === 'playing' && !isPaused() && governor.sample(scaler.fps, scaler.scale, preset.tier);
    if (lower) { detected = lower; applySettings(); hud.toast(`Qualidade ajustada para ${TIER_NAMES[lower]} para manter a fluidez.`, 5); }
  }
}
function step(dt, draw = true) {
  clock += dt;
  const paused = isPaused();
  const v = vehicle.current;
  if (mode === 'playing' && !paused) lastDrive = simulate(dt) || lastDrive;
  else {
    audio.update(dt, { driving: false, speed: 0, throttle: 0, offroad: false, storm: mode === 'playing' ? weather.level * 0.4 : 0, danger: 0, playing: false, night: nightness() });
    if (stack.at(-1) === 'tuning') tuning.update(dt);
  }

  const cur = vehicle.current;
  const night = G.isNight(state.time);
  truck.sync(cur, mode === 'title' || lights, lastDrive.brake > 0 && cur.speed > 0.5);
  updateCamera(dt);

  focus.set(foot ? foot.x : cur.pos[0], cur.pos[1], foot ? foot.z : cur.pos[2]);
  if (foot) focus.y = M.heightAt(foot.x, foot.z);
  const storm = mode === 'playing' ? weather.level : 0;
  climate.update(paused ? 0 : dt, { choice: settings.weather, played: mode === 'playing' ? state.played : 0, hour: state.time, region: M.regionAt(focus.x, focus.z), storm });
  sky.overcast = climate.overcast; sky.mist = Math.min(1, climate.fog + climate.rain * 0.3);
  surfaces.shared.uWet.value = climate.wet; surfaces.shared.uSnow.value = climate.snowCover; surfaces.shared.uAsh.value = climate.ashCover;
  sky.update(state.time, storm, focus, camera, preset.far, clock, fx.flash, !!post);
  renderer.toneMappingExposure = sky.exposure;
  // Luz do ambiente refletida acompanha o dia; o vento aumenta na tempestade.
  const dark = nightness();
  const reflected = draw ? probe.update(dt, state.time, focus, truck.root) : null;
  if (reflected) scene.environment = reflected;
  else if (!preset.probe) scene.environment = envMap;
  scene.environmentIntensity = preset.probe ? 0.72 : 0.42 * (1 - dark * 0.82) * (1 - storm * 0.4);
  bakeStep();
  bounceFrom(focus);
  surfaces.shared.uGlow.value = 0.55 + dark * 1.1;
  materials.wind.uTime.value = clock;
  materials.wind.uWind.value = climate.wind;
  surfaces.stream(1);
  terrain.update(camera.position.x, camera.position.z, preset);
  props.update(focus.x, focus.z, false, camera);
  structures.update(camera.position.x, camera.position.z, state.towers, clock);
  places.update(camera.position.x, camera.position.z, state, clock);
  // Detalhes miúdos só de perto; atrás de morro não desenha.
  culler.update(camera.position, LOD[preset.tier], SHADOWED[preset.tier]);
  cargoBox.visible = !!state.side.cargo;
  // De onde os Ecos puxam a energia: o capô da caminhonete ou o próprio jogador a pé.
  truck.root.updateMatrixWorld();
  if (foot) drainFrom.set(foot.x, focus.y + 0.95, foot.z);
  else truck.root.localToWorld(drainFrom.set(0, 0.75, 1.3));
  const list = mode === 'playing' ? echoes.list : [];
  if (fx.update(paused ? 0 : dt, { storm, echoes: list, focus, clock, drainFrom, onFoot: !!foot })) audio.thunder();
  // Um Eco que se desfaz solta faíscas e fragmentos de luz.
  for (const e of list) if (e.dying && !e.burst) { e.burst = true; ambience.creatureDeath(e.x, M.heightAt(e.x, e.z) + 1.5, e.z); }
  ambience.update(paused ? 0 : dt, {
    camera, time: clock, focus, vehicle: cur, truck: truck.root, throttle: lastDrive.throttle, state, climate, night: dark, hdr: !!post,
    fog: sky.fog, headlights: mode === 'title' || lights, onFoot: !!foot, storm,
  });
  torch.intensity = foot && lights ? 34 : 0;
  if (foot) {
    torch.position.copy(camera.position);
    camera.getWorldDirection(torch.target.position).multiplyScalar(10).add(camera.position);
  }
  water.update({ time: clock, wind: climate.wind, rain: climate.rain });
  if (draw) water.reflect(renderer, scene, camera, renderer.getDrawingBufferSize(bufferSize), sky.dome);
  if (draw) {
    if (post) post.render(scene, camera, frameInfo(dt, storm, cur));
    else renderer.render(scene, camera);
  }

  if (mode === 'playing') {
    const pos = playerPos(), obj = G.objective(state, pos);
    hud.update(dt, {
      state, pos, heading: heading(), target: obj.target, objective: obj.text, mission: obj.mission, speed: foot ? 0 : cur.speed,
      truck: foot ? { x: cur.pos[0], z: cur.pos[2] } : null, warning: warnText, action: paused ? null : action, fps: settings.fps ? scaler.fps : 0, clean: settings.hud !== 'full',
    });
  }
}

// Luz estática: cozinha uma malha por quadro, da mais próxima para a mais distante.
const nearTmp = new THREE.Vector3();
function bakeStep() {
  if (!preset.bake || !bakeQueue.length) return;
  let best = 0, dist = Infinity;
  bakeQueue.forEach((m, i) => { const d = m.geometry.boundingSphere.center.distanceTo(nearTmp.copy(camera.position)) ; if (d < dist) { dist = d; best = i; } });
  const [mesh] = bakeQueue.splice(best, 1), geo = mesh.geometry;
  geo.attributes.bake.array.set(bakeAO(geo.attributes.position.array, geo.attributes.normal.array));
  geo.attributes.bake.needsUpdate = true;
}
// Cor do solo sob o jogador, para o rebote de luz.
const soil = new THREE.Color(), lastSoil = new THREE.Vector3(1e9, 0, 0);
function bounceFrom(at) {
  if (lastSoil.distanceTo(at) < 8) return;
  lastSoil.copy(at);
  const w = mapCanvas.width, i = clamp(Math.floor(((at.x + M.HALF) / M.SIZE) * w), 0, w - 1), j = clamp(Math.floor(((at.z + M.HALF) / M.SIZE) * w), 0, w - 1), o = (j * w + i) * 4;
  soil.setRGB(mapData[o] / 255, mapData[o + 1] / 255, mapData[o + 2] / 255, THREE.SRGBColorSpace);
  sky.bounce.lerp(soil, 0.6);
}

// Dados do quadro para o pós-processamento.
const sunLinear = new THREE.Color();
function frameInfo(dt, storm, truckNow) {
  const hour = state.time, night = nightness();
  const menu = mode === 'title';
  const morning = Math.max(0, 1 - Math.abs(hour - 7) / 2.5);
  return {
    dt, time: clock, storm, overcast: sky.overcast, exposure: sky.exposure, grade: sky.look,
    sunDir: sky.sunDir, sunColor: sunLinear.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * (1 - night * 0.75)), flareColor: sky.sun.color,
    sunStrength: 1 - night * 0.6, shadow: sky.sun.castShadow ? sky.sun.shadow : null,
    haze: 0.011 + morning * 0.016 + night * 0.006 + storm * 0.03 + climate.fog * 0.035 + climate.rain * 0.012, rays: 0.55 * (1 - night) * (1 - climate.overcast * 0.8), flare: (1 - night) * (1 - climate.overcast), groundY: focus.y - 0.5,
    focus: camera.position.distanceTo(truck.root.position), dof: menu ? 1 : foot ? 0.25 : 0.45,
    blur: mode === 'playing' && !isPaused() ? 0.55 : 0, nearMask: foot ? 3 : camera.position.distanceTo(truck.root.position) + 2.5,
  };
}

// Acesso usado somente pelos testes automatizados (#teste).
function exposeTestHook() {
  window.__game = {
    get state() { return state; }, get mode() { return mode; }, get vehicle() { return vehicle.current; }, get foot() { return foot; },
    get echoes() { return echoes; }, get weather() { return weather; }, get climate() { return climate; }, get particles() { return ambience.parts.count; }, get culling() { return culler.stats; }, get water() { return water.uniforms; }, get ambience() { return ambience; }, get screen() { return stack.at(-1) || null; }, get action() { return action?.label || null; },
    renderer: () => (post ? { memory: renderer.info.memory, programs: renderer.info.programs, render: post.stats } : renderer.info),
    get quality() { return { ...preset, detected }; },
    setQuality(tier, fx = {}) { settings.quality = tier; Object.assign(settings.fx, fx); applySettings(); },
    get audioState() { return audio.state; },
    teleport(x, z, yaw = 0) { foot = null; setControls(); vehicle.current.reset(x, z, yaw); camPos.set(0, 0, 0); discover(state, x, z, 300); },
    stand(x, z, yaw = 0) { foot = { x, z, yaw, pitch: 0, bob: 0 }; setControls(); },
    get tuneTarget() { return tuning.target; },
    get puzzle() { return puzzles.board; },
    camera: () => camera,
    setWeather(kind) { settings.weather = kind; },
    step(seconds) { for (let t = 0; t < seconds - 0.05; t += 0.05) step(0.05, false); step(0.05); },
  };
}

boot().catch((e) => {
  console.error(e);
  $('load-text').textContent = 'Não foi possível iniciar o 3D neste navegador. Atualize o navegador e tente de novo.';
});
