// Partículas. Precipitação (chuva, neve, cinzas, folhas, poeira no ar) calculada na placa de vídeo em
// volta da câmera; fumaça, vapor, fogo, faíscas e poeira das rodas com física no processador.
// Cada família é uma única chamada de desenho.
import * as THREE from 'three';

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
};

// count: teto no nível Alto; box: volume que acompanha a câmera; fall: velocidade sem vento.
const KINDS = {
  rain:   { shape: 0, count: 3200, box: [40, 22, 40], fall: -19, wind: 3.2, size: [0.028, 0.9], color: 0xd2e0f0, alpha: 0.52, sway: 0 },
  snow:   { shape: 1, count: 2200, box: [32, 16, 32], fall: -1.35, wind: 1.2, size: [0.07, 0.07], color: 0xf2f6ff, alpha: 0.9, sway: 0.55 },
  ash:    { shape: 2, count: 1300, box: [32, 16, 32], fall: -0.55, wind: 1.7, size: [0.07, 0.07], color: 0x6f6a66, alpha: 0.85, sway: 0.8 },
  leaves: { shape: 3, count: 110, box: [44, 8, 44], fall: -0.65, wind: 4.4, size: [0.22, 0.22], color: 0x9a6a2a, alpha: 1, sway: 1.3 },
  dust:   { shape: 4, count: 500, box: [22, 8, 22], fall: 0.02, wind: 0.7, size: [0.028, 0.028], color: 0xffdca6, alpha: 0.5, sway: 0.4 },
};

const PRECIP_VERT = `
attribute vec4 seed;
uniform float time, sway; uniform vec3 boxSize, velocity, center; uniform vec2 size;
uniform vec3 lampPos, lampDir; uniform float lampOn;
varying vec2 vQ; varying float vSeed, vDist, vLamp;
void main(){
  vec3 p = seed.xyz*boxSize + velocity*time*(0.8 + 0.4*seed.w);
  p.x += sin(time*(0.7 + seed.w) + seed.y*30.0)*sway;
  p.z += cos(time*(0.6 + seed.w*0.8) + seed.x*30.0)*sway;
  p = mod(p - center + boxSize*0.5, boxSize) + center - boxSize*0.5;
  vec4 mv = viewMatrix*vec4(p, 1.0);
  vec2 q = position.xy;
  #if SHAPE == 0
    vec3 axis = normalize((viewMatrix*vec4(velocity, 0.0)).xyz);
    vec3 side = normalize(cross(axis, vec3(0.0, 0.0, 1.0)));
    mv.xyz += side*q.x*size.x + axis*q.y*size.y*(0.7 + seed.w*0.6);
  #elif SHAPE == 3
    float a = time*(1.4 + seed.w*2.0) + seed.x*40.0, flip = cos(time*(3.0 + seed.y*3.0) + seed.z*20.0);
    mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a))*vec2(q.x*0.6*flip, q.y)*size*(0.7 + seed.w*0.7);
  #else
    mv.xy += q*size*(0.55 + seed.w*0.9);
  #endif
  // Faróis iluminam o que está dentro do facho.
  vec3 d = p - lampPos; float len = max(length(d), 0.1);
  vLamp = lampOn*smoothstep(0.86, 0.97, dot(d/len, lampDir))/(1.0 + len*len*0.008);
  vQ = q*2.0; vSeed = seed.w; vDist = -mv.z;
  gl_Position = projectionMatrix*mv;
}`;

