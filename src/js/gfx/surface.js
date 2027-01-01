// Materiais PBR: injeta no MeshStandardMaterial a leitura das matrizes procedurais (albedo, normal,
// rugosidade, metal, oclusão, emissivo, altura), projeção triplanar, parallax e molhado.
import * as THREE from 'three';
import { LAYER, LAYER_COUNT } from './matmap.js';
import { SurfaceTextures } from './textures.js';

const VERT_PARS = `
attribute float mat;
varying float vMat; varying vec3 vSurf; varying vec3 vSurfN;
#ifdef SURF_OBJECT
  varying mat3 vToView;
#endif
#ifdef SURF_BAKE
  attribute float bake; varying float vBake;
#endif`;
const VERT = `
{
  vec4 sp = vec4(transformed, 1.0); vec3 sn = objectNormal;
  #ifdef USE_INSTANCING
    sp = instanceMatrix*sp; sn = mat3(instanceMatrix)*sn;
  #endif
  #ifdef SURF_OBJECT
    vToView = normalMatrix;
  #else
    sp = modelMatrix*sp; sn = mat3(modelMatrix)*sn;
  #endif
  vSurf = sp.xyz; vSurfN = sn; vMat = mat;
  #ifdef SURF_BAKE
    vBake = bake;
  #endif
}`;

const FRAG_PARS = `
precision highp sampler2DArray;
uniform sampler2DArray tA, tB, tC;
uniform float uTile[${LAYER_COUNT}], uDepth[${LAYER_COUNT}];
uniform float uLayer, uWet, uSnow, uAsh, uGlow, uRefl;
varying float vMat; varying vec3 vSurf; varying vec3 vSurfN;
#ifdef SURF_OBJECT
  varying mat3 vToView;
#endif
#ifdef SURF_BAKE
  varying float vBake;
#endif
#ifdef SURF_TERRAIN
  uniform sampler2D tSplat;
#endif
vec4 sA, sB, sC; vec3 sPerturb; float sPuddle = 0.0, sSnow = 0.0, sAsh = 0.0;

void sampleLayer(float L, vec2 uv, vec2 dx, vec2 dy, out vec4 a, out vec4 b, out vec4 c){
  vec3 q = vec3(uv, L);
  a = textureGrad(tA, q, dx, dy); b = textureGrad(tB, q, dx, dy); c = textureGrad(tC, q, dx, dy);
}
#ifdef POM_STEPS
vec2 parallax(float L, vec2 uv, vec2 dx, vec2 dy, vec3 vt, float depth, float fade){
  if (fade <= 0.0) return uv;
  vec2 delta = -vt.xy/max(vt.z, 0.3)*depth*fade/float(POM_STEPS), cur = uv;
  float step_ = 1.0/float(POM_STEPS), ray = 0.0, d = 1.0 - textureGrad(tA, vec3(cur, L), dx, dy).a, prev = d;
  for (int i = 0; i < POM_STEPS; i++) {
    if (ray >= d) break;
    cur += delta; ray += step_; prev = d;
    d = 1.0 - textureGrad(tA, vec3(cur, L), dx, dy).a;
  }
  float after = d - ray, before = prev - ray + step_;
  float w = clamp(after/(after - before - 1e-5), 0.0, 1.0);
  return mix(cur, cur - delta, w);
}
#endif
// Uma face da projeção: 0 = plano YZ, 1 = XZ, 2 = XY. Acumula em sA/sB/sC/sPerturb com peso w.
void face(int axis, float L, vec3 p, vec3 dpx, vec3 dpy, float w, vec3 view, float fade){
  vec2 uv = axis == 0 ? p.zy : axis == 1 ? p.xz : p.xy;
  vec2 dx = axis == 0 ? dpx.zy : axis == 1 ? dpx.xz : dpx.xy;
  vec2 dy = axis == 0 ? dpy.zy : axis == 1 ? dpy.xz : dpy.xy;
#ifdef POM_STEPS
  if (w > 0.5) {
    vec3 vt = axis == 0 ? vec3(view.z, view.y, abs(view.x)) : axis == 1 ? vec3(view.x, view.z, abs(view.y)) : vec3(view.x, view.y, abs(view.z));
    int li = int(L + 0.5);
    uv = parallax(L, uv, dx, dy, vt, uDepth[li]/uTile[li], fade);
  }
#endif
  vec4 a, b, c;
  sampleLayer(L, uv, dx, dy, a, b, c);
  sA += a*w; sB += b*w; sC += c*w;
  vec2 t = b.xy*2.0 - 1.0;
  sPerturb += (axis == 0 ? vec3(0.0, t.y, t.x) : axis == 1 ? vec3(t.x, 0.0, t.y) : vec3(t.x, t.y, 0.0))*w;
}
void project(float L, vec3 pos, vec3 n, vec3 view, float fade){
  int li = int(L + 0.5);
  vec3 p = pos/uTile[li], dpx = dFdx(p), dpy = dFdy(p), a = abs(n);
  sA = vec4(0.0); sB = vec4(0.0); sC = vec4(0.0); sPerturb = vec3(0.0);
#ifdef TRIPLANAR
  vec3 w = a*a; w *= w; w /= (w.x + w.y + w.z);
  if (w.x > 0.02) face(0, L, p, dpx, dpy, w.x, view, fade);
  if (w.y > 0.02) face(1, L, p, dpx, dpy, w.y, view, fade);
  if (w.z > 0.02) face(2, L, p, dpx, dpy, w.z, view, fade);
  float total = (w.x > 0.02 ? w.x : 0.0) + (w.y > 0.02 ? w.y : 0.0) + (w.z > 0.02 ? w.z : 0.0);
  sA /= total; sB /= total; sC /= total; sPerturb /= total;
#else
  int axis = a.x > a.y && a.x > a.z ? 0 : a.y > a.z ? 1 : 2;
  face(axis, L, p, dpx, dpy, 1.0, view, fade);
#endif
}
#ifdef SURF_TERRAIN
// Mistura de solos por altura: a camada de cima aparece primeiro nas frestas da de baixo.
void blendIn(float L, vec3 pos, vec3 n, float amount, int axis){
  if (amount <= 0.02) return;
  int li = int(L + 0.5);
  vec3 p = pos/uTile[li];
  vec2 uv = axis == 1 ? p.xz : axis == 0 ? p.zy : p.xy;
  vec4 a, b, c;
  sampleLayer(L, uv, dFdx(uv), dFdy(uv), a, b, c);
  float k = smoothstep(-0.18, 0.18, amount - 0.5 + (a.a - sA.a)*0.35);
  if (amount >= 0.98) k = 1.0;
  vec2 t = b.xy*2.0 - 1.0;
  vec3 pert = axis == 1 ? vec3(t.x, 0.0, t.y) : axis == 0 ? vec3(0.0, t.y, t.x) : vec3(t.x, t.y, 0.0);
  sA = mix(sA, a, k); sB = mix(sB, b, k); sC = mix(sC, c, k); sPerturb = mix(sPerturb, pert, k);
}
#endif`;

