import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import {
  PLANETS, COMET, ASTEROID_BELT, KUIPER_BELT, REAL_AU, SUN, TIME_RATES, J2000_MS, DAY_MS,
  orbitPosition, orbitPoints, solveKepler, realScale, meanAnomaly, cometMeanAnomaly, nextCometPerihelion, visualRate, earthSpinPhase, moonPhaseFraction, parseUtcDate,
} from '../client/src/planets_data.js';
import { solar_system_textures, interactive_system_textures } from '../client/src/textures.js';
import { PROCEDURAL_KEYS } from '../client/src/procedural.js';
import { STARS } from '../client/src/physics.js';

const regular = PLANETS.filter((p) => !p.dwarf);

test('las órbitas de los planetas no se solapan y están ordenadas', () => {
  for (let i = 1; i < regular.length; i++) {
    const prev = regular[i - 1];
    const cur = regular[i];
    const prevMax = prev.distance * (1 + prev.eccentricity) + prev.radius * (prev.rings?.outer ?? 1);
    const curMin = cur.distance * (1 - cur.eccentricity) - cur.radius;
    assert.ok(curMin > prevMax, `${prev.id} y ${cur.id} se solapan`);
  }
});

test('los cinturones caben entre planetas', () => {
  const mars = PLANETS.find((p) => p.id === 'mars');
  const jupiter = PLANETS.find((p) => p.id === 'jupiter');
  assert.ok(ASTEROID_BELT.inner > mars.distance * (1 + mars.eccentricity) + mars.radius);
  assert.ok(ASTEROID_BELT.outer < jupiter.distance * (1 - jupiter.eccentricity) - jupiter.radius);
  const neptune = PLANETS.find((p) => p.id === 'neptune');
  assert.ok(KUIPER_BELT.inner > neptune.distance * (1 + neptune.eccentricity) + neptune.radius);
});

test('orbitPosition: perihelio y afelio a las distancias a(1∓e) del Sol (foco)', () => {
  for (const m of PLANETS) {
    const peri = orbitPosition(m, 0);
    const apo = orbitPosition(m, Math.PI);
    assert.ok(Math.abs(Math.hypot(peri.x, peri.z) - m.distance * (1 - m.eccentricity)) < 1e-9, m.id);
    assert.ok(Math.abs(Math.hypot(apo.x, apo.z) - m.distance * (1 + m.eccentricity)) < 1e-9, m.id);
  }
  assert.strictEqual(orbitPoints(PLANETS[0], 50).length, 50);
});

test('el perihelio apunta a la longitud varpi (sentido antihorario desde +y: z = -Y)', () => {
  const m = PLANETS.find((p) => p.id === 'mercury');
  const peri = orbitPosition(m, 0);
  const lon = (Math.atan2(-peri.z, peri.x) * 180) / Math.PI;
  assert.ok(Math.abs(((lon - m.varpi + 540) % 360) - 180) < 1e-6);
});

test('la Tierra está en su longitud heliocéntrica real en J2000 (≈100,4°)', () => {
  const earth = PLANETS.find((p) => p.id === 'earth');
  const pos = orbitPosition(earth, solveKepler(meanAnomaly(earth, J2000_MS), earth.eccentricity));
  const lon = (Math.atan2(-pos.z, pos.x) * 180) / Math.PI;
  assert.ok(Math.abs(lon - 100.4) < 0.4, `longitud ${lon.toFixed(2)}`);
});

test('tras un periodo sideral cada planeta vuelve a la misma posición', () => {
  for (const p of PLANETS) {
    const a = orbitPosition(p, solveKepler(meanAnomaly(p, J2000_MS), p.eccentricity));
    const b = orbitPosition(p, solveKepler(meanAnomaly(p, J2000_MS + p.periodDays * DAY_MS), p.eccentricity));
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-6, p.id);
  }
});

