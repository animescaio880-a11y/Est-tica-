// Caminho HDR: cena em meia-precisão e, por cima, AO + sombra de contato, reflexos em tela,
// luz volumétrica, TAA, profundidade de campo, desfoque de movimento, bloom, exposição e composição final.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const HEAD = `
varying vec2 vUv;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;
const DEPTH = `
uniform sampler2D tDepth; uniform mat4 invProj, proj;
float rawDepth(vec2 uv){ return texture2D(tDepth, uv).x; }
vec3 viewPos(vec2 uv){ vec4 p = invProj*vec4(uv*2.0-1.0, rawDepth(uv)*2.0-1.0, 1.0); return p.xyz/p.w; }
bool outside(vec2 uv){ return uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0; }
vec2 project(vec3 v){ vec4 c = proj*vec4(v, 1.0); return c.xy/c.w*0.5 + 0.5; }
`;

const AO = `${HEAD}${DEPTH}
uniform vec3 sunView; uniform float contact;
void main(){
  if (rawDepth(vUv) >= 0.99999) { gl_FragColor = vec4(1.0, 1.0, 1.0, 1.0); return; }
  vec3 p = viewPos(vUv);
  vec3 n = normalize(cross(dFdx(p), dFdy(p)));
  float dist = -p.z, noise = ign(gl_FragCoord.xy), occ = 0.0;
  vec3 tang = normalize(cross(n, abs(n.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), bit = cross(n, tang);
  for (int i = 0; i < AO_SAMPLES; i++) {
    float a = float(i)*2.39996 + noise*6.2831, r = sqrt((float(i) + 0.5)/float(AO_SAMPLES))*0.95;
    vec3 s = p + (tang*cos(a) + bit*sin(a))*r + n*(0.06 + r*0.55*fract(noise*7.31 + float(i)*0.37));
    vec2 uv = project(s);
    if (outside(uv)) continue;
    float diff = viewPos(uv).z - s.z;
    occ += step(0.04 + dist*0.002, diff)*(1.0 - smoothstep(0.6, 1.4, diff));
  }
  float ao = mix(clamp(1.0 - occ/float(AO_SAMPLES)*1.25, 0.0, 1.0), 1.0, smoothstep(45.0, 80.0, dist));
  float shadow = 1.0;
  if (contact > 0.01 && dist < 40.0) {
    vec3 ray = sunView*(0.3 + dist*0.018)/10.0, q = p + n*0.03 + ray*noise;
    for (int i = 0; i < 10; i++) {
      q += ray;
      vec2 uv = project(q);
      if (outside(uv)) break;
      float diff = viewPos(uv).z - q.z;
      if (diff > 0.025 + dist*0.002 && diff < 0.3) { shadow = 0.0; break; }
    }
    shadow = mix(shadow, 1.0, smoothstep(28.0, 40.0, dist));
  }
  gl_FragColor = vec4(ao, shadow, dist/200.0, 1.0);
}`;

