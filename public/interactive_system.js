import * as THREE from 'three';
import { createStage, createTextureLoader, createGlow } from './common.js';
import { showLoadingScreen } from './loading_screen.js';
import { interactive_system_textures as TEX } from './textures.js';

const MAX_PLANETS = 40;
const SUN_RADIUS = 4;
const MAX_ORBIT = 140;

const rand = (min, max) => Math.random() * (max - min) + min;

/* ---------- Texturas procedurales de planetas ficticios ---------- */
const PALETTES = [
  { name: 'lava', stops: ['#1a0500', '#6b1a00', '#ff5a00', '#ffd27a'], bands: 0.2 },
  { name: 'hielo', stops: ['#1b3b5a', '#6fb3d9', '#d8f1ff', '#ffffff'], bands: 0.1 },
  { name: 'desierto', stops: ['#4a2a12', '#9c5b2a', '#d9a066', '#f4d9a8'], bands: 0.35 },
  { name: 'tóxico', stops: ['#0e2a12', '#2f7a2a', '#9ad03a', '#e4f58a'], bands: 0.5 },
  { name: 'gaseoso', stops: ['#2a1245', '#6a3fa8', '#c08cf0', '#f2d9ff'], bands: 0.9 },
];

function hash(x, y, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// Ruido de valor periódico en x (para que la textura cierre sin costura)
function noise(u, v, period, seed) {
  const x = u * period;
  const y = v * period * 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const px = (i) => ((i % period) + period) % period;
  const a = hash(px(x0), y0, seed);
  const b = hash(px(x0 + 1), y0, seed);
  const c = hash(px(x0), y0 + 1, seed);
  const d = hash(px(x0 + 1), y0 + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function paletteColor(stops, t) {
  const n = stops.length - 1;
  const i = Math.min(n - 1, Math.floor(t * n));
  const f = t * n - i;
  const c1 = new THREE.Color(stops[i]);
  const c2 = new THREE.Color(stops[i + 1]);
  return c1.lerp(c2, f);
}

function makeProceduralTexture(palette, seed) {
  const W = 512;
  const H = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W;
      const v = y / H;
      let n = 0;
      let amp = 0.5;
      let per = 4;
      for (let o = 0; o < 4; o++) {
        n += amp * noise(u, v, per, seed + o);
        amp *= 0.5;
        per *= 2;
      }
      const band = 0.5 + 0.5 * Math.sin(v * Math.PI * 14 + n * 6);
      const t = Math.min(1, Math.max(0, n * (1 - palette.bands) + band * palette.bands * 0.9));
      const c = paletteColor(palette.stops, t);
      const i = (y * W + x) * 4;
      img.data[i] = c.r * 255;
      img.data[i + 1] = c.g * 255;
      img.data[i + 2] = c.b * 255;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function mount(container) {
  const manager = new THREE.LoadingManager();
  const stage = createStage(container, { fov: 60, position: [0, 0, 55], minDistance: 8, maxDistance: 260 });
  const { scene, camera, renderer } = stage;
  const load = createTextureLoader(manager, renderer);

  // Sol
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(SUN_RADIUS, 64, 48),
    new THREE.MeshBasicMaterial({ map: load(TEX.sun) })
  );
  scene.add(sun);
  sun.add(createGlow(0xffb347, SUN_RADIUS * 5.5), createGlow(0xff7a1a, SUN_RADIUS * 10));
  scene.add(new THREE.AmbientLight(0xffffff, 0.15));
  scene.add(new THREE.PointLight(0xffffff, 2.2, 0, 0));

  // Plano invisible z=0 para intersectar los clics
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(1000, 1000), new THREE.MeshBasicMaterial({ visible: false }));
  scene.add(plane);

  // Texturas de planetas reales cargadas una sola vez, procedurales bajo demanda
  const realTextures = TEX.planets.map((url) => load(url));
  const proceduralCache = [];
  function pickTexture() {
    const total = realTextures.length + PALETTES.length;
    const i = Math.floor(Math.random() * total);
    if (i < realTextures.length) return realTextures[i];
    const k = i - realTextures.length;
    return (proceduralCache[k] ||= makeProceduralTexture(PALETTES[k], 11 + k * 7));
  }

  const planets = [];
  const sphereGeo = new THREE.SphereGeometry(1, 40, 28); // compartida; se escala por planeta
  let paused = false;

  function addPlanet(px, py) {
    if (planets.length >= MAX_PLANETS) {
      removePlanet(planets[0]); // reemplaza al más antiguo
    }
    const radius = rand(0.6, 2.4);
    const k = rand(0.6, 1); // relación entre semiejes
    // Semieje mayor 'a' tal que el punto clicado pertenece a la elipse
    let a = Math.sqrt(px * px + (py / k) ** 2);
    const minA = SUN_RADIUS + radius + 3;
    if (a < minA) a = minA;
    if (a > MAX_ORBIT) return false;
    const b = a * k;
    const angle = Math.atan2(py / k, px);

    const mesh = new THREE.Mesh(sphereGeo, new THREE.MeshPhongMaterial({ map: pickTexture(), shininess: 5 }));
    mesh.scale.setScalar(0.001);
    scene.add(mesh);

    const pts = [];
    for (let i = 0; i < 96; i++) {
      const t = (i / 96) * Math.PI * 2;
      pts.push(new THREE.Vector3(a * Math.cos(t), b * Math.sin(t), 0));
    }
    const orbit = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.3 })
    );
    scene.add(orbit);

    const p = {
      mesh,
      orbit,
      a,
      b,
      angle,
      radius,
      speed: 0.9 * Math.pow(12 / a, 1.2) * (Math.random() < 0.15 ? -1 : 1),
      spin: rand(0.3, 2.2),
      born: 0,
    };
    planets.push(p);
    updateCount();
    return true;
  }

  function removePlanet(p) {
    const i = planets.indexOf(p);
    if (i < 0) return;
    planets.splice(i, 1);
    scene.remove(p.mesh, p.orbit);
    p.mesh.material.dispose();
    p.orbit.geometry.dispose();
    p.orbit.material.dispose();
    updateCount();
  }

  stage.onUpdate((dt) => {
    const sdt = paused ? 0 : dt;
    sun.rotation.y += 0.1 * sdt;
    for (const p of planets) {
      p.born = Math.min(1, p.born + dt * 2.5);
      const ease = 1 - Math.pow(1 - p.born, 3);
      p.mesh.scale.setScalar(Math.max(0.001, p.radius * ease));
      p.angle += p.speed * sdt;
      p.mesh.position.set(p.a * Math.cos(p.angle), p.b * Math.sin(p.angle), 0);
      p.mesh.rotation.y += p.spin * sdt;
    }
  });

  /* ---------- Entrada: clic (no arrastre) con pointer events ---------- */
  const raycaster = new THREE.Raycaster();
  const canvas = renderer.domElement;
  let down = null;
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 500;
    down = null;
    if (moved > 6 || !quick) return;
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(plane)[0];
    if (hit) addPlanet(hit.point.x, hit.point.y);
  });

  /* ---------- Barra de herramientas ---------- */
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.innerHTML = `
    <p class="toolbar-title">Pulsa en pantalla para agregar planetas</p>
    <div class="toolbar-actions">
      <button type="button" class="btn btn-sm" data-act="random">Planeta aleatorio</button>
      <button type="button" class="btn btn-sm" data-act="undo">Deshacer</button>
      <button type="button" class="btn btn-sm" data-act="clear">Limpiar</button>
      <button type="button" class="btn btn-sm" data-act="pause" aria-pressed="false">Pausa</button>
      <span class="toolbar-count" aria-live="polite"></span>
    </div>`;
  container.appendChild(toolbar);
  const countEl = toolbar.querySelector('.toolbar-count');
  const undoBtn = toolbar.querySelector('[data-act="undo"]');
  const clearBtn = toolbar.querySelector('[data-act="clear"]');
  function updateCount() {
    countEl.textContent = `${planets.length}/${MAX_PLANETS}`;
    undoBtn.disabled = clearBtn.disabled = planets.length === 0;
  }
  updateCount();

  function doAction(act) {
    if (act === 'random') {
      for (let i = 0; i < 20 && !addPlanet(...randomPoint()); i++); // reintenta si cae fuera de rango
    } else if (act === 'undo') {
      if (planets.length) removePlanet(planets[planets.length - 1]);
    } else if (act === 'clear') {
      [...planets].forEach(removePlanet);
    } else if (act === 'pause') {
      paused = !paused;
      toolbar.querySelector('[data-act="pause"]').setAttribute('aria-pressed', String(paused));
      toolbar.querySelector('[data-act="pause"]').textContent = paused ? 'Reanudar' : 'Pausa';
    }
  }
  function randomPoint() {
    const r = rand(SUN_RADIUS + 6, 60);
    const t = rand(0, Math.PI * 2);
    return [r * Math.cos(t), r * Math.sin(t)];
  }
  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (btn) doAction(btn.dataset.act);
  });

  function onKey(e) {
    if (e.code === 'Space') {
      e.preventDefault();
      doAction('pause');
    } else if (e.key === 'z' && (e.ctrlKey || e.metaKey)) {
      doAction('undo');
    }
  }
  window.addEventListener('keydown', onKey);

  const loader = showLoadingScreen(container, manager);

  return {
    hint: 'Clic para crear un planeta · arrastra para girar · rueda para acercar · Espacio pausa',
    dispose() {
      window.removeEventListener('keydown', onKey);
      loader.hide();
      toolbar.remove();
      sphereGeo.dispose();
      proceduralCache.forEach((t) => t.dispose());
      stage.dispose();
    },
  };
}
