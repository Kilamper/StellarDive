// Física 2D N-cuerpos (plano XY) para el Sistema Interactivo. Sin dependencias: se puede probar en Node.

export const STARS = {
  sun: { radius: 4, tint: 0xffffff, bright: 1.6, light: 0xffffff, intensity: 1.6, mass: 1000, glow: [0xffb347, 0xff7a1a] },
  red: { radius: 2.6, tint: 0xff5a3c, bright: 1.5, light: 0xff7a55, intensity: 1.1, mass: 450, glow: [0xff5a3a, 0xaa2200] },
  blue: { radius: 6.5, tint: 0x8fbcff, bright: 1.9, light: 0xaed0ff, intensity: 2.6, mass: 2600, glow: [0x7fb4ff, 0x3a6aff] },
};

// Masa ∝ r² (sandbox): así los planetas pequeños retienen satélites sin que los gigantes dominen el sistema.
export const DENSITY = 8;
export const SATELLITE_MASS = 0.02;
export const massFromRadius = (r) => DENSITY * r * r;
export const radiusFromMass = (m) => Math.sqrt(m / DENSITY);

export function createWorld({ G = 1, starMass = 1000, starRadius = 4, softening = 0.6, escapeRadius = 420 } = {}) {
  return { G, starMass, starRadius, softening, escapeRadius, bodies: [] };
}

/** Velocidad circular alrededor de la estrella en (x, y). dir=+1 antihorario, -1 horario. */
export function circularVelocity(world, x, y, dir = 1) {
  const r = Math.hypot(x, y);
  const v = orbitSpeed(world, world.starMass, r);
  return { vx: (-y / r) * v * dir, vy: (x / r) * v * dir };
}

/** Velocidad circular a distancia d de una masa M, teniendo en cuenta el suavizado de la fuerza. */
export function orbitSpeed(world, M, d) {
  const e2 = world.softening * world.softening;
  return Math.sqrt((world.G * M * d * d) / Math.pow(d * d + e2, 1.5));
}

function accelerations(world, out) {
  const { bodies, G, starMass, softening } = world;
  const e2 = softening * softening;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const r2 = b.x * b.x + b.y * b.y + e2;
    const inv = (G * starMass) / (r2 * Math.sqrt(r2));
    out[i * 2] = -b.x * inv;
    out[i * 2 + 1] = -b.y * inv;
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy + e2;
      const inv = G / (d2 * Math.sqrt(d2));
      out[i * 2] += dx * inv * b.m;
      out[i * 2 + 1] += dy * inv * b.m;
      out[j * 2] -= dx * inv * a.m;
      out[j * 2 + 1] -= dy * inv * a.m;
    }
  }
}

let accBuf = new Float64Array(0);

/**
 * Un paso leapfrog (kick-drift-kick) + colisiones.
 * Devuelve eventos: {type:'merge', survivor, removed} | {type:'absorb', body} | {type:'escape', body}
 */
export function step(world, dt) {
  const { bodies } = world;
  const n = bodies.length;
  if (accBuf.length < n * 2) accBuf = new Float64Array(n * 2 + 32);
  accelerations(world, accBuf);
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    b.vx += accBuf[i * 2] * dt * 0.5;
    b.vy += accBuf[i * 2 + 1] * dt * 0.5;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
  }
  accelerations(world, accBuf);
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    b.vx += accBuf[i * 2] * dt * 0.5;
    b.vy += accBuf[i * 2 + 1] * dt * 0.5;
  }
  return resolveCollisions(world);
}

function resolveCollisions(world) {
  const events = [];
  const { bodies } = world;
  for (let i = bodies.length - 1; i >= 0; i--) {
    const b = bodies[i];
    const d = Math.hypot(b.x, b.y);
    if (d < world.starRadius + b.radius * 0.4) {
      bodies.splice(i, 1);
      events.push({ type: 'absorb', body: b });
    } else if (d > world.escapeRadius) {
      bodies.splice(i, 1);
      events.push({ type: 'escape', body: b });
    }
  }
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i];
        const b = bodies[j];
        // hitRadius permite que un cuerpo se dibuje grande pero colisione como uno pequeño (satélites)
        if (Math.hypot(a.x - b.x, a.y - b.y) >= ((a.hitRadius ?? a.radius) + (b.hitRadius ?? b.radius)) * 0.85) continue;
        const big = a.m >= b.m ? a : b;
        const small = big === a ? b : a;
        const m = a.m + b.m;
        big.x = (a.x * a.m + b.x * b.m) / m;
        big.y = (a.y * a.m + b.y * b.m) / m;
        big.vx = (a.vx * a.m + b.vx * b.m) / m; // se conserva el momento lineal
        big.vy = (a.vy * a.m + b.vy * b.m) / m;
        big.m = m;
        big.radius = radiusFromMass(m);
        bodies.splice(bodies.indexOf(small), 1);
        events.push({ type: 'merge', survivor: big, removed: small });
        merged = true;
        break outer;
      }
    }
  }
  return events;
}

/** Trayectoria prevista bajo la gravedad de la estrella (para la flecha de lanzamiento). */
export function predictPath(world, x, y, vx, vy, steps = 160, dt = 0.05) {
  const pts = [[x, y]];
  const e2 = world.softening * world.softening;
  const GM = world.G * world.starMass;
  for (let i = 0; i < steps; i++) {
    let r2 = x * x + y * y + e2;
    let inv = GM / (r2 * Math.sqrt(r2));
    vx += -x * inv * dt * 0.5;
    vy += -y * inv * dt * 0.5;
    x += vx * dt;
    y += vy * dt;
    r2 = x * x + y * y + e2;
    inv = GM / (r2 * Math.sqrt(r2));
    vx += -x * inv * dt * 0.5;
    vy += -y * inv * dt * 0.5;
    if (Math.hypot(x, y) < world.starRadius) break;
    pts.push([x, y]);
  }
  return pts;
}

export function totalEnergy(world) {
  let e = 0;
  for (const b of world.bodies) {
    e += 0.5 * b.m * (b.vx * b.vx + b.vy * b.vy);
    e -= (world.G * world.starMass * b.m) / Math.hypot(b.x, b.y);
  }
  return e;
}
