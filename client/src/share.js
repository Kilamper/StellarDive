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
const r4 = (n) => Math.round(n * 10000) / 10000;

/**
 * state = { star, mode, planets: [{tex, radius, spin, a, b, angle, speed, qx,qy,qz,qw, x,y,z, vx,vy,vz}] }
 * Formato v2: filas [tex, radius, spin, f1, f2, f3, f4, e1, e2, e3, e4]
 *   fixed:   f = a, b, angle, speed;  e = qx, qy, qz, qw (orientación del plano orbital)
 *   gravity: f = x, y, vx, vy;        e = z, vz
 * El formato v1 (7 columnas, plano XY) sigue siendo legible.
 */
export function encodeState(state) {
  const compact = {
    v: 2,
    s: state.star,
    m: state.mode,
    p: state.planets.map((p) =>
      state.mode === 'gravity'
        ? [p.tex, r3(p.radius), r3(p.spin), r3(p.x), r3(p.y), r3(p.vx), r3(p.vy), r3(p.z ?? 0), r3(p.vz ?? 0)]
        : [p.tex, r3(p.radius), r3(p.spin), r3(p.a), r3(p.b), r3(p.angle), r3(p.speed), r4(p.qx ?? 0), r4(p.qy ?? 0), r4(p.qz ?? 0), r4(p.qw ?? 1)]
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
    if (!data || (data.v !== 1 && data.v !== 2) || !Array.isArray(data.p)) return null;
    const mode = MODES.includes(data.m) ? data.m : 'fixed';
    const star = STAR_KEYS.includes(data.s) ? data.s : 'sun';
    const planets = data.p.slice(0, MAX_PLANETS).map((row) => {
      if (!Array.isArray(row) || row.length < 7) throw new Error('fila inválida');
      const base = { tex: Math.round(num(row[0], 0, TEXTURE_COUNT - 1)), radius: num(row[1], 0.05, 4, 1), spin: num(row[2], -5, 5, 1) };
      if (mode === 'gravity') {
        return { ...base, x: num(row[3], -400, 400), y: num(row[4], -400, 400), vx: num(row[5], -100, 100), vy: num(row[6], -100, 100), z: num(row[7], -400, 400), vz: num(row[8], -100, 100) };
      }
      let q = [num(row[7], -1, 1), num(row[8], -1, 1), num(row[9], -1, 1), num(row[10], -1, 1, 1)];
      const len = Math.hypot(...q);
      q = len < 1e-6 ? [0, 0, 0, 1] : q.map((c) => c / len);
      return { ...base, a: num(row[3], 1, 400, 20), b: num(row[4], 1, 400, 20), angle: num(row[5], -1e3, 1e3), speed: num(row[6], -10, 10, 0.3), qx: q[0], qy: q[1], qz: q[2], qw: q[3] };
    });
    return { star, mode, planets };
  } catch {
    return null;
  }
}
