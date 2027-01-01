// Níveis de qualidade e escolha automática pelo hardware. Puro: testado em Node.
export const TIERS = ['low', 'medium', 'high', 'ultra'];
export const TIER_NAMES = { low: 'Baixa', medium: 'Média', high: 'Alta', ultra: 'Ultra' };

// near/far: alcance do terreno; post: caminho HDR com pós-processamento.
export const QUALITY = {
  low: {
    dpr: 0.75, near: 190, far: 600, grass: 24, props: 120,
    post: false, msaa: 0, taa: false, fxaa: false, shadow: 0, cascades: 0, pcss: false,
    pbr: false, tex: 0, triplanar: false, pom: 0, bake: false,
    bloom: 0, ao: false, contact: false, volumetric: 0, flare: false, adapt: false, ssr: false, dof: false, motionBlur: false,
    planar: 0, probe: 0, clouds: 0, cloudMap: 0, particles: 0.35,
  },
  medium: {
    dpr: 1, near: 240, far: 820, grass: 42, props: 165,
    post: false, msaa: 0, taa: false, fxaa: false, shadow: 1024, cascades: 1, pcss: false,
    pbr: true, tex: 256, triplanar: false, pom: 0, bake: true,
    bloom: 0, ao: false, contact: false, volumetric: 0, flare: false, adapt: false, ssr: false, dof: false, motionBlur: false,
    planar: 0, probe: 64, clouds: 14, cloudMap: 256, particles: 0.6,
  },
  high: {
    dpr: 1.5, near: 320, far: 1150, grass: 60, props: 220,
    post: true, msaa: 4, taa: false, fxaa: false, shadow: 2048, cascades: 2, pcss: false,
    pbr: true, tex: 512, triplanar: true, pom: 10, bake: true,
    bloom: 5, ao: true, contact: true, volumetric: 16, flare: true, adapt: true, ssr: false, dof: false, motionBlur: true,
    planar: 0.4, probe: 128, clouds: 24, cloudMap: 512, particles: 1,
  },
  ultra: {
    dpr: 2, near: 420, far: 1400, grass: 75, props: 260,
    post: true, msaa: 0, taa: true, fxaa: false, shadow: 2048, cascades: 3, pcss: true,
    pbr: true, tex: 1024, triplanar: true, pom: 24, bake: true,
    bloom: 6, ao: true, contact: true, volumetric: 32, flare: true, adapt: true, ssr: true, dof: true, motionBlur: true,
    planar: 0.6, probe: 256, clouds: 40, cloudMap: 1024, particles: 1.5,
  },
};

// Chaves que o jogador liga e desliga; só valem se o nível oferecer o efeito.
export const TOGGLES = { bloom: true, motionBlur: true, dof: true, vignette: true, grain: false, aberration: false };

export function detectTier({ gpu = '', mobile = false, cores = 4, memory = 4, floatTargets = true, maxTexture = 8192 } = {}) {
  const g = String(gpu).toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|basic render|software/.test(g)) return 'low';
  if (maxTexture < 4096) return 'low';
  if (mobile) {
    // GPUs móveis de entrada antigas ficam no Baixo; o resto, no Médio (Alto só se o jogador pedir).
    if (/mali-4|mali-t|mali-g31|adreno[^0-9]*[345]\d\d\b|powervr (sgx|rogue g[e6])/.test(g) || memory <= 2) return 'low';
    return 'medium';
  }
  if (!floatTargets || memory <= 2 || cores <= 2) return 'medium';
  const strong = /rtx\s?[2-9]0\d0|radeon rx\s?[679]\d{3}|arc\(tm\) a[57]|apple m[2-9]( pro| max| ultra)/.test(g);
  const weak = /intel.*(hd|uhd) graphics|mali|adreno|gma/.test(g);
  if (strong && cores >= 8) return 'ultra';
  if (weak) return 'medium';
  return 'high';
}

// Nível efetivo: preferência do jogador ('auto' usa o detectado) mais as chaves de efeitos.
export function resolveQuality(choice, detected, toggles = {}, caps = {}) {
  const tier = TIERS.includes(choice) ? choice : TIERS.includes(detected) ? detected : 'medium';
  const q = { tier, ...QUALITY[tier] };
  const t = { ...TOGGLES, ...toggles };
  q.bloom = t.bloom ? q.bloom : 0;
  q.motionBlur = q.motionBlur && t.motionBlur;
  q.dof = q.dof && t.dof;
  q.vignette = q.post && t.vignette;
  q.grain = q.post && t.grain;
  q.aberration = q.post && t.aberration;
  // Sem alvos HDR o pós não funciona: cai para o caminho direto.
  if (caps.floatTargets === false) Object.assign(q, { post: false, taa: false, ssr: false, planar: 0 });
  if (caps.maxSamples !== undefined && q.msaa > caps.maxSamples) q.msaa = caps.maxSamples;
  if (q.post && !q.msaa && !q.taa) q.fxaa = true;
  return q;
}

// Rede de segurança: se o FPS continuar baixo mesmo com a resolução no mínimo, desce um nível.
export function createGovernor(limit = 8) {
  let low = 0;
  return {
    reset() { low = 0; },
    // Chamar uma vez por janela de medição; devolve o novo nível ou null.
    sample(fps, scale, tier) {
      low = fps > 0 && fps < 24 && scale <= 0.61 ? low + 1 : 0;
      if (low < limit) return null;
      low = 0;
      const i = TIERS.indexOf(tier);
      return i > 0 ? TIERS[i - 1] : null;
    },
  };
}
