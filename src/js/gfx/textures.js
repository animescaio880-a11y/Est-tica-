// Texturas PBR geradas na própria placa a partir de ruído procedural (repetíveis, sem arquivos).
// Três matrizes de camadas: A = albedo (multiplicador/2) + altura; B = normal xy + rugosidade + oclusão;
// C (meia resolução) = metal + emissivo.
import * as THREE from 'three';
import { LAYER_COUNT, TILE, DEPTH } from './matmap.js';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAG = `
precision highp float;
varying vec2 vUv;
uniform int layer, channel;
uniform float texel, slope;

float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
float vnoise(vec2 uv, vec2 per){
  vec2 p = uv*per, i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(hash(mod(i, per)), hash(mod(i + vec2(1.0, 0.0), per)), f.x), mix(hash(mod(i + vec2(0.0, 1.0), per)), hash(mod(i + 1.0, per)), f.x), f.y);
}
float fbm(vec2 uv, float per, int oct){
  float s = 0.0, a = 0.5, t = 0.0;
  for (int i = 0; i < 6; i++) { if (i >= oct) break; s += a*vnoise(uv + float(i)*0.137, vec2(per)); t += a; per *= 2.0; a *= 0.5; }
  return s/t;
}
// Worley periódico: x = F1, y = F2 - F1, z = identificador da célula.
vec3 cells(vec2 uv, float per){
  vec2 p = uv*per, i = floor(p), f = fract(p);
  float f1 = 9.0, f2 = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y)), c = mod(i + g, per);
    vec2 o = vec2(hash(c + 7.1), hash(c + 19.7));
    float d = length(g + o - f);
    if (d < f1) { f2 = f1; f1 = d; id = hash(c + 3.3); } else if (d < f2) f2 = d;
  }
  return vec3(f1, f2 - f1, id);
}
vec2 bricks(vec2 uv){ vec2 p = uv*vec2(4.0, 8.0); p.x += 0.5*mod(floor(p.y), 2.0); return p; }

float heightOf(vec2 uv){
  if (layer == 0) return 0.6 + 0.08*fbm(uv, 24.0, 3) - 0.35*smoothstep(0.71, 0.75, fbm(uv, 5.0, 5));
  if (layer == 1) return 0.55*fbm(uv, 20.0, 4) + 0.45*fbm(uv, 64.0, 2);
  if (layer == 2) return 0.5 + 0.12*vnoise(uv, vec2(3.0, 180.0));
  if (layer == 3) { float c = smoothstep(0.012, 0.0, abs(fbm(uv, 4.0, 5) - 0.5));
    return 0.55*fbm(uv, 6.0, 4) + 0.3*fbm(uv, 40.0, 2) - 0.35*smoothstep(0.22, 0.1, cells(uv, 26.0).x) - 0.5*c + 0.12; }
  if (layer == 4) { float p = uv.x*5.0, gap = smoothstep(0.0, 0.05, fract(p))*smoothstep(1.0, 0.95, fract(p));
    return gap*(0.65 + 0.3*vnoise(uv + 0.04*fbm(uv, 4.0, 3), vec2(60.0, 4.0))); }
  if (layer == 5) return 0.45 + 0.2*sin(uv.x*301.59)*sin(uv.y*301.59) + 0.35*fbm(uv, 4.0, 3);
  if (layer == 6) return 0.5 + 0.3*fbm(uv, 48.0, 3);
  if (layer == 7) { vec2 p = bricks(uv), f = fract(p);
    float m = smoothstep(0.02, 0.07, f.x)*smoothstep(0.98, 0.93, f.x)*smoothstep(0.05, 0.14, f.y)*smoothstep(0.95, 0.86, f.y);
    return 0.25 + m*(0.55 + 0.25*fbm(uv, 32.0, 3)); }
  if (layer == 8) return 0.7 + 0.12*fbm(uv, 48.0, 3) - 0.4*smoothstep(0.62, 0.64, fbm(uv, 4.0, 5));
  if (layer == 9) { float r = 1.0 - abs(fbm(uv, 5.0, 5)*2.0 - 1.0);
    return 0.65*r*r + 0.25*cells(uv + 0.05*fbm(uv, 6.0, 3), 6.0).x + 0.15*fbm(uv, 48.0, 3); }
  if (layer == 10) return 0.35 + 0.28*sin((uv.y + 0.09*fbm(uv, 4.0, 3))*75.398) + 0.25*fbm(uv, 96.0, 2) + 0.12;
  if (layer == 11) { vec3 c = cells(uv + 0.03*fbm(uv, 8.0, 3), 6.0);
    return clamp(0.35 + 0.35*smoothstep(0.0, 0.09, c.y) + 0.2*fbm(uv, 32.0, 3) + 0.4*smoothstep(0.3, 0.1, cells(uv, 22.0).x)*step(0.55, hash(vec2(cells(uv, 22.0).z, 1.0))), 0.0, 1.0); }
  if (layer == 12) { vec3 c = cells(uv + 0.02*fbm(uv, 10.0, 3), 5.0); return 0.4 + 0.5*smoothstep(0.11, 0.0, c.y) + 0.14*fbm(uv, 40.0, 3); }
  if (layer == 13) { vec3 c = cells(uv, 7.0); return smoothstep(0.02, 0.14, c.y)*(0.55 + 0.35*c.z) + 0.12*fbm(uv, 32.0, 3); }
  if (layer == 14) return 0.25 + 0.55*max(vnoise(uv + 0.05*fbm(uv, 8.0, 2), vec2(90.0, 22.0)), vnoise(uv.yx + 0.05*fbm(uv, 8.0, 2), vec2(84.0, 20.0))) * smoothstep(0.3, 0.6, fbm(uv, 7.0, 4)) + 0.15*fbm(uv, 48.0, 2);
  if (layer == 15) return 0.35 + 0.55*fbm(uv, 5.0, 4) + 0.1*fbm(uv, 64.0, 2);
  if (layer == 16) return 0.5;
  if (layer == 17) return 0.5;
  return 0.5 + 0.3*vnoise(uv, vec2(90.0, 200.0));
}

void main(){
  vec2 uv = vUv;
  float h = heightOf(uv);
  if (channel == 1) {
    float hx = heightOf(uv + vec2(texel, 0.0)), hy = heightOf(uv + vec2(0.0, texel));
    float far = (heightOf(uv + vec2(0.02, 0.0)) + heightOf(uv - vec2(0.02, 0.0)) + heightOf(uv + vec2(0.0, 0.02)) + heightOf(uv - vec2(0.0, 0.02)))*0.25;
    vec2 n = clamp(-vec2(hx - h, hy - h)/texel*slope, -1.0, 1.0);
    float ao = clamp(1.0 - (far - h)*1.6, 0.35, 1.0);
    float rough;
    if (layer == 0) rough = mix(0.4 + 0.22*fbm(uv, 9.0, 4), 0.85, smoothstep(0.71, 0.75, fbm(uv, 5.0, 5)));
    else if (layer == 1) rough = 0.72 + 0.25*fbm(uv, 24.0, 3);
    else if (layer == 2) rough = 0.26 + 0.28*fbm(uv, 7.0, 4);
    else if (layer == 4) rough = 0.68 + 0.2*fbm(uv, 16.0, 3);
    else if (layer == 6) rough = 0.55 + 0.25*fbm(uv, 12.0, 3);
    else if (layer == 12) rough = 0.45 + 0.35*fbm(uv, 16.0, 3);
    else if (layer == 13) rough = 0.62 + 0.25*fbm(uv, 16.0, 3);
    else if (layer == 15) rough = 0.62 - 0.4*step(0.78, vnoise(uv, vec2(160.0)));
    else if (layer == 16) rough = 0.05 + 0.35*smoothstep(0.55, 0.85, fbm(uv, 5.0, 4));
    else if (layer == 17) rough = 0.4;
    else rough = 0.86 + 0.12*fbm(uv, 32.0, 2);
    gl_FragColor = vec4(n*0.5 + 0.5, rough, ao);
    return;
  }
  if (channel == 2) {
    float metal = 0.0, emit = 0.0;
    if (layer == 0) metal = 0.12 + 0.3*smoothstep(0.71, 0.75, fbm(uv, 5.0, 5));
    else if (layer == 1) metal = 0.75*smoothstep(0.6, 0.72, fbm(uv, 5.0, 5));
    else if (layer == 2) metal = 0.9;
    else if (layer == 6) metal = 0.18;
    else if (layer == 16) metal = 0.55;
    else if (layer == 17) emit = 0.75 + 0.25*step(0.5, fract(uv.y*24.0));
    gl_FragColor = vec4(metal, emit, 0.0, 1.0);
    return;
  }
  vec3 a = vec3(1.0);
  if (layer == 0) { float chip = smoothstep(0.71, 0.75, fbm(uv, 5.0, 5)), scratch = step(0.86, vnoise(uv + 0.02*fbm(uv, 6.0, 2), vec2(4.0, 110.0)))*step(0.55, fbm(uv, 7.0, 3));
    a = mix(vec3(0.86 + 0.28*fbm(uv, 3.0, 4)), vec3(1.25, 0.72, 0.45), chip) + 0.22*scratch; }
  else if (layer == 1) a = mix(vec3(0.72, 0.62, 0.58), vec3(1.45, 1.08, 0.68), smoothstep(0.3, 0.7, fbm(uv, 7.0, 5)))*(0.78 + 0.44*fbm(uv, 48.0, 2));
  else if (layer == 2) a = vec3(0.92 + 0.14*vnoise(uv, vec2(3.0, 180.0)) + 0.14*(cells(uv, 9.0).z - 0.5) - 0.18*smoothstep(0.62, 0.8, fbm(uv, 4.0, 4)));
  else if (layer == 3) a = vec3(0.76 + 0.48*fbm(uv, 5.0, 5) - 0.3*smoothstep(0.012, 0.0, abs(fbm(uv, 4.0, 5) - 0.5)) + 0.18*(hash(floor(uv*256.0)) - 0.5));
  else if (layer == 4) { float plank = hash(vec2(floor(uv.x*5.0), 2.0));
    a = vec3(1.04, 1.0, 0.94)*(0.66 + 0.6*vnoise(uv + 0.05*fbm(uv, 4.0, 3), vec2(48.0, 3.0)))*(0.82 + 0.36*plank)*(0.5 + 0.5*smoothstep(0.0, 0.3, h)); }
  else if (layer == 5) a = vec3(0.82 + 0.3*fbm(uv, 4.0, 4) + 0.1*sin(uv.x*301.59)*sin(uv.y*301.59));
  else if (layer == 6) a = vec3(0.82 + 0.36*fbm(uv, 10.0, 4));
  else if (layer == 7) { vec2 p = bricks(uv); float id = hash(mod(floor(p), vec2(4.0, 8.0)));
    a = mix(vec3(1.35, 1.75, 1.9), vec3(0.78 + 0.45*id, 0.85 + 0.3*id, 0.85 + 0.25*id), step(0.4, h))*(0.86 + 0.28*fbm(uv, 24.0, 3)); }
  else if (layer == 8) { float peel = smoothstep(0.62, 0.64, fbm(uv, 4.0, 5));
    a = mix(vec3(0.95 + 0.12*fbm(uv, 24.0, 3)), vec3(0.74, 0.66, 0.6), peel)*(1.0 - 0.28*smoothstep(0.5, 0.85, fbm(vec2(uv.x, uv.y*0.25), 16.0, 3))); }
  else if (layer == 9) a = vec3(0.6 + 0.75*h)*(0.85 + 0.3*fbm(uv, 3.0, 3))*mix(vec3(1.0), vec3(1.08, 0.97, 0.88), fbm(uv, 7.0, 3));
  else if (layer == 10) a = vec3(0.88 + 0.16*h + 0.22*(hash(floor(uv*256.0)) - 0.5));
  else if (layer == 11) a = vec3(0.79 + 0.34*h + 0.16*(fbm(uv, 4.0, 4) - 0.5));
  else if (layer == 12) a = vec3(0.7 + 0.24*h + 0.14*(fbm(uv, 6.0, 3) - 0.5));
  else if (layer == 13) a = vec3(0.6 + 0.75*h);
  else if (layer == 14) a = mix(vec3(0.66, 0.6, 0.52), vec3(1.34, 1.3, 0.9), smoothstep(0.25, 0.85, h));
  else if (layer == 15) a = vec3(0.94 + 0.12*h);
  else if (layer == 16) a = vec3(0.95 + 0.5*smoothstep(0.55, 0.85, fbm(uv, 5.0, 4)));
  else if (layer == 17) a = vec3(1.0);
  else a = vec3(0.93 + 0.14*vnoise(uv, vec2(90.0, 200.0)));
  gl_FragColor = vec4(clamp(a*0.5, 0.0, 1.0), clamp(h, 0.0, 1.0));
}`;

