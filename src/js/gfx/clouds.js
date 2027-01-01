// Tabela física do céu e nuvens volumétricas. As nuvens são calculadas num mapa de meia esfera,
// uma faixa por quadro, e a cúpula só consulta o mapa (custo quase fixo por pixel).
import * as THREE from 'three';
import { ATMOS } from './scatter.js';
import { rng } from '../core/util.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const LUT = `
varying vec2 vUv; uniform float sunY;
const float PI = 3.14159265;
void main(){
  float el = vUv.y*vUv.y*PI*0.5, az = vUv.x*PI;
  vec3 v = vec3(cos(el)*cos(az), sin(el), cos(el)*sin(az));
  float sy = max(sunY, -0.08);
  vec3 s = vec3(sqrt(max(1.0 - sy*sy, 0.0)), sy, 0.0);
  const vec3 BR = vec3(${ATMOS.rayleigh.join(', ')}); const float BM = ${ATMOS.mie};
  float R = ${ATMOS.ground.toFixed(1)}, T = ${ATMOS.top.toFixed(1)};
  vec3 o = vec3(0.0, R + 500.0, 0.0);
  float b = dot(o, v), len = -b + sqrt(b*b + T*T - dot(o, o));
  float mu = dot(v, s), g = ${ATMOS.g};
  float pr = 3.0/(16.0*PI)*(1.0 + mu*mu);
  float pm = 3.0/(8.0*PI)*((1.0 - g*g)*(1.0 + mu*mu))/((2.0 + g*g)*pow(1.0 + g*g - 2.0*g*mu, 1.5));
  float odr = 0.0, odm = 0.0; vec3 sumR = vec3(0.0), sumM = vec3(0.0);
  for (int i = 0; i < 18; i++) {
    float a = float(i)/18.0, c = float(i + 1)/18.0, t0 = a*a*len, t1 = c*c*len, t = (t0 + t1)*0.5, ds = t1 - t0;
    vec3 p = o + v*t;
    float h = max(length(p) - R, 0.0), dr = exp(-h/${ATMOS.hr.toFixed(1)})*ds, dm = exp(-h/${ATMOS.hm.toFixed(1)})*ds;
    odr += dr; odm += dm;
    float bs = dot(p, s), ls = -bs + sqrt(max(bs*bs + T*T - dot(p, p), 0.0));
    float sr = 0.0, sm = 0.0, blocked = 1.0;
    for (int j = 0; j < 7; j++) {
      vec3 q = p + s*ls*(float(j) + 0.5)/7.0;
      float hq = length(q) - R;
      if (hq < -200.0) blocked = 0.0;
      sr += exp(-max(hq, 0.0)/${ATMOS.hr.toFixed(1)})*ls/7.0; sm += exp(-max(hq, 0.0)/${ATMOS.hm.toFixed(1)})*ls/7.0;
    }
    vec3 att = exp(-(BR*(odr + sr) + BM*1.1*(odm + sm)))*blocked;
    sumR += att*dr; sumM += att*dm;
  }
  gl_FragColor = vec4(${ATMOS.sun.toFixed(1)}*(pr*BR*sumR + pm*BM*sumM), 1.0);
}`;

const CLOUD = `
precision highp sampler3D;
varying vec2 vUv;
uniform sampler3D noise3; uniform vec3 sunDir, sunColor, ambientTop, ambientLow; uniform float time, coverage;
const float PI = 3.14159265;
float density(vec3 p){
  float hn = clamp((p.y - 4.0)/1.6, 0.0, 1.0);
  vec3 wind = vec3(time*0.0035, 0.0, time*0.0012);
  // Massas grandes dizem onde há nuvem; o ruído médio dá a forma e o fino recorta as bordas.
  float mass = texture(noise3, vec3(p.x*0.017, 0.41, p.z*0.023) + wind*0.35).r;
  float cover = coverage + (mass - 0.5)*0.95;
  vec3 q = p*vec3(0.052, 0.13, 0.078) + wind;
  q += (texture(noise3, q*1.7 + 0.19).g - 0.5)*0.11;
  // O ruído se concentra em torno de 0,46: abre a faixa para as nuvens terem miolo denso e borda nítida.
  float shape = (texture(noise3, q).r*0.68 + texture(noise3, q*2.7 + 0.31).r*0.32 - 0.46)*1.75 + 0.5;
  float d = clamp((shape - (1.0 - cover))*4.6, 0.0, 1.0)*smoothstep(0.0, 0.18, hn)*smoothstep(1.0, 0.4, hn);
  if (d > 0.0) d = clamp(d - (1.0 - texture(noise3, q*6.1 + vec3(time*0.004)).g)*0.3*(1.0 - d), 0.0, 1.0);
  return d;
}
float hg(float mu, float g){ return (1.0 - g*g)/(4.0*PI*pow(1.0 + g*g - 2.0*g*mu, 1.5)); }
void main(){
  float az = (vUv.x - 0.5)*2.0*PI, y = max(vUv.y*vUv.y, 0.004), c = sqrt(1.0 - y*y);
  vec3 d = vec3(c*cos(az), y, c*sin(az));
  float t0 = 4.0/max(d.y, 0.055), t1 = 5.6/max(d.y, 0.055);
  float step_ = (t1 - t0)/float(STEPS), jitter = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float T = 1.0, mu = dot(d, sunDir);
  vec3 col = vec3(0.0);
  float phase = mix(hg(mu, 0.62), hg(mu, -0.22), 0.4)*4.0*PI;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = d*(t0 + step_*(float(i) + jitter));
    float dens = density(p);
    if (dens <= 0.002) continue;
    float toSun = 0.0;
    for (int j = 1; j <= 4; j++) toSun += density(p + sunDir*float(j*j)*0.11)*float(j)*0.22;
    float light = exp(-toSun*1.7);
    float hn = clamp((p.y - 4.0)/1.6, 0.0, 1.0);
    vec3 s = sunColor*light*phase*0.42*(1.0 - exp(-dens*3.0)*0.45) + mix(ambientLow, ambientTop, hn);
    float a = 1.0 - exp(-dens*step_*2.3);
    col += T*a*s; T *= 1.0 - a;
    if (T < 0.02) break;
  }
  // Véu alto e fino (cirros), esticado pelo vento: quebra o céu liso entre as nuvens baixas.
  vec3 hi = d*(11.0/max(d.y, 0.08));
  float veil = texture(noise3, vec3(hi.x*0.011 + time*0.0011, 0.73, hi.z*0.052)).r*0.72 + texture(noise3, vec3(hi.x*0.05, 0.27, hi.z*0.19)).g*0.28;
  float ci = smoothstep(0.5, 0.82, veil)*0.42*smoothstep(0.04, 0.3, d.y);
  col += T*ci*(sunColor*(0.2 + 0.25*pow(max(mu, 0.0), 6.0)) + ambientTop);
  T *= 1.0 - ci*0.75;
  float fade = smoothstep(0.015, 0.16, d.y);
  gl_FragColor = vec4(col*fade, mix(1.0, T, fade));
}`;

// Ruído 3D repetível: R = massa (valor + Worley), G = detalhe (Worley fino).
export function noiseVolume(n = 48) {
  const R = rng(77), data = new Uint8Array(n * n * n * 4);
  const lattice = (p) => { const a = new Float32Array(p * p * p); for (let i = 0; i < a.length; i++) a[i] = R(); return a; };
  const points = (p) => { const a = new Float32Array(p * p * p * 3); for (let i = 0; i < a.length; i++) a[i] = R(); return a; };
  const v4 = lattice(4), v8 = lattice(8), v16 = lattice(16), w4 = points(4), w8 = points(8), w12 = points(12);
  const value = (grid, p, x, y, z) => {
    const X = x * p, Y = y * p, Z = z * p, i = X | 0, j = Y | 0, k = Z | 0;
    let fx = X - i, fy = Y - j, fz = Z - k;
    fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy); fz *= fz * (3 - 2 * fz);
    const at = (a, b, c) => grid[((c % p) * p + (b % p)) * p + (a % p)];
    const l = (a, b, t) => a + (b - a) * t;
    return l(l(l(at(i, j, k), at(i + 1, j, k), fx), l(at(i, j + 1, k), at(i + 1, j + 1, k), fx), fy),
      l(l(at(i, j, k + 1), at(i + 1, j, k + 1), fx), l(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), fx), fy), fz);
  };
  const worley = (grid, p, x, y, z) => {
    const X = x * p, Y = y * p, Z = z * p, i = X | 0, j = Y | 0, k = Z | 0;
    let best = 9;
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const o = ((((k + c + p) % p) * p + ((j + b + p) % p)) * p + ((i + a + p) % p)) * 3;
      const dx = i + a + grid[o] - X, dy = j + b + grid[o + 1] - Y, dz = k + c + grid[o + 2] - Z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < best) best = d;
    }
    return 1 - Math.min(1, Math.sqrt(best));
  };
  for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o += 4) {
    const u = x / n, v = y / n, w = z / n;
    const soft = value(v4, 4, u, v, w) * 0.55 + value(v8, 8, u, v, w) * 0.3 + value(v16, 16, u, v, w) * 0.15;
    const puff = worley(w4, 4, u, v, w) * 0.65 + worley(w8, 8, u, v, w) * 0.35;
    data[o] = Math.max(0, Math.min(255, (soft * 0.72 + puff * 0.5 - 0.12) * 255));
    data[o + 1] = worley(w12, 12, u, v, w) * 255;
    data[o + 3] = 255;
  }
  return data;
}

export class SkyMaps {
  constructor(renderer) {
    this.renderer = renderer;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g);
    this.quad.frustumCulled = false;
    const mat = (frag, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    this.lutMat = mat(LUT, { sunY: { value: 1 } });
    this.lut = new THREE.WebGLRenderTarget(96, 64, { type: THREE.HalfFloatType, depthBuffer: false });
    this.cloudMat = mat(CLOUD, { noise3: { value: null }, sunDir: { value: new THREE.Vector3() }, sunColor: { value: new THREE.Color() }, ambientTop: { value: new THREE.Color() }, ambientLow: { value: new THREE.Color() }, time: { value: 0 }, coverage: { value: 0.42 } }, { STEPS: 24 });
    this.lastY = null; this.built = new THREE.Vector3(); this.cover = 0; this.targets = []; this.width = 0; this.strip = 0; this.blend = 0;
  }

  configure(q) {
    const width = q.cloudMap;
    if (width !== this.width || q.clouds !== this.cloudMat.defines.STEPS) {
      for (const t of this.targets) t.dispose();
      this.targets = [];
      this.width = width;
      if (width) {
        if (!this.cloudMat.uniforms.noise3.value) {
          const n = 48, t = new THREE.Data3DTexture(noiseVolume(n), n, n, n);
          t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
          this.cloudMat.uniforms.noise3.value = t;
        }
        this.cloudMat.defines.STEPS = q.clouds; this.cloudMat.needsUpdate = true;
        for (let i = 0; i < 3; i++) {
          const t = new THREE.WebGLRenderTarget(width, width >> 1, { type: THREE.HalfFloatType, depthBuffer: false });
          t.texture.wrapS = THREE.RepeatWrapping;
          this.targets.push(t);
        }
        this.fresh = true;
      }
    }
  }

  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.camera);
  }

  // strips: em quantos quadros um mapa novo fica pronto.
  update({ sunDir, sunColor, top, horizon, coverage, time }, strips = 16) {
    const r = this.renderer, before = r.getRenderTarget(), auto = r.autoClear, shadows = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    if (this.lastY === null || Math.abs(sunDir.y - this.lastY) > 0.004) {
      this.lastY = sunDir.y;
      this.lutMat.uniforms.sunY.value = sunDir.y;
      this.pass(this.lutMat, this.lut);
    }
    if (this.width) {
      const u = this.cloudMat.uniforms;
      // Salto de hora ou de clima (carregar jogo, dormir na base): refaz tudo já, sem mapa velho na tela.
      if (this.built.distanceTo(sunDir) > 0.12 || Math.abs(coverage - this.cover) > 0.2) this.fresh = true;
      const set = () => {
        this.built.copy(sunDir); this.cover = coverage;
        u.sunDir.value.copy(sunDir); u.sunColor.value.copy(sunColor);
        u.ambientTop.value.copy(top).lerp(horizon, 0.35).multiplyScalar(0.95);
        u.ambientLow.value.copy(horizon).lerp(top, 0.5).multiplyScalar(0.62);
        u.coverage.value = coverage; u.time.value = time;
      };
      if (this.fresh) {
        this.fresh = false; this.strip = 0; set();
        for (const t of this.targets) this.pass(this.cloudMat, t);
      } else {
        // Os parâmetros ficam fixos durante a construção de um mapa (sem emendas).
        if (this.strip === 0) set();
        const t = this.targets[2], h = t.height, y0 = Math.floor((this.strip / strips) * h), y1 = Math.floor(((this.strip + 1) / strips) * h);
        t.scissorTest = true; t.scissor.set(0, y0, t.width, y1 - y0);
        r.autoClear = false;
        this.pass(this.cloudMat, t);
        t.scissorTest = false;
        this.blend = (this.strip + 1) / strips;
        if (++this.strip >= strips) { this.strip = 0; this.blend = 0; this.targets.push(this.targets.shift()); }
      }
    }
    r.autoClear = auto; r.shadowMap.autoUpdate = shadows;
    r.setRenderTarget(before);
  }
}
