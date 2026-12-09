import test from 'node:test';
import assert from 'node:assert';
import { createWorld, circularVelocity, circularVelocity3, orbitSpeed, step, totalEnergy, massFromRadius, radiusFromMass, predictPath, SATELLITE_MASS } from '../client/src/physics.js';

const body = (world, x, y, radius = 1, extra = {}) => {
  const b = { x, y, z: 0, radius, m: massFromRadius(radius), vx: 0, vy: 0, vz: 0, ...extra };
  world.bodies.push(b);
  return b;
};

test('una órbita circular se mantiene estable y conserva la energía', () => {
  const w = createWorld();
  const b = body(w, 20, 0, 1, circularVelocity(w, 20, 0));
  const e0 = totalEnergy(w);
  for (let i = 0; i < 20000; i++) step(w, 1 / 180);
  assert.ok(Math.abs(Math.hypot(b.x, b.y) - 20) < 0.5);
  assert.ok(Math.abs((totalEnergy(w) - e0) / e0) < 1e-3);
});

test('la dirección de circularVelocity respeta el signo', () => {
  const w = createWorld();
  assert.ok(circularVelocity(w, 10, 0, 1).vy > 0);
  assert.ok(circularVelocity(w, 10, 0, -1).vy < 0);
});

test('colisión: se fusionan conservando masa y momento', () => {
  const w = createWorld();
  const a = body(w, 30, 0, 1.2, { vx: 1, vy: 0 });
  const b = body(w, 30.5, 0, 0.8, { vx: -1, vy: 0.5 });
  const m = a.m + b.m;
  const px = a.m * a.vx + b.m * b.vx;
  const py = a.m * a.vy + b.m * b.vy;
  const events = step(w, 1e-6);
  assert.strictEqual(events.filter((e) => e.type === 'merge').length, 1);
  assert.strictEqual(w.bodies.length, 1);
  const s = w.bodies[0];
  assert.ok(Math.abs(s.m - m) < 1e-9);
  assert.ok(Math.abs(s.m * s.vx - px) < 1e-3 && Math.abs(s.m * s.vy - py) < 1e-3);
  assert.ok(Math.abs(s.radius - radiusFromMass(m)) < 1e-9);
});

test('un planeta que cae en la estrella es absorbido', () => {
  const w = createWorld();
  body(w, 4.2, 0, 1);
  assert.strictEqual(step(w, 1e-6).find((e) => e.type === 'absorb')?.type, 'absorb');
  assert.strictEqual(w.bodies.length, 0);
});

test('un cuerpo lanzado muy rápido escapa y se elimina', () => {
  const w = createWorld({ escapeRadius: 100 });
  body(w, 50, 0, 1, { vx: 500, vy: 0 });
  let escaped = false;
  for (let i = 0; i < 400 && !escaped; i++) escaped = step(w, 1 / 60).some((e) => e.type === 'escape');
  assert.ok(escaped);
});

test('predictPath devuelve una trayectoria que empieza en el punto de lanzamiento', () => {
  const w = createWorld();
  const v = circularVelocity(w, 25, 0);
  const path = predictPath(w, 25, 0, 0, v.vx, v.vy, 0, 100);
  assert.deepStrictEqual(path[0], [25, 0, 0]);
  assert.ok(path.length > 50);
  for (const [x, y, z] of path) assert.ok(Math.abs(Math.hypot(x, y, z) - 25) < 1);
});

test('un satélite colocado junto a un planeta queda ligado a él durante muchas órbitas', () => {
  const w = createWorld();
  const earth = body(w, 24, 0, 1, circularVelocity(w, 24, 0));
  const d = 1.7;
  const speed = orbitSpeed(w, earth.m, d);
  // misma construcción que el sandbox: velocidad del planeta + circular relativa a él
  const sat = body(w, 24 + d, 0, 0.35, { hitRadius: 0.05, m: SATELLITE_MASS, vx: earth.vx, vy: earth.vy + speed });
  let maxD = 0;
  let events = [];
  for (let i = 0; i < 30000 && !events.length; i++) {
    events = step(w, 1 / 180);
    maxD = Math.max(maxD, Math.hypot(sat.x - earth.x, sat.y - earth.y));
  }
  assert.deepStrictEqual(events, [], 'no debe fusionarse ni escapar');
  assert.ok(maxD < 3.2, `distancia máxima ${maxD.toFixed(2)}`);
});

test('los cuerpos sin z funcionan como antes (z=0 por defecto)', () => {
  const w = createWorld();
  const b = { x: 20, y: 0, m: massFromRadius(1), radius: 1, ...circularVelocity(w, 20, 0) };
  w.bodies.push(b);
  for (let i = 0; i < 500; i++) step(w, 1 / 180);
  assert.strictEqual(b.z, 0);
  assert.strictEqual(b.vz, 0);
});

test('una órbita en un plano inclinado se mantiene plana y estable', () => {
  const w = createWorld();
  const n = { x: 0, y: -Math.sin(0.7), z: Math.cos(0.7) }; // plano inclinado 0,7 rad
  const pos = { x: 22, y: 0, z: 0 };
  const v = circularVelocity3(w, w.starMass, pos, n);
  const b = body(w, pos.x, pos.y, 1, { z: pos.z, ...v });
  const e0 = totalEnergy(w);
  let maxOff = 0;
  for (let i = 0; i < 20000; i++) {
    step(w, 1 / 180);
    maxOff = Math.max(maxOff, Math.abs(b.x * n.x + b.y * n.y + b.z * n.z)); // distancia al plano
  }
  assert.ok(maxOff < 1e-6, `se sale del plano: ${maxOff}`);
  assert.ok(Math.abs(Math.hypot(b.x, b.y, b.z) - 22) < 0.5);
  assert.ok(Math.abs((totalEnergy(w) - e0) / e0) < 1e-3);
  assert.ok(Math.abs(b.z) > 1, 'debe tener componente fuera del plano XY');
});

test('circularVelocity3 en el plano XY coincide con circularVelocity', () => {
  const w = createWorld();
  const a = circularVelocity(w, 15, 5);
  const b = circularVelocity3(w, w.starMass, { x: 15, y: 5, z: 0 }, { x: 0, y: 0, z: 1 });
  assert.ok(Math.abs(a.vx - b.vx) < 1e-9 && Math.abs(a.vy - b.vy) < 1e-9 && Math.abs(b.vz) < 1e-12);
});

test('colisión 3D: dos cuerpos a distinta z se fusionan conservando el momento', () => {
  const w = createWorld();
  const a = body(w, 30, 0, 1, { z: 5, vz: 1 });
  const b = body(w, 30, 0, 1, { z: 5.4, vz: -3 });
  const pz = a.m * a.vz + b.m * b.vz;
  step(w, 1e-6);
  assert.strictEqual(w.bodies.length, 1);
  assert.ok(Math.abs(w.bodies[0].m * w.bodies[0].vz - pz) < 1e-3);
});
