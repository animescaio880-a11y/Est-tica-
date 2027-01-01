// Montagem de geometrias com cor por vértice, para mesclar tudo em poucas chamadas de desenho.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { materialFor } from '../gfx/matmap.js';

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

export function part(geo, color, p = [0, 0, 0], r = [0, 0, 0], s = [1, 1, 1]) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  g.applyMatrix4(m4.compose(new THREE.Vector3(...p), q.setFromEuler(e.set(...r)), new THREE.Vector3(...s)));
  c.set(color);
  const n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  // Identificador do material PBR, escolhido pela cor da peça.
  g.setAttribute('mat', new THREE.BufferAttribute(new Float32Array(n).fill(materialFor(color)), 1));
  g.clearGroups();
  return g;
}
export const box = (w, h, d, color, p, r) => part(new THREE.BoxGeometry(w, h, d), color, p, r);
export const rbox = (w, h, d, rad, color, p, r) => part(new RoundedBoxGeometry(w, h, d, 2, rad), color, p, r);
export const cyl = (rt, rb, h, color, p, r, seg = 12) => part(new THREE.CylinderGeometry(rt, rb, h, seg), color, p, r);
export function beam(a, b, rad, color, seg = 5) {
  const va = new THREE.Vector3(...a), vb = new THREE.Vector3(...b), d = vb.clone().sub(va);
  const g = new THREE.CylinderGeometry(rad, rad, d.length(), seg, 1, true);
  g.applyMatrix4(new THREE.Matrix4().compose(va.add(vb).multiplyScalar(0.5), q.setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1)));
  return part(g, color);
}
export const merge = (list) => mergeGeometries(list, false);
