import * as THREE from 'three';
import { GUI } from 'three/examples/jsm/libs/lil-gui.module.min.js';
import { createStage, createTextureLoader, createGlow } from './common.js';
import { showLoadingScreen } from './loading_screen.js';
import { interactive_system_textures as TEX } from './textures.js';
import { proceduralTexture, disposeProceduralTextures, makeRingTexture } from './procedural.js';
import { STARS, SATELLITE_MASS, createWorld, circularVelocity, orbitSpeed, step, predictPath, massFromRadius } from './physics.js';
import { encodeState, decodeState, MAX_PLANETS } from './share.js';
import { startAmbient, stopAmbient, blip, boom } from './audio.js';
import { t } from './i18n.js';
import { settings } from './settings.js';
import { announce } from './announce.js';

const MAX_ORBIT = 140;
const TRAIL_LEN = 220;
const SAVE_KEY = 'stellardive.saved';
const HOME = [0, 0, 70];
const PROC_KEYS = ['lava', 'ice', 'desert', 'toxic', 'gas', 'pluto'];
const TEX_NAMES = ['earth', 'mars', 'jupiter', 'mercury', 'venus', 'moon', 'neptune', 'uranus', 'saturn', ...PROC_KEYS];
const RANDOM_TEX_COUNT = 14; // los aleatorios no incluyen Plutón ni el satélite
const SAT = 15; // índice de textura reservado al satélite artificial
const SAT_RADIUS = 0.35;

// Catálogo del menú izquierdo: tex = índice en TEX_NAMES
const CATALOG = [
  { key: 'random', name: 'inter.bodies.random' },
  { key: 'mercury', name: 'body.mercury', tex: 3, radius: 0.5, spin: 0.4 },
  { key: 'venus', name: 'body.venus', tex: 4, radius: 0.75, spin: 0.2 },
  { key: 'earth', name: 'body.earth', tex: 0, radius: 1, spin: 1.2 },
  { key: 'moon', name: 'body.moon', tex: 5, radius: 0.27, spin: 0.3 },
  { key: 'mars', name: 'body.mars', tex: 1, radius: 0.8, spin: 1.1 },
  { key: 'jupiter', name: 'body.jupiter', tex: 2, radius: 2.5, spin: 2.4 },
  { key: 'saturn', name: 'body.saturn', tex: 8, radius: 2, spin: 2.2 },
  { key: 'uranus', name: 'body.uranus', tex: 7, radius: 1.5, spin: 1.4 },
  { key: 'neptune', name: 'body.neptune', tex: 6, radius: 1.6, spin: 1.5 },
  { key: 'pluto', name: 'body.pluto', tex: 14, radius: 0.32, spin: 0.2 },
  { key: 'satellite', name: 'inter.bodies.satellite', tex: SAT, radius: SAT_RADIUS, spin: 1.5 },
];
const rand = (min, max) => Math.random() * (max - min) + min;

