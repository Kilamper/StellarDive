// Serialización compacta del sistema interactivo para URL (base64url) y localStorage.
export const MAX_PLANETS = 40;
const STAR_KEYS = ['sun', 'red', 'blue'];
const MODES = ['fixed', 'gravity'];
export const TEXTURE_COUNT = 16; // 0-14 texturas de planeta, 15 = satélite artificial

const num = (v, min, max, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const r3 = (n) => Math.round(n * 1000) / 1000;

/** state = { star, mode, planets: [{tex, radius, spin, a, b, angle, speed, x, y, vx, vy}] } */
export function encodeState(state) {
  const compact = {
    v: 1,
    s: state.star,
    m: state.mode,
    p: state.planets.map((p) =>
      state.mode === 'gravity'
        ? [p.tex, r3(p.radius), r3(p.spin), r3(p.x), r3(p.y), r3(p.vx), r3(p.vy)]
        : [p.tex, r3(p.radius), r3(p.spin), r3(p.a), r3(p.b), r3(p.angle), r3(p.speed)]
    ),
  };
  const json = JSON.stringify(compact);
  return btoa(json).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Devuelve un estado validado o null si el contenido no es válido. */
export function decodeState(code) {
  try {
    const b64 = code.replaceAll('-', '+').replaceAll('_', '/');
    const data = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
    if (!data || data.v !== 1 || !Array.isArray(data.p)) return null;
    const mode = MODES.includes(data.m) ? data.m : 'fixed';
    const star = STAR_KEYS.includes(data.s) ? data.s : 'sun';
    const planets = data.p.slice(0, MAX_PLANETS).map((row) => {
      if (!Array.isArray(row) || row.length < 7) throw new Error('fila inválida');
      const base = { tex: Math.round(num(row[0], 0, TEXTURE_COUNT - 1)), radius: num(row[1], 0.05, 4, 1), spin: num(row[2], -5, 5, 1) };
      return mode === 'gravity'
        ? { ...base, x: num(row[3], -400, 400), y: num(row[4], -400, 400), vx: num(row[5], -100, 100), vy: num(row[6], -100, 100) }
        : { ...base, a: num(row[3], 1, 400, 20), b: num(row[4], 1, 400, 20), angle: num(row[5], -1e3, 1e3), speed: num(row[6], -10, 10, 0.3) };
    });
    return { star, mode, planets };
  } catch {
    return null;
  }
}
