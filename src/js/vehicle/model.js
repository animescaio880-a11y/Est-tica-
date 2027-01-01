// Modelo da caminhonete "Mula": carroceria chanfrada, pneus com cravos, rack e faróis.
import * as THREE from 'three';
import { part, box, rbox, cyl, beam, merge } from '../world/geo.js';
import { WHEELS } from './physics.js';

// Perfil lateral (z = comprimento, y = altura) extrudado na largura, com chanfro.
function side(points, width, bevel = 0.08) {
  const s = new THREE.Shape();
  points.forEach(([z, y], i) => s[i ? 'lineTo' : 'moveTo'](z, y));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}
const arch = (cz) => [[cz - 0.62, -0.18], [cz - 0.46, 0.22], [cz - 0.2, 0.36], [cz + 0.2, 0.36], [cz + 0.46, 0.22], [cz + 0.62, -0.18]];

export function buildTruck() {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  body.position.y = -0.3; // encaixa as rodas nas caixas de roda
  const PAINT = 0xffffff, BLACK = 0x17181a, PLASTIC = 0x222326, STEEL = 0x9a9ea3;

  const paint = [
    // Saias e para-lamas acompanhando as caixas de roda.
    part(side([[-2.3, -0.1], ...arch(-1.4), ...arch(1.45), [2.28, -0.12], [2.3, 0.3], [2.12, 0.55], [0.85, 0.66], [-2.34, 0.62]], 1.86), PAINT),
    // Cabine.
    part(side([[-0.82, 0.62], [-0.78, 1.42], [-0.62, 1.52], [0.32, 1.52], [0.52, 1.42], [0.98, 0.64]], 1.78, 0.1), PAINT),
    // Capô elevado.
    rbox(1.3, 0.1, 1.05, 0.04, PAINT, [0, 0.66, 1.5], [0.075, 0, 0]),
    // Laterais da caçamba.
    ...[-0.86, 0.86].map((x) => rbox(0.14, 0.34, 1.42, 0.05, PAINT, [x, 0.76, -1.6])),
    rbox(1.86, 0.34, 0.12, 0.05, PAINT, [0, 0.76, -2.29]),
  ];
  const glass = [
    box(1.56, 0.6, 0.03, 0xffffff, [0, 1.08, 0.765], [-0.54, 0, 0]),
    box(1.5, 0.45, 0.03, 0xffffff, [0, 1.16, -0.82], [0.05, 0, 0]),
    ...[-0.896, 0.896].flatMap((x) => [
      part(side([[-0.02, 0.86], [-0.02, 1.36], [0.36, 1.36], [0.72, 0.86]], 0.014, 0.004), 0xffffff, [x, 0, 0]),
      part(side([[-0.68, 0.86], [-0.66, 1.36], [-0.12, 1.36], [-0.12, 0.86]], 0.014, 0.004), 0xffffff, [x, 0, 0]),
    ]),
  ];
  const trim = [
    rbox(2.02, 0.24, 0.3, 0.07, PLASTIC, [0, -0.02, 2.34]), rbox(1.96, 0.22, 0.24, 0.07, PLASTIC, [0, -0.04, -2.4]),
    box(1.1, 0.3, 0.05, BLACK, [0, 0.33, 2.31]),
    box(1.6, 0.06, 1.3, BLACK, [0, 0.63, -1.62]),
    // Estribos e molduras das caixas de roda.
    ...[-1, 1].flatMap((s) => [
      rbox(0.22, 0.09, 1.55, 0.04, PLASTIC, [s * 0.98, -0.16, 0.02]),
      ...[1.45, -1.4].flatMap((z) => [
        rbox(0.2, 0.09, 0.56, 0.03, PLASTIC, [s * 0.99, 0.43, z]),
        rbox(0.2, 0.09, 0.5, 0.03, PLASTIC, [s * 0.99, 0.22, z + 0.52], [0.72, 0, 0]),
        rbox(0.2, 0.09, 0.5, 0.03, PLASTIC, [s * 0.99, 0.22, z - 0.52], [-0.72, 0, 0]),
      ]),
      box(0.05, 0.02, 0.2, BLACK, [s * 0.935, 0.7, 0.18]), box(0.012, 1.0, 0.02, BLACK, [s * 0.93, 0.5, -0.08]),
      beam([s * 0.9, 0.86, 0.78], [s * 1.08, 0.96, 0.82], 0.025, PLASTIC), rbox(0.08, 0.24, 0.16, 0.03, BLACK, [s * 1.12, 0.98, 0.82]),
    ]),
    // Bagageiro, santantônio e snorkel.
    ...[-0.72, 0.72].flatMap((x) => [beam([x, 1.66, -0.6], [x, 1.66, 0.34], 0.028, BLACK), beam([x, 1.52, -0.6], [x, 1.66, -0.6], 0.025, BLACK), beam([x, 1.52, 0.34], [x, 1.66, 0.34], 0.025, BLACK),
      beam([x, 0.66, -1.12], [x, 1.44, -1.02], 0.055, BLACK, 8), beam([x, 1.44, -1.02], [x, 0.92, -1.7], 0.045, BLACK, 8)]),
    ...[-0.55, -0.25, 0.05, 0.32].map((z) => beam([-0.72, 1.66, z], [0.72, 1.66, z], 0.022, BLACK)),
    beam([-0.72, 1.44, -1.02], [0.72, 1.44, -1.02], 0.055, BLACK, 8),
    beam([0.95, 0.5, 1.0], [0.95, 1.55, 0.6], 0.055, BLACK, 8), rbox(0.14, 0.16, 0.22, 0.04, BLACK, [0.95, 1.62, 0.6]),
    // Barra de luzes, antena e estepe.
    rbox(1.2, 0.11, 0.12, 0.03, BLACK, [0, 1.73, 0.4]), beam([-0.8, 0.7, 0.9], [-0.86, 2.3, 0.72], 0.008, BLACK),
    cyl(0.44, 0.44, 0.28, BLACK, [0, 0.82, -1.66], [0.06, 0, 0], 20), cyl(0.2, 0.2, 0.3, STEEL, [0, 0.82, -1.66], [0.06, 0, 0], 10),
    box(0.55, 0.36, 0.3, 0x5a3b22, [-0.52, 0.86, -2.02]), box(0.26, 0.42, 0.34, 0x7a2a20, [0.6, 0.88, -2.02]),
  ];
  const metal = [
    ...[0.22, 0.31, 0.4].map((y) => box(1.12, 0.028, 0.03, STEEL, [0, y, 2.345])),
    beam([-0.7, 0.0, 2.52], [0.7, 0.0, 2.52], 0.045, STEEL, 8),
    beam([-0.62, -0.1, 2.46], [-0.55, 0.36, 2.52], 0.04, STEEL, 8), beam([0.62, -0.1, 2.46], [0.55, 0.36, 2.52], 0.04, STEEL, 8),
    beam([-0.55, 0.36, 2.52], [0.55, 0.36, 2.52], 0.04, STEEL, 8),
    cyl(0.07, 0.07, 0.3, STEEL, [-0.6, -0.17, -2.42], [Math.PI / 2, 0, 0], 10),
    box(1.5, 0.06, 0.5, STEEL, [0, -0.22, 2.12], [-0.35, 0, 0]),
  ];
  const headGeo = [-0.7, 0.7].map((x) => rbox(0.32, 0.16, 0.06, 0.03, 0xffffff, [x, 0.36, 2.32]));
  headGeo.push(...[-0.42, -0.14, 0.14, 0.42].map((x) => box(0.2, 0.065, 0.02, 0xffffff, [x, 1.73, 0.47])));
  const tailGeo = [-0.8, 0.8].map((x) => box(0.13, 0.26, 0.04, 0xffffff, [x, 0.56, -2.36]));
  const amber = [-0.89, 0.89].map((x) => box(0.08, 0.1, 0.05, 0xffffff, [x, 0.36, 2.3]));

  const mats = {
    paint: new THREE.MeshStandardMaterial({ color: 0x5d7060, metalness: 0.45, roughness: 0.4 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0a1014, metalness: 0.9, roughness: 0.06 }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.15, roughness: 0.72 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.92, roughness: 0.32 }),
    head: new THREE.MeshBasicMaterial({ color: 0x8c8a82 }),
    tail: new THREE.MeshBasicMaterial({ color: 0x5a0d08 }),
    amber: new THREE.MeshBasicMaterial({ color: 0xc8720f }),
  };
  const add = (list, mat, cast = true) => { const m = new THREE.Mesh(merge(list), mat); m.castShadow = cast; body.add(m); return m; };
  add(paint, mats.paint); add(glass, mats.glass, false); add(trim, mats.trim); add(metal, mats.metal, false);
  add(headGeo, mats.head, false); add(tailGeo, mats.tail, false); add(amber, mats.amber, false);

  // Rodas: pneu torneado com cravos + aro raiado.
  const prof = [[0.27, -0.17], [0.38, -0.19], [0.43, -0.16], [0.45, -0.09], [0.45, 0.09], [0.43, 0.16], [0.38, 0.19], [0.27, 0.17]].map(([x, y]) => new THREE.Vector2(x, y));
  const tyre = [part(new THREE.LatheGeometry(prof, 28), 0x131314, [0, 0, 0], [0, 0, Math.PI / 2])];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    for (const [x, t] of [[-0.085, 0.14], [0.085, -0.14]])
      tyre.push(box(0.16, 0.05, 0.085, 0x0e0e0f, [x, Math.cos(a + t * 0.6) * 0.455, Math.sin(a + t * 0.6) * 0.455], [a + t * 0.6, t, 0]));
  }
  const rim = [cyl(0.28, 0.28, 0.24, 0x2d2f33, [0, 0, 0], [0, 0, Math.PI / 2], 22), part(new THREE.TorusGeometry(0.26, 0.028, 6, 28), STEEL, [0.14, 0, 0], [0, Math.PI / 2, 0]), cyl(0.085, 0.1, 0.1, STEEL, [0.15, 0, 0], [0, 0, Math.PI / 2], 10)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    rim.push(box(0.04, 0.2, 0.07, STEEL, [0.13, Math.cos(a) * 0.16, Math.sin(a) * 0.16], [a, 0, 0]));
  }
  const tyreGeo = merge(tyre), rimGeo = merge(rim);
  const tyreMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const rimMat = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.75, roughness: 0.4 });
  const wheels = WHEELS.map((w) => {
    const pivot = new THREE.Group(), spin = new THREE.Group();
    const t = new THREE.Mesh(tyreGeo, tyreMat), r = new THREE.Mesh(rimGeo, rimMat);
    t.castShadow = true;
    if (w[0] < 0) r.rotation.y = Math.PI;
    spin.add(t, r); pivot.add(spin); root.add(pivot);
    pivot.position.set(w[0] * 1.06, w[1], w[2]);
    return { pivot, spin };
  });

  // Faróis reais: um único holofote (custo baixo) e um cone de luz visível.
  const lamp = new THREE.SpotLight(0xfff0d0, 0, 90, 0.62, 0.7, 1.1);
  lamp.position.set(0, 1.1, 2.3);
  lamp.target.position.set(0, -0.4, 16);
  body.add(lamp, lamp.target);
  const coneGeo = new THREE.ConeGeometry(2.4, 14, 20, 1, true);
  coneGeo.translate(0, -7, 0); coneGeo.rotateX(-Math.PI / 2);
  const cone = new THREE.Mesh(coneGeo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { k: { value: 0 } },
    vertexShader: 'varying float vD; void main(){ vD = position.z/14.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform float k; varying float vD; void main(){ gl_FragColor = vec4(1.0,0.93,0.75, k*pow(1.0-clamp(vD,0.0,1.0),2.0)*0.09); }',
  }));
  cone.position.set(0, 0.4, 2.38); cone.rotation.x = 0.05;
  body.add(cone);

  // Sombra de contato: assenta a caminhonete no chão mesmo sem mapa de sombras.
  const spot = document.createElement('canvas'); spot.width = spot.height = 64;
  const g2 = spot.getContext('2d'), soft = g2.createRadialGradient(32, 32, 6, 32, 32, 32);
  soft.addColorStop(0, 'rgba(0,0,0,.62)'); soft.addColorStop(0.55, 'rgba(0,0,0,.4)'); soft.addColorStop(1, 'rgba(0,0,0,0)');
  g2.fillStyle = soft; g2.fillRect(0, 0, 64, 64);
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 6.2), new THREE.MeshBasicMaterial({
    map: new THREE.CanvasTexture(spot), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  }));
  contact.rotation.x = -Math.PI / 2;
  root.add(contact);

  return {
    root,
    sync(v, on, braking) {
      root.position.set(...v.pos);
      root.quaternion.set(...v.q);
      wheels.forEach((w, i) => {
        w.pivot.position.y = WHEELS[i][1] - (0.5 - v.compression[i]); // centro da roda
        w.pivot.rotation.y = i < 2 ? v.steer : 0;
        w.spin.rotation.x = v.spin;
      });
      // Fica na altura média do ponto de apoio das rodas; some se a caminhonete sair do chão.
      contact.position.y = wheels.reduce((s, w) => s + w.pivot.position.y, 0) / 4 - 0.4;
      contact.visible = v.compression.some((c) => c > 0.02);
      lamp.intensity = on ? 240 : 0;
      cone.visible = on; cone.material.uniforms.k.value = on ? 1 : 0;
      mats.head.color.setHex(on ? 0xfff6d8 : 0x8c8a82);
      mats.tail.color.setHex(braking ? 0xff2a18 : on ? 0xa81c10 : 0x5a0d08);
    },
    setRange(level) { lamp.distance = 90 + level * 25; },
  };
}