export function mount(container, { params, restore } = {}) {
  const manager = new THREE.LoadingManager();
  const stage = createStage(container, { fov: 60, position: HOME, minDistance: 8, maxDistance: 300 });
  const { scene, camera, controls, renderer, profile } = stage;
  const load = createTextureLoader(manager, renderer);
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('inter.aria'));
  if (settings.contrast) scene.background = new THREE.Color(0x000000);

  const state = { mode: 'fixed', star: 'sun', speed: 1, trails: true, bloom: true, paused: false, launch: false, pick: 'random' };

  /* ---------- Estrella ---------- */
  const sunTexture = load(TEX.sun);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(1, profile.seg(64), profile.seg(48)), new THREE.MeshBasicMaterial({ map: sunTexture }));
  scene.add(sun);
  const light = new THREE.PointLight(0xffffff, 1.6, 0, 0);
  scene.add(light, new THREE.AmbientLight(0xffffff, 0.15));
  let glows = [];
  const world = createWorld();

  function applyStar(key) {
    const s = STARS[key];
    state.star = key;
    sun.scale.setScalar(s.radius);
    sun.material.color.set(s.tint).multiplyScalar(s.bright * 1.25);
    light.color.set(s.light);
    light.intensity = s.intensity;
    glows.forEach((g) => {
      sun.remove(g);
      g.material.map.dispose();
      g.material.dispose();
    });
    // El mesh está escalado: los halos se dimensionan en unidades locales (1 = radio)
    glows = [createGlow(s.glow[0], 5.5), createGlow(s.glow[1], 8)];
    glows[1].material.opacity = 0.3;
    sun.add(...glows);
    world.starMass = s.mass;
    world.starRadius = s.radius;
  }

  /* ---------- Planetas ---------- */
  const planets = [];
  const sphereGeo = new THREE.SphereGeometry(1, profile.seg(40), profile.seg(28));
  const realTextures = TEX_NAMES.slice(0, 9).map((_, i) => load(TEX.planets[i]));
  const getTexture = (i) => (i < 9 ? realTextures[i] : proceduralTexture(PROC_KEYS[i - 9]));
  // Anillos de Saturno (geometría y material compartidos por todos los planetas con textura de Saturno)
  const ringGeo = new THREE.RingGeometry(1.35, 2.4, 96, 1);
  {
    const pos = ringGeo.attributes.position;
    const uv = ringGeo.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - 1.35) / (2.4 - 1.35), 0.5);
    }
  }
  const ringMat = new THREE.MeshBasicMaterial({ map: makeRingTexture(), side: THREE.DoubleSide, transparent: true, depthWrite: false });
  function syncRings(p) {
    if (p.kind !== 'planet') return;
    if (p.tex === 8 && !p.rings) {
      p.rings = new THREE.Mesh(ringGeo, ringMat);
      p.rings.rotation.x = -Math.PI / 2 + 0.45;
      p.mesh.add(p.rings);
    } else if (p.tex !== 8 && p.rings) {
      p.mesh.remove(p.rings);
      p.rings = null;
    }
  }

  // Satélite artificial: cuerpo dorado, paneles solares y antena (geometrías compartidas)
  const satGeos = {
    body: new THREE.BoxGeometry(0.6, 0.5, 0.5),
    panel: new THREE.BoxGeometry(1.1, 0.04, 0.5),
    dish: new THREE.ConeGeometry(0.22, 0.2, 16),
    hit: new THREE.SphereGeometry(1.6, 8, 6),
  };
  const satMats = {
    body: new THREE.MeshPhongMaterial({ color: 0xd8b24a, shininess: 70 }),
    panel: new THREE.MeshPhongMaterial({ color: 0x2b5cc9, shininess: 90, emissive: 0x0a1a44 }),
    dish: new THREE.MeshPhongMaterial({ color: 0xdddddd, shininess: 40 }),
    hit: new THREE.MeshBasicMaterial({ visible: false }),
  };
  function createSatelliteMesh() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(satGeos.body, satMats.body));
    for (const sx of [-1, 1]) {
      const panel = new THREE.Mesh(satGeos.panel, satMats.panel);
      panel.position.x = sx * 0.95;
      g.add(panel);
    }
    const dish = new THREE.Mesh(satGeos.dish, satMats.dish);
    dish.position.y = 0.35;
    g.add(dish);
    g.add(new THREE.Mesh(satGeos.hit, satMats.hit));
    return g;
  }

  const orbitMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: settings.contrast ? 0.8 : 0.3 });
  const trailColor = new THREE.Color();

  let selected = null;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshBasicMaterial({ visible: false }));
  scene.add(plane);

  function buildOrbit(p) {
    if (p.orbit) {
      scene.remove(p.orbit);
      p.orbit.geometry.dispose();
    }
    const pts = [];
    for (let i = 0; i < 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      pts.push(new THREE.Vector3(p.a * Math.cos(a), p.b * Math.sin(a), 0));
    }
    p.orbit = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), orbitMat);
    p.orbit.visible = state.mode === 'fixed';
    scene.add(p.orbit);
  }

  function buildTrail(p) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(TRAIL_LEN * 3), 3));
    geo.setDrawRange(0, 0);
    trailColor.setHSL(Math.random(), 0.6, 0.65);
    p.trail = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: trailColor.clone(), transparent: true, opacity: 0.6 }));
    p.trail.frustumCulled = false;
    p.trail.visible = state.mode === 'gravity' && state.trails;
    p.trailCount = 0;
    scene.add(p.trail);
  }

  // Un planeta mantiene a la vez los parámetros de órbita fija y los de gravedad.
  function makePlanet({ tex, radius, spin, a, b, angle, speed, x, y, vx, vy }) {
    const kind = tex === SAT ? 'satellite' : 'planet';
    const mesh = kind === 'satellite' ? createSatelliteMesh() : new THREE.Mesh(sphereGeo, new THREE.MeshPhongMaterial({ map: getTexture(tex), shininess: 5 }));
    mesh.scale.setScalar(0.001);
    scene.add(mesh);
    const p = { kind, tex, radius, spin, a, b, angle, speed, x, y, vx, vy, m: kind === 'satellite' ? SATELLITE_MASS : massFromRadius(radius), mesh, rings: null, orbit: null, trail: null, born: 0, trailT: 0 };
    if (kind === 'satellite') p.hitRadius = 0.05;
    mesh.userData.planet = p;
    mesh.traverse((o) => (o.userData.planet = p));
    syncRings(p);
    buildOrbit(p);
    buildTrail(p);
    planets.push(p);
    if (state.mode === 'gravity') world.bodies.push(p);
    updateCount();
    return p;
  }

  function removePlanet(p) {
    const i = planets.indexOf(p);
    if (i < 0) return;
    planets.splice(i, 1);
    const w = world.bodies.indexOf(p);
    if (w >= 0) world.bodies.splice(w, 1);
    disposeObjects(p);
    if (selected === p) select(null);
    updateCount();
  }

  function disposeObjects(p) {
    scene.remove(p.mesh, p.orbit, p.trail);
    if (p.kind !== 'satellite') p.mesh.material.dispose(); // el satélite usa materiales compartidos
    p.orbit.geometry.dispose();
    p.trail.geometry.dispose();
    p.trail.material.dispose();
  }

  function clearAll() {
    [...planets].forEach(removePlanet);
  }

  function fixedPosition(p, out) {
    out.x = p.a * Math.cos(p.angle);
    out.y = p.b * Math.sin(p.angle);
  }

  const tmp = { x: 0, y: 0 };
  function addPlanetAt(px, py, overrides = {}) {
    if (planets.length >= MAX_PLANETS) removePlanet(planets[0]);
    const isSat = overrides.tex === SAT;
    if (isSat && state.mode !== 'gravity') {
      guiState.mode = 'gravity'; // los satélites solo tienen sentido con gravedad real
      setMode('gravity');
      modeCtrl?.updateDisplay();
      toast(t('inter.satGravity'));
    }
    const radius = overrides.radius ?? rand(0.6, 2.4);
    const minA = world.starRadius + radius + (isSat ? 1.5 : 3);
    let a, b, angle;
    if (state.mode === 'fixed') {
      const k = rand(0.6, 1);
      a = Math.sqrt(px * px + (py / k) ** 2);
      if (a < minA) a = minA;
      if (a > MAX_ORBIT) return null;
      b = a * k;
      angle = Math.atan2(py / k, px);
    } else {
      let d = Math.hypot(px, py);
      if (d < minA) {
        if (d < 1e-6) {
          px = minA;
          py = 0;
        } else {
          px *= minA / d;
          py *= minA / d;
        }
        d = minA;
      }
      if (d > MAX_ORBIT) return null;
      a = b = d;
      angle = Math.atan2(py, px);
    }
    const sign = Math.random() < 0.15 ? -1 : 1;
    const speed = overrides.speed ?? sign * 0.9 * Math.pow(12 / a, 1.2);
    const p = makePlanet({
      tex: overrides.tex ?? Math.floor(Math.random() * RANDOM_TEX_COUNT),
      radius,
      spin: overrides.spin ?? rand(0.3, 2.2),
      a, b, angle, speed,
      x: a * Math.cos(angle),
      y: b * Math.sin(angle),
      vx: 0, vy: 0,
    });
    if (state.mode === 'gravity') {
      p.x = px;
      p.y = py;
      const explicit = overrides.vx !== undefined;
      let v = explicit ? { vx: overrides.vx, vy: overrides.vy } : circularVelocity(world, p.x, p.y, sign);
      let jitter = explicit ? 1 : rand(0.88, 1.04);
      if (isSat && !explicit) {
        // Un satélite colocado cerca de un planeta lo orbita; si no, orbita la estrella
        const host = nearestHost(p);
        if (host) {
          const dx = p.x - host.x;
          const dy = p.y - host.y;
          // Se ajusta a una órbita estable (dentro de la esfera de Hill) en la dirección del clic
          const len = Math.hypot(dx, dy) || 1;
          const d = host.radius * 1.5 + 0.2;
          p.x = host.x + (dx / len) * d;
          p.y = host.y + (dy / len) * d;
          const dir = host.x * host.vy - host.y * host.vx < 0 ? -1 : 1;
          const speed = orbitSpeed(world, host.m, d);
          const ux = (p.x - host.x) / d;
          const uy = (p.y - host.y) / d;
          v = { vx: host.vx - uy * speed * dir, vy: host.vy + ux * speed * dir };
          jitter = 1;
        }
      }
      p.vx = v.vx * jitter;
      p.vy = v.vy * jitter;
    }
    blip(480 + Math.random() * 300);
    announce(t('inter.created', { n: planets.length }));
    return p;
  }

  // Planeta más cercano (en gravedad) dentro del alcance de captura de un satélite
  function nearestHost(sat) {
    let best = null;
    let bestD = Infinity;
    for (const q of planets) {
      if (q === sat || q.kind !== 'planet') continue;
      const d = Math.hypot(sat.x - q.x, sat.y - q.y);
      if (d < q.radius * 4 + 1.5 && d < bestD) {
        best = q;
        bestD = d;
      }
    }
    return best;
  }

  /* ---------- Cuerpo seleccionado en el menú ---------- */
  function placeSelected(px, py, extra = {}) {
    const entry = CATALOG.find((c) => c.key === state.pick) ?? CATALOG[0];
    if (entry.key === 'random') return addPlanetAt(px, py, extra);
    return addPlanetAt(px, py, { tex: entry.tex, radius: entry.radius, spin: entry.spin, ...extra });
  }

  /* ---------- Cambio de modo (órbitas fijas ↔ gravedad) ---------- */
  function setMode(mode) {
    if (state.mode === mode) return;
    state.mode = mode;
    world.bodies.length = 0;
    for (const p of planets) {
      if (mode === 'gravity') {
        fixedPosition(p, tmp);
        p.x = tmp.x;
        p.y = tmp.y;
        const dir = p.speed < 0 ? -1 : 1;
        const v = circularVelocity(world, p.x, p.y, dir);
        p.vx = v.vx;
        p.vy = v.vy;
        p.m = p.kind === 'satellite' ? SATELLITE_MASS : massFromRadius(p.radius);
        p.trailCount = 0;
        p.trail.geometry.setDrawRange(0, 0);
        world.bodies.push(p);
      } else {
        const r = Math.hypot(p.x, p.y) || 1;
        const dir = p.x * p.vy - p.y * p.vx < 0 ? -1 : 1;
        p.a = p.b = r;
        p.angle = Math.atan2(p.y, p.x);
        p.speed = dir * 0.9 * Math.pow(12 / r, 1.2);
        buildOrbit(p);
      }
      p.orbit.visible = mode === 'fixed';
      p.trail.visible = mode === 'gravity' && state.trails;
    }
    if (mode === 'fixed' && state.launch) setLaunch(false);
    syncUI();
  }

  /* ---------- Selección y edición ---------- */
  const ringCanvas = document.createElement('canvas');
  ringCanvas.width = ringCanvas.height = 128;
  {
    const c = ringCanvas.getContext('2d');
    c.strokeStyle = '#95e0fe';
    c.lineWidth = 6;
    c.setLineDash([10, 8]);
    c.beginPath();
    c.arc(64, 64, 56, 0, Math.PI * 2);
    c.stroke();
  }
  const ringTex = new THREE.CanvasTexture(ringCanvas);
  ringTex.colorSpace = THREE.SRGBColorSpace;
  const selRing = new THREE.Sprite(new THREE.SpriteMaterial({ map: ringTex, depthTest: false, transparent: true }));
  selRing.visible = false;
  selRing.renderOrder = 10;
  scene.add(selRing);

  let fEdit = null;
  function select(p) {
    selected = p;
    selRing.visible = !!p;
    fEdit?.destroy();
    fEdit = null;
    if (!p) return;
    fEdit = gui.addFolder(t('inter.gui.edit'));
    const sat = p.kind === 'satellite';
    fEdit.add(p, 'radius', sat ? 0.1 : 0.4, sat ? 0.8 : 3.5, 0.05).name(t('inter.gui.radius')).onChange(() => (p.m = sat ? SATELLITE_MASS : massFromRadius(p.radius)));
    if (!sat) {
      const texOptions = Object.fromEntries(TEX_NAMES.map((k, i) => [t(`tex.${k}`), i]));
      fEdit.add(p, 'tex', texOptions).name(t('inter.gui.texture')).onChange((v) => {
        p.mesh.material.map = getTexture(Number(v));
        p.tex = Number(v);
        p.mesh.material.needsUpdate = true;
        syncRings(p);
      });
    }
    if (state.mode === 'fixed') fEdit.add(p, 'speed', -3, 3, 0.01).name(t('inter.gui.orbitSpeed'));
    fEdit.add(p, 'spin', -5, 5, 0.1).name(t('inter.gui.spin'));
    fEdit.add({ del: () => removePlanet(p) }, 'del').name(t('inter.gui.delete'));
    fEdit.add({ off: () => select(null) }, 'off').name(t('inter.gui.deselect'));
    blip(740, 0.1, 0.08);
  }

  /* ---------- Bucle ---------- */
  const flashes = [];
  function flash(x, y, size) {
    const g = createGlow(0xffe0a0, size);
    g.position.set(x, y, 0);
    g.userData.life = 0;
    scene.add(g);
    flashes.push(g);
  }

  const SUBSTEP = 1 / 180;
  let acc = 0;
  let paused = false;
  const posAttr = (p) => p.trail.geometry.attributes.position;

  stage.onUpdate((dt) => {
    const sdt = paused || aim ? 0 : dt * state.speed; // al apuntar un lanzamiento la simulación se detiene
    sun.rotation.y += 0.1 * sdt;

    if (state.mode === 'gravity') {
      acc = Math.min(acc + sdt, SUBSTEP * 12);
      while (acc >= SUBSTEP) {
        acc -= SUBSTEP;
        for (const ev of step(world, SUBSTEP)) {
          if (ev.type === 'merge') {
            const rem = ev.removed;
            syncRings(ev.survivor);
            flash(ev.survivor.x, ev.survivor.y, ev.survivor.radius * 5);
            boom();
            announce(t('inter.merged'));
            planets.splice(planets.indexOf(rem), 1);
            disposeObjects(rem);
            if (selected === rem) select(ev.survivor);
            updateCount();
          } else {
            flash(ev.body.x, ev.body.y, ev.body.radius * 4);
            if (ev.type === 'absorb') {
              boom();
              announce(t('inter.absorbed'));
            }
            const i = planets.indexOf(ev.body);
            if (i >= 0) {
              planets.splice(i, 1);
              disposeObjects(ev.body);
              if (selected === ev.body) select(null);
              updateCount();
            }
          }
        }
      }
    }

    for (const p of planets) {
      p.born = Math.min(1, p.born + dt * 2.5);
      const ease = 1 - Math.pow(1 - p.born, 3);
      p.mesh.scale.setScalar(Math.max(0.001, p.radius * ease));
      if (state.mode === 'fixed') {
        p.angle += p.speed * sdt;
        fixedPosition(p, tmp);
        p.x = tmp.x;
        p.y = tmp.y;
      }
      p.mesh.position.set(p.x, p.y, 0);
      p.mesh.rotation.y += p.spin * sdt;
      if (p.kind === 'satellite') p.mesh.rotation.x += p.spin * 0.4 * sdt;

      if (state.mode === 'gravity' && state.trails) {
        p.trailT += dt;
        if (p.trailT > 0.04) {
          p.trailT = 0;
          const arr = posAttr(p).array;
          arr.copyWithin(3, 0, (TRAIL_LEN - 1) * 3);
          arr[0] = p.x;
          arr[1] = p.y;
          arr[2] = 0;
          p.trailCount = Math.min(TRAIL_LEN, p.trailCount + 1);
          p.trail.geometry.setDrawRange(0, p.trailCount);
          posAttr(p).needsUpdate = true;
        }
      }
    }

    if (selected) {
      selRing.position.set(selected.x, selected.y, 0);
      selRing.scale.setScalar(Math.max(selected.radius * 2.8 + 0.4, 1.3));
    }

    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.userData.life += dt;
      const k = f.userData.life / 0.7;
      if (k >= 1) {
        scene.remove(f);
        f.material.map.dispose();
        f.material.dispose();
        flashes.splice(i, 1);
      } else f.material.opacity = 1 - k;
    }
  });

  /* ---------- Entrada: clic, selección y lanzamiento ---------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function planePoint(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObject(plane)[0]?.point ?? null;
  }
  function pickPlanet(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    return raycaster.intersectObjects(planes(), true)[0]?.object.userData.planet ?? null;
  }
  const planes = () => planets.map((p) => p.mesh);

  // Flecha de lanzamiento con trayectoria prevista
  const aimGeo = new THREE.BufferGeometry();
  aimGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(200 * 3), 3));
  aimGeo.setDrawRange(0, 0);
  const aimLine = new THREE.Line(aimGeo, new THREE.LineBasicMaterial({ color: 0xfec195 }));
  aimLine.frustumCulled = false;
  scene.add(aimLine);
  const dragLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xffffff }));
  dragLine.visible = false;
  dragLine.frustumCulled = false;
  scene.add(dragLine);

  const LAUNCH_K = 1.4;
  let down = null;
  let aim = null;

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (state.launch) {
      // Lanzar: desde un cuerpo existente (se vuelve a lanzar) o desde un punto libre (cuerpo nuevo)
      const existing = pickPlanet(e);
      const pt = planePoint(e);
      if (existing) aim = { x: existing.x, y: existing.y, planet: existing };
      else if (pt) aim = { x: pt.x, y: pt.y, planet: null };
      if (aim) {
        canvas.setPointerCapture(e.pointerId);
        select(null);
      }
    }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!aim) return;
    const pt = planePoint(e);
    if (!pt) return;
    const vx = (pt.x - aim.x) * LAUNCH_K;
    const vy = (pt.y - aim.y) * LAUNCH_K;
    dragLine.geometry.setFromPoints([new THREE.Vector3(aim.x, aim.y, 0), new THREE.Vector3(pt.x, pt.y, 0)]);
    dragLine.visible = true;
    const path = predictPath(world, aim.x, aim.y, vx, vy, 190);
    const arr = aimGeo.attributes.position.array;
    path.forEach(([x, y], i) => arr.set([x, y, 0], i * 3));
    aimGeo.setDrawRange(0, path.length);
    aimGeo.attributes.position.needsUpdate = true;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (aim) {
      const pt = planePoint(e);
      const start = aim;
      aim = null;
      dragLine.visible = false;
      aimGeo.setDrawRange(0, 0);
      down = null;
      const dragged = pt && Math.hypot(pt.x - start.x, pt.y - start.y) > 0.8;
      if (dragged && start.planet) {
        const q = start.planet;
        q.vx = (pt.x - start.x) * LAUNCH_K;
        q.vy = (pt.y - start.y) * LAUNCH_K;
        q.trailCount = 0;
        q.trail.geometry.setDrawRange(0, 0);
        blip(900, 0.2, 0.1);
        toast(t('inter.relaunched'));
      } else if (dragged) {
        placeSelected(start.x, start.y, { vx: (pt.x - start.x) * LAUNCH_K, vy: (pt.y - start.y) * LAUNCH_K });
      } else if (start.planet) select(start.planet);
      return;
    }
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 500;
    down = null;
    if (moved > 6 || !quick) return;
    const hit = pickPlanet(e);
    if (hit) return select(hit);
    const pt = planePoint(e);
    if (pt) placeSelected(pt.x, pt.y);
  });

  function setLaunch(on) {
    state.launch = on;
    controls.enabled = !on;
    if (on && state.mode !== 'gravity') {
      guiState.mode = 'gravity';
      setMode('gravity');
      modeCtrl?.updateDisplay();
    }
    syncUI();
  }

  /* ---------- Barra de herramientas ---------- */
  const toolbar = document.createElement('div');
  toolbar.className = 'toolbar';
  toolbar.innerHTML = `
    <p class="toolbar-title"></p>
    <div class="toolbar-actions">
      <button type="button" class="btn btn-sm" data-act="undo"></button>
      <button type="button" class="btn btn-sm" data-act="clear"></button>
      <button type="button" class="btn btn-sm" data-act="pause" aria-pressed="false"></button>
      <button type="button" class="btn btn-sm" data-act="launch" aria-pressed="false"></button>
      <button type="button" class="btn btn-sm" data-act="center"></button>
      <span class="toolbar-count" aria-live="off"></span>
    </div>`;
  container.appendChild(toolbar);
  const $ = (s) => toolbar.querySelector(s);
  const countEl = $('.toolbar-count');
  const undoBtn = $('[data-act="undo"]');
  const clearBtn = $('[data-act="clear"]');
  const pauseBtn = $('[data-act="pause"]');
  const launchBtn = $('[data-act="launch"]');
  undoBtn.textContent = t('inter.undo');
  clearBtn.textContent = t('inter.clear');
  $('[data-act="center"]').textContent = t('inter.center');

  function syncUI() {
    $('.toolbar-title').textContent = state.launch ? t('inter.titleLaunch') : t('inter.title');
    pauseBtn.textContent = paused ? t('inter.resume') : t('inter.pause');
    pauseBtn.setAttribute('aria-pressed', String(paused));
    launchBtn.textContent = t('inter.launch');
    launchBtn.setAttribute('aria-pressed', String(state.launch));
  }
  function updateCount() {
    countEl.textContent = `${planets.length}/${MAX_PLANETS}`;
    undoBtn.disabled = clearBtn.disabled = planets.length === 0;
  }

  function centerCamera() {
    camera.position.set(...HOME);
    controls.target.set(0, 0, 0);
  }
  function doAction(act) {
    if (act === 'undo') {
      if (planets.length) removePlanet(planets[planets.length - 1]);
    } else if (act === 'clear') clearAll();
    else if (act === 'pause') {
      paused = !paused;
      syncUI();
    } else if (act === 'launch') setLaunch(!state.launch);
    else if (act === 'center') centerCamera();
  }
  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (btn) doAction(btn.dataset.act);
  });

  /* ---------- Menú izquierdo de cuerpos (con miniaturas) ---------- */
  const SAT_SVG =
    '<svg viewBox="0 0 40 40" width="26" height="26"><rect x="14" y="15" width="12" height="10" rx="1.5" fill="#d8b24a"/><rect x="2" y="17" width="10" height="6" fill="#2b5cc9"/><rect x="28" y="17" width="10" height="6" fill="#2b5cc9"/><path d="M20 15 L17 9 H23 Z" fill="#ddd"/><path d="M4 17v6M7 17v6M10 17v6M30 17v6M33 17v6M36 17v6" stroke="#0a1a44" stroke-width="0.6"/></svg>';
  function makeThumb(c) {
    const el = document.createElement('span');
    el.className = 'thumb';
    el.setAttribute('aria-hidden', 'true');
    if (c.key === 'random') {
      el.classList.add('thumb-random');
      el.textContent = '✦';
    } else if (c.key === 'satellite') {
      el.classList.add('thumb-sat');
      el.innerHTML = SAT_SVG;
    } else {
      const src = c.tex < 9 ? TEX.planets[c.tex] : proceduralTexture(PROC_KEYS[c.tex - 9], 128).image.toDataURL();
      el.style.backgroundImage = `url("${src}")`;
      if (c.key === 'saturn') el.classList.add('thumb-ring');
    }
    return el;
  }

  const bodyMenu = document.createElement('aside');
  bodyMenu.className = 'body-menu';
  bodyMenu.innerHTML = `
    <button type="button" class="body-menu-head" aria-expanded="true">
      <span class="body-menu-title"></span><span class="body-menu-chev" aria-hidden="true">▾</span>
    </button>
    <div class="body-menu-list" role="radiogroup"></div>
    <p class="body-menu-hint"></p>`;
  const bodyHead = bodyMenu.querySelector('.body-menu-head');
  const bodyList = bodyMenu.querySelector('.body-menu-list');
  bodyMenu.querySelector('.body-menu-title').textContent = t('inter.bodies.title');
  bodyMenu.querySelector('.body-menu-hint').textContent = t('inter.bodies.hint');
  bodyList.setAttribute('aria-label', t('inter.bodies.title'));
  for (const c of CATALOG) {
    const label = document.createElement('label');
    label.className = 'body-item';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'body-pick';
    input.value = c.key;
    input.checked = c.key === state.pick;
    input.addEventListener('change', () => {
      state.pick = c.key;
      announce(t(c.name));
    });
    const name = document.createElement('span');
    name.className = 'body-name';
    name.textContent = t(c.name);
    label.append(input, makeThumb(c), name);
    bodyList.appendChild(label);
  }
  function setBodyMenuOpen(open) {
    bodyHead.setAttribute('aria-expanded', String(open));
    bodyList.hidden = !open;
    bodyMenu.querySelector('.body-menu-hint').hidden = !open;
    bodyMenu.classList.toggle('is-collapsed', !open);
  }
  bodyHead.addEventListener('click', () => setBodyMenuOpen(bodyHead.getAttribute('aria-expanded') !== 'true'));
  setBodyMenuOpen(!window.matchMedia('(max-width: 720px)').matches);
  container.appendChild(bodyMenu);
  function setPick(key) {
    if (!CATALOG.some((c) => c.key === key)) return;
    state.pick = key;
    bodyList.querySelectorAll('input').forEach((i) => (i.checked = i.value === key));
  }

  /* ---------- Guardar / cargar / compartir / captura ---------- */
  function serialize() {
    return { star: state.star, mode: state.mode, planets: planets.map((p) => ({ tex: p.tex, radius: p.radius, spin: p.spin, a: p.a, b: p.b, angle: p.angle, speed: p.speed, x: p.x, y: p.y, vx: p.vx, vy: p.vy })) };
  }
  function loadState(data, { silent = true } = {}) {
    clearAll();
    guiState.star = data.star;
    applyStar(data.star);
    state.mode = data.mode;
    guiState.mode = data.mode;
    world.bodies.length = 0;
    for (const row of data.planets) {
      const p = makePlanet({ a: 20, b: 20, angle: 0, speed: 0.3, x: 20, y: 0, vx: 0, vy: 0, ...row });
      p.born = silent ? 1 : 0;
      p.orbit.visible = data.mode === 'fixed';
      p.trail.visible = data.mode === 'gravity' && state.trails;
      if (data.mode === 'fixed') {
        buildOrbit(p);
        fixedPosition(p, tmp);
        p.x = tmp.x;
        p.y = tmp.y;
      }
    }
    starCtrl?.updateDisplay();
    modeCtrl?.updateDisplay();
    syncUI();
  }
  function toast(msg) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    announce(msg);
    setTimeout(() => el.remove(), 2400);
  }
  async function share() {
    const url = `${location.origin}${location.pathname}#/interactive?s=${encodeState(serialize())}`;
    history.replaceState(null, '', url);
    try {
      await navigator.clipboard.writeText(url);
      toast(t('inter.copied'));
    } catch {
      toast(t('inter.copyFail'));
    }
  }
  function save() {
    try {
      localStorage.setItem(SAVE_KEY, encodeState(serialize()));
      toast(t('inter.saved'));
    } catch {
      /* almacenamiento no disponible */
    }
  }
  function loadSaved() {
    let code = null;
    try {
      code = localStorage.getItem(SAVE_KEY);
    } catch {
      /* ignorar */
    }
    const data = code && decodeState(code);
    if (!data) return toast(t('inter.noSaved'));
    loadState(data, { silent: false });
    toast(t('inter.loaded'));
  }
  function screenshot() {
    stage.renderNow();
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = 'stellardive.png';
    a.click();
  }

  /* ---------- GUI ---------- */
  const gui = new GUI({ title: t('solar.gui.title'), container });
  gui.domElement.classList.add('stellar-gui');
  const guiState = { star: state.star, mode: state.mode };
  const fSim = gui.addFolder(t('inter.gui.sim'));
  const modeCtrl = fSim.add(guiState, 'mode', { [t('inter.gui.modeFixed')]: 'fixed', [t('inter.gui.modeGravity')]: 'gravity' }).name(t('inter.gui.mode')).onChange((v) => {
    setMode(v);
    if (selected) select(selected);
  });
  const starCtrl = fSim.add(guiState, 'star', { [t('star.sun')]: 'sun', [t('star.red')]: 'red', [t('star.blue')]: 'blue' }).name(t('inter.gui.star')).onChange((v) => applyStar(v));
  fSim.add(state, 'speed', 0.1, 4, 0.1).name(t('inter.gui.speed'));
  fSim.add(state, 'trails').name(t('inter.gui.trails')).onChange((v) => planets.forEach((p) => (p.trail.visible = state.mode === 'gravity' && v)));
  if (stage.hasBloom) fSim.add(state, 'bloom').name(t('inter.gui.bloom')).onChange((v) => stage.setBloom(v));
  const fSys = gui.addFolder(t('menu.inter.title'));
  fSys.add({ share }, 'share').name(t('inter.share'));
  fSys.add({ save }, 'save').name(t('inter.save'));
  fSys.add({ loadSaved }, 'loadSaved').name(t('inter.load'));
  fSys.add({ screenshot }, 'screenshot').name(t('inter.shot'));
  if (window.matchMedia('(max-width: 640px)').matches) gui.close();

  /* ---------- Teclado ---------- */
  function onKey(e) {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'Space') {
      e.preventDefault();
      doAction('pause');
    } else if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) doAction('undo');
    else if (e.key === 'Delete' && selected) removePlanet(selected);
  }
  window.addEventListener('keydown', onKey);

  /* ---------- Estado inicial ---------- */
  applyStar('sun');
  const urlData = params?.get('s') ? decodeState(params.get('s')) : null;
  if (restore) {
    loadState(restore.data);
    camera.position.fromArray(restore.camera);
    controls.target.fromArray(restore.target);
    paused = restore.paused;
    setPick(restore.pick);
    state.speed = restore.speed;
    gui.controllersRecursive().forEach((c) => c.updateDisplay());
  } else if (urlData) loadState(urlData, { silent: false });
  syncUI();
  updateCount();

  const loader = showLoadingScreen(container, manager);
  startAmbient();

  return {
    hint: t('inter.hint'),
    getState: () => ({ pick: state.pick, data: serialize(), camera: camera.position.toArray(), target: controls.target.toArray(), paused, speed: state.speed }),
    dispose() {
      window.removeEventListener('keydown', onKey);
      stopAmbient();
      loader.hide();
      gui.destroy();
      toolbar.remove();
      bodyMenu.remove();
      sphereGeo.dispose();
      ringGeo.dispose();
      ringMat.map.dispose();
      ringMat.dispose();
      Object.values(satGeos).forEach((g) => g.dispose());
      Object.values(satMats).forEach((m) => m.dispose());
      ringTex.dispose();
      disposeProceduralTextures();
      stage.dispose();
    },
  };
}