const SAMPLE = `
{
  float face_ = gl_FrontFacing ? 1.0 : -1.0;
  vec3 n = normalize(vSurfN)*face_;
  #ifdef SURF_OBJECT
    vec3 view = vec3(0.0, 1.0, 0.0); float fade = 0.0;
  #else
    vec3 toEye = cameraPosition - vSurf;
    float eyeDist = length(toEye);
    vec3 view = toEye/eyeDist; float fade = 1.0 - smoothstep(12.0, 24.0, eyeDist);
  #endif
  #ifdef SURF_TERRAIN
    vec4 splat = texture2D(tSplat, vMapUv);
    float patchN = textureGrad(tA, vec3(vSurf.xz/47.0, ${LAYER.sand}.0), dFdx(vSurf.xz/47.0), dFdy(vSurf.xz/47.0)).a;
    float macro = textureGrad(tA, vec3(vSurf.xz/139.0, ${LAYER.rock}.0), dFdx(vSurf.xz/139.0), dFdy(vSurf.xz/139.0)).a;
    project(${LAYER.soil}.0, vSurf, vec3(0.0, 1.0, 0.0), view, fade);
    #ifdef TRIPLANAR
      blendIn(${LAYER.sand}.0, vSurf, n, smoothstep(0.32, 0.72, patchN), 1);
    #endif
    float steep = smoothstep(0.91, 0.68, n.y);
    float snow = smoothstep(62.0, 90.0, vSurf.y)*(1.0 - steep*0.7);
    // Uma cobertura de bioma por ponto (a mais forte), depois rocha nas encostas e a estrada.
    float over = ${LAYER.grass}.0, amount = splat.g;
    if (splat.b > amount) { over = ${LAYER.salt}.0; amount = splat.b; }
    if (splat.r > amount) { over = ${LAYER.basalt}.0; amount = splat.r; }
    if (snow > amount) { over = ${LAYER.snow}.0; amount = snow; }
    blendIn(over, vSurf, n, amount*(1.0 - splat.a*0.85), 1);
    blendIn(${LAYER.rock}.0, vSurf, n, steep, abs(n.x) > abs(n.z) ? 0 : 2);
    blendIn(${LAYER.sand}.0, vSurf*vec3(1.6, 1.0, 1.6), n, splat.a*0.75, 1);
    sPerturb *= 1.0 - splat.a*0.45;
    diffuseColor.rgb *= sA.rgb*2.0*(0.82 + 0.36*macro);
    float up = smoothstep(0.82, 0.98, n.y);
    float wetNoise = textureGrad(tA, vec3(vSurf.xz/23.0, ${LAYER.soil}.0), dFdx(vSurf.xz/23.0), dFdy(vSurf.xz/23.0)).a;
    sPuddle = uWet*up*smoothstep(0.52, 0.3, wetNoise*0.6 + sA.a*0.4);
  #else
    float L = uLayer >= 0.0 ? uLayer : floor(vMat + 0.5);
    project(L, vSurf, n, view, fade);
    diffuseColor.rgb *= sA.rgb*2.0;
    #ifdef SURF_OBJECT
      sPuddle = 0.0;
    #else
      sPuddle = uWet*smoothstep(0.75, 0.97, n.y)*smoothstep(0.62, 0.42, sA.a);
    #endif
  #endif
  diffuseColor.rgb *= 1.0 - uWet*0.34*(1.0 - sC.r) - sPuddle*0.2;
  // Neve e cinza assentam no que olha para cima, primeiro nas partes altas do relevo.
  if (uSnow + uAsh > 0.001) {
    // A neve cobre as frestas; a cinza ainda deixa o desenho do chão aparecer.
    float lie = smoothstep(0.55, 0.95, n.y + (sA.a - 0.5)*mix(0.55, 0.15, uSnow));
    sSnow = uSnow*lie; sAsh = uAsh*lie*(1.0 - sSnow);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.84, 0.92), sSnow*0.92);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.11, 0.105, 0.1), sAsh*0.72);
  }
}`;

