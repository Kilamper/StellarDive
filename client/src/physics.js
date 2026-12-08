// Física N-cuerpos en 3D para el Sistema Interactivo. Sin dependencias: se puede probar en Node.
// Cada cuerpo: { x, y, z, vx, vy, vz, m, radius, hitRadius? }. z y vz valen 0 si no se indican.

export const STARS = {
  sun: { radius: 4, tex: null, tint: 0xffffff, bright: 1.6, light: 0xffffff, intensity: 1.6, mass: 1000, glow: [0xffb347, 0xff7a1a] },
  red: { radius: 2.6, tex: 'star_red', tint: 0xffffff, bright: 1.5, light: 0xff7a55, intensity: 1.1, mass: 450, glow: [0xff5a3a, 0xaa2200] },
  blue: { radius: 6.5, tex: 'star_blue', tint: 0xffffff, bright: 1.9, light: 0xaed0ff, intensity: 2.6, mass: 2600, glow: [0x7fb4ff, 0x3a6aff] },
};

// Masa ∝ r² (sandbox): así los planetas pequeños retienen satélites sin que los gigantes dominen el sistema.
export const DENSITY = 8;
export const SATELLITE_MASS = 0.02;
export const massFromRadius = (r) => DENSITY * r * r;
export const radiusFromMass = (m) => Math.sqrt(m / DENSITY);

export function createWorld({ G = 1, starMass = 1000, starRadius = 4, softening = 0.6, escapeRadius = 420 } = {}) {
  return { G, starMass, starRadius, softening, escapeRadius, bodies: [] };
}

/** Velocidad circular a distancia d de una masa M, teniendo en cuenta el suavizado de la fuerza. */
export function orbitSpeed(world, M, d) {
  const e2 = world.softening * world.softening;
  return Math.sqrt((world.G * M * d * d) / Math.pow(d * d + e2, 1.5));
}

/** Velocidad circular alrededor de la estrella en (x, y) sobre el plano z=0. dir=+1 antihorario. */
export function circularVelocity(world, x, y, dir = 1) {
  const r = Math.hypot(x, y);
  const v = orbitSpeed(world, world.starMass, r);
  return { vx: (-y / r) * v * dir, vy: (x / r) * v * dir };
}

/**
 * Velocidad circular alrededor de un centro en un plano cualquiera.
 * rel = posición relativa al centro, normal = normal del plano de la órbita.
 */
export function circularVelocity3(world, mass, rel, normal, dir = 1) {
  const d = Math.hypot(rel.x, rel.y, rel.z) || 1;
  // tangente = normal × r̂
  let tx = normal.y * rel.z - normal.z * rel.y;
  let ty = normal.z * rel.x - normal.x * rel.z;
  let tz = normal.x * rel.y - normal.y * rel.x;
  const tl = Math.hypot(tx, ty, tz) || 1;
  const speed = orbitSpeed(world, mass, d) * dir;
  tx = (tx / tl) * speed;
  ty = (ty / tl) * speed;
  tz = (tz / tl) * speed;
  return { vx: tx, vy: ty, vz: tz };
}

function accelerations(world, out) {
  const { bodies, G, starMass, softening } = world;
  const e2 = softening * softening;
  for (let i = 0; i < bodies.length; i++) {
    const b = bodies[i];
    const r2 = b.x * b.x + b.y * b.y + b.z * b.z + e2;
    const inv = (G * starMass) / (r2 * Math.sqrt(r2));
    out[i * 3] = -b.x * inv;
    out[i * 3 + 1] = -b.y * inv;
    out[i * 3 + 2] = -b.z * inv;
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dz = b.z - a.z;
      const d2 = dx * dx + dy * dy + dz * dz + e2;
      const inv = G / (d2 * Math.sqrt(d2));
      out[i * 3] += dx * inv * b.m;
      out[i * 3 + 1] += dy * inv * b.m;
      out[i * 3 + 2] += dz * inv * b.m;
      out[j * 3] -= dx * inv * a.m;
      out[j * 3 + 1] -= dy * inv * a.m;
      out[j * 3 + 2] -= dz * inv * a.m;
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
  if (accBuf.length < n * 3) accBuf = new Float64Array(n * 3 + 48);
  for (const b of bodies) {
    if (b.z === undefined) b.z = 0;
    if (b.vz === undefined) b.vz = 0;
  }
  accelerations(world, accBuf);
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    b.vx += accBuf[i * 3] * dt * 0.5;
    b.vy += accBuf[i * 3 + 1] * dt * 0.5;
    b.vz += accBuf[i * 3 + 2] * dt * 0.5;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    b.z += b.vz * dt;
  }
  accelerations(world, accBuf);
  for (let i = 0; i < n; i++) {
    const b = bodies[i];
    b.vx += accBuf[i * 3] * dt * 0.5;
    b.vy += accBuf[i * 3 + 1] * dt * 0.5;
    b.vz += accBuf[i * 3 + 2] * dt * 0.5;
  }
  return resolveCollisions(world);
}

function resolveCollisions(world) {
  const events = [];
  const { bodies } = world;
  for (let i = bodies.length - 1; i >= 0; i--) {
    const b = bodies[i];
    const d = Math.hypot(b.x, b.y, b.z);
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
        if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) >= ((a.hitRadius ?? a.radius) + (b.hitRadius ?? b.radius)) * 0.85) continue;
        const big = a.m >= b.m ? a : b;
        const small = big === a ? b : a;
        const m = a.m + b.m;
        big.x = (a.x * a.m + b.x * b.m) / m;
        big.y = (a.y * a.m + b.y * b.m) / m;
        big.z = (a.z * a.m + b.z * b.m) / m;
        big.vx = (a.vx * a.m + b.vx * b.m) / m; // se conserva el momento lineal
        big.vy = (a.vy * a.m + b.vy * b.m) / m;
        big.vz = (a.vz * a.m + b.vz * b.m) / m;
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

/** Trayectoria prevista bajo la gravedad de la estrella (para la flecha de lanzamiento). Devuelve [x,y,z][]. */
export function predictPath(world, x, y, z, vx, vy, vz, steps = 160, dt = 0.05) {
  const pts = [[x, y, z]];
  const e2 = world.softening * world.softening;
  const GM = world.G * world.starMass;
  for (let i = 0; i < steps; i++) {
    let r2 = x * x + y * y + z * z + e2;
    let inv = GM / (r2 * Math.sqrt(r2));
    vx += -x * inv * dt * 0.5;
    vy += -y * inv * dt * 0.5;
    vz += -z * inv * dt * 0.5;
    x += vx * dt;
    y += vy * dt;
    z += vz * dt;
    r2 = x * x + y * y + z * z + e2;
    inv = GM / (r2 * Math.sqrt(r2));
    vx += -x * inv * dt * 0.5;
    vy += -y * inv * dt * 0.5;
    vz += -z * inv * dt * 0.5;
    if (Math.hypot(x, y, z) < world.starRadius) break;
    pts.push([x, y, z]);
  }
  return pts;
}

export function totalEnergy(world) {
  let e = 0;
  for (const b of world.bodies) {
    const z = b.z ?? 0;
    const vz = b.vz ?? 0;
    e += 0.5 * b.m * (b.vx * b.vx + b.vy * b.vy + vz * vz);
    e -= (world.G * world.starMass * b.m) / Math.hypot(b.x, b.y, z);
  }
  return e;
}
