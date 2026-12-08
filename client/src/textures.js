// Texturas locales (public/textures). Fuente: Solar System Scope (CC BY 4.0)
// y ejemplos de three.js (MIT).
const T = '/textures/';

export const solar_system_textures = {
  sun: T + 'sun.jpg',
  mercury: T + 'mercury.jpg',
  venus: T + 'venus.jpg',
  venus_atmosphere: T + 'venus_atmosphere.jpg',
  earth: T + 'earth.jpg',
  earth_night: T + 'earth_night.jpg',
  earth_spec: T + 'earth_spec.jpg',
  earth_clouds: T + 'earth_clouds.jpg',
  moon: T + 'moon.jpg',
  mars: T + 'mars.jpg',
  jupiter: T + 'jupiter.jpg',
  saturn: T + 'saturn.jpg',
  uranus: T + 'uranus.jpg',
  neptune: T + 'neptune.jpg',
};

export const interactive_system_textures = {
  sun: solar_system_textures.sun,
  planets: [
    'earth', 'mars', 'jupiter', 'mercury', 'venus', 'moon', 'neptune', 'uranus', 'saturn',
  ].map((k) => solar_system_textures[k]),
};
