import { test, expect } from '@playwright/test';
import { PLANETS } from '../client/src/planets_data.js';

const NOISE = /GL Driver|GPU stall|loseContext|Blit|\[vite\]|AudioContext/;

// La pantalla de carga se cierra sola; saltarla es opcional y puede competir con su fundido.
async function skipLoader(page) {
  await page.locator('.loader-skip').click({ timeout: 2000 }).catch(() => {});
  await expect(page.locator('.loader')).toHaveCount(0, { timeout: 15_000 });
}

test.beforeEach(async ({ page }) => {
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) page.errors.push(m.text());
  });
  await page.addInitScript(() => {
    try {
      localStorage.setItem('stellardive.settings', JSON.stringify({ lang: 'es', muted: true }));
    } catch {
      /* about:blank no permite localStorage */
    }
  });
});

test.afterEach(async ({ page }) => {
  expect(page.errors).toEqual([]);
});

test('el menú muestra los dos modos y cambia de idioma', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.card')).toHaveCount(2);
  await expect(page.getByText('Sistema Solar').first()).toBeVisible();
  await page.click('#setLang');
  await expect(page.getByText('Solar System').first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('Sistema Solar: carga, selecciona un planeta y vuelve con Esc', async ({ page }) => {
  await page.goto('/#/solar');
  await expect(page.locator('canvas.stage-canvas')).toBeVisible();
  await skipLoader(page);
  await expect(page.locator('.loader')).toHaveCount(0);
  await page.click('.planet-choice:has-text("Tierra")');
  await expect(page.locator('.info-panel .info-name')).toHaveText('Tierra');
  await expect(page.locator('.info-panel')).toContainText('12.742');
  await page.click('.planet-choice:has-text("Cometa")');
  await expect(page.locator('.info-panel .info-name')).toHaveText('Cometa');
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await expect(page.locator('canvas.stage-canvas')).toHaveCount(0);
});

test('Sistema Solar: las lunas se eligen desde el desplegable del planeta', async ({ page }) => {
  await page.goto('/#/solar');
  await skipLoader(page);
  await page.click('.planet-item:has-text("Júpiter") .moon-toggle');
  await expect(page.locator('.moon-menu .moon-menu-item')).toHaveCount(4);
  await page.click('.moon-menu-item:has-text("Ío")');
  await expect(page.locator('.moon-menu')).toBeHidden();
  await expect(page.locator('.info-panel .info-name')).toHaveText('Ío');
  await expect(page.locator('.info-panel .info-kind')).toHaveText('Luna de Júpiter');
  // Esc cierra el desplegable sin volver al menú
  await page.click('.planet-item:has-text("Tierra") .moon-toggle');
  await page.keyboard.press('Escape');
  await expect(page.locator('.moon-menu')).toBeHidden();
  await expect(page.locator('canvas.stage-canvas')).toBeVisible();
});

test('Sistema Solar: controles de tiempo (tiempo real, saltar a fecha, sincronizar)', async ({ page }) => {
  await page.goto('/#/solar');
  await skipLoader(page);
  const date = page.locator('.sim-date');
  await expect(date).toContainText('UTC');
  await page.click('.controller:has-text("Tiempo real (1 s = 1 s)") button');
  await expect(date).toContainText('Tiempo real');
  const year = String(new Date().getUTCFullYear());
  await expect(date).toContainText(year);

  const dateInput = page.locator('.controller:has-text("Ir a la fecha") input');
  await dateInput.fill('2030-07-04 18:30');
  await dateInput.press('Enter');
  await expect(date).toContainText('2030');
  await expect(date).toContainText('18:30');

  await dateInput.fill('2030-02-31'); // fecha imposible: se rechaza y se conserva la anterior
  await dateInput.press('Enter');
  await expect(dateInput).toHaveValue('2030-07-04');

  await page.selectOption('.controller:has-text("Velocidad del tiempo") select', { label: '1 año por segundo' });
  await expect(date).toContainText('1 año por segundo');
  await page.locator('.controller:has-text("Pausa") input').check(); // congela el avance para comprobar la sincronización
  await page.click('.controller:has-text("Ir a la fecha y hora actuales") button');
  await expect(date).toContainText(year);
});

test('Sistema Solar: la Luna orbita la Tierra con su periodo, sentido, fase y cara correctos', async ({ page }) => {
  await page.goto('/#/solar');
  await skipLoader(page);
  const measure = () => page.evaluate(() => window.__stellar.moonMeasure());
  const lon = (v) => (Math.atan2(-v[2], v[0]) * 180) / Math.PI; // longitud eclíptica (antihoraria desde +y)

  await page.selectOption('.controller:has-text("Velocidad del tiempo") select', { label: '1 día por segundo' });
  const a = await measure();
  await page.waitForTimeout(2500);
  const b = await measure();
  const days = (b.simMs - a.simMs) / 86400000;
  const dLon = ((lon(b.rel) - lon(a.rel) + 540) % 360) - 180;
  expect(days).toBeGreaterThan(0.2);
  expect(dLon / days).toBeGreaterThan(12.0); // ≈ +13,18°/día (prograda = antihoraria); la inclinación de 22° lo modula entre 12,2 y 14,2
  expect(dLon / days).toBeLessThan(14.5);
  expect(Math.hypot(...b.rel)).toBeCloseTo(2.4, 2); // distancia constante
  expect(b.nearSideDot).toBeGreaterThan(0.999); // siempre muestra la misma cara a la Tierra

  // Fases en fechas reales (elongación: 0° nueva, 90° creciente, 180° llena, 270° menguante)
  await page.locator('.controller:has-text("Pausa") input').check();
  const elong = async (date) => {
    const input = page.locator('.controller:has-text("Ir a la fecha") input');
    await input.fill(date);
    await input.press('Enter');
    await page.waitForTimeout(250);
    const m = await measure();
    return (((lon(m.rel) - lon(m.sunDir)) % 360) + 360) % 360;
  };
  const near = (x, target, tol) => Math.abs(((x - target + 540) % 360) - 180) < tol;
  expect(near(await elong('2026-12-09 23:52'), 0, 20)).toBe(true); // luna nueva
  expect(near(await elong('2026-12-24 01:28'), 180, 20)).toBe(true); // luna llena
});

test('Sistema Solar: las lunas de Júpiter y Saturno orbitan a su velocidad real, en sentido directo y mostrando siempre la misma cara', async ({ page }) => {
  await page.goto('/#/solar');
  await skipLoader(page);
  await page.selectOption('.controller:has-text("Velocidad del tiempo") select', { label: '1 hora por segundo' }); // sin saturación visual
  const lon = (v) => (Math.atan2(-v[2], v[0]) * 180) / Math.PI;
  const before = await page.evaluate(() => window.__stellar.moonsMeasure());
  await page.waitForTimeout(5000);
  const after = await page.evaluate(() => window.__stellar.moonsMeasure());
  const defs = Object.fromEntries(PLANETS.flatMap((p) => (p.moons ?? []).map((m) => [m.id, m])));

  let checked = 0;
  for (let i = 0; i < before.length; i++) {
    const id = before[i].moon;
    if (id === 'moon') continue; // la Luna tiene su propio test (órbita inclinada 22°)
    const days = (after[i].simMs - before[i].simMs) / 86400000;
    const dLon = ((lon(after[i].rel) - lon(before[i].rel) + 540) % 360) - 180;
    const expected = 360 / defs[id].periodDays; // °/día
    expect(days, id).toBeGreaterThan(0.05);
    expect(dLon / days / expected, `velocidad de ${id}`).toBeGreaterThan(0.96);
    expect(dLon / days / expected, `velocidad de ${id}`).toBeLessThan(1.04);
    expect(Math.hypot(...after[i].rel), `distancia de ${id}`).toBeCloseTo(defs[id].distance, 2);
    expect(after[i].nearSideDot, `cara de ${id}`).toBeGreaterThan(0.999);
    checked++;
  }
  expect(checked).toBe(5); // Ío, Europa, Ganímedes, Calisto, Titán
});

test('Sistema Solar: se puede elegir un astro con el teclado', async ({ page }) => {
  await page.goto('/#/solar');
  await skipLoader(page);
  await page.keyboard.press('4');
  await expect(page.locator('.planet-choice input:checked')).toHaveCount(1);
  await expect(page.locator('.info-panel .info-name')).toHaveText('Tierra');
});

test('Sistema Interactivo: crear, deshacer, gravedad y compartir', async ({ page }) => {
  await page.goto('/#/interactive');
  await skipLoader(page);
  const count = page.locator('.toolbar-count');
  await expect(count).toHaveText('0/40');
  await page.mouse.click(400, 300);
  await page.mouse.click(900, 500);
  await expect(count).toHaveText('2/40');
  await page.click('[data-act="undo"]');
  await expect(count).toHaveText('1/40');
  await page.selectOption('.controller:has-text("Modo") select', { label: 'Gravedad real' });
  await page.mouse.click(700, 600);
  await expect(count).toHaveText('2/40');
  await page.click('.controller:has-text("Compartir") button');
  await expect.poll(() => page.url()).toContain('?s=');

  const shared = page.url();
  await page.goto('about:blank');
  await page.goto(shared);
  await skipLoader(page);
  await expect(page.locator('.toolbar-count')).toHaveText('2/40');
});

test('Sistema Interactivo: elegir cuerpo del menú, satélite y relanzar uno existente', async ({ page }) => {
  await page.goto('/#/interactive');
  await skipLoader(page);
  const count = page.locator('.toolbar-count');
  await expect(page.locator('.body-menu')).toBeVisible();
  await expect(page.locator('.body-item')).toHaveCount(12);
  // el menú ocupa el mismo ancho que el panel de controles
  const menuW = (await page.locator('.body-menu').boundingBox()).width;
  const guiW = (await page.locator('.stellar-gui').boundingBox()).width;
  expect(Math.abs(menuW - guiW)).toBeLessThan(4);

  await page.click('[data-act="pause"]'); // en pausa las posiciones no se mueven entre pasos del test
  await page.click('.body-item:has-text("Tierra")');
  await page.mouse.click(760, 330);
  await expect(count).toHaveText('1/40');

  await page.click('.body-item:has-text("Satélite")');
  await page.mouse.click(775, 335);
  await expect(count).toHaveText('2/40');
  await expect(page.locator('.toast')).toContainText('gravedad');
  await expect(page.locator('.controller:has-text("Modo") select option:checked')).toHaveText('Gravedad real');

  await page.click('[data-act="launch"]');
  await page.mouse.move(760, 330);
  await page.mouse.down();
  await page.mouse.move(840, 380, { steps: 4 });
  await page.mouse.up();
  await expect(page.locator('.toast').last()).toContainText('lanzado de nuevo');
  await expect(count).toHaveText('2/40'); // relanzar no crea otro cuerpo

  // lanzar desde un punto libre crea un cuerpo nuevo con el seleccionado
  await page.mouse.move(400, 200);
  await page.mouse.down();
  await page.mouse.move(450, 230, { steps: 4 });
  await page.mouse.up();
  await expect(count).toHaveText('3/40');
});

test('Sistema Interactivo: con la cámara girada el planeta se coloca en el plano visible', async ({ page }) => {
  await page.goto('/#/interactive');
  await skipLoader(page);
  await page.mouse.click(800, 400); // vista cenital: plano base XY
  await page.mouse.move(300, 200);
  await page.mouse.down();
  await page.mouse.move(300, 430, { steps: 10 }); // inclina la cámara
  await page.mouse.up();
  await page.mouse.click(930, 380);
  await expect(page.locator('.toolbar-count')).toHaveText('2/40');
  await page.click('.controller:has-text("Compartir") button');
  await expect.poll(() => page.url()).toContain('?s=');
  const code = new URL(page.url().replace('#', '')).search.split('s=')[1];
  const planets = await page.evaluate(async (c) => (await import('/src/share.js')).decodeState(c).planets, code);
  const tilt = (p) => Math.abs(p.qx) + Math.abs(p.qy) + Math.abs(p.qz);
  expect(tilt(planets[0])).toBeLessThan(1e-6); // el primero quedó en el plano base
  expect(tilt(planets[1])).toBeGreaterThan(0.2); // el segundo, en el plano girado
});

test('el cambio de idioma conserva el sistema creado', async ({ page }) => {
  await page.goto('/#/interactive');
  await skipLoader(page);
  await page.mouse.click(400, 300);
  await expect(page.locator('.toolbar-count')).toHaveText('1/40');
  await page.click('#setLang');
  await expect(page.locator('.toolbar-title')).toHaveText('Click the screen to place the chosen body');
  await expect(page.locator('.toolbar-count')).toHaveText('1/40');
});

test('alto contraste y bajo consumo se aplican', async ({ page }) => {
  await page.goto('/');
  await page.click('#setContrast');
  await expect(page.locator('body')).toHaveClass(/high-contrast/);
  await page.click('#setLow');
  await expect(page.locator('#setLow')).toHaveAttribute('aria-pressed', /true|false/);
});
