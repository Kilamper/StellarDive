// Ajustes persistentes del usuario (idioma, sonido, contraste, bajo consumo).
const KEY = 'stellardive.settings';

function detectLang() {
  const l = (navigator.language || 'es').toLowerCase();
  return l.startsWith('es') ? 'es' : 'en';
}

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {};
  } catch {
    return {};
  }
}

const stored = read();

export const settings = {
  lang: stored.lang === 'es' || stored.lang === 'en' ? stored.lang : detectLang(),
  muted: !!stored.muted,
  contrast: !!stored.contrast,
  lowPower: typeof stored.lowPower === 'boolean' ? stored.lowPower : null, // null = automático
};

const listeners = new Set();

export function isLowPower() {
  if (settings.lowPower !== null) return settings.lowPower;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  return !!coarse || (navigator.hardwareConcurrency || 8) <= 4;
}

export function setSetting(key, value) {
  settings[key] = value;
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    /* almacenamiento no disponible */
  }
  listeners.forEach((fn) => fn(key, value));
}

export function onSettingChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
