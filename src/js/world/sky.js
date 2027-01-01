// Céu, sol/lua, neblina e ciclo do dia.
import * as THREE from 'three';
import { lerp, clamp } from '../core/util.js';
import { aces, setAtmosphere } from './atmosphere.js';
import { installCascades, Cascades } from '../gfx/shadows.js';
import { transmittance, zenith } from '../gfx/scatter.js';

installCascades(); // antes de qualquer material ser compilado

// hora, zênite, horizonte, cor do sol, intensidade do sol, céu (hemisfério), chão, intensidade ambiente, exposição
// Sol quente contra preenchimento azulado: a sombra tem cor em vez de virar barro.
const NIGHT = [0x071126, 0x1c2d4c, 0x9dbcf0, 1.1, 0x6a8ac4, 0x2e303c, 2.1, 1.3];
const KEYS = [
  [0,    ...NIGHT],
  [4.8,  0x0c1630, 0x2d3e5e, 0x9dbcf0, 0.95, 0x6a8ac4, 0x322e36, 2.0,  1.28],
  [6.3,  0x3a5a90, 0xeaa470, 0xffbd85, 2.4,  0x92a8dc, 0x5e4636, 1.6,  1.22],
  [9,    0x3f6ea8, 0xc4ccd0, 0xffedd2, 2.8,  0xaac4ee, 0x7a5e44, 1.65, 1.15],
  [13,   0x3568a6, 0xbfc7ce, 0xfff3e0, 2.5,  0xaec4ec, 0x7c6248, 1.35, 0.98],
  [16.6, 0x44689a, 0xe6b88c, 0xffc785, 3.1,  0x9fb6e8, 0x7e5c42, 1.8,  1.22],
  [18.2, 0x39477a, 0xec9660, 0xffac72, 2.4,  0x8ea2da, 0x60483e, 1.95, 1.22],
  [19.6, 0x182446, 0x6a4c66, 0xb89ad0, 0.7,  0x6a74ac, 0x2c2632, 1.9,  1.3],
  [21,   ...NIGHT],
  [24,   ...NIGHT],
];
const a = new THREE.Color(), b = new THREE.Color();
const col = (out, x, y, t) => out.copy(a.setHex(x)).lerp(b.setHex(y), t);

