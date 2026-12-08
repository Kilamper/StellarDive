// Datos del Sistema Solar (unidades de escena, velocidades en rad/s, giros en rad/s).
export const SUN = { radius: 8, spin: 0.05 };

export const PLANETS = [
  { id: 'mercury', name: 'Mercurio', radius: 0.5, distance: 14, eccentricity: 0.2, orbitSpeed: 0.78, spin: 0.1, tilt: 0.03, texture: 'mercury' },
  {
    id: 'venus', name: 'Venus', radius: 0.75, distance: 19, eccentricity: 0.01, orbitSpeed: 0.37, spin: 0.05, tilt: 177, texture: 'venus',
    cloudLayer: { texture: 'venus_atmosphere', scale: 1.04, opacity: 0.75, spin: 0.08 },
    glow: { color: 0xffc98a, scale: 1.18 },
  },
  {
    id: 'earth', name: 'Tierra', radius: 1, distance: 24, eccentricity: 0.017, orbitSpeed: 0.25, spin: 1.0, tilt: 23.4, texture: 'earth',
    cloudLayer: { texture: 'earth_clouds', scale: 1.015, opacity: 1, spin: 1.12, alpha: true },
    glow: { color: 0x4f9bff, scale: 1.14 },
    moon: { name: 'Luna', radius: 0.27, distance: 2.4, orbitSpeed: 0.9, texture: 'moon' },
  },
  { id: 'mars', name: 'Marte', radius: 0.8, distance: 29, eccentricity: 0.09, orbitSpeed: 0.15, spin: 0.98, tilt: 25.2, texture: 'mars', glow: { color: 0xff8a5c, scale: 1.1 } },
  { id: 'jupiter', name: 'Júpiter', radius: 2.5, distance: 38, eccentricity: 0.05, orbitSpeed: 0.035, spin: 2.4, tilt: 3.1, texture: 'jupiter' },
  {
    id: 'saturn', name: 'Saturno', radius: 2, distance: 48, eccentricity: 0.06, orbitSpeed: 0.0165, spin: 2.2, tilt: 26.7, texture: 'saturn',
    rings: { inner: 1.35, outer: 2.4 },
  },
  { id: 'uranus', name: 'Urano', radius: 1.5, distance: 61, eccentricity: 0.05, orbitSpeed: 0.0072, spin: 1.4, tilt: 97.8, texture: 'uranus', glow: { color: 0x9fe8f0, scale: 1.1 } },
  { id: 'neptune', name: 'Neptuno', radius: 1.6, distance: 68, eccentricity: 0.01, orbitSpeed: 0.0043, spin: 1.5, tilt: 28.3, texture: 'neptune', glow: { color: 0x4f6bff, scale: 1.1 } },
];

// Posición sobre una elipse con el Sol en uno de sus focos.
export function orbitPosition(def, angle) {
  const a = def.distance;
  const e = def.eccentricity;
  const b = a * Math.sqrt(1 - e * e);
  return { x: a * (Math.cos(angle) - e), z: b * Math.sin(angle) };
}

export function orbitPoints(def, count = 160) {
  const pts = [];
  for (let i = 0; i < count; i++) pts.push(orbitPosition(def, (i / count) * Math.PI * 2));
  return pts;
}
