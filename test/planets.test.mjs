import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import {
  PLANETS, COMET, ASTEROID_BELT, KUIPER_BELT, REAL_AU, SUN,
  orbitPosition, orbitPoints, solveKepler, realScale,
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

test('orbitPosition: perihelio y afelio con el Sol en un foco', () => {
  const m = PLANETS[0];
  assert.ok(Math.abs(orbitPosition(m, 0).x - m.distance * (1 - m.eccentricity)) < 1e-9);
  assert.ok(Math.abs(orbitPosition(m, Math.PI).x + m.distance * (1 + m.eccentricity)) < 1e-9);
  assert.strictEqual(orbitPoints(m, 50).length, 50);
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
