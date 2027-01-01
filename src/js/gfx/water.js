// Água da represa: ondulação e anéis de chuva calculados no sombreador, margem com espuma e, no Alto
// e no Ultra, reflexo planar (a cena desenhada de novo, espelhada, em meia resolução).
import * as THREE from 'three';
import { LAKE, shore } from '../world/lake.js';
import { heightAt } from '../world/map.js';

// Leque de anéis com o contorno da margem; "depth" diz a lâmina d'água em cada vértice.
function lakeGeometry(rings = 22, sides = 96) {
  const pos = [], depth = [], idx = [];
  const add = (x, z) => { pos.push(x, 0, z); depth.push(LAKE.level - heightAt(LAKE.x + x, LAKE.z + z)); };
  add(0, 0);
  for (let r = 1; r <= rings; r++)
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2, d = (r / rings) * LAKE.r * shore(a) * 1.12;
      add(Math.cos(a) * d, Math.sin(a) * d);
    }
  const at = (r, s) => 1 + (r - 1) * sides + (s % sides);
  for (let s = 0; s < sides; s++) idx.push(0, at(1, s + 1), at(1, s));
  for (let r = 1; r < rings; r++)
    for (let s = 0; s < sides; s++) idx.push(at(r, s), at(r + 1, s + 1), at(r + 1, s), at(r, s), at(r, s + 1), at(r + 1, s + 1));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(idx);
  return g;
}

const FRAG_PARS = `
uniform float uTime, uWind, uRain, uPlanar;
uniform sampler2D tReflect;
varying vec3 vWater; varying float vDepth; varying vec4 vRefl;
// Sem sin(): em GPU de celular o seno de números grandes perde precisão e o ruído vira blocos.
float wHash(vec2 p){ vec3 q = fract(vec3(p.xyx)*0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y)*q.z); }
float wNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0 - 2.0*f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), f.x), mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float waves(vec2 p){
  float t = uTime*(0.5 + uWind*0.25);
  return wNoise(p*0.55 + vec2(t*0.7, t*0.3))*0.55 + wNoise(p*1.5 - vec2(t*0.5, t*0.9))*0.3 + wNoise(p*3.7 + vec2(-t*1.3, t*0.8))*0.15;
}
// Anéis de chuva: uma gota por célula, em tempos diferentes.
vec2 rings(vec2 p){
  vec2 cell = floor(p), g = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = cell + vec2(float(i), float(j));
    float h = wHash(c), age = fract(uTime*1.1 + h);
    vec2 d = p - c - vec2(wHash(c + 3.1), wHash(c + 7.7));
    float r = length(d), w = (r - age*0.9)*18.0;
    g += d/max(r, 1e-3)*sin(w)*exp(-w*w*0.12)*(1.0 - age);
  }
  return g;
}
vec2 slope(vec2 p){
  float e = 0.12, h = waves(p);
  vec2 g = vec2(waves(p + vec2(e, 0.0)) - h, waves(p + vec2(0.0, e)) - h)/e*(0.05 + uWind*0.045);
  if (uRain > 0.02) g += rings(p*1.6)*0.22*uRain;
  return g;
}`;