export class Sky {
  constructor(scene, grain) {
    this.u = {
      top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) }, noiseTex: { value: grain }, time: { value: 0 },
      night: { value: 0 }, storm: { value: 0 }, overcast: { value: 0 }, mist: { value: 0 }, moonPhase: { value: 0.45 }, probe: { value: 0 },
      lut: { value: null }, lutGain: { value: 0 }, cloudA: { value: null }, cloudB: { value: null }, cloudBlend: { value: 0 }, useClouds: { value: 0 },
    };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: this.u, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `
          uniform vec3 top, horizon, sunColor, sunDir; uniform sampler2D noiseTex, lut, cloudA, cloudB;
          uniform float time, night, storm, overcast, mist, moonPhase, probe, lutGain, cloudBlend, useClouds;
          varying vec3 vD;
          const float PI = 3.14159265;
          float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)))*43758.5453); }
          void main(){
            vec3 d = normalize(vD);
            float h = max(d.y, 0.0);
            vec3 c = mix(horizon, top, pow(h, 0.55));
            float s = max(dot(d, sunDir), 0.0);
            // Céu físico (tabela de Rayleigh + Mie) misturado à direção de arte.
            if (lutGain > 0.0) {
              vec2 a = normalize(d.xz + 1e-5), b = normalize(sunDir.xz + 1e-5);
              vec2 luv = vec2(acos(clamp(dot(a, b), -1.0, 1.0))/PI, sqrt(asin(clamp(h, 0.0, 1.0))/(PI*0.5)));
              vec3 phys = texture2D(lut, luv).rgb*lutGain;
              phys = min(phys, c*2.2 + 0.05);
              c = mix(c, phys, 0.5*(1.0 - night)*(1.0 - storm)*(1.0 - overcast));
            }
            float day = 1.0 - night;
            // Halo e disco do sol (fora da sonda, para não criar pontos brilhantes nos reflexos).
            c += sunColor*(pow(s, 700.0)*1.6 + pow(s, 12.0)*0.16)*(1.0 - storm)*(1.0 - overcast*0.85)*day;
            c += sunColor*smoothstep(0.99994, 0.99997, s)*14.0*day*(1.0 - storm)*(1.0 - overcast)*(1.0 - probe);
            // Lua com fase e manchas.
            if (night > 0.02 && dot(d, sunDir) > 0.99) {
              vec3 mx = normalize(cross(vec3(0.0, 1.0, 0.0), sunDir)), my = cross(sunDir, mx);
              vec2 q = vec2(dot(d, mx), dot(d, my))/0.026;
              float r2 = dot(q, q);
              if (r2 < 1.0) {
                vec3 nm = vec3(q, sqrt(1.0 - r2));
                float ang = moonPhase*2.0*PI;
                float lit = smoothstep(-0.06, 0.22, dot(nm, normalize(vec3(sin(ang), 0.12, -cos(ang)))));
                float crater = texture2D(noiseTex, q*0.33 + 0.37).r*0.6 + texture2D(noiseTex, q*0.91 + 0.11).r*0.4;
                vec3 moon = vec3(0.82, 0.86, 0.95)*(0.35 + 1.1*crater)*(lit*1.3 + 0.035);
                c = mix(c, moon, night*(1.0 - storm)*smoothstep(1.0, 0.86, r2));
              }
            }
            c += vec3(0.32, 0.4, 0.55)*pow(s, 180.0)*0.35*night*(1.0 - storm);
            // Estrelas piscando e a faixa da galáxia.
            float clear = 1.0;
            if (night > 0.02) {
              vec2 sp = d.xz/(abs(d.y) + 0.25)*190.0, cell = floor(sp);
              float r = hash(cell);
              float tw = 0.75 + 0.25*sin(time*2.3 + r*400.0);
              float stars = step(0.992, r)*smoothstep(0.42, 0.1, length(fract(sp) - 0.5))*tw*1.3;
              float band = exp(-pow(dot(d, normalize(vec3(0.6, 0.35, -0.72))), 2.0)*22.0);
              float dust = texture2D(noiseTex, d.xz*0.9 + d.y*0.4).r;
              stars += band*(0.05*dust + step(0.975, hash(cell*1.7 + 3.0))*0.4*smoothstep(0.4, 0.1, length(fract(sp) - 0.5)));
              c += vec3(0.8, 0.86, 1.0)*stars*night*step(0.03, d.y)*(1.0 - storm)*(1.0 - overcast);
            }
            if (useClouds > 0.5) {
              vec2 cuv = vec2(atan(d.z, d.x)/(2.0*PI) + 0.5, sqrt(h));
              vec4 cl = mix(texture2D(cloudA, cuv), texture2D(cloudB, cuv), cloudBlend);
              c = c*cl.a + cl.rgb*(1.0 - storm*0.5);
            } else {
              vec2 uv = d.xz/(d.y + 0.16);
              float n = texture2D(noiseTex, uv*0.11 + vec2(time*0.0016, 0.0)).r*0.65 + texture2D(noiseTex, uv*0.37 - vec2(0.0, time*0.003)).r*0.35;
              float cl = smoothstep(0.5 - overcast*0.2, 0.72 - overcast*0.2, n)*smoothstep(0.015, 0.2, d.y);
              vec3 cloud = mix(horizon*1.08 + sunColor*0.25*pow(s, 3.0), top*0.75, 0.3);
              c = mix(c, cloud, cl*0.8);
            }
            c = mix(c, horizon, smoothstep(0.06, -0.02, d.y));
            c = mix(c, horizon*0.85, storm*0.85);
            c = mix(c, horizon, mist*smoothstep(0.42, 0.02, d.y));
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      })
    );
    this.dome.renderOrder = -10; this.dome.frustumCulled = false;
    scene.add(this.dome);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.sun, this.sun.target, this.hemi);
    this.cascades = new Cascades(scene, this.sun);
    this.maps = null; this.zen = null; this.zenY = null; this.physical = [1, 1, 1];
    this.bounce = new THREE.Color(0x8a6a4a); this.overcast = 0; this.mist = 0; this.pbr = false;
    scene.fog = new THREE.Fog(0x000000, 60, 900);
    this.fog = scene.fog;

    // Serras distantes: dão escala ao horizonte.
    const pts = [], idx = [], N = 160;
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2;
      const h = 45 + 55 * Math.abs(Math.sin(t * 3.1) * Math.sin(t * 7.7 + 1)) + 24 * Math.sin(t * 17) ** 2;
      pts.push(Math.cos(t) * 1350, -60, Math.sin(t) * 1350, Math.cos(t) * 1350, h, Math.sin(t) * 1350);
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(idx);
    this.ridge = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ fog: false, side: THREE.DoubleSide }));
    this.ridge.frustumCulled = false; this.ridge.renderOrder = -9;
    scene.add(this.ridge);
    this.sunDir = new THREE.Vector3();
    this.exposure = 1.1;
    this.glow = new THREE.Color();
    this.look = { lift: [0, 0, 0], gain: [1, 1, 1], gamma: [1, 1, 1], saturation: 1, contrast: 1 };
  }

  // Correção de cor por hora: meio-dia neutro, hora dourada quente, noite fria, tempestade lavada.
  grade(hour, storm, night) {
    const golden = Math.max(0, 1 - Math.abs(hour - 6.8) / 1.6, 1 - Math.abs(hour - 17.6) / 1.8) * (1 - storm);
    const day = 1 - night, g = this.look;
    g.lift[0] = 0.0; g.lift[1] = 0.003 * night; g.lift[2] = 0.014 * night + 0.006 * golden;
    g.gain[0] = 1.012 * day + 0.955 * night + 0.03 * golden + 0.04 * storm;
    g.gain[1] = 1.0 - 0.012 * night - 0.02 * storm;
    g.gain[2] = 0.988 * day + 1.045 * night - 0.035 * golden - 0.09 * storm;
    g.gamma[0] = g.gamma[1] = g.gamma[2] = 1 + 0.015 * night;
    g.saturation = 1.05 + 0.07 * golden - 0.1 * night - 0.2 * storm;
    g.contrast = 1.045 + 0.015 * night - 0.04 * storm;
  }

  update(hour, storm, focus, camera, viewFar, clock, flash, hdr = false) {
    let i = 0;
    while (i < KEYS.length - 2 && hour >= KEYS[i + 1][0]) i++;
    const k = KEYS[i], n = KEYS[i + 1], t = clamp((hour - k[0]) / (n[0] - k[0]), 0, 1);
    const u = this.u;
    col(u.top.value, k[1], n[1], t); col(u.horizon.value, k[2], n[2], t); col(this.sun.color, k[3], n[3], t);
    u.sunColor.value.copy(this.sun.color);
    col(this.hemi.color, k[5], n[5], t); col(this.hemi.groundColor, k[6], n[6], t);
    const night = hour < 5.6 || hour > 19.6;
    u.night.value = hour > 19 ? clamp((hour - 19) / 1.5, 0, 1) : clamp((6 - hour) / 1.2, 0, 1);

    // Trajeto do sol (à noite a mesma luz representa a lua).
    const phase = night ? (((hour - 19.6 + 24) % 24) / 10) : (hour - 5.6) / 14;
    const ang = clamp(phase, 0.04, 0.96) * Math.PI;
    this.sunDir.set(Math.cos(ang) * 0.85, Math.sin(ang) * 0.8 + 0.06, 0.38).normalize();
    u.sunDir.value.copy(this.sunDir);
    u.time.value = clock; u.storm.value = storm;

    const stormCol = a.setHex(night ? 0x161a24 : 0x8a6d55);
    u.horizon.value.lerp(stormCol, storm * 0.8);
    // Céu encoberto perde cor e um pouco de luz.
    if (this.overcast > 0.001) for (const c of [u.top.value, u.horizon.value]) {
      const l = c.r * 0.21 + c.g * 0.71 + c.b * 0.08;
      c.lerp(a.setRGB(l * 0.9, l * 0.96, l * 1.07), this.overcast * 0.75).multiplyScalar(1 - this.overcast * 0.16);
    }
    // Cor do sol pela extinção da atmosfera, misturada à tabela de arte.
    const sy = night ? 0.4 : this.sunDir.y;
    if (this.zenY === null || Math.abs(this.sunDir.y - this.zenY) > 0.004) {
      this.zenY = this.sunDir.y;
      this.zen = zenith(Math.max(this.sunDir.y, 0.02));
      const tr = transmittance(sy), m = Math.max(...tr);
      this.physical = tr.map((v) => v / m);
    }
    if (!night) {
      a.setRGB(this.physical[0], this.physical[1], this.physical[2]);
      a.multiplyScalar((this.sun.color.r * 0.3 + this.sun.color.g * 0.6 + this.sun.color.b * 0.1) / Math.max(a.r * 0.3 + a.g * 0.6 + a.b * 0.1, 0.05));
      this.sun.color.lerp(a, 0.35);
      u.sunColor.value.copy(this.sun.color);
    }
    // Rebote: o chão devolve a cor do solo iluminada pelo sol.
    a.copy(this.bounce).multiplyScalar(lerp(k[4], n[4], t) * (night ? 0.12 : 0.34) * (1 - storm * 0.6));
    this.hemi.groundColor.lerp(a, 0.55);
    this.sun.intensity = lerp(k[4], n[4], t) * (1 - storm * 0.75) * (1 - this.overcast * (night ? 0.25 : 0.6));
    // Com sonda de ambiente, a luz de preenchimento fixa diminui para não contar o céu duas vezes.
    this.hemi.intensity = lerp(k[7], n[7], t) * (this.pbr ? 0.62 : 1) * (1 + this.overcast * (night ? 0.85 : -0.1)) + flash * 3; // à noite as nuvens devolvem luz
    this.exposure = lerp(k[8], n[8], t);
    this.glow.copy(u.horizon.value).add(b.copy(this.sun.color).multiplyScalar(0.24 * (night ? 0.25 : 1) * (1 - storm)));
    if (hdr) this.fog.color.copy(u.horizon.value);
    else { aces(this.fog.color, u.horizon.value, this.exposure); aces(this.glow, this.glow, this.exposure); }
    camera.updateMatrixWorld();
    setAtmosphere(this.glow, this.sunDir, camera, hdr);
    this.grade(hour, storm, u.night.value);
    this.fog.near = lerp(lerp(90, 14, this.mist), 8, storm);
    this.fog.far = lerp(lerp(viewFar, 230, this.mist), 130, storm);
    u.mist.value = this.mist;
    this.ridge.material.color.copy(u.horizon.value).lerp(u.top.value, 0.35).multiplyScalar(0.8).lerp(u.horizon.value, this.mist);
    this.ridge.material.visible = storm < 0.4;

    this.cascades.update(this.sunDir, focus, camera);
    u.overcast.value = this.overcast;
    if (this.maps) {
      const maps = this.maps, zl = this.zen[0] * 0.2 + this.zen[1] * 0.7 + this.zen[2] * 0.1;
      const tl = u.top.value.r * 0.2 + u.top.value.g * 0.7 + u.top.value.b * 0.1;
      maps.update({ sunDir: this.sunDir, sunColor: a.copy(this.sun.color).multiplyScalar(lerp(k[4], n[4], t) * (night ? 0.25 : 0.62)), top: u.top.value, horizon: u.horizon.value, coverage: 0.48 + this.overcast * 0.3, time: clock });
      u.lut.value = maps.lut.texture;
      u.lutGain.value = night ? 0 : Math.min(3, tl / Math.max(zl, 1e-3));
      u.useClouds.value = maps.width ? 1 : 0;
      if (maps.width) { u.cloudA.value = maps.targets[0].texture; u.cloudB.value = maps.targets[1].texture; u.cloudBlend.value = maps.blend; }
    }
    this.dome.position.copy(camera.position);
    this.ridge.position.set(camera.position.x, 0, camera.position.z);
  }
}
