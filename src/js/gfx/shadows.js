// Sombras em cascata para um único sol, sem duplicar a luz: a primeira luz direcional ilumina e usa a
// cascata mais fina que cobre o ponto; as demais (apagadas) só existem para desenhar os mapas maiores.
// No Ultra (raio >= 5) a cascata próxima usa PCSS: sombra nítida no contato e suave longe.
import * as THREE from 'three';

const FUNCS = `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
float cascadeWeight(vec4 c){
  vec3 p = c.xyz/c.w;
  vec2 d = abs(p.xy - 0.5)*2.0;
  return (p.z >= 0.0 && p.z <= 1.0) ? 1.0 - smoothstep(0.86, 0.98, max(d.x, d.y)) : 0.0;
}
float softShadow(sampler2D map, vec2 size, float bias, vec4 c){
  vec3 p = c.xyz/c.w; p.z += bias;
  float a = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))*6.2831;
  float blocker = 0.0, n = 0.0;
  for (int i = 0; i < 10; i++) {
    float r = sqrt((float(i) + 0.5)/10.0)*9.0, t = a + float(i)*2.39996;
    float d = unpackRGBAToDepth(texture2D(map, p.xy + vec2(cos(t), sin(t))*r/size));
    if (d < p.z) { blocker += d; n += 1.0; }
  }
  if (n < 0.5) return 1.0;
  float radius = clamp((p.z - blocker/n)*520.0, 1.0, 9.0), lit = 0.0;
  for (int i = 0; i < 16; i++) {
    float r = sqrt((float(i) + 0.5)/16.0)*radius, t = a + float(i)*2.39996;
    lit += texture2DCompare(map, p.xy + vec2(cos(t), sin(t))*r/size, p.z);
  }
  return lit/16.0;
}
float sunShadow(){
  float left = 1.0, sum = 0.0, w = cascadeWeight(vDirectionalShadowCoord[0]);
  DirectionalLightShadow s = directionalLightShadows[0];
  if (w > 0.0) {
    float v = s.shadowRadius >= 5.0 ? softShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowBias, vDirectionalShadowCoord[0])
      : getShadow(directionalShadowMap[0], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[0]);
    sum += w*v; left -= w;
  }
  #if NUM_DIR_LIGHT_SHADOWS > 1
  if (left > 0.001) {
    w = cascadeWeight(vDirectionalShadowCoord[1]);
    s = directionalLightShadows[1];
    if (w > 0.0) { sum += left*w*getShadow(directionalShadowMap[1], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[1]); left *= 1.0 - w; }
  }
  #endif
  #if NUM_DIR_LIGHT_SHADOWS > 2
  if (left > 0.001) {
    w = cascadeWeight(vDirectionalShadowCoord[2]);
    s = directionalLightShadows[2];
    if (w > 0.0) { sum += left*w*getShadow(directionalShadowMap[2], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[2]); left *= 1.0 - w; }
  }
  #endif
  return sum + left;
}
#endif`;

let installed = false;
export function installCascades() {
  if (installed) return;
  installed = true;
  const chunk = THREE.ShaderChunk;
  chunk.shadowmap_pars_fragment += FUNCS;
  const begin = chunk.lights_fragment_begin;
  const start = begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  const end = begin.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  if (start < 0 || end < 0) throw new Error('trecho de luz direcional não encontrado');
  chunk.lights_fragment_begin = `${begin.slice(0, start)}#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight = directionalLights[ 0 ];
  getDirectionalLightInfo( directionalLight, directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
    if ( directLight.visible && receiveShadow ) directLight.color *= sunShadow();
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif

${begin.slice(end)}`;
}

// Meia-largura (m) de cada cascata, conforme a quantidade.
export const SPANS = { 1: [38], 2: [30, 130], 3: [24, 80, 300] };

export class Cascades {
  constructor(scene, sun) {
    this.lights = [sun];
    for (let i = 1; i < 3; i++) {
      const l = new THREE.DirectionalLight(0x000000, 0);
      l.userData.cascade = i;
      this.lights.push(l);
    }
    this.scene = scene;
    this.spans = SPANS[1];
    this.right = new THREE.Vector3(); this.up = new THREE.Vector3(); this.center = new THREE.Vector3(); this.ahead = new THREE.Vector3();
  }
  configure(q) {
    this.spans = SPANS[Math.max(1, q.cascades)];
    this.lights.forEach((l, i) => {
      const on = i < q.cascades && q.shadow > 0;
      if (i) { if (on) this.scene.add(l, l.target); else { this.scene.remove(l, l.target); } }
      l.castShadow = on;
      if (!on) return;
      const sh = l.shadow, size = i === 0 || q.pcss ? q.shadow : q.shadow / 2, span = this.spans[i];
      sh.mapSize.set(size, size);
      Object.assign(sh.camera, { left: -span, right: span, top: span, bottom: -span, near: 10, far: 700 });
      sh.camera.updateProjectionMatrix();
      sh.bias = -0.00022 * (1 + i); sh.normalBias = 0.05 + i * 0.12;
      sh.radius = i === 0 ? (q.pcss ? 6 : 2) : 1.5;
      sh.map?.dispose(); sh.map = null;
    });
  }
  // Centraliza cada cascata um pouco à frente do olhar e prende ao passo do texel (sem tremor).
  update(sunDir, focus, camera) {
    camera.getWorldDirection(this.ahead); this.ahead.y = 0; this.ahead.normalize();
    this.right.set(0, 1, 0).cross(sunDir).normalize();
    this.up.copy(sunDir).cross(this.right).normalize();
    this.lights.forEach((l, i) => {
      if (i && !l.castShadow) return;
      const span = this.spans[i] || this.spans[0], texel = (span * 2) / (l.shadow.mapSize.x || 1024);
      this.center.copy(focus).addScaledVector(this.ahead, span * 0.45);
      const x = this.center.dot(this.right), y = this.center.dot(this.up);
      this.center.addScaledVector(this.right, Math.round(x / texel) * texel - x).addScaledVector(this.up, Math.round(y / texel) * texel - y);
      l.target.position.copy(this.center);
      l.position.copy(this.center).addScaledVector(sunDir, 320);
      l.target.updateMatrixWorld();
    });
  }
}
