import * as THREE from 'three';

// Paletas para texturas procedurales (planetas ficticios y cuerpos sin textura libre)
export const PALETTES = {
  lava: { stops: ['#1a0500', '#6b1a00', '#ff5a00', '#ffd27a'], bands: 0.2 },
  ice: { stops: ['#1b3b5a', '#6fb3d9', '#d8f1ff', '#ffffff'], bands: 0.1 },
  desert: { stops: ['#4a2a12', '#9c5b2a', '#d9a066', '#f4d9a8'], bands: 0.35 },
  toxic: { stops: ['#0e2a12', '#2f7a2a', '#9ad03a', '#e4f58a'], bands: 0.5 },
  gas: { stops: ['#2a1245', '#6a3fa8', '#c08cf0', '#f2d9ff'], bands: 0.9 },
  io: { stops: ['#5a3a0a', '#c9a227', '#f2e06a', '#fff4b0'], bands: 0.15 },
  europa: { stops: ['#6b4a35', '#c9b8a0', '#efe9df', '#ffffff'], bands: 0.05 },
  ganymede: { stops: ['#3a3430', '#6e645a', '#a39a8c', '#cfc8bb'], bands: 0.1 },
  callisto: { stops: ['#1c1814', '#3b342c', '#5e5448', '#8a7d6c'], bands: 0.05 },
  titan: { stops: ['#7a4a10', '#b8741c', '#e09a38', '#f4c46a'], bands: 0.6 },
  star_blue: { stops: ['#1b3fb8', '#4f86ff', '#a9ccff', '#f4f9ff', '#ffffff'], bands: 0 },
  star_red: { stops: ['#3a0600', '#8f1a06', '#d8420f', '#ff8a3c', '#ffc27a'], bands: 0 },
  comet: { stops: ['#2a2622', '#4f4841', '#807566', '#b8ab98'], bands: 0 },
  pluto: { stops: ['#3b2a22', '#8a6a55', '#c9ab92', '#efe0d0'], bands: 0.15 },
};

export const PROCEDURAL_KEYS = Object.keys(PALETTES);

function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Ruido de valor periódico en x (la textura cierra sin costura)
function noise(u, v, period, seed) {
  const x = u * period;
  const y = v * period * 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const px = (i) => ((i % period) + period) % period;
  const a = hash(px(x0), y0, seed);
  const b = hash(px(x0 + 1), y0, seed);
  const c = hash(px(x0), y0 + 1, seed);
  const d = hash(px(x0 + 1), y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function paletteColor(stops, t, out) {
  const n = stops.length - 1;
  const i = Math.min(n - 1, Math.floor(t * n));
  const f = t * n - i;
  return out.set(stops[i]).lerp(new THREE.Color(stops[i + 1]), f);
}

const cache = new Map();

/** Textura procedural cacheada por clave de paleta. */
export function proceduralTexture(key, size = 512) {
  const k = `${key}:${size}`;
  if (cache.has(k)) return cache.get(k);
  const palette = PALETTES[key];
  const seed = 11 + PROCEDURAL_KEYS.indexOf(key) * 7;
  const W = size;
  const H = size / 2;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  const tmp = new THREE.Color();
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const v = y / H;
      let n = 0;
      let amp = 0.5;
      let per = 4;
      for (let o = 0; o < 4; o++) {
        n += amp * noise(u, v, per, seed + o);
        amp *= 0.5;
        per *= 2;
      }
      const band = 0.5 + 0.5 * Math.sin(v * Math.PI * 14 + n * 6);
      const t = Math.min(1, Math.max(0, n * (1 - palette.bands) + band * palette.bands * 0.9));
      const c = paletteColor(palette.stops, t, tmp);
      const i = (y * W + x) * 4;
      img.data[i] = c.r * 255;
      img.data[i + 1] = c.g * 255;
      img.data[i + 2] = c.b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.set(k, tex);
  return tex;
}

export function disposeProceduralTextures() {
  cache.forEach((t) => t.dispose());
  cache.clear();
}

// Anillos procedurales: bandas con la división de Cassini
export function makeRingTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 4;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(1024, 4);
  for (let x = 0; x < 1024; x++) {
    const tt = x / 1023;
    let a = 0.35 + 0.35 * Math.sin(tt * 90) * Math.sin(tt * 37 + 1) + 0.2 * Math.sin(tt * 250);
    a *= Math.min(1, tt * 14) * Math.min(1, (1 - tt) * 10);
    if (tt > 0.58 && tt < 0.64) a *= 0.08;
    if (tt < 0.12) a *= 0.3;
    a = Math.max(0, Math.min(1, a));
    const shade = 190 + 50 * Math.sin(tt * 60);
    for (let y = 0; y < 4; y++) {
      const i = (y * 1024 + x) * 4;
      img.data[i] = shade;
      img.data[i + 1] = shade * 0.92;
      img.data[i + 2] = shade * 0.78;
      img.data[i + 3] = a * 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