const COMBINE = `${HEAD}${DEPTH}
uniform sampler2D tColor, tAO, tVol; uniform vec2 aoTexel; uniform float useAO, useVol, useSSR, contact;
void main(){
  vec4 c = texture2D(tColor, vUv);
  vec3 col = c.rgb;
  float d = rawDepth(vUv);
  if (useAO > 0.5 && d < 0.99999) {
    float dist = -viewPos(vUv).z/200.0, wsum = 0.0;
    vec2 sum = vec2(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 o = vec2(i < 2 ? -0.8 : 0.8, (i == 0 || i == 2) ? -0.8 : 0.8);
      vec4 s = texture2D(tAO, vUv + o*aoTexel);
      float w = 1.0/(0.01 + abs(s.b - dist)*60.0);
      sum += s.rg*w; wsum += w;
    }
    vec2 a = sum/wsum;
    // Superfícies já muito claras recebem menos oclusão: AO é sombra de luz indireta.
    col *= mix(a.x, 1.0, clamp(lum(col)*0.45, 0.0, 0.55));
    col *= mix(1.0, a.y, 0.42*contact);
  }
#ifdef USE_SSR
  float refl = 1.0 - c.a;
  if (useSSR > 0.5 && refl > 0.05 && d < 0.99999) {
    vec3 p = viewPos(vUv);
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    vec3 r = reflect(normalize(p), n);
    float len = 0.2 + ign(gl_FragCoord.xy)*0.15;
    vec3 q = p + n*0.05;
    for (int i = 0; i < 36; i++) {
      q += r*len; len *= 1.09;
      if (q.z > -0.2) break;
      vec2 uv = project(q);
      if (outside(uv)) break;
      float diff = viewPos(uv).z - q.z;
      if (diff > 0.02 && diff < len*1.6 && rawDepth(uv) < 0.99999) {
        vec2 e = smoothstep(vec2(0.0), vec2(0.12), uv)*smoothstep(vec2(0.0), vec2(0.12), 1.0 - uv);
        col = mix(col, texture2D(tColor, uv).rgb, clamp(refl*e.x*e.y, 0.0, 0.85));
        break;
      }
    }
  }
#endif
  if (useVol > 0.5) col += texture2D(tVol, vUv).rgb;
  gl_FragColor = vec4(max(col, 0.0), 1.0);
}`;

const VOLUME = `${HEAD}${DEPTH}
#include <packing>
uniform mat4 invViewProj, shadowMatrix; uniform sampler2D shadowMap;
uniform vec3 camPos, sunDir, sunColor; uniform vec2 sunUV; uniform float density, groundY, rays, hasShadow, aspect;
void main(){
  float d = rawDepth(vUv);
  vec4 w = invViewProj*vec4(vUv*2.0-1.0, d*2.0-1.0, 1.0);
  vec3 dir = w.xyz/w.w - camPos;
  float len = min(length(dir), 55.0), noise = ign(gl_FragCoord.xy), sum = 0.0;
  dir = normalize(dir);
  float stepLen = len/float(STEPS);
  for (int i = 0; i < STEPS; i++) {
    vec3 s = camPos + dir*stepLen*(float(i) + noise);
    float lit = 1.0;
    if (hasShadow > 0.5) {
      vec4 sc = shadowMatrix*vec4(s, 1.0); sc.xyz /= sc.w;
      if (all(greaterThan(sc.xyz, vec3(0.0))) && all(lessThan(sc.xyz, vec3(1.0))))
        lit = step(sc.z - 0.003, unpackRGBAToDepth(texture2D(shadowMap, sc.xy)));
    }
    sum += lit*exp(-max(s.y - groundY, 0.0)*0.09)*stepLen;
  }
  float g = 0.6, mu = dot(dir, sunDir);
  float phase = (1.0 - g*g)/(12.566*pow(1.0 + g*g - 2.0*g*mu, 1.5));
  vec3 col = sunColor*sum*density*phase;
  // Raios de sol: varredura radial da máscara de céu em direção ao sol.
  if (rays > 0.001) {
    vec2 delta = (sunUV - vUv)/24.0, uv = vUv + delta*noise;
    float acc = 0.0, weight = 1.0;
    for (int i = 0; i < 24; i++) {
      uv += delta;
      if (!outside(uv) && rawDepth(uv) >= 0.99999) {
        vec2 q = (uv - sunUV)*vec2(aspect, 1.0);
        acc += weight*exp(-dot(q, q)*22.0);
      }
      weight *= 0.95;
    }
    col += sunColor*acc*rays/24.0;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const TAA = `${HEAD}${DEPTH}