export class SurfaceTextures {
  constructor(renderer) {
    this.renderer = renderer;
    this.material = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { layer: { value: 0 }, channel: { value: 0 }, texel: { value: 1 / 128 }, slope: { value: 0 } }, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g, this.material);
    this.quad.frustumCulled = false;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.uniforms = { tA: { value: null }, tB: { value: null }, tC: { value: null }, uTile: { value: TILE.slice() }, uDepth: { value: DEPTH.slice() } };
    this.size = 0; this.current = null; this.job = null;
  }

  makeSet(size) {
    const max = this.renderer.capabilities.getMaxAnisotropy();
    const make = (s) => {
      const rt = new THREE.WebGLArrayRenderTarget(s, s, LAYER_COUNT, { depthBuffer: false });
      const t = rt.texture;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
      t.generateMipmaps = true; t.anisotropy = Math.min(max, s > 256 ? 8 : 4);
      return rt;
    };
    return { size, rts: [make(size), make(size), make(Math.max(64, size >> 1))], next: 0 };
  }

  paint(set, layer) {
    const r = this.renderer, u = this.material.uniforms, before = r.getRenderTarget(), auto = r.autoClear;
    r.autoClear = false;
    for (let channel = 0; channel < 3; channel++) {
      u.layer.value = layer; u.channel.value = channel;
      u.texel.value = 1 / Math.max(set.size, 128);
      u.slope.value = DEPTH[layer] / TILE[layer];
      r.setRenderTarget(set.rts[channel], layer);
      r.render(this.quad, this.camera);
    }
    r.autoClear = auto;
    r.setRenderTarget(before);
  }

  use(set) {
    if (this.current) for (const rt of this.current.rts) rt.dispose();
    this.current = set; this.size = set.size;
    const [a, b, c] = set.rts;
    this.uniforms.tA.value = a.texture; this.uniforms.tB.value = b.texture; this.uniforms.tC.value = c.texture;
  }

  // Garante algo utilizável já (128 px) e agenda a resolução pedida.
  request(size) {
    if (!size) return;
    if (!this.current) {
      const set = this.makeSet(Math.min(size, 128));
      for (let i = 0; i < LAYER_COUNT; i++) this.paint(set, i);
      this.use(set);
    }
    if (this.job) { if (this.job.size === size) return; for (const rt of this.job.rts) rt.dispose(); this.job = null; }
    if (size !== this.size) this.job = this.makeSet(size);
  }

  // Streaming: uma camada por quadro; troca tudo de uma vez quando termina. Devolve true enquanto trabalha.
  stream(layers = 1) {
    const job = this.job;
    if (!job) return false;
    for (let i = 0; i < layers && job.next < LAYER_COUNT; i++) this.paint(job, job.next++);
    if (job.next >= LAYER_COUNT) { this.job = null; this.use(job); return false; }
    return true;
  }
}
