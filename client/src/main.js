import './style.css';
import { settings, setSetting, onSettingChange, isLowPower } from './settings.js';
import { t, applyStatic } from './i18n.js';
import { applyMuted } from './audio.js';

// Enrutador por hash: #/ (menú), #/solar, #/interactive[?s=...]
const MODES = {
  '#/solar': { titleKey: 'menu.solar.title', load: () => import('./solar_system.js') },
  '#/interactive': { titleKey: 'menu.inter.title', load: () => import('./interactive_system.js') },
};

const menu = document.getElementById('menu');
const app = document.getElementById('app');
const stage = document.getElementById('stage');
const hudTitle = document.getElementById('hudTitle');
const hudHint = document.getElementById('hudHint');
const errorEl = document.getElementById('error');

let current = null; // { dispose, getState? }
let token = 0;

function parseHash() {
  const [path, query = ''] = location.hash.split('?');
  return { path: path || '#/', params: new URLSearchParams(query) };
}

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

function unmount() {
  token++;
  let state = null;
  if (current) {
    try {
      state = current.getState?.() ?? null;
      current.dispose();
    } catch (e) {
      console.error(e);
    }
    current = null;
  }
  stage.replaceChildren();
  return state;
}

async function route(restore = null) {
  const prev = unmount();
  const { path, params } = parseHash();
  const mode = MODES[path];
  errorEl.hidden = true;
  if (!mode) {
    app.hidden = true;
    menu.hidden = false;
    document.title = 'StellarDive';
    return;
  }

  menu.hidden = true;
  app.hidden = false;
  const title = t(mode.titleKey);
  document.title = `${title} · StellarDive`;
  hudTitle.textContent = title;
  hudHint.textContent = '';

  if (!webglAvailable()) {
    errorEl.textContent = t('error.webgl');
    errorEl.hidden = false;
    return;
  }

  const mine = token;
  try {
    const mod = await mode.load();
    if (mine !== token) return; // el usuario navegó mientras cargaba el módulo
    current = mod.mount(stage, { params, restore });
    hudHint.textContent = current.hint || '';
  } catch (e) {
    console.error(e);
    errorEl.textContent = t('error.load');
    errorEl.hidden = false;
  }
}

/* ---------- Barra de ajustes ---------- */
const btnLang = document.getElementById('setLang');
const btnSound = document.getElementById('setSound');
const btnContrast = document.getElementById('setContrast');
const btnLow = document.getElementById('setLow');

function syncSettingsUI() {
  btnLang.textContent = settings.lang.toUpperCase();
  btnLang.setAttribute('aria-label', t('settings.lang'));
  btnLang.title = t('settings.lang');
  btnSound.setAttribute('aria-pressed', String(!settings.muted));
  btnSound.textContent = settings.muted ? '♪̸' : '♪';
  btnContrast.setAttribute('aria-pressed', String(settings.contrast));
  btnLow.setAttribute('aria-pressed', String(isLowPower()));
  document.body.classList.toggle('high-contrast', settings.contrast);
}

btnLang.addEventListener('click', () => setSetting('lang', settings.lang === 'es' ? 'en' : 'es'));
btnSound.addEventListener('click', () => setSetting('muted', !settings.muted));
btnContrast.addEventListener('click', () => setSetting('contrast', !settings.contrast));
btnLow.addEventListener('click', () => setSetting('lowPower', !isLowPower()));

onSettingChange((key) => {
  syncSettingsUI();
  if (key === 'muted') return applyMuted();
  if (key === 'lang') {
    applyStatic();
    document.getElementById('error').textContent = '';
  }
  // Idioma, contraste y bajo consumo requieren reconstruir la escena (conservando el estado).
  if (current) {
    const state = current.getState?.() ?? null;
    route(state);
  } else if (!menu.hidden) {
    syncSettingsUI();
  }
});

window.addEventListener('hashchange', () => route());
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && parseHash().path in MODES) location.hash = '#/';
});

applyStatic();
syncSettingsUI();
route();
