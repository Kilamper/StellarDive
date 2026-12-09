// Datos del Sistema Solar. Velocidades en rad/s (visuales, comprimidas); distancias en unidades de escena.
export const SUN = { radius: 8, spin: 0.05, radiusKm: 695700, tempC: 5500, diameterKm: 1392700 };

// Escala real: el Sol mantiene radio 8 y 1 UA = 40 unidades.
export const REAL_AU = 40;
export const realRadius = (km) => (km / SUN.radiusKm) * SUN.radius;

export const PLANETS = [
  {
    id: 'mercury', L0: 252.2503235, varpi: 77.45779628, radius: 0.5, distance: 14, eccentricity: 0.2, orbitSpeed: 0.78, spin: 0.1, tilt: 0.03, texture: 'mercury',
    radiusKm: 2440, au: 0.387, periodDays: 87.969, rotationHours: 1407.6, moonsCount: 0, tempC: 167,
  },
  {
    id: 'venus', L0: 181.9790995, varpi: 131.60246718, radius: 0.75, distance: 19, eccentricity: 0.01, orbitSpeed: 0.37, spin: 0.05, tilt: 177, texture: 'venus',
    cloudLayer: { texture: 'venus_atmosphere', scale: 1.04, opacity: 0.75, spin: 0.08 },
    glow: { color: 0xffc98a, scale: 1.18 },
    radiusKm: 6052, au: 0.723, periodDays: 224.701, rotationHours: 5832.5, moonsCount: 0, tempC: 464,
  },
  {
    id: 'earth', L0: 100.46457166, varpi: 102.93768193, radius: 1, distance: 24, eccentricity: 0.017, orbitSpeed: 0.25, spin: 1.0, tilt: 23.4, texture: 'earth',
    cloudLayer: { texture: 'earth_clouds', scale: 1.015, opacity: 1, spin: 1.12, alpha: true },
    glow: { color: 0x4f9bff, scale: 1.14 },
    moons: [{ id: 'moon', radius: 0.27, distance: 2.4, orbitSpeed: 0.9, texture: 'moon', inclination: 22, radiusKm: 1737, distKm: 384400, periodDays: 365.256, tempC: -23 }],
    radiusKm: 6371, au: 1, periodDays: 365.25, rotationHours: 24, moonsCount: 1, tempC: 15,
  },
  {
    id: 'mars', L0: 355.44656795, varpi: 336.05637041, radius: 0.8, distance: 29, eccentricity: 0.09, orbitSpeed: 0.15, spin: 0.98, tilt: 25.2, texture: 'mars',
    glow: { color: 0xff8a5c, scale: 1.1 },
    radiusKm: 3390, au: 1.524, periodDays: 686.98, rotationHours: 24.6, moonsCount: 2, tempC: -65,
  },
  {
    id: 'jupiter', L0: 34.39644051, varpi: 14.72847983, radius: 2.5, distance: 41, eccentricity: 0.05, orbitSpeed: 0.035, spin: 2.4, tilt: 3.1, texture: 'jupiter',
    moons: [
      { id: 'io', radius: 0.28, distance: 4.2, orbitSpeed: 2.2, texture: 'proc:io', inclination: 0, radiusKm: 1822, distKm: 421700, periodDays: 4332.59, tempC: -143 },
      { id: 'europa', radius: 0.25, distance: 5.2, orbitSpeed: 1.1, texture: 'proc:europa', inclination: 0.5, radiusKm: 1561, distKm: 671100, periodDays: 3.55, tempC: -160 },
      { id: 'ganymede', radius: 0.4, distance: 6.5, orbitSpeed: 0.55, texture: 'proc:ganymede', inclination: 0.2, radiusKm: 2634, distKm: 1070400, periodDays: 7.15, tempC: -163 },
      { id: 'callisto', radius: 0.36, distance: 8.2, orbitSpeed: 0.24, texture: 'proc:callisto', inclination: 0.3, radiusKm: 2410, distKm: 1882700, periodDays: 16.69, tempC: -139 },
    ],
    radiusKm: 69911, au: 5.203, periodDays: 4333, rotationHours: 9.9, moonsCount: 95, tempC: -110,
  },
  {
    id: 'saturn', L0: 49.95424423, varpi: 92.59887831, radius: 2, distance: 52, eccentricity: 0.06, orbitSpeed: 0.0165, spin: 2.2, tilt: 26.7, texture: 'saturn',
    rings: { inner: 1.35, outer: 2.4 },
    moons: [{ id: 'titan', radius: 0.38, distance: 7.5, orbitSpeed: 0.3, texture: 'proc:titan', inclination: 0.3, radiusKm: 2575, distKm: 1221900, periodDays: 10759.22, tempC: -179 }],
    radiusKm: 58232, au: 9.537, periodDays: 10759, rotationHours: 10.7, moonsCount: 146, tempC: -140,
  },
  {
    id: 'uranus', L0: 313.23810451, varpi: 170.9542763, radius: 1.5, distance: 66, eccentricity: 0.05, orbitSpeed: 0.0072, spin: 1.4, tilt: 97.8, texture: 'uranus',
    glow: { color: 0x9fe8f0, scale: 1.1 },
    radiusKm: 25362, au: 19.19, periodDays: 30688.5, rotationHours: 17.2, moonsCount: 28, tempC: -195,
  },
  {
    id: 'neptune', L0: 304.87997031, varpi: 44.96476227, radius: 1.6, distance: 74, eccentricity: 0.01, orbitSpeed: 0.0043, spin: 1.5, tilt: 28.3, texture: 'neptune',
    glow: { color: 0x4f6bff, scale: 1.1 },
    radiusKm: 24622, au: 30.07, periodDays: 60182.0, rotationHours: 16.1, moonsCount: 16, tempC: -200,
  },
  {
    id: 'pluto', L0: 238.92903833, varpi: 224.06891629, dwarf: true, radius: 0.32, distance: 90, eccentricity: 0.25, orbitSpeed: 0.0028, spin: 0.1, tilt: 120, texture: 'proc:pluto',
    radiusKm: 1188, au: 39.48, periodDays: 90560.0, rotationHours: 153.3, moonsCount: 5, tempC: -229,
  },
];