export class Water {
  constructor(scene) {
    this.uniforms = { uTime: { value: 0 }, uWind: { value: 1 }, uRain: { value: 0 }, uPlanar: { value: 0 }, tReflect: { value: null }, uReflMatrix: { value: new THREE.Matrix4() } };
    const m = new THREE.MeshStandardMaterial({ color: 0x1d3330, roughness: 0.13, metalness: 0, transparent: true });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float depth; uniform mat4 uReflMatrix; varying vec3 vWater; varying float vDepth; varying vec4 vRefl;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 wp = modelMatrix*vec4(transformed, 1.0); vWater = wp.xyz; vDepth = depth; vRefl = uReflMatrix*wp;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>${FRAG_PARS}`)
        .replace('#include <normal_fragment_maps>', `
          // De longe as ondas achatam: sem isso viram granulado.
          vec2 wg = slope(vWater.xz)/(1.0 + length(vViewPosition)*0.02);
          normal = normalize(mat3(viewMatrix)*vec3(-wg.x, 1.0, -wg.y));`)
        .replace('#include <opaque_fragment>', `
          float fres = 0.02 + 0.98*pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 5.0);
          if (uPlanar > 0.5) {
            // Espelho puxado para o frio e com peso acima do físico: de tarde as serras são marrons
            // e, só com Fresnel, a água se confundia com a areia.
            vec2 ruv = vRefl.xy/vRefl.w + wg*0.06;
            vec3 mirror = texture2D(tReflect, ruv).rgb*vec3(0.74, 0.9, 1.04);
            outgoingLight = mix(outgoingLight, mirror, clamp(fres*1.3 + 0.3, 0.0, 0.92));
          }
          // Raso deixa ver o fundo; a beirada junta espuma.
          float body = smoothstep(0.0, 0.9, vDepth);
          float foam = (1.0 - smoothstep(0.02, 0.22, vDepth))*smoothstep(0.35, 0.7, wNoise(vWater.xz*2.3 + uTime*0.4));
          outgoingLight = mix(outgoingLight, vec3(0.55, 0.57, 0.55)*(0.25 + 0.75*diffuse.g*3.0), foam*0.35);
          diffuseColor.a = clamp(body*0.78 + fres*0.6 + foam*0.3, 0.0, 0.97)*smoothstep(-0.02, 0.06, vDepth);
          #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'water';
    this.material = m;
    this.mesh = new THREE.Mesh(lakeGeometry(), m);
    this.mesh.position.set(LAKE.x, LAKE.level, LAKE.z);
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);

    this.camera = new THREE.PerspectiveCamera();
    this.target = null;
    this.sphere = new THREE.Sphere(this.mesh.position.clone(), LAKE.r * 1.4);
    this.frustum = new THREE.Frustum(); this.matrix = new THREE.Matrix4();
    this.look = new THREE.Vector3(); this.rot = new THREE.Matrix4(); this.eye = new THREE.Vector3();
  }

  configure(q) {
    this.planar = !!q.planar;
    if (!this.planar) { this.target?.dispose(); this.target = null; this.uniforms.uPlanar.value = 0; this.uniforms.tReflect.value = null; }
  }

  update({ time, wind, rain }) {
    const u = this.uniforms;
    u.uTime.value = time % 600; u.uWind.value = wind; u.uRain.value = rain;
  }

  // Desenha o reflexo se a água estiver por perto e à vista. dome: cúpula do céu, que segue a câmera.
  reflect(renderer, scene, camera, size, dome) {
    if (!this.planar) return false;
    camera.updateMatrixWorld();
    const near = camera.position.distanceTo(this.mesh.position) < 260 && camera.position.y > LAKE.level + 0.1;
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (!near || !this.frustum.intersectsSphere(this.sphere)) return false;
    const w = Math.max(64, Math.min(1024, size.x >> 1)), h = Math.max(64, Math.round((w * size.y) / size.x));
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    }
    // Câmera espelhada no plano da água.
    const eye = this.eye.setFromMatrixPosition(camera.matrixWorld), v = this.camera;
    this.rot.extractRotation(camera.matrixWorld);
    this.look.set(0, 0, -1).applyMatrix4(this.rot).add(eye);
    this.look.y = 2 * LAKE.level - this.look.y;
    v.position.set(eye.x, 2 * LAKE.level - eye.y, eye.z);
    v.up.set(0, 1, 0).applyMatrix4(this.rot); v.up.y = -v.up.y;
    v.lookAt(this.look);
    v.updateMatrixWorld();
    v.projectionMatrix.copy(camera.projectionMatrix);
    this.uniforms.uReflMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);

    const before = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate, at = dome.position.clone();
    renderer.shadowMap.autoUpdate = false; this.mesh.visible = false;
    dome.position.copy(v.position); dome.updateMatrixWorld();
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, v);
    renderer.setRenderTarget(before);
    dome.position.copy(at); dome.updateMatrixWorld();
    this.mesh.visible = true; renderer.shadowMap.autoUpdate = shadows;
    this.uniforms.tReflect.value = this.target.texture; this.uniforms.uPlanar.value = 1;
    return true;
  }
}
