import test from 'node:test';
import assert from 'node:assert';
import { encodeState, decodeState, MAX_PLANETS } from '../client/src/share.js';

const fixed = { star: 'red', mode: 'fixed', planets: [{ tex: 2, radius: 1.5, spin: 0.8, a: 20, b: 15, angle: 1.2, speed: 0.4 }] };
const gravity = { star: 'blue', mode: 'gravity', planets: [{ tex: 11, radius: 2, spin: -1, x: 10, y: -5, vx: 2, vy: 3 }] };

test('ida y vuelta en modo órbitas fijas', () => {
  const d = decodeState(encodeState(fixed));
  assert.deepStrictEqual(d, { star: 'red', mode: 'fixed', planets: [{ tex: 2, radius: 1.5, spin: 0.8, a: 20, b: 15, angle: 1.2, speed: 0.4 }] });
});

test('ida y vuelta en modo gravedad', () => {
  assert.deepStrictEqual(decodeState(encodeState(gravity)), gravity);
});

test('el código es base64url (sin +, / ni =)', () => {
  assert.match(encodeState(gravity), /^[A-Za-z0-9_-]+$/);
});

test('entradas inválidas devuelven null', () => {
  for (const bad of ['', 'no-es-base64!!', btoa('{"v":2,"p":[]}'), btoa('{"v":1,"p":[[1]]}'), btoa('nope')]) {
    assert.strictEqual(decodeState(bad), null, bad);
  }
});

test('los valores se acotan y la lista se limita', () => {
  const crafted = btoa(JSON.stringify({ v: 1, s: 'evil', m: 'fixed', p: Array.from({ length: 200 }, () => [999, 99, 99, 1e9, -5, 0, 1e9]) }));
  const d = decodeState(crafted);
  assert.strictEqual(d.star, 'sun');
  assert.strictEqual(d.planets.length, MAX_PLANETS);
  assert.ok(d.planets[0].tex <= 15 && d.planets[0].radius <= 4 && d.planets[0].a <= 400 && d.planets[0].speed <= 10);
});