const PRECIP_FRAG = `
uniform vec3 color, light, fogColor; uniform float alpha, fogNear, fogFar, glow;
varying vec2 vQ; varying float vSeed, vDist, vLamp;
void main(){
  vec3 c = color; float a;
  #if SHAPE == 0
    a = (1.0 - abs(vQ.x))*(1.0 - abs(vQ.y));
  #elif SHAPE == 1
    a = smoothstep(1.0, 0.2, length(vQ));
  #elif SHAPE == 2
    float r = length(vQ + 0.35*vec2(sin(vQ.y*5.0 + vSeed*20.0), cos(vQ.x*4.0 + vSeed*33.0)));
    a = smoothstep(0.95, 0.5, r); c *= 0.6 + vSeed*0.8;
  #elif SHAPE == 3
    a = step(abs(vQ.x), (1.0 - vQ.y*vQ.y)*0.85);
    c *= (0.6 + vSeed*0.8)*(abs(vQ.x) < 0.07 ? 0.6 : 1.0);
  #else
    a = smoothstep(1.0, 0.0, length(vQ));
  #endif
  a *= alpha*smoothstep(0.5, 2.4, vDist)*(1.0 - smoothstep(fogNear, fogFar, vDist));
  if (a < 0.02) discard;
  gl_FragColor = vec4(c*(light*glow + vec3(1.0, 0.86, 0.62)*vLamp*2.2), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Precipitation {
  constructor(scene) {
    this.layers = {};
    this.scale = 1;
    for (const [name, k] of Object.entries(KINDS)) {
      const g = quad(), seed = new Float32Array(k.count * 2 * 4);
      for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
      g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
      g.instanceCount = 0;
      const material = new THREE.ShaderMaterial({
        vertexShader: PRECIP_VERT, fragmentShader: PRECIP_FRAG, defines: { SHAPE: k.shape },
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        blending: k.shape === 4 ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: {
          time: { value: 0 }, sway: { value: k.sway }, boxSize: { value: new THREE.Vector3(...k.box) }, velocity: { value: new THREE.Vector3(0, k.fall, 0) },
          center: { value: new THREE.Vector3() }, size: { value: new THREE.Vector2(...k.size) }, color: { value: new THREE.Color(k.color) }, alpha: { value: k.alpha },
          light: { value: new THREE.Color(1, 1, 1) }, glow: { value: 1 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 50 }, fogFar: { value: 500 },
          lampPos: { value: new THREE.Vector3() }, lampDir: { value: new THREE.Vector3(0, 0, 1) }, lampOn: { value: 0 },
        },
      });
      const mesh = new THREE.Mesh(g, material);
      mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 8;
      scene.add(mesh);
      this.layers[name] = { mesh, k, amount: 0 };
    }
    this.forward = new THREE.Vector3();
  }

  // amounts: 0..1 por família. wind: [x, z] em m/s. light: cor da luz do ambiente.
  update({ camera, time, amounts, wind, light, lamp, fog }) {
    camera.getWorldDirection(this.forward);
    for (const [name, layer] of Object.entries(this.layers)) {
      const amount = amounts[name] || 0, { mesh, k } = layer;
      const count = Math.floor(Math.min(2, this.scale) * k.count * amount);
      mesh.visible = count > 0;
      if (!count) continue;
      mesh.geometry.instanceCount = count;
      const u = mesh.material.uniforms;
      u.time.value = time % 3600;
      u.velocity.value.set(wind[0] * k.wind, k.fall, wind[1] * k.wind);
      u.center.value.copy(camera.position).addScaledVector(this.forward, k.box[0] * 0.3);
      u.light.value.copy(light);
      u.glow.value = name === 'dust' ? 1.3 : 1;
      u.fogNear.value = fog.near; u.fogFar.value = fog.far;
      u.lampOn.value = lamp.on;
      u.lampPos.value.copy(lamp.pos); u.lampDir.value.copy(lamp.dir);
    }
  }
}

// ---------- Partículas com física ----------

// life: s; rise: aceleração vertical; drag: quanto acompanha o vento; size: [início, fim].
export const TYPES = {
  dust:   { life: 1.35, rise: 0.2, drag: 1.3, size: [0.8, 4.8], alpha: 0.34, color: 0xb79a78, wind: 0.6 },
  smoke:  { life: 3.2, rise: 0.8, drag: 0.7, size: [0.4, 2.8], alpha: 0.46, color: 0x3a3632, wind: 0.9 },
  steam:  { life: 2.6, rise: 1.2, drag: 0.8, size: [0.35, 2.4], alpha: 0.28, color: 0xdfe4e8, wind: 0.7 },
  splash: { life: 0.3, rise: -9, drag: 0, size: [0.06, 0.24], alpha: 0.55, color: 0xcfdcea, wind: 0 },
  fire:   { life: 0.65, rise: 2.2, drag: 1.2, size: [0.8, 0.15], alpha: 0.85, color: 0xffb446, end: 0xb4260a, add: true, wind: 0.15 },
  ember:  { life: 2.4, rise: 0.5, drag: 0.6, size: [0.06, 0.02], alpha: 1, color: 0xffa838, add: true, wind: 0.5, jitter: 2.2 },
  spark:  { life: 0.85, rise: -9.8, drag: 0.25, size: [0.045, 0.025], alpha: 1, color: 0xfff2c8, end: 0xff6a18, add: true, wind: 0, bounce: 0.4, streak: 0.035 },
  magic:  { life: 0.9, rise: 0.4, drag: 2.2, size: [0.3, 0.04], alpha: 0.9, color: 0xd8fbff, end: 0x2aa8ff, add: true, wind: 0 },
};

const PHYS_VERT = `
attribute vec3 iPos, iVel, iColor; attribute vec4 iData;
varying vec2 vQ; varying vec3 vColor; varying float vAlpha, vSeed, vDist;
void main(){
  vec4 mv = viewMatrix*vec4(iPos, 1.0);
  vec2 q = position.xy*iData.x;
  if (iData.y < 0.0) {
    // Faísca: alongada na direção do movimento.
    vec3 v = (viewMatrix*vec4(iVel, 0.0)).xyz;
    vec2 axis = normalize(v.xy + vec2(0.0, 1e-4)), side = vec2(-axis.y, axis.x);
    q = side*position.x*iData.x + axis*position.y*(iData.x - iData.y*length(v));
  } else {
    float c = cos(iData.y), s = sin(iData.y);
    q = mat2(c, s, -s, c)*q;
  }
  mv.xy += q;
  vQ = position.xy*2.0; vColor = iColor; vAlpha = iData.z; vSeed = iData.w; vDist = -mv.z;
  gl_Position = projectionMatrix*mv;
}`;

const PHYS_FRAG = `
uniform vec3 light; uniform float time, glow, fogNear, fogFar;
varying vec2 vQ; varying vec3 vColor; varying float vAlpha, vSeed, vDist;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)))*43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  float r = length(vQ), a;
  #ifdef ADD
    a = smoothstep(1.0, 0.0, r);
    // Borda irregular para o fogo não virar bolinhas.
    a *= 0.55 + 0.9*noise(vQ*2.4 + vec2(vSeed*31.0, -time*3.0));
    vec3 c = vColor*glow;
  #else
    vec2 p = vQ*2.1 + vec2(vSeed*19.0, -time*0.35);
    float n = noise(p)*0.65 + noise(p*2.3)*0.35;
    a = smoothstep(1.0, 0.15, r + (n - 0.5)*0.95);
    vec3 c = vColor*light*(0.78 + 0.3*vQ.y + 0.25*n);
  #endif
  a *= vAlpha*smoothstep(0.3, 1.6, vDist)*(1.0 - smoothstep(fogNear, fogFar, vDist));
  if (a < 0.008) discard;
  gl_FragColor = vec4(c, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const tmp = new THREE.Color(), tmp2 = new THREE.Color();

class Layer {
  constructor(scene, cap, add) {
    this.cap = cap; this.items = [];
    const g = quad();
    const attr = (name, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; };
    this.pos = attr('iPos', 3); this.vel = attr('iVel', 3); this.color = attr('iColor', 3); this.data = attr('iData', 4);
    g.instanceCount = 0;
    this.material = new THREE.ShaderMaterial({
      vertexShader: PHYS_VERT, fragmentShader: PHYS_FRAG, defines: add ? { ADD: '' } : {}, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { light: { value: new THREE.Color(1, 1, 1) }, time: { value: 0 }, glow: { value: 1.4 }, fogNear: { value: 50 }, fogFar: { value: 500 } },
    });
    this.mesh = new THREE.Mesh(g, this.material);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = add ? 10 : 9; this.mesh.visible = false;
    scene.add(this.mesh);
  }
}

export class Emitters {
  constructor(scene, cap = 320) {
    this.soft = new Layer(scene, cap, false);
    this.hot = new Layer(scene, cap, true);
    this.limit = cap;
  }

  // k: intensidade (0..1) que escala opacidade e tamanho final.
  spawn(type, x, y, z, vx = 0, vy = 0, vz = 0, k = 1, color = null) {
    const t = TYPES[type], layer = t.add ? this.hot : this.soft;
    const max = Math.min(layer.cap, this.limit);
    if (layer.items.length >= max) layer.items.shift();
    layer.items.push({ t, x, y, z, vx, vy, vz, age: 0, life: t.life * (0.75 + Math.random() * 0.5), seed: Math.random(), rot: Math.random() * 6.28, spin: Math.random() - 0.5, k, color });
  }

  get count() { return this.soft.items.length + this.hot.items.length; }

  update(dt, { wind, ground, light, time, fog, glow }) {
    for (const layer of [this.soft, this.hot]) {
      const items = layer.items;
      let n = 0;
      for (let i = 0; i < items.length; i++) {
        const p = items[i], t = p.t;
        p.age += dt;
        if (p.age >= p.life) continue;
        const d = Math.min(1, t.drag * dt);
        p.vx += (wind[0] * t.wind - p.vx) * d;
        p.vz += (wind[1] * t.wind - p.vz) * d;
        p.vy += t.rise * dt - (t.rise >= 0 ? p.vy * d * 0.5 : 0);
        if (t.jitter) { p.vx += (Math.random() - 0.5) * t.jitter * dt * 6; p.vz += (Math.random() - 0.5) * t.jitter * dt * 6; }
        p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
        // Faíscas batem no chão e quicam.
        if (t.bounce && p.vy < 0) {
          const floor = ground(p.x, p.z) + 0.02;
          if (p.y < floor) { p.y = floor; p.vy = -p.vy * t.bounce; p.vx *= 0.6; p.vz *= 0.6; }
        }
        items[n] = p;
        const age = p.age / p.life, j = n * 3, m = n * 4;
        layer.pos.array[j] = p.x; layer.pos.array[j + 1] = p.y; layer.pos.array[j + 2] = p.z;
        layer.vel.array[j] = p.vx; layer.vel.array[j + 1] = p.vy; layer.vel.array[j + 2] = p.vz;
        tmp.setHex(p.color ?? t.color);
        if (t.end !== undefined) tmp.lerp(tmp2.setHex(t.end), age);
        layer.color.array[j] = tmp.r; layer.color.array[j + 1] = tmp.g; layer.color.array[j + 2] = tmp.b;
        const size = t.size[0] + (t.size[1] - t.size[0]) * age;
        layer.data.array[m] = size * (0.8 + p.seed * 0.4);
        layer.data.array[m + 1] = t.streak ? -t.streak : p.rot + p.spin * p.age;
        layer.data.array[m + 2] = t.alpha * p.k * Math.min(1, age * 8 + 0.15) * (1 - age * age);
        layer.data.array[m + 3] = p.seed;
        n++;
      }
      items.length = n;
      layer.mesh.visible = n > 0;
      layer.mesh.geometry.instanceCount = n;
      for (const a of [layer.pos, layer.vel, layer.color, layer.data]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
      const u = layer.material.uniforms;
      u.light.value.copy(light); u.time.value = time % 3600; u.fogNear.value = fog.near; u.fogFar.value = fog.far; u.glow.value = glow;
    }
  }
}
