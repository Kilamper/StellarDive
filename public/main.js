// Enrutador mínimo por hash: #/ (menú), #/solar, #/interactive
const MODES = {
  '#/solar': { title: 'Sistema Solar', load: () => import('./solar_system.js') },
  '#/interactive': { title: 'Sistema Interactivo', load: () => import('./interactive_system.js') },
};

const menu = document.getElementById('menu');
const app = document.getElementById('app');
const stage = document.getElementById('stage');
const hudTitle = document.getElementById('hudTitle');
const hudHint = document.getElementById('hudHint');
const errorEl = document.getElementById('error');

let current = null; // { dispose }
let token = 0;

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
  if (current) {
    try {
      current.dispose();
    } catch (e) {
      console.error(e);
    }
    current = null;
  }
  stage.replaceChildren();
}

async function route() {
  unmount();
  const mode = MODES[location.hash];
  errorEl.hidden = true;
  if (!mode) {
    app.hidden = true;
    menu.hidden = false;
    document.title = 'StellarDive';
    return;
  }

  menu.hidden = true;
  app.hidden = false;
  document.title = `${mode.title} · StellarDive`;
  hudTitle.textContent = mode.title;
  hudHint.textContent = '';

  if (!webglAvailable()) {
    errorEl.textContent = 'Tu navegador no soporta WebGL, necesario para esta aplicación.';
    errorEl.hidden = false;
    return;
  }

  const mine = token;
  try {
    const mod = await mode.load();
    if (mine !== token) return; // el usuario navegó mientras cargaba el módulo
    current = mod.mount(stage);
    hudHint.textContent = current.hint || '';
  } catch (e) {
    console.error(e);
    errorEl.textContent = 'No se pudo cargar la escena. Recarga la página para reintentar.';
    errorEl.hidden = false;
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && location.hash in MODES) location.hash = '#/';
});
route();
