// Perspectiva aérea: a névoa esquenta quando se olha na direção do sol (ou da lua).
import * as THREE from 'three';

const uniforms = { sunFogColor: { value: new THREE.Color() }, sunView: { value: new THREE.Vector3(0, 1, 0) } };

// Curva ACES igual à do renderizador, para a névoa bater com o horizonte do céu.
export function aces(out, c, exposure) {
  const k = exposure / 0.6, r = c.r * k, g = c.g * k, b = c.b * k;
  const fit = (v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081);
  const x = fit(0.59719 * r + 0.35458 * g + 0.04823 * b), y = fit(0.076 * r + 0.90834 * g + 0.01566 * b), z = fit(0.0284 * r + 0.13383 * g + 0.83777 * b);
  const sat = (v) => Math.min(1, Math.max(0, v));
  return out.setRGB(sat(1.60475 * x - 0.53108 * y - 0.07367 * z), sat(-0.10208 * x + 1.10813 * y - 0.00605 * z), sat(-0.00327 * x - 0.07276 * y + 1.07602 * z));
}

export function setAtmosphere(colorLinear, sunDir, camera, hdr = false) {
  // No caminho direto a névoa entra depois da conversão para sRGB; no HDR tudo continua linear.
  uniforms.sunFogColor.value.copy(colorLinear);
  if (!hdr) uniforms.sunFogColor.value.convertLinearToSRGB();
  uniforms.sunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
}

export function addAtmosphere(material) {
  if (material.userData.atmosphere || material.fog === false || material.isShaderMaterial) return;
  material.userData.atmosphere = true;
  const before = material.onBeforeCompile, key = before.toString();
  material.onBeforeCompile = (sh, renderer) => {
    before.call(material, sh, renderer);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAtm;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvAtm = mvPosition.xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 sunFogColor, sunView; varying vec3 vAtm;')
      .replace('#include <fog_fragment>', `#ifdef USE_FOG
        float haze = smoothstep(fogNear, fogFar, vFogDepth);
        float toSun = pow(max(dot(normalize(vAtm), sunView), 0.0), 6.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, sunFogColor, toSun), haze);
      #endif`);
  };
  material.customProgramCacheKey = () => `atm:${key}`;
  material.needsUpdate = true;
}
