// Liga os materiais PBR à cena já montada: cada malha guarda a versão simples (Baixo) e a completa.
import * as THREE from 'three';
import { LAYER } from './matmap.js';
import { addAtmosphere } from '../world/atmosphere.js';

// Vento nos arbustos e no capim: a ponta balança, a base fica presa. Ruído por posição evita uníssono.
function windify(material, wind) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, wind);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime, uWind;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 at = instanceMatrix[3].xz;
          float gust = 0.6 + 0.4*sin(at.x*0.045 + uTime*0.7)*sin(at.y*0.06 - uTime*0.5);
          float sway = (sin(uTime*2.1 + at.x*0.9 + at.y*0.7) + 0.5*sin(uTime*3.7 + at.y*1.9))*0.09*uWind*gust;
          transformed.x += sway*position.y*1.6 + uWind*0.07*position.y*gust;
          transformed.z += sway*position.y*0.7;
        #endif`);
  };
  material.customProgramCacheKey = () => 'wind';
}

export function upgradeScene(scene, surfaces, { terrain, props, truck, splat }) {
  const wind = { uTime: { value: 0 }, uWind: { value: 1 } };
  const swaps = [], cache = new Map(), statics = [];
  const add = (mesh, key, build) => {
    let full = cache.get(key);
    if (!full) { full = build(); if (full) { addAtmosphere(full); cache.set(key, full); } }
    swaps.push([mesh, mesh.material, full]);
  };

  // Vegetação primeiro: as duas versões precisam do vento.
  const plants = [props.kinds.bush, props.grass];
  const leafy = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0 });
  windify(leafy, wind);
  for (const mesh of plants) {
    const simple = new THREE.MeshLambertMaterial({ vertexColors: true });
    windify(simple, wind);
    addAtmosphere(simple);
    mesh.material = simple;
    add(mesh, 'leafy', () => leafy);
  }
  add(props.kinds.boulder, 'rock', () => surfaces.make({ flatShading: true }, { layer: LAYER.rock, refl: 0.3 }));
  add(props.kinds.rock, 'rock', () => null);
  add(props.kinds.tree, 'tree', () => surfaces.make({ vertexColors: true }, { layer: LAYER.wood, refl: 0.2 }));

  const data = new THREE.DataTexture(splat.data, splat.size, splat.size);
  data.magFilter = THREE.LinearFilter; data.minFilter = THREE.LinearMipmapLinearFilter; data.generateMipmaps = true; data.needsUpdate = true;
  const ground = terrain.material;
  const full = surfaces.make({ map: ground.map }, { terrain: data, refl: 0.35 });
  addAtmosphere(full);
  for (const chunk of terrain.chunks) for (const mesh of chunk.lods) swaps.push([mesh, ground, full]);

  // Construções, locais e itens: tudo o que é Lambert com cor por vértice.
  const done = new Set(swaps.map(([mesh]) => mesh));
  scene.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || o.isInstancedMesh || done.has(o) || !m?.isMeshLambertMaterial || !m.vertexColors || m.map || !o.geometry.attributes.mat) return;
    const inTruck = (() => { for (let p = o; p; p = p.parent) if (p === truck.root) return true; return false; })();
    // Construções grandes e paradas recebem luz cozida (atributo começa em 1 = aberto).
    const bake = !inTruck && o.geometry.attributes.position.count > 600;
    if (bake) {
      o.geometry.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(o.geometry.attributes.position.count).fill(1), 1));
      o.geometry.computeBoundingSphere();
      statics.push(o);
    }
    add(o, `${m.uuid}:${inTruck}:${bake}`, () => surfaces.make({ vertexColors: true, side: m.side }, { object: inTruck, bake, refl: 0.45 }));
  });

  // Caminhonete: mesmos parâmetros, com textura presa ao próprio carro.
  const BY_COLOR = { 0x5d7060: [LAYER.paint, 0.2, 0.85], 0x0a1014: [LAYER.glass, 0.6, 1], 0xb8bcc0: [LAYER.steel, 0.3, 0.9] };
  truck.root.traverse((o) => {
    const m = o.material;
    if (!o.isMesh || !m?.isMeshStandardMaterial || done.has(o) || swaps.some(([x]) => x === o)) return;
    const spec = !m.vertexColors && BY_COLOR[m.color.getHex()];
    add(o, `truck:${m.uuid}`, () => surfaces.make(
      { color: m.color, vertexColors: m.vertexColors, metalness: spec ? spec[1] : m.metalness * 0.6, roughness: spec ? spec[2] : 1 },
      { layer: spec ? spec[0] : -1, object: true, refl: 0.9 }));
  });

  // A rocha miúda reaproveita o material da rocha grande.
  for (const swap of swaps) swap[2] ||= cache.get('rock');

  return {
    wind, statics,
    apply(q) {
      for (const [mesh, simple, pbr] of swaps) mesh.material = q.pbr ? pbr : simple;
    },
    materials: () => swaps.map((s) => s[2]),
  };
}
