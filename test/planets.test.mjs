import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { PLANETS, orbitPosition, orbitPoints } from '../public/planets_data.js';
import { solar_system_textures } from '../public/textures.js';

test('las órbitas no se solapan y están ordenadas', () => {
  for (let i = 1; i < PLANETS.length; i++) {
    const prev = PLANETS[i - 1];
    const cur = PLANETS[i];
    const prevMax = prev.distance * (1 + prev.eccentricity) + prev.radius * (prev.rings?.outer ?? 1);
    const curMin = cur.distance * (1 - cur.eccentricity) - cur.radius;
    assert.ok(curMin > prevMax, `${prev.name} y ${cur.name} se solapan`);
  }
});

test('orbitPosition: afelio y perihelio con el Sol en un foco', () => {
  const m = PLANETS[0];
  assert.ok(Math.abs(orbitPosition(m, 0).x - m.distance * (1 - m.eccentricity)) < 1e-9);
  assert.ok(Math.abs(orbitPosition(m, Math.PI).x + m.distance * (1 + m.eccentricity)) < 1e-9);
  assert.strictEqual(orbitPoints(m, 50).length, 50);
});

test('cada textura referenciada existe en disco', () => {
  for (const [key, url] of Object.entries(solar_system_textures)) {
    assert.ok(fs.existsSync(new URL('../public' + url, import.meta.url)), `falta ${key}: ${url}`);
  }
  for (const p of PLANETS) assert.ok(solar_system_textures[p.texture], `textura de ${p.id}`);
});