uniform sampler2D tColor, tHistory; uniform mat4 invViewProj, prevViewProj; uniform vec2 texel; uniform float reset;
void main(){
  vec3 cur = texture2D(tColor, vUv).rgb;
  vec3 mn = cur, mx = cur;
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) {
    vec3 s = texture2D(tColor, vUv + vec2(float(x), float(y))*texel).rgb;
    mn = min(mn, s); mx = max(mx, s);
  }
  vec4 w = invViewProj*vec4(vUv*2.0-1.0, rawDepth(vUv)*2.0-1.0, 1.0);
  vec4 pc = prevViewProj*vec4(w.xyz/w.w, 1.0);
  vec2 puv = pc.xy/pc.w*0.5 + 0.5;
  vec3 hist = clamp(texture2D(tHistory, puv).rgb, mn, mx);
  float a = (reset > 0.5 || pc.w <= 0.0 || outside(puv)) ? 1.0 : 0.1 + clamp(length((puv - vUv)/texel)*0.02, 0.0, 0.3);
  // Peso por brilho evita que pontos muito claros pisquem.
  float wc = a/(1.0 + lum(cur)), wh = (1.0 - a)/(1.0 + lum(hist));
  gl_FragColor = vec4((cur*wc + hist*wh)/max(wc + wh, 1e-5), 1.0);
}`;

const LENS = `${HEAD}${DEPTH}
uniform sampler2D tColor; uniform mat4 invViewProj, prevViewProj; uniform vec2 texel;
uniform float blur, nearMask, dofAmount, focus;
void main(){
  vec3 col = texture2D(tColor, vUv).rgb;
  float d = rawDepth(vUv), dist = -viewPos(vUv).z, noise = ign(gl_FragCoord.xy);
  float coc = dofAmount*clamp((dist - focus*1.8 - 6.0)/(dist + 30.0), 0.0, 1.0);
  vec2 vel = vec2(0.0);
  if (blur > 0.001) {
    vec4 w = invViewProj*vec4(vUv*2.0-1.0, d*2.0-1.0, 1.0);
    vec4 pc = prevViewProj*vec4(w.xyz/w.w, 1.0);
    if (pc.w > 0.0) vel = (vUv - (pc.xy/pc.w*0.5 + 0.5))*blur*smoothstep(nearMask, nearMask*1.8, dist);
    float l = length(vel);
    if (l > 0.028) vel *= 0.028/l;
  }
  if (coc < 0.6 && length(vel/texel) < 1.0) { gl_FragColor = vec4(col, 1.0); return; }
  vec3 sum = col; float total = 1.0;
  for (int i = 0; i < 14; i++) {
    float t = (float(i) + noise)/14.0, a = float(i)*2.39996 + noise*6.2831;
    vec2 uv = vUv + vec2(cos(a), sin(a))*sqrt(t)*coc*texel + vel*(t - 0.5);
    float sd = -viewPos(uv).z;
    float wgt = sd > dist*0.75 ? 1.0 : 0.12;
    sum += texture2D(tColor, uv).rgb*wgt; total += wgt;
  }
  gl_FragColor = vec4(sum/total, 1.0);
}`;

const DOWN = `${HEAD}
uniform sampler2D tColor; uniform vec2 texel; uniform float first, exposure;
vec3 tap(vec2 o){ return texture2D(tColor, vUv + o*texel).rgb; }
void main(){
  vec3 a = tap(vec2(-1.0, -1.0)), b = tap(vec2(1.0, -1.0)), c = tap(vec2(-1.0, 1.0)), d = tap(vec2(1.0, 1.0)), e = tap(vec2(0.0));
  vec3 col;
  if (first > 0.5) {
    // Média de Karis no primeiro nível evita "vaga-lumes"; limiar suave em unidades já expostas.
    float wa = 1.0/(1.0 + lum(a)), wb = 1.0/(1.0 + lum(b)), wc = 1.0/(1.0 + lum(c)), wd = 1.0/(1.0 + lum(d)), we = 1.0/(1.0 + lum(e));
    col = (a*wa + b*wb + c*wc + d*wd + e*we)/(wa + wb + wc + wd + we)*exposure;
    float br = max(col.r, max(col.g, col.b));
    float soft = clamp(br - 0.75, 0.0, 0.7); soft = soft*soft/1.4;
    col *= max(soft, br - 1.1)/max(br, 1e-4);
    col /= max(exposure, 1e-3);
  } else col = (a + b + c + d)*0.2 + e*0.2;
  gl_FragColor = vec4(col, 1.0);
}`;

const UP = `${HEAD}
uniform sampler2D tColor; uniform vec2 texel;
void main(){
  vec3 s = texture2D(tColor, vUv).rgb*4.0;
  for (int i = 0; i < 4; i++) {
    vec2 o = i == 0 ? vec2(1.0, 0.0) : i == 1 ? vec2(-1.0, 0.0) : i == 2 ? vec2(0.0, 1.0) : vec2(0.0, -1.0);
    s += texture2D(tColor, vUv + o*texel).rgb*2.0;
    vec2 q = vec2(o.x + o.y, o.y - o.x);
    s += texture2D(tColor, vUv + q*texel).rgb;
  }
  gl_FragColor = vec4(s/16.0, 1.0);
}`;

const ADAPT = `${HEAD}
uniform sampler2D tColor, tPrev; uniform float rate;
void main(){
  float sum = 0.0;
  for (int x = 0; x < 8; x++) for (int y = 0; y < 8; y++)
    sum += log(max(lum(texture2D(tColor, (vec2(float(x), float(y)) + 0.5)/8.0).rgb), 0.004));
  float prev = texture2D(tPrev, vec2(0.5)).r;
  float cur = sum/64.0;
  gl_FragColor = vec4(mix(prev, cur, rate), 0.0, 0.0, 1.0);
}`;

const COMPOSITE = `${HEAD}
uniform sampler2D tColor, tBloom, tLum, tDepth;
uniform float exposure, adapt, bloom, vignette, grain, aberration, time, saturation, contrast, flare, aspect;
uniform vec3 lift, gain, gammaInv, flareColor; uniform vec2 sunUV;
vec3 aces(vec3 v){
  const mat3 inM = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outM = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  v = inM*v;
  v = (v*(v + 0.0245786) - 0.000090537)/(v*(0.983729*v + 0.4329510) + 0.238081);
  return clamp(outM*v, 0.0, 1.0);
}
vec3 toSRGB(vec3 c){ return mix(pow(c, vec3(0.41666))*1.055 - 0.055, c*12.92, vec3(lessThanEqual(c, vec3(0.0031308)))); }
void main(){
  vec2 cen = vUv - 0.5;
  vec3 col = texture2D(tColor, vUv).rgb;
  if (aberration > 0.0) {
    col.r = texture2D(tColor, vUv - cen*aberration).r;
    col.b = texture2D(tColor, vUv + cen*aberration).b;
  }
  col += texture2D(tBloom, vUv).rgb*bloom;
  if (flare > 0.001) {
    // O sol precisa estar visível: amostra o céu em volta dele.
    float vis = 0.0;
    for (int i = 0; i < 5; i++) {
      vec2 o = i == 0 ? vec2(0.0) : vec2(i < 3 ? 1.0 : -1.0, (i == 1 || i == 3) ? 1.0 : -1.0)*0.006;
      vis += step(0.99999, texture2D(tDepth, clamp(sunUV + o, 0.001, 0.999)).x)/5.0;
    }
    if (vis > 0.0) {
      vec2 asp = vec2(aspect, 1.0), axis = vec2(0.5) - sunUV;
      vec3 f = vec3(0.0);
      for (int i = 0; i < 5; i++) {
        float k = i == 0 ? 0.55 : i == 1 ? 0.9 : i == 2 ? 1.25 : i == 3 ? 1.6 : 2.1;
        float size = i == 0 ? 0.035 : i == 1 ? 0.018 : i == 2 ? 0.07 : i == 3 ? 0.028 : 0.11;
        float r = length((vUv - (sunUV + axis*k))*asp)/size;
        vec3 tint = i == 2 ? vec3(0.35, 0.8, 0.6) : i == 4 ? vec3(0.45, 0.55, 1.0) : vec3(1.0, 0.7, 0.4);
        f += tint*smoothstep(1.0, 0.72, r)*(0.35 + 0.65*r*r)*(i == 4 ? 0.035 : 0.07);
      }
      vec2 q = (vUv - sunUV)*asp;
      f += vec3(1.0, 0.82, 0.6)*(exp(-abs(q.y)*190.0)*exp(-abs(q.x)*4.5)*0.22 + exp(-dot(q, q)*55.0)*0.18);
      col += f*flareColor*flare*vis;
    }
  }
  float ex = exposure;
  if (adapt > 0.5) {
    float avg = exp(texture2D(tLum, vec2(0.5)).r);
    ex *= clamp(pow(0.2/max(avg, 0.004), 0.22), 0.84, 1.22);
  }
  col = toSRGB(aces(col*ex/0.6));
  col = col*gain + lift*(1.0 - col);
  col = pow(max(col, 0.0), gammaInv);
  col = mix(vec3(lum(col)), col, saturation);
  col = (col - 0.5)*contrast + 0.5;
  col *= 1.0 - vignette*smoothstep(0.42, 0.95, length(cen*vec2(1.0, 0.85))*1.25);
  float n = ign(gl_FragCoord.xy + fract(time*7.13)*113.0);
  col += (n - 0.5)*(grain + 1.0/255.0);
  gl_FragColor = vec4(col, 1.0);
}`;

const FXAA = `${HEAD}
uniform sampler2D tColor; uniform vec2 texel;
void main(){
  vec3 m = texture2D(tColor, vUv).rgb;
  float lm = lum(m), lnw = lum(texture2D(tColor, vUv - texel).rgb), lse = lum(texture2D(tColor, vUv + texel).rgb);
  float lne = lum(texture2D(tColor, vUv + vec2(texel.x, -texel.y)).rgb), lsw = lum(texture2D(tColor, vUv + vec2(-texel.x, texel.y)).rgb);
  float mn = min(lm, min(min(lnw, lne), min(lsw, lse))), mx = max(lm, max(max(lnw, lne), max(lsw, lse)));
  if (mx - mn < max(0.0312, mx*0.125)) { gl_FragColor = vec4(m, 1.0); return; }
  vec2 dir = vec2(-((lnw + lne) - (lsw + lse)), (lnw + lsw) - (lne + lse));
  float red = max((lnw + lne + lsw + lse)*0.03125, 0.0078125);
  dir = clamp(dir/(min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0)*texel;
  vec3 a = 0.5*(texture2D(tColor, vUv - dir/6.0).rgb + texture2D(tColor, vUv + dir/6.0).rgb);
  vec3 b = a*0.5 + 0.25*(texture2D(tColor, vUv - dir*0.5).rgb + texture2D(tColor, vUv + dir*0.5).rgb);
  float lb = lum(b);
  gl_FragColor = vec4(lb < mn || lb > mx ? a : b, 1.0);
}`;

const u = (value) => ({ value });
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class PostFX {
  constructor(renderer, q) {
    this.renderer = renderer;
    this.q = q;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g);
    this.quad.frustumCulled = false;
    this.targets = [];
    this.materials = [];
    this.frame = 0;
    this.stats = { calls: 0, triangles: 0 };
    this.proj = new THREE.Matrix4();
    this.invProj = new THREE.Matrix4();
    this.viewProj = new THREE.Matrix4();
    this.invViewProj = new THREE.Matrix4();
    this.prevViewProj = new THREE.Matrix4();
    this.tmp = new THREE.Vector3();
    this.prevPos = new THREE.Vector3();

    const depth = { tDepth: u(null), invProj: u(this.invProj), proj: u(this.proj) };
    const color = () => ({ tColor: u(null) });
    const mat = (frag, uniforms, defines, extra) => {
      const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, defines: defines || {}, depthTest: false, depthWrite: false, toneMapped: false, fog: false, ...extra });
      this.materials.push(m);
      return m;
    };
    if (q.ao) this.ao = mat(AO, { ...depth, sunView: u(new THREE.Vector3()), contact: u(0) }, { AO_SAMPLES: q.tier === 'ultra' ? 16 : 10 });
    this.combine = mat(COMBINE, { ...depth, ...color(), tAO: u(null), tVol: u(null), aoTexel: u(new THREE.Vector2()), useAO: u(0), useVol: u(0), useSSR: u(0), contact: u(0) }, q.ssr ? { USE_SSR: '' } : {});
    if (q.volumetric) this.volume = mat(VOLUME, { ...depth, invViewProj: u(this.invViewProj), shadowMatrix: u(new THREE.Matrix4()), shadowMap: u(null), camPos: u(new THREE.Vector3()), sunDir: u(new THREE.Vector3()), sunColor: u(new THREE.Color()), sunUV: u(new THREE.Vector2()), density: u(0), groundY: u(0), rays: u(0), hasShadow: u(0), aspect: u(1) }, { STEPS: q.volumetric });
    if (q.taa) this.taa = mat(TAA, { ...depth, ...color(), tHistory: u(null), invViewProj: u(this.invViewProj), prevViewProj: u(this.prevViewProj), texel: u(new THREE.Vector2()), reset: u(1) });
    if (q.dof || q.motionBlur) this.lens = mat(LENS, { ...depth, ...color(), invViewProj: u(this.invViewProj), prevViewProj: u(this.prevViewProj), texel: u(new THREE.Vector2()), blur: u(0), nearMask: u(9), dofAmount: u(0), focus: u(8) });
    this.down = mat(DOWN, { ...color(), texel: u(new THREE.Vector2()), first: u(0), exposure: u(1) });
    this.up = mat(UP, { ...color(), texel: u(new THREE.Vector2()) }, {}, { blending: THREE.AdditiveBlending, transparent: true });
    if (q.adapt) this.adapt = mat(ADAPT, { ...color(), tPrev: u(null), rate: u(1) });
    this.composite = mat(COMPOSITE, {
      ...color(), tBloom: u(null), tLum: u(null), tDepth: u(null), exposure: u(1), adapt: u(q.adapt ? 1 : 0), bloom: u(0), vignette: u(0), grain: u(0), aberration: u(0), time: u(0),
      saturation: u(1), contrast: u(1), flare: u(0), aspect: u(1), lift: u(new THREE.Vector3()), gain: u(new THREE.Vector3(1, 1, 1)), gammaInv: u(new THREE.Vector3(1, 1, 1)), flareColor: u(new THREE.Color()), sunUV: u(new THREE.Vector2()),
    });
    if (q.fxaa) this.fxaa = mat(FXAA, { ...color(), texel: u(new THREE.Vector2()) });
    this.width = this.height = 0;
  }

  target(w, h, opts = {}) {
    const t = new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...opts });
    this.targets.push(t);
    return t;
  }

  setSize(w, h) {
    if (w === this.width && h === this.height) return;
    this.width = w; this.height = h;
    this.releaseTargets();
    const q = this.q;
    const depthTexture = new THREE.DepthTexture(w, h, THREE.UnsignedIntType);
    this.scene = this.target(w, h, { depthBuffer: true, depthTexture, samples: q.msaa });
    this.hdr = this.target(w, h);
    if (q.ao) this.aoRT = this.target(w / 2, h / 2);
    if (q.volumetric) this.volRT = this.target(w / 4, h / 4);
    if (q.taa) this.history = [this.target(w, h), this.target(w, h)];
    if (this.lens) this.lensRT = this.target(w, h);
    this.levels = [];
    for (let i = 0, lw = w >> 1, lh = h >> 1; i < Math.max(1, q.bloom) && lw > 3 && lh > 3; i++, lw >>= 1, lh >>= 1) this.levels.push(this.target(lw, lh));
    if (q.adapt) this.lumRT = [this.target(1, 1), this.target(1, 1)];
    if (q.fxaa) this.ldr = this.target(w, h, { type: THREE.UnsignedByteType });
    this.fresh = true;
  }

  releaseTargets() {
    for (const t of this.targets) { t.depthTexture?.dispose(); t.dispose(); }
    this.targets = [];
  }
  dispose() {
    this.releaseTargets();
    for (const m of this.materials) m.dispose();
    this.quad.geometry.dispose();
  }

  pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.camera);
  }

  render(scene, camera, f) {
    const r = this.renderer, q = this.q;
    this.frame++;
    camera.updateMatrixWorld();
    // Matrizes sem tremor, usadas pelas reprojeções.
    this.viewProj.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.invViewProj.copy(this.viewProj).invert();
    this.proj.copy(camera.projectionMatrix);
    this.invProj.copy(camera.projectionMatrixInverse);
    if (this.fresh) this.prevViewProj.copy(this.viewProj);
    // Salto de câmera (teleporte, troca de visão): não reaproveita o quadro anterior.
    f.cut = this.fresh || camera.position.distanceTo(this.prevPos) > 4;
    this.prevPos.copy(camera.position);

    const e = camera.projectionMatrix.elements, ex = e[8], ey = e[9];
    if (q.taa) {
      const i = (this.frame % 8) + 1;
      e[8] += ((halton(i, 2) - 0.5) * 2) / this.width;
      e[9] += ((halton(i, 3) - 0.5) * 2) / this.height;
    }
    r.setRenderTarget(this.scene);
    r.render(scene, camera);
    this.stats.calls = r.info.render.calls;
    this.stats.triangles = r.info.render.triangles;
    e[8] = ex; e[9] = ey;

    const depth = this.scene.depthTexture, aspect = this.width / this.height;
    // Posição do sol na tela.
    const p = this.tmp.copy(f.sunDir).multiplyScalar(1000).add(camera.position).applyMatrix4(camera.matrixWorldInverse);
    const ahead = p.z < 0;
    p.applyMatrix4(camera.projectionMatrix);
    const sx = p.x * 0.5 + 0.5, sy = p.y * 0.5 + 0.5;
    const edge = ahead ? Math.max(0, 1 - Math.max(0, Math.hypot(p.x, p.y) - 0.75) / 0.75) : 0;
    const sunVis = edge * (1 - f.storm) * (1 - f.overcast);

    if (q.ao) {
      const a = this.ao.uniforms;
      a.tDepth.value = depth;
      a.sunView.value.copy(f.sunDir).transformDirection(camera.matrixWorldInverse);
      a.contact.value = q.contact ? f.sunStrength : 0;
      this.pass(this.ao, this.aoRT);
    }
    if (q.volumetric) {
      const v = this.volume.uniforms, sh = f.shadow;
      v.tDepth.value = depth;
      v.camPos.value.copy(camera.position);
      v.sunDir.value.copy(f.sunDir);
      v.sunColor.value.copy(f.sunColor);
      v.sunUV.value.set(sx, sy);
      v.density.value = f.haze;
      v.groundY.value = f.groundY;
      v.rays.value = sunVis * f.rays;
      v.aspect.value = aspect;
      v.hasShadow.value = sh?.map ? 1 : 0;
      if (sh?.map) { v.shadowMap.value = sh.map.texture; v.shadowMatrix.value.copy(sh.matrix); }
      this.pass(this.volume, this.volRT);
    }
    const c = this.combine.uniforms;
    c.tDepth.value = depth; c.tColor.value = this.scene.texture;
    c.useAO.value = q.ao ? 1 : 0;
    if (q.ao) { c.tAO.value = this.aoRT.texture; c.aoTexel.value.set(1 / this.aoRT.width, 1 / this.aoRT.height); c.contact.value = q.contact ? f.sunStrength : 0; }
    c.useVol.value = q.volumetric ? 1 : 0;
    if (q.volumetric) c.tVol.value = this.volRT.texture;
    c.useSSR.value = q.ssr ? 1 : 0;
    this.pass(this.combine, this.hdr);

    let current = this.hdr;
    if (q.taa) {
      const out = this.history[this.frame & 1], prev = this.history[1 - (this.frame & 1)], t = this.taa.uniforms;
      t.tDepth.value = depth; t.tColor.value = current.texture; t.tHistory.value = prev.texture;
      t.texel.value.set(1 / this.width, 1 / this.height);
      t.reset.value = this.fresh || f.cut ? 1 : 0;
      this.pass(this.taa, out);
      current = out;
    }
    if (this.lens && (f.blur > 0 || f.dof > 0)) {
      const l = this.lens.uniforms;
      l.tDepth.value = depth; l.tColor.value = current.texture;
      l.texel.value.set(1 / this.width, 1 / this.height);
      // Desfoque proporcional ao obturador: independe da taxa de quadros.
      l.blur.value = q.motionBlur && !f.cut && !this.fresh ? f.blur * Math.min(1.5, (1 / 60) / Math.max(f.dt, 1 / 240)) : 0;
      l.nearMask.value = f.nearMask;
      l.dofAmount.value = q.dof ? f.dof * (this.height / 720) * 7 : 0;
      l.focus.value = f.focus;
      this.pass(this.lens, this.lensRT);
      current = this.lensRT;
    }

    if (q.adapt) {
      const out = this.lumRT[this.frame & 1], prev = this.lumRT[1 - (this.frame & 1)], a = this.adapt.uniforms;
      a.tColor.value = current.texture; a.tPrev.value = prev.texture;
      a.rate.value = this.fresh ? 1 : 1 - Math.exp(-Math.max(f.dt, 0.001) * 1.4);
      this.pass(this.adapt, out);
      this.composite.uniforms.tLum.value = out.texture;
    }

    if (q.bloom) {
      const d = this.down.uniforms;
      let src = current;
      this.levels.forEach((level, i) => {
        d.tColor.value = src.texture; d.texel.value.set(1 / src.width, 1 / src.height);
        d.first.value = i ? 0 : 1; d.exposure.value = f.exposure;
        this.pass(this.down, level);
        src = level;
      });
      const up = this.up.uniforms;
      const auto = r.autoClear;
      r.autoClear = false;
      for (let i = this.levels.length - 1; i > 0; i--) {
        up.tColor.value = this.levels[i].texture; up.texel.value.set(1 / this.levels[i].width, 1 / this.levels[i].height);
        this.pass(this.up, this.levels[i - 1]);
      }
      r.autoClear = auto;
    }

    const m = this.composite.uniforms, g = f.grade;
    m.tColor.value = current.texture;
    m.tDepth.value = depth;
    m.tBloom.value = this.levels[0].texture;
    m.bloom.value = q.bloom ? 0.55 / Math.max(1, this.levels.length * 0.5) : 0;
    m.exposure.value = f.exposure;
    m.vignette.value = q.vignette ? 0.28 : 0;
    m.grain.value = q.grain ? 0.045 : 0;
    m.aberration.value = q.aberration ? 0.006 : 0;
    m.time.value = f.time;
    m.saturation.value = g.saturation; m.contrast.value = g.contrast;
    m.lift.value.fromArray(g.lift); m.gain.value.fromArray(g.gain); m.gammaInv.value.set(1 / g.gamma[0], 1 / g.gamma[1], 1 / g.gamma[2]);
    m.flare.value = q.flare ? sunVis * f.flare : 0;
    m.flareColor.value.copy(f.flareColor);
    m.sunUV.value.set(sx, sy);
    m.aspect.value = aspect;
    if (q.fxaa) {
      this.pass(this.composite, this.ldr);
      this.fxaa.uniforms.tColor.value = this.ldr.texture;
      this.fxaa.uniforms.texel.value.set(1 / this.width, 1 / this.height);
      this.pass(this.fxaa, null);
    } else this.pass(this.composite, null);
    r.setRenderTarget(null);
    this.prevViewProj.copy(this.viewProj);
    this.fresh = false;
  }
}
