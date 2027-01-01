// Otimização de construções: LOD (sem os detalhes miúdos de longe), oclusão por morros e sombra só
// perto. As duas funções de cálculo são puras.

// Índice sem as peças menores que minSize. Peças são partes do modelo que não dividem vértices.
export function bigParts(positions, index, minSize = 1.2) {
  const n = positions.length / 3, parent = new Int32Array(n);
  for (let i = 0; i < n; i++) parent[i] = i;
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  for (let t = 0; t < index.length; t += 3) {
    const a = find(index[t]);
    parent[find(index[t + 1])] = a;
    parent[find(index[t + 2])] = a;
  }
  const box = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    let b = box.get(r);
    if (!b) box.set(r, (b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]));
    for (let k = 0; k < 3; k++) { const v = positions[i * 3 + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
  }
  const out = [];
  for (let t = 0; t < index.length; t += 3) {
    const b = box.get(find(index[t]));
    if (Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) >= minSize) out.push(index[t], index[t + 1], index[t + 2]);
  }
  return out;
}

// Há morro tapando a linha da câmera até o ponto?
export function behindHill(eye, x, y, z, heightAt, margin = 0.5) {
  const dx = x - eye.x, dz = z - eye.z, d = Math.hypot(dx, dz);
  if (d < 90) return false;
  const steps = Math.min(48, Math.ceil(d / 12));
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (t * d < 12 || (1 - t) * d < 18) continue;
    if (heightAt(eye.x + dx * t, eye.z + dz * t) > eye.y + (y - eye.y) * t + margin) return true;
  }
  return false;
}

// Some só se o topo e os dois lados do conjunto estiverem tapados.
export function occluded(eye, item, heightAt) {
  const dx = item.cx - eye.x, dz = item.cz - eye.z, d = Math.hypot(dx, dz) || 1;
  const sx = (-dz / d) * item.radius, sz = (dx / d) * item.radius;
  return behindHill(eye, item.cx, item.top, item.cz, heightAt) &&
    behindHill(eye, item.cx + sx, item.top, item.cz + sz, heightAt) &&
    behindHill(eye, item.cx - sx, item.top, item.cz - sz, heightAt);
}

export class Culler {
  // meshes: construções paradas (geometria já em coordenadas finais ou com matriz fixa).
  constructor(THREE, meshes, heightAt) {
    this.heightAt = heightAt;
    this.frame = 0;
    this.items = meshes.map((mesh) => {
      const geo = mesh.geometry;
      geo.computeBoundingBox();
      mesh.updateMatrixWorld(true);
      const box = geo.boundingBox.clone().applyMatrix4(mesh.matrixWorld);
      const item = { mesh, full: geo, low: null, cx: (box.min.x + box.max.x) / 2, cz: (box.min.z + box.max.z) / 2, top: box.max.y, radius: Math.hypot(box.max.x - box.min.x, box.max.z - box.min.z) / 2, hidden: false, cast: mesh.castShadow };
      if (geo.index) {
        const kept = bigParts(geo.attributes.position.array, geo.index.array);
        if (kept.length && kept.length < geo.index.count * 0.92) {
          const low = new THREE.BufferGeometry();
          for (const [name, attr] of Object.entries(geo.attributes)) low.setAttribute(name, attr);
          low.setIndex(kept);
          low.boundingBox = geo.boundingBox; low.boundingSphere = geo.boundingSphere;
          if (!low.boundingSphere) low.computeBoundingSphere();
          item.low = low;
        }
      }
      return item;
    });
    this.stats = { hidden: 0, low: 0 };
  }

  // Depois das regras de distância de cada dono: só esconde mais, nunca mostra o que já estava oculto.
  update(eye, lodDistance, shadowDistance) {
    const check = this.frame++ % 12 === 0;
    let hidden = 0, low = 0;
    for (const it of this.items) {
      const d = Math.hypot(it.cx - eye.x, it.cz - eye.z) - it.radius;
      if (check) it.hidden = occluded(eye, it, this.heightAt);
      if (it.hidden) { it.mesh.visible = false; hidden++; continue; }
      const far = it.low && d > lodDistance;
      // A geometria original pode ter sido trocada por quem recozinhou a luz: só alterna entre as duas.
      it.mesh.geometry = far ? it.low : it.full;
      it.mesh.castShadow = it.cast && d < shadowDistance;
      if (far) low++;
    }
    this.stats.hidden = hidden; this.stats.low = low;
  }
}