// Cometa tipo Halley: órbita muy excéntrica e inclinada
export const COMET = {
  id: 'halley', perihelionMs: Date.UTC(1986, 1, 9, 0, 0, 0), // último perihelio: 9-feb-1986
  radius: 0.4, distance: 48, eccentricity: 0.75, orbitSpeed: 0.05, inclination: 28, angle0: 2.2,
  au: 17.8, periodDays: 27500, nucleusKm: 11,
};

// Cinturones (radios interior/exterior en escala didáctica)
export const ASTEROID_BELT = { inner: 32.8, outer: 36, au: 2.7 };
export const KUIPER_BELT = { inner: 80, outer: 104, au: 40 };

/** Resuelve la ecuación de Kepler E - e·sin E = M (M en cualquier rango). */
export function solveKepler(M, e) {
  const TWO_PI = Math.PI * 2;
  M = ((((M + Math.PI) % TWO_PI) + TWO_PI) % TWO_PI) - Math.PI;
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  return E;
}

// ---------------- Tiempo y posiciones ----------------
const DEG = Math.PI / 180;
export const J2000_MS = Date.UTC(2000, 0, 1, 12, 0, 0);
export const DAY_MS = 86400000;
export const daysSinceJ2000 = (ms) => (ms - J2000_MS) / DAY_MS;

/** Velocidades de simulación en días simulados por segundo real. */
export const TIME_RATES = {
  real: 1 / 86400,
  minute: 1 / 1440,
  hour: 1 / 24,
  day: 1,
  week: 7,
  month: 30.44,
  year: 365.25,
  decade: 3652.5,
};