function inject(material, shared, own) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shared, own);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>${VERT_PARS}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>${VERT}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>${FRAG_PARS}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${SAMPLE}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(sB.b*roughness, 0.05, 1.0);
        roughnessFactor = mix(roughnessFactor, roughnessFactor*0.55, uWet);
        roughnessFactor = mix(roughnessFactor, 0.06, sPuddle);
        roughnessFactor = mix(roughnessFactor, 0.82, max(sSnow, sAsh));`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(metalness + sC.r*(1.0 - sPuddle), 0.0, 1.0)*(1.0 - max(sSnow, sAsh));')
      .replace('#include <normal_fragment_maps>', `
        #ifdef SURF_OBJECT
          normal = normalize(normal + vToView*sPerturb*(gl_FrontFacing ? 1.0 : -1.0));
        #else
          normal = normalize(normal + mat3(viewMatrix)*sPerturb*(1.0 - sPuddle)*(1.0 - sSnow*0.85));
        #endif`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb*sC.g*uGlow;')
      .replace('#include <aomap_fragment>', `
        float surfAO = mix(1.0, sB.a, 0.85*(1.0 - sSnow*0.85));
        #ifdef SURF_BAKE
          surfAO *= vBake;
        #endif
        reflectedLight.indirectDiffuse *= surfAO;
        reflectedLight.indirectSpecular *= surfAO;
        reflectedLight.directDiffuse *= mix(1.0, surfAO, 0.3);`)
      // Refletividade vai no alfa para os reflexos em tela (só no caminho HDR com SSR).
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
        #ifdef SURF_SSR
          float gloss = 1.0 - roughnessFactor;
          gl_FragColor.a = 1.0 - clamp(sPuddle*0.75 + gloss*gloss*gloss*uRefl, 0.0, 0.9);
        #endif`);
  };
  material.customProgramCacheKey = () => 'surf';
}

export function createSurfaces(renderer) {
  const textures = new SurfaceTextures(renderer);
  const shared = { ...textures.uniforms, uWet: { value: 0 }, uSnow: { value: 0 }, uAsh: { value: 0 }, uGlow: { value: 1 } };
  const made = [];
  let options = {};

  const defines = (base) => {
    const d = { STANDARD: '', ...base };
    if (options.triplanar) d.TRIPLANAR = '';
    if (options.pom) d.POM_STEPS = options.pom;
    if (options.ssr) d.SURF_SSR = '';
    return d;
  };

  // layer: camada fixa (ou -1 para usar o atributo por vértice); object: textura presa ao objeto.
  function make(params, { layer = -1, object = false, bake = false, terrain = null, refl = 0.5 } = {}) {
    const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, ...params });
    const base = {};
    if (object) base.SURF_OBJECT = '';
    if (bake) base.SURF_BAKE = '';
    if (terrain) base.SURF_TERRAIN = '';
    const own = { uLayer: { value: layer }, uRefl: { value: refl } };
    if (terrain) own.tSplat = { value: terrain };
    inject(m, shared, own);
    m.userData.surface = base;
    m.defines = defines(base);
    made.push(m);
    return m;
  }

  return {
    textures, shared, make,
    // Aplica o nível: recompila os materiais e pede a resolução de textura.
    configure(q) {
      options = { triplanar: q.triplanar, pom: q.pom, ssr: q.ssr && q.post };
      for (const m of made) { m.defines = defines(m.userData.surface); m.needsUpdate = true; }
      textures.request(q.tex);
    },
    stream: (n) => textures.stream(n),
  };
}
