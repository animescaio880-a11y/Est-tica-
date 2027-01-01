// Qual material cada peça usa. As construções já são descritas por cor, então a cor decide. Puro.
export const LAYER = { paint: 0, rust: 1, steel: 2, concrete: 3, wood: 4, cloth: 5, dark: 6, brick: 7, plaster: 8, rock: 9, sand: 10, soil: 11, salt: 12, basalt: 13, grass: 14, snow: 15, glass: 16, glow: 17, paper: 18 };
export const LAYER_COUNT = Object.keys(LAYER).length;
// Metros cobertos por uma repetição e profundidade do relevo (metros), na ordem das camadas.
export const TILE = [2.0, 1.6, 1.4, 2.6, 1.8, 0.9, 1.3, 1.6, 2.8, 3.2, 4.0, 5.0, 6.0, 4.0, 3.0, 4.0, 2.0, 0.6, 0.45];
export const DEPTH = [0.006, 0.01, 0.004, 0.022, 0.018, 0.008, 0.005, 0.035, 0.016, 0.12, 0.045, 0.07, 0.05, 0.09, 0.06, 0.04, 0.001, 0.001, 0.001];

const BY_COLOR = {
  steel: [0x8b9094, 0x747a76, 0x9a9ea3, 0xb8bcc0],
  dark: [0x262829, 0x2b2d30, 0x22262a, 0x34393b, 0x454b4e, 0x333a3d, 0x1c2b44],
  rust: [0x74412a, 0x7a4229, 0x6e4636, 0xb06a2c, 0x7a2a20, 0x452a1c, 0x5f4a3b],
  concrete: [0x8d867c, 0x8d857a, 0x6f665a, 0x8c8272, 0x756e63, 0x6a6359, 0x9a7360, 0x77716b, 0x8f877a, 0x7d766a, 0x8d8573],
  wood: [0x4a382a, 0x6b533a, 0x6b4f34, 0x2a231d, 0x3a342c, 0x4a3a2c, 0x1d1814],
  brick: [0x8a4a35],
  cloth: [0x55604a, 0x6d3b32, 0x4d2c27, 0x4a4f38],
  plaster: [0xcfc8bb, 0xa7957a, 0x879089, 0x97795a, 0x7d6a5a, 0x928878, 0xbdb6a6],
  paint: [0xa8382a, 0x2f5a5c, 0xa36a2c, 0x56604a, 0x6b6f66, 0x8c3128, 0x3b5a4a, 0x57564f, 0x645836],
  paper: [0xe9e1cc],
  glass: [0x10161c, 0x11161a],
  glow: [0xffb23a, 0xfff1c4, 0x52ffc8, 0xfff6d8],
};
const TABLE = new Map();
for (const [name, list] of Object.entries(BY_COLOR)) for (const c of list) TABLE.set(c, LAYER[name]);

export const isMapped = (hex) => TABLE.has(hex);
export function materialFor(hex) {
  const found = TABLE.get(hex);
  if (found !== undefined) return found;
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255, max = Math.max(r, g, b), min = Math.min(r, g, b);
  if (max < 64) return LAYER.dark;
  if (max - min < 24) return LAYER.concrete;
  return LAYER.paint;
}