/** Anomalía media (rad) de un planeta en la fecha `ms` (epoch en milisegundos). */
export function meanAnomaly(def, ms) {
  return (def.L0 - def.varpi) * DEG + ((Math.PI * 2) / def.periodDays) * daysSinceJ2000(ms);
}

/** Instante (ms) del primer perihelio del cometa posterior a `ms`. */
export function nextCometPerihelion(ms) {
  const periodMs = COMET.periodDays * DAY_MS;
  return COMET.perihelionMs + Math.ceil((ms - COMET.perihelionMs) / periodMs) * periodMs;
}

/** Anomalía media (rad) del cometa respecto a su último perihelio. */
export function cometMeanAnomaly(ms) {
  return ((Math.PI * 2) / COMET.periodDays) * ((ms - COMET.perihelionMs) / DAY_MS);
}

/**
 * Posición en escena (x, z) para la anomalía excéntrica E. El Sol está en un foco y el perihelio
 * apunta a la longitud `varpi`. Escena: x = X, z = -Y (la longitud crece en sentido antihorario visto desde +y).
 */
export function orbitPosition(def, E, distance = def.distance) {
  const a = distance;
  const e = def.eccentricity;
  const b = a * Math.sqrt(1 - e * e);
  const xr = a * (Math.cos(E) - e);
  const yr = b * Math.sin(E);
  const w = (def.varpi ?? 0) * DEG;
  const c = Math.cos(w);
  const sn = Math.sin(w);
  return { x: xr * c - yr * sn, z: -(xr * sn + yr * c) };
}

export function orbitPoints(def, count = 160) {
  const pts = [];
  for (let i = 0; i < count; i++) pts.push(orbitPosition(def, (i / count) * Math.PI * 2));
  return pts;
}

/**
 * Velocidad angular visual (rad/s reales) a partir de la física: ω_fís · velocidad de simulación.
 * Satura suavemente (tanh) para evitar el parpadeo estroboscópico cuando el tiempo va muy rápido.
 */
export function visualRate(omegaPerSimSecond, simSecondsPerSecond, wMax = 3) {
  return wMax * Math.tanh((omegaPerSimSecond * simSecondsPerSecond) / wMax);
}

/** Longitud (rad) a la que gira la Tierra para que el punto subsolar esté en la longitud correspondiente a la hora UTC. */
export function earthSpinPhase(sunDirX, sunDirZ, ms) {
  const hours = (((ms % DAY_MS) + DAY_MS) % DAY_MS) / 3600000;
  return Math.atan2(-sunDirZ, sunDirX) + 15 * (hours - 12) * DEG;
}

/** Elongación de la Luna (fracción del mes sinódico desde la luna nueva, 0..1). */
const NEW_MOON_MS = Date.UTC(2000, 0, 6, 18, 14, 0);
const SYNODIC_DAYS = 29.530588;
export function moonPhaseFraction(ms) {
  const f = ((ms - NEW_MOON_MS) / DAY_MS / SYNODIC_DAYS) % 1;
  return f < 0 ? f + 1 : f;
}

/** Datos de escala real de un planeta: radio y distancia en unidades de escena. */
export function realScale(def) {
  return { radius: realRadius(def.radiusKm), distance: def.au * REAL_AU };
}

/** Interpreta "AAAA-MM-DD" o "AAAA-MM-DD HH:MM" (UTC). Devuelve milisegundos o null si no es válida / fuera de 1800-2200. */
export function parseUtcDate(str) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(String(str).trim());
  if (!m) return null;
  const [y, mo, d, h = 0, mi = 0] = m.slice(1).map((v) => (v === undefined ? undefined : Number(v)));
  const ms = Date.UTC(y, mo - 1, d, h ?? 0, mi ?? 0);
  const back = new Date(ms);
  if (back.getUTCFullYear() !== y || back.getUTCMonth() !== mo - 1 || back.getUTCDate() !== d) return null; // p. ej. 30-feb
  return y >= 1800 && y <= 2200 ? ms : null;
}