test('hoy (dic-2026) la Tierra está cerca de la longitud heliocéntrica ≈ 77°', () => {
  const earth = PLANETS.find((p) => p.id === 'earth');
  const ms = Date.UTC(2026, 11, 9, 12, 0, 0);
  const pos = orbitPosition(earth, solveKepler(meanAnomaly(earth, ms), earth.eccentricity));
  const lon = (Math.atan2(-pos.z, pos.x) * 180) / Math.PI;
  assert.ok(Math.abs(lon - 77.3) < 1.5, `longitud ${lon.toFixed(2)}`);
});

test('el cometa pasa por el perihelio en 1986 y está lejos en 2023 (afelio)', () => {
  assert.ok(Math.abs(cometMeanAnomaly(COMET.perihelionMs)) < 1e-12);
  const M2023 = cometMeanAnomaly(Date.UTC(2023, 11, 9));
  assert.ok(Math.abs(M2023 - Math.PI) < 0.1, `M=${M2023.toFixed(2)}`);
});

test('solveKepler satisface E - e·sin(E) = M para distintas excentricidades', () => {
  for (const e of [0, 0.01, 0.2, 0.75, 0.9]) {
    for (let M = -10; M <= 10; M += 0.37) {
      const E = solveKepler(M, e);
      const Mn = ((((M + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI;
      assert.ok(Math.abs(E - e * Math.sin(E) - Mn) < 1e-9, `e=${e} M=${M}`);
    }
  }
});

test('el cometa es muy excéntrico y no entra en el Sol', () => {
  assert.ok(COMET.eccentricity > 0.6);
  assert.ok(COMET.distance * (1 - COMET.eccentricity) > SUN.radius + 1);
});

test('escala real: radios y distancias proporcionales', () => {
  const earth = realScale(PLANETS.find((p) => p.id === 'earth'));
  const jupiter = realScale(PLANETS.find((p) => p.id === 'jupiter'));
  assert.ok(Math.abs(earth.distance - REAL_AU) < 1e-9);
  assert.ok(Math.abs(jupiter.radius / earth.radius - 69911 / 6371) < 1e-9);
  assert.ok(Math.abs(SUN.radius / earth.radius - 695700 / 6371) < 1e-6);
});

test('cada textura referenciada existe en disco o es procedural', () => {
  const exists = (url) => fs.existsSync(new URL('../public' + url, import.meta.url));
  for (const [key, url] of Object.entries(solar_system_textures)) assert.ok(exists(url), `falta ${key}: ${url}`);
  for (const url of interactive_system_textures.planets) assert.ok(exists(url), `falta ${url}`);
  const keys = [...PLANETS, ...PLANETS.flatMap((p) => p.moons ?? [])];
  for (const b of keys) {
    if (b.texture.startsWith('proc:')) assert.ok(PROCEDURAL_KEYS.includes(b.texture.slice(5)), `paleta de ${b.id}`);
    else assert.ok(solar_system_textures[b.texture], `textura de ${b.id}`);
  }
});

test('cada tipo de estrella distinta del Sol tiene su propia textura procedural', () => {
  assert.strictEqual(STARS.sun.tex, null);
  for (const key of ['red', 'blue']) assert.ok(PROCEDURAL_KEYS.includes(STARS[key].tex), `textura de la estrella ${key}`);
  assert.notStrictEqual(STARS.red.tex, STARS.blue.tex);
});

test('velocidades de tiempo: la real es 1 s por segundo y están ordenadas', () => {
  assert.ok(Math.abs(TIME_RATES.real * 86400 - 1) < 1e-12);
  const v = Object.values(TIME_RATES);
  for (let i = 1; i < v.length; i++) assert.ok(v[i] > v[i - 1]);
});

test('visualRate es lineal para velocidades lentas, satura y conserva el signo', () => {
  const w = (2 * Math.PI) / 86400; // rotación de la Tierra
  assert.ok(Math.abs(visualRate(w, 1) - w) < 1e-9); // tiempo real: velocidad física exacta
  assert.ok(Math.abs(visualRate(w, 3600) - w * 3600) < 0.02); // 1 hora/s ≈ lineal (0,26 rad/s)
  assert.ok(Math.abs(visualRate(w, 86400 * 365)) <= 3); // 1 año/s: saturada, sin estroboscopio
  assert.ok(visualRate(w, -3600) < 0);
  assert.ok(visualRate(w, 86400 * 365) > visualRate(w, 86400));
});

test('earthSpinPhase: a las 12:00 UTC el meridiano 0 mira al Sol; cada hora gira 15°', () => {
  const noon = Date.UTC(2026, 5, 1, 12, 0, 0);
  assert.ok(Math.abs(earthSpinPhase(1, 0, noon)) < 1e-9);
  assert.ok(Math.abs(earthSpinPhase(1, 0, noon + 3600000) - (15 * Math.PI) / 180) < 1e-9);
  assert.ok(Math.abs(earthSpinPhase(0, -1, noon) - Math.PI / 2) < 1e-9); // el Sol hacia -z
});

test('fase lunar: luna nueva = 0 y llena ≈ 0,5', () => {
  const newMoon = Date.UTC(2000, 0, 6, 18, 14, 0);
  assert.ok(moonPhaseFraction(newMoon) < 1e-9);
  assert.ok(Math.abs(moonPhaseFraction(newMoon + 14.765 * DAY_MS) - 0.5) < 0.01);
  assert.ok(moonPhaseFraction(newMoon - DAY_MS) > 0.9);
});

test('parseUtcDate: formatos válidos, hora opcional y rechazo de fechas imposibles', () => {
  assert.strictEqual(parseUtcDate('2026-12-09'), Date.UTC(2026, 11, 9));
  assert.strictEqual(parseUtcDate('2026-12-09 13:45'), Date.UTC(2026, 11, 9, 13, 45));
  assert.strictEqual(parseUtcDate(' 2026-12-09T01:02 '), Date.UTC(2026, 11, 9, 1, 2));
  for (const bad of ['', 'hola', '2026-02-30', '2026-13-01', '1700-01-01', '2300-01-01', '09/12/2026']) assert.strictEqual(parseUtcDate(bad), null, bad);
});

test('nextCometPerihelion: el siguiente perihelio del Halley es en 2061 y es posterior a la fecha dada', () => {
  const next = nextCometPerihelion(Date.UTC(2026, 11, 9));
  const y = new Date(next).getUTCFullYear();
  assert.strictEqual(y, 2061);
  assert.ok(Math.abs(cometMeanAnomaly(next)) % (2 * Math.PI) < 1e-6 || Math.abs((cometMeanAnomaly(next) % (2 * Math.PI)) - 2 * Math.PI) < 1e-6);
  assert.ok(nextCometPerihelion(next - 1) === next);
});

test('los periodos orbitales de las lunas son los reales (y distintos del de su planeta)', () => {
  const expected = { moon: 27.32, io: 1.77, europa: 3.55, ganymede: 7.15, callisto: 16.69, titan: 15.95 };
  const planetPeriods = { earth: 365.256, jupiter: 4332.59, saturn: 10759.22 };
  for (const p of PLANETS) {
    if (planetPeriods[p.id]) assert.ok(Math.abs(p.periodDays - planetPeriods[p.id]) < 1e-6, `periodo de ${p.id}`);
    for (const m of p.moons ?? []) {
      assert.ok(Math.abs(m.periodDays - expected[m.id]) < 1e-6, `periodo de ${m.id}: ${m.periodDays}`);
      assert.ok(m.periodDays < p.periodDays / 10, `${m.id} debe orbitar mucho más rápido que su planeta`);
    }
  }
});

test('el movimiento de la Luna por día es ≈13,2° y mayor que el de la Tierra (≈1°)', () => {
  const earth = PLANETS.find((p) => p.id === 'earth');
  const moon = earth.moons[0];
  assert.ok(Math.abs(360 / moon.periodDays - 13.18) < 0.05);
  assert.ok(Math.abs(360 / earth.periodDays - 0.9856) < 0.001);
});
