import * as THREE from 'three';
import { GUI } from 'three/examples/jsm/libs/lil-gui.module.min.js';
import { createStage, createTextureLoader, createGlow, createAtmosphere, onDoubleTap } from './common.js';
import { showLoadingScreen } from './loading_screen.js';
import { solar_system_textures as TEX } from './textures.js';
import {
  SUN, PLANETS, COMET, ASTEROID_BELT, KUIPER_BELT, REAL_AU, TIME_RATES, DAY_MS,
  solveKepler, orbitPosition, orbitPoints, realScale, meanAnomaly, cometMeanAnomaly, nextCometPerihelion, visualRate, earthSpinPhase, moonPhaseFraction, parseUtcDate,
} from './planets_data.js';
import { proceduralTexture, disposeProceduralTextures, makeRingTexture } from './procedural.js';
import { makeOccUniform, OCC_GLSL, patchPhongOcclusion, updateOccluders } from './eclipse.js';
import { startAmbient, stopAmbient, blip } from './audio.js';
import { t } from './i18n.js';
import { settings } from './settings.js';
import { announce } from './announce.js';

const HOME_DIDACTIC = new THREE.Vector3(0, 60, 150);
const HOME_REAL = new THREE.Vector3(0, 900, 2200);
const TWO_PI = Math.PI * 2;
const SUN_ROTATION_DAYS = 25.4;
const ASTEROID_BELT_DAYS = 1680; // periodo medio del cinturón
const KUIPER_BELT_DAYS = 100000;
const rad = (deg) => (deg * Math.PI) / 180;
const rnd = (a, b) => a + Math.random() * (b - a);

const earthVertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

// Día/noche con terminador suave, brillo especular en océanos, halo en el limbo y sombra de la Luna.
const earthFragment = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform sampler2D specMap;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  ${OCC_GLSL}
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(-vWorldPos);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float d = dot(N, L);
    float dayAmt = smoothstep(-0.1, 0.25, d);
    float lit = mix(0.08, 1.0, occlusion(vWorldPos));
    vec3 day = texture2D(dayMap, vUv).rgb * (0.05 + 1.15 * max(d, 0.0)) * lit;
    vec3 night = texture2D(nightMap, vUv).rgb * 1.3;
    float spec = pow(max(dot(N, normalize(L + V)), 0.0), 40.0) * texture2D(specMap, vUv).r * 0.7 * lit;
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 col = mix(night, day + vec3(spec), dayAmt) + vec3(0.25, 0.5, 1.0) * rim * (0.15 + 0.85 * dayAmt) * 0.7;
    gl_FragColor = vec4(col, 1.0);
    #include <encodings_fragment>
  }
`;

const tailVertex = /* glsl */ `
  attribute float aT;
  uniform float uVis;
  uniform float uScale;
  varying float vA;
  void main() {
    vA = (1.0 - aT) * uVis;
    gl_PointSize = (5.0 + 12.0 * (1.0 - aT)) * uScale;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const tailFragment = /* glsl */ `
  varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d) * vA * 0.5;
    gl_FragColor = vec4(0.62, 0.82, 1.0, a);
  }
`;

export function mount(container, { restore } = {}) {
  const manager = new THREE.LoadingManager();
  const stage = createStage(container, {
    fov: 60,
    position: HOME_DIDACTIC.toArray(),
    far: 9000,
    minDistance: 12,
    maxDistance: 600,
  });
  const { scene, camera, controls, renderer, profile } = stage;
  const load = createTextureLoader(manager, renderer);
  const texCache = new Map();
  const getTexture = (key, opts) => {
    if (key.startsWith('proc:')) return proceduralTexture(key.slice(5));
    const k = key + (opts?.srgb === false ? ':lin' : '');
    if (!texCache.has(k)) texCache.set(k, load(TEX[key], opts));
    return texCache.get(k);
  };

  const state = {
    rate: 'month', // clave de TIME_RATES: días simulados por segundo real
    reverse: false,
    dateText: '',
    paused: false,
    orbits: true,
    moonOrbits: false,
    labels: true,
    frontView: true,
    realScale: false,
    belts: true,
    bloom: true,
    info: true,
  };

  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('solar.aria'));
  if (settings.contrast) scene.background = new THREE.Color(0x000000);

  /* ---------- Sol ---------- */
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(SUN.radius, profile.seg(64), profile.seg(48)),
    new THREE.MeshBasicMaterial({ map: getTexture('sun') })
  );
  scene.add(sun);
  const glow1 = createGlow(0xffb347, SUN.radius * 5.5);
  const glow2 = createGlow(0xff7a1a, SUN.radius * 8);
  glow2.material.opacity = 0.3;
  sun.material.color.setScalar(2); // HDR: solo el Sol supera el umbral del bloom
  sun.add(glow1, glow2);

  scene.add(new THREE.AmbientLight(0xffffff, 0.12));
  scene.add(new THREE.PointLight(0xffffff, 1.6, 0, 0));

  /* ---------- Planetas, lunas y satélites ---------- */
  const bodies = [];
  const pickables = [sun];
  const orbitLines = [];
  const moonOrbitLines = [];
  const lineOpacity = settings.contrast ? 0.7 : 0.28;

  PLANETS.forEach((def, index) => {
    const pivot = new THREE.Group();
    scene.add(pivot);
    const sat = new THREE.Group(); // escala: didáctica (1) o real (k)
    pivot.add(sat);
    const tilt = new THREE.Group();
    tilt.rotation.z = rad(def.tilt);
    sat.add(tilt);

    const occ = def.moons ? makeOccUniform() : null;
    let material;
    if (def.id === 'earth') {
      material = new THREE.ShaderMaterial({
        uniforms: {
          dayMap: { value: getTexture('earth') },
          nightMap: { value: getTexture('earth_night') },
          specMap: { value: getTexture('earth_spec', { srgb: false }) },
          uOcc: occ,
        },
        vertexShader: earthVertex,
        fragmentShader: earthFragment,
      });
    } else {
      material = new THREE.MeshPhongMaterial({ map: getTexture(def.texture), shininess: 6 });
      if (occ) patchPhongOcclusion(material, occ);
    }
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(def.radius, profile.seg(64), profile.seg(48)), material);
    mesh.userData.bodyIndex = index;
    tilt.add(mesh);
    pickables.push(mesh);

    let cloud = null;
    if (def.cloudLayer) {
      const c = def.cloudLayer;
      const map = getTexture(c.texture, { srgb: !c.alpha });
      const mat = new THREE.MeshPhongMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: c.opacity,
        depthWrite: false,
        ...(c.alpha ? { alphaMap: map } : { map }),
      });
      cloud = new THREE.Mesh(new THREE.SphereGeometry(def.radius * c.scale, profile.seg(64), profile.seg(48)), mat);
      tilt.add(cloud);
    }

    if (def.glow) sat.add(createAtmosphere(def.radius, def.glow.color, def.glow.scale));
    if (def.rings) tilt.add(createRings(def));

    const moons = [];
    for (const m of def.moons ?? []) {
      const moonOcc = makeOccUniform();
      const mat = patchPhongOcclusion(new THREE.MeshPhongMaterial({ map: getTexture(m.texture), shininess: 4 }), moonOcc);
      const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(m.radius, profile.seg(32), profile.seg(24)), mat);
      const plane = new THREE.Group(); // plano orbital inclinado
      plane.rotation.z = rad(m.inclination ?? 0);
      plane.add(moonMesh);
      const pts = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * m.distance, 0, Math.sin(a) * m.distance));
      }
      const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x9fb4d0, transparent: true, opacity: lineOpacity + 0.07 })
      );
      line.visible = state.moonOrbits && state.orbits;
      plane.add(line);
      sat.add(plane);
      moonOrbitLines.push(line);
      moonMesh.userData.moonOf = { planet: index, moon: moons.length };
      pickables.push(moonMesh);
      moons.push({ def: m, mesh: moonMesh, plane, occ: moonOcc, angle: rnd(0, 6.28) });
    }

    const orbitLine = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(orbitPoints(def).map((p) => new THREE.Vector3(p.x, 0, p.z))),
      new THREE.LineBasicMaterial({ color: 0x8ab4ff, transparent: true, opacity: lineOpacity })
    );
    scene.add(orbitLine);
    orbitLines.push(orbitLine);

    bodies.push({
      kind: def.dwarf ? 'dwarf' : 'planet',
      def,
      pivot,
      sat,
      mesh,
      cloud,
      moons,
      occ,
      orbitLine,
      k: 1,
      distance: def.distance,
      M: index * 1.9 + 0.5,
    });
  });

  function createRings(def) {
    const { inner, outer } = def.rings;
    const innerR = def.radius * inner;
    const outerR = def.radius * outer;
    const geo = new THREE.RingGeometry(innerR, outerR, 128, 1);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      uv.setXY(i, (v.length() - innerR) / (outerR - innerR), 0.5);
    }
    const mat = new THREE.MeshBasicMaterial({ map: makeRingTexture(), side: THREE.DoubleSide, transparent: true, depthWrite: false });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = -Math.PI / 2;
    return ring;
  }

  // Oclusores: la Luna sobre la Tierra, lunas de Júpiter sobre Júpiter, y cada planeta sobre sus lunas
  for (const b of bodies) {
    if (!b.def.moons) continue;
    b.occSources = b.moons.map((m) => ({ obj: m.mesh, radius: () => m.def.radius * b.k }));
    for (const m of b.moons) m.occSources = [{ obj: b.mesh, radius: () => b.def.radius * b.k }];
  }

  /* ---------- Cinturón de asteroides y cinturón de Kuiper ---------- */
  const asteroidBelt = new THREE.Group();
  scene.add(asteroidBelt);
  {
    const n = profile.asteroids;
    const geo = new THREE.IcosahedronGeometry(1, 0);
    const mat = new THREE.MeshPhongMaterial({ color: 0x9a8f84, flatShading: true, shininess: 2 });
    const inst = new THREE.InstancedMesh(geo, mat, n);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    const color = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rnd(ASTEROID_BELT.inner, ASTEROID_BELT.outer);
      const s = rnd(0.04, 0.16) * (Math.random() < 0.05 ? 2.2 : 1);
      e.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      q.setFromEuler(e);
      m4.compose(new THREE.Vector3(Math.cos(a) * r, rnd(-0.5, 0.5), Math.sin(a) * r), q, new THREE.Vector3(s, s * rnd(0.6, 1), s));
      inst.setMatrixAt(i, m4);
      color.setHSL(0.07, rnd(0.05, 0.25), rnd(0.3, 0.6));
      inst.setColorAt(i, color);
    }
    asteroidBelt.add(inst);
  }

  const kuiperBelt = new THREE.Group();
  scene.add(kuiperBelt);
  {
    const n = profile.kuiper;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rnd(KUIPER_BELT.inner, KUIPER_BELT.outer);
      pos.set([Math.cos(a) * r, rnd(-3.5, 3.5), Math.sin(a) * r], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    kuiperBelt.add(new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xaecbff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false })));
  }

  /* ---------- Cometa ---------- */
  const cometPlane = new THREE.Group();
  cometPlane.rotation.x = rad(COMET.inclination);
  scene.add(cometPlane);
  const cometBody = new THREE.Group();
  cometPlane.add(cometBody);
  // Núcleo: esfera suave deformada (forma de patata) con textura y relieve procedurales
  const nucleusGeo = new THREE.SphereGeometry(COMET.radius, profile.seg(48), profile.seg(32));
  {
    const pos = nucleusGeo.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).normalize();
      const bump = 0.12 * Math.sin(v.x * 4.1 + 1.3) * Math.sin(v.y * 3.7 + 0.4) + 0.07 * Math.sin(v.z * 7.3 + v.x * 5.1) + 0.04 * Math.sin(v.y * 12.9 + v.z * 9.7);
      v.multiplyScalar(COMET.radius * (1 + bump));
      v.x *= 1.35; // alargado
      v.y *= 0.85;
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    nucleusGeo.computeVertexNormals();
  }
  const cometTex = proceduralTexture('comet', 512);
  const nucleus = new THREE.Mesh(nucleusGeo, new THREE.MeshPhongMaterial({ map: cometTex, bumpMap: cometTex, bumpScale: 2.5, shininess: 2 }));
  const cometGlow = createGlow(0x6f9fd0, 2.4);
  cometGlow.material.opacity = 0.25;
  const cometHit = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  cometBody.add(nucleus, cometGlow, cometHit);
  pickables.push(cometHit);
  const cometOrbit = new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(orbitPoints(COMET, 200).map((p) => new THREE.Vector3(p.x, 0, p.z))),
    new THREE.LineBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: lineOpacity })
  );
  cometPlane.add(cometOrbit);

  const TAIL_N = 220;
  const tailGeo = new THREE.BufferGeometry();
  const tailPos = new Float32Array(TAIL_N * 3);
  const tailT = new Float32Array(TAIL_N);
  const tailJit = new Float32Array(TAIL_N * 3);
  for (let i = 0; i < TAIL_N; i++) {
    tailT[i] = i / TAIL_N;
    tailJit.set([rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)], i * 3);
  }
  tailGeo.setAttribute('position', new THREE.BufferAttribute(tailPos, 3));
  tailGeo.setAttribute('aT', new THREE.BufferAttribute(tailT, 1));
  const tailMat = new THREE.ShaderMaterial({
    uniforms: { uVis: { value: 1 }, uScale: { value: Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio) } },
    vertexShader: tailVertex,
    fragmentShader: tailFragment,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const tail = new THREE.Points(tailGeo, tailMat);
  tail.frustumCulled = false;
  cometPlane.add(tail);

  const comet = { kind: 'comet', def: COMET, M: COMET.angle0, distance: COMET.distance, bodyObj: cometBody };

  /* ---------- Escala real / didáctica ---------- */
  const home = () => (state.realScale ? HOME_REAL : HOME_DIDACTIC);

  function applyScale() {
    const real = state.realScale;
    for (const b of bodies) {
      const rs = realScale(b.def);
      b.k = real ? rs.radius / b.def.radius : 1;
      b.distance = real ? rs.distance : b.def.distance;
      b.sat.scale.setScalar(b.k);
      b.orbitLine.scale.set(b.distance / b.def.distance, 1, b.distance / b.def.distance);
    }
    comet.distance = real ? COMET.au * REAL_AU : COMET.distance;
    const cr = comet.distance / COMET.distance;
    cometOrbit.scale.set(cr, 1, cr);
    asteroidBelt.scale.setScalar(real ? (ASTEROID_BELT.au * REAL_AU) / ((ASTEROID_BELT.inner + ASTEROID_BELT.outer) / 2) : 1);
    kuiperBelt.scale.setScalar(real ? (KUIPER_BELT.au * REAL_AU) / ((KUIPER_BELT.inner + KUIPER_BELT.outer) / 2) : 1);
    controls.maxDistance = real ? 6000 : 600;
  }

  /* ---------- Etiquetas HTML ---------- */
  const labelLayer = document.createElement('div');
  labelLayer.className = 'labels';
  container.appendChild(labelLayer);
  function makeLabel(name) {
    const el = document.createElement('span');
    el.className = 'label-tag';
    el.textContent = name;
    labelLayer.appendChild(el);
    return el;
  }
  const labelTargets = [
    { object: sun, el: makeLabel(t('body.sun')) },
    ...bodies.map((b) => ({ object: b.pivot, el: makeLabel(t(`body.${b.def.id}`)) })),
    { object: cometBody, el: makeLabel(t('body.halley')) },
  ];
  const tmpV = new THREE.Vector3();
  function updateLabels() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    for (const l of labelTargets) {
      if (!state.labels) {
        l.el.style.display = 'none';
        continue;
      }
      l.object.getWorldPosition(tmpV).project(camera);
      const visible = tmpV.z < 1 && Math.abs(tmpV.x) < 1.1 && Math.abs(tmpV.y) < 1.1;
      l.el.style.display = visible ? '' : 'none';
      if (visible) l.el.style.transform = `translate(${((tmpV.x + 1) / 2) * w}px, ${((1 - tmpV.y) / 2) * h}px) translate(-50%, 14px)`;
    }
  }

  /* ---------- Selector de punto de vista ---------- */
  const picker = document.createElement('div');
  picker.className = 'planet-bar';
  picker.innerHTML = `<p class="planet-bar-title" id="pickerTitle"></p><div class="planet-bar-list" role="radiogroup" aria-labelledby="pickerTitle"></div>`;
  picker.querySelector('#pickerTitle').textContent = t('solar.viewpoint');
  const list = picker.querySelector('.planet-bar-list');
  const choices = [
    { key: 'sun', id: 'sun' },
    ...bodies.map((b, i) => ({ key: i, id: b.def.id })),
    { key: 'comet', id: 'halley' },
  ];
  const moonKey = (i, j) => `m:${i}:${j}`;
  const parseMoon = (key) => {
    if (typeof key !== 'string' || !key.startsWith('m:')) return null;
    const [i, j] = key.slice(2).split(':').map(Number);
    return { i, j };
  };

  const moonMenu = document.createElement('div');
  moonMenu.className = 'moon-menu';
  moonMenu.setAttribute('role', 'menu');
  moonMenu.hidden = true;
  let menuToggle = null;

  function closeMoonMenu(returnFocus = false) {
    moonMenu.hidden = true;
    if (menuToggle) {
      menuToggle.setAttribute('aria-expanded', 'false');
      if (returnFocus) menuToggle.focus();
    }
    menuToggle = null;
  }

  function openMoonMenu(i, toggle) {
    if (menuToggle === toggle) return closeMoonMenu();
    closeMoonMenu();
    const b = bodies[i];
    moonMenu.setAttribute('aria-label', t('solar.moonsOf', { name: t(`body.${b.def.id}`) }));
    moonMenu.replaceChildren();
    b.moons.forEach((m, j) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'moon-menu-item';
      item.setAttribute('role', 'menuitemradio');
      item.dataset.key = moonKey(i, j);
      item.setAttribute('aria-checked', String(focus.key === moonKey(i, j)));
      item.textContent = t(`body.${m.def.id}`);
      item.addEventListener('click', () => {
        focusOn(moonKey(i, j));
        closeMoonMenu();
      });
      moonMenu.appendChild(item);
    });
    const pr = picker.getBoundingClientRect();
    const tr = toggle.getBoundingClientRect();
    moonMenu.style.left = `${tr.left - pr.left + tr.width / 2}px`;
    moonMenu.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    menuToggle = toggle;
    moonMenu.querySelector('button')?.focus();
  }

  choices.forEach((c, i) => {
    const item = document.createElement('div');
    item.className = 'planet-item';
    const label = document.createElement('label');
    label.className = 'planet-choice';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'planet-radio';
    input.value = String(c.key);
    input.checked = c.key === 'sun';
    input.addEventListener('change', () => focusOn(c.key));
    const span = document.createElement('span');
    span.textContent = t(`body.${c.id}`);
    if (i < 10) span.title = String((i + 1) % 10);
    label.append(input, span);
    item.appendChild(label);
    if (typeof c.key === 'number' && bodies[c.key].moons.length) {
      item.classList.add('has-moons');
      const toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'moon-toggle';
      toggle.textContent = '▾';
      toggle.setAttribute('aria-haspopup', 'menu');
      toggle.setAttribute('aria-expanded', 'false');
      toggle.setAttribute('aria-label', t('solar.moonsOf', { name: t(`body.${c.id}`) }));
      toggle.title = t('solar.moonsOf', { name: t(`body.${c.id}`) });
      toggle.addEventListener('click', () => openMoonMenu(c.key, toggle));
      item.appendChild(toggle);
    }
    list.appendChild(item);
  });
  picker.appendChild(moonMenu);
  const onDocPointer = (e) => {
    if (!moonMenu.hidden && !moonMenu.contains(e.target) && !e.target.closest?.('.moon-toggle')) closeMoonMenu();
  };
  document.addEventListener('pointerdown', onDocPointer);
  // Esc cierra primero el desplegable (en fase de captura, antes de que Esc vuelva al menú)
  const onEscMenu = (e) => {
    if (e.key === 'Escape' && !moonMenu.hidden) {
      e.stopImmediatePropagation();
      closeMoonMenu(true);
    }
  };
  window.addEventListener('keydown', onEscMenu, true);
  container.appendChild(picker);

  /* ---------- Panel de información ---------- */
  const infoPanel = document.createElement('aside');
  infoPanel.className = 'info-panel';
  infoPanel.hidden = true;
  infoPanel.setAttribute('aria-label', t('solar.gui.info'));
  container.appendChild(infoPanel);

  const dateOnly = new Intl.DateTimeFormat(settings.lang, { dateStyle: 'medium', timeZone: 'UTC' });
  const nf = (n, d = 0) => n.toLocaleString(settings.lang, { maximumFractionDigits: d });
  function periodText(days) {
    return days >= 730 ? t('info.years', { n: nf(days / 365.25, 1) }) : t('info.days', { n: nf(days, 1) });
  }
  function dayText(hours) {
    return hours >= 96 ? t('info.days', { n: nf(hours / 24, 1) }) : t('info.hours', { n: nf(hours, 1) });
  }
  function infoRows(key) {
    if (key === 'sun') {
      return { id: 'sun', kind: t('info.star'), rows: [[t('info.diameter'), t('info.km', { n: nf(SUN.diameterKm) })], [t('info.temp'), t('info.celsius', { n: nf(SUN.tempC) })]] };
    }
    if (key === 'comet') {
      return {
        id: 'halley',
        kind: t('info.comet'),
        rows: [
          [t('info.diameter'), t('info.km', { n: nf(COMET.nucleusKm) })],
          [t('info.distance'), t('info.au', { n: nf(COMET.au, 1) })],
          [t('info.period'), periodText(COMET.periodDays)],
          [t('info.nextPerihelion'), dateOnly.format(new Date(nextCometPerihelion(simMs)))],
        ],
      };
    }
    const mk = parseMoon(key);
    if (mk) {
      const parent = bodies[mk.i];
      const m = parent.moons[mk.j].def;
      return {
        id: m.id,
        kind: t('info.moonOf', { name: t(`body.${parent.def.id}`) }),
        rows: [
          [t('info.diameter'), t('info.km', { n: nf(m.radiusKm * 2) })],
          [t('info.planetDistance'), t('info.km', { n: nf(m.distKm) })],
          [t('info.period'), periodText(m.periodDays)],
          [t('info.rotationSync'), t('info.synchronous')],
          [t('info.temp'), t('info.celsius', { n: nf(m.tempC) })],
        ],
      };
    }
    const d = bodies[key].def;
    return {
      id: d.id,
      kind: d.dwarf ? t('info.dwarf') : t('info.planet'),
      rows: [
        [t('info.diameter'), t('info.km', { n: nf(d.radiusKm * 2) })],
        [t('info.distance'), t('info.au', { n: nf(d.au, 2) })],
        [t('info.period'), periodText(d.periodDays)],
        [t('info.day'), dayText(d.rotationHours)],
        [t('info.moons'), nf(d.moonsCount)],
        [t('info.temp'), t('info.celsius', { n: nf(d.tempC) })],
      ],
    };
  }
  function showInfo(key) {
    if (!state.info) return (infoPanel.hidden = true);
    const { id, kind, rows } = infoRows(key);
    infoPanel.replaceChildren();
    const head = document.createElement('div');
    head.className = 'info-head';
    const titleBox = document.createElement('div');
    const kindEl = document.createElement('div');
    kindEl.className = 'info-kind';
    kindEl.textContent = kind;
    const nameEl = document.createElement('h3');
    nameEl.className = 'info-name';
    nameEl.textContent = t(`body.${id}`);
    titleBox.append(kindEl, nameEl);
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'btn btn-ghost info-close';
    close.textContent = t('common.close');
    close.addEventListener('click', () => (infoPanel.hidden = true));
    head.append(titleBox, close);
    const dl = document.createElement('dl');
    dl.className = 'info-list';
    for (const [k, v] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      dl.append(dt, dd);
    }
    const fact = document.createElement('p');
    fact.className = 'info-fact';
    const strong = document.createElement('strong');
    strong.textContent = t('info.fact') + ': ';
    fact.append(strong, document.createTextNode(t(`fact.${id}`)));
    infoPanel.append(head, dl, fact);
    infoPanel.hidden = false;
  }

  /* ---------- Cámara: seguimiento suave ---------- */
  let focus = { key: 'sun' };
  let transition = 0;
  const desired = new THREE.Vector3();
  const delta = new THREE.Vector3();
  const focusPos = new THREE.Vector3();

  function focusRadius() {
    if (focus.key === 'sun') return SUN.radius;
    if (focus.key === 'comet') return 2;
    const mk = parseMoon(focus.key);
    if (mk) return bodies[mk.i].moons[mk.j].def.radius * bodies[mk.i].k;
    const b = bodies[focus.key];
    return b.def.radius * b.k;
  }

  function focusWorldPos(out) {
    if (focus.key === 'sun') return out.set(0, 0, 0);
    if (focus.key === 'comet') return cometBody.getWorldPosition(out);
    const mk = parseMoon(focus.key);
    if (mk) return bodies[mk.i].moons[mk.j].mesh.getWorldPosition(out);
    return out.copy(bodies[focus.key].pivot.position);
  }

  function setPickerChecked(key) {
    const mk = parseMoon(key);
    const radio = String(mk ? mk.i : key);
    picker.querySelectorAll('input').forEach((i) => (i.checked = i.value === radio));
    moonMenu.querySelectorAll('.moon-menu-item').forEach((el) => el.setAttribute('aria-checked', String(el.dataset.key === key)));
  }

  function focusOn(key, { silent = false } = {}) {
    focus = { key };
    setPickerChecked(key);
    controls.minDistance = key === 'sun' ? 12 : Math.max(focusRadius() * 1.8, 0.35);
    transition = key === 'sun' || state.realScale ? 2.6 : 1.6;
    if (!silent) {
      showInfo(key);
      blip(key === 'sun' ? 440 : 620);
      announce(t('solar.selected', { name: t(`body.${infoRows(key).id}`) }));
    }
  }

  function desiredOffset() {
    if (focus.key === 'sun') return desired.copy(home());
    const r = focusRadius();
    focusWorldPos(focusPos);
    const side = state.frontView ? -1 : 1;
    if (focus.key === 'comet') {
      // Vista lateral: la cola apunta lejos del Sol y se ve completa de perfil
      desired.set(-focusPos.z, 0, focusPos.x).normalize().multiplyScalar(18 * -side);
      desired.y = 5;
      return desired;
    }
    desired.set(focusPos.x, 0, focusPos.z).normalize().multiplyScalar(side * (r * 4.2 + (state.realScale ? 0.4 : 3)));
    desired.y = r * 1.2 + (state.realScale ? 0.1 : 1);
    return desired;
  }

  /* ---------- Tiempo simulado: fecha real, posiciones y rotaciones físicas ---------- */
  let simMs = Date.now(); // instante simulado (epoch, ms)
  const dateEl = document.createElement('div');
  dateEl.className = 'sim-date';
  container.appendChild(dateEl);
  const dateFmt = new Intl.DateTimeFormat(settings.lang, { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'UTC' });
  let dateTimer = 0;
  const earthBody = bodies.find((b) => b.def.id === 'earth');
  const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

  /** Coloca todo como estaría en la fecha `ms`: órbitas por anomalía media, hora del día en la Tierra y fase lunar. */
  function syncToDate(ms) {
    simMs = ms;
    state.dateText = isoDay(ms);
    for (const b of bodies) b.M = meanAnomaly(b.def, ms);
    comet.M = cometMeanAnomaly(ms);
    const ep = orbitPosition(earthBody.def, solveKepler(earthBody.M, earthBody.def.eccentricity), earthBody.distance);
    const len = Math.hypot(ep.x, ep.z) || 1;
    const sx = -ep.x / len; // dirección Tierra → Sol
    const sz = -ep.z / len;
    const spin = earthSpinPhase(sx, sz, ms);
    earthBody.mesh.rotation.y = spin;
    if (earthBody.cloud) earthBody.cloud.rotation.y = spin;
    const moon = earthBody.moons[0];
    if (moon) moon.angle = Math.atan2(sz, sx) - TWO_PI * moonPhaseFraction(ms);
  }

  const rateDays = () => (state.paused ? 0 : TIME_RATES[state.rate] * (state.reverse ? -1 : 1)); // días simulados / s

  /* ---------- Bucle ---------- */
  stage.onUpdate((dt) => {
    const rd = rateDays();
    const dDays = rd * dt;
    const simSecPerSec = rd * 86400;
    simMs += dDays * DAY_MS;

    // Rotaciones y giros siguen el tiempo simulado (con saturación suave para evitar el efecto estroboscópico)
    sun.rotation.y += visualRate(TWO_PI / (SUN_ROTATION_DAYS * 86400), simSecPerSec) * dt;
    asteroidBelt.rotation.y += (TWO_PI / ASTEROID_BELT_DAYS) * dDays;
    kuiperBelt.rotation.y += (TWO_PI / KUIPER_BELT_DAYS) * dDays;

    for (const b of bodies) {
      b.M = meanAnomaly(b.def, simMs);
      const p = orbitPosition(b.def, solveKepler(b.M, b.def.eccentricity), b.distance);
      b.pivot.position.set(p.x, 0, p.z);
      const w = visualRate(TWO_PI / (b.def.rotationHours * 3600), simSecPerSec) * dt;
      b.mesh.rotation.y += w;
      if (b.cloud) b.cloud.rotation.y += w * (b.def.cloudLayer.spin / b.def.spin);
      for (const m of b.moons) {
        m.angle -= visualRate(TWO_PI / (m.def.periodDays * 86400), simSecPerSec, 4) * dt;
        m.mesh.position.set(Math.cos(m.angle) * m.def.distance, 0, Math.sin(m.angle) * m.def.distance);
        m.mesh.rotation.y = Math.PI - m.angle; // rotación síncrona: el meridiano 0 mira siempre al planeta
      }
    }

    // Cometa
    comet.M = cometMeanAnomaly(simMs);
    const cp = orbitPosition(COMET, solveKepler(comet.M, COMET.eccentricity), comet.distance);
    cometBody.position.set(cp.x, 0, cp.z);
    const r = Math.hypot(cp.x, cp.z);
    const dir = tmpV.set(cp.x, 0, cp.z).normalize();
    const tailLen = Math.min(40, Math.max(9, (520 / r) * (comet.distance / COMET.distance) ** 0.5));
    const near = Math.min(1, Math.max(0, 1.4 - r / (comet.distance * 1.1)));
    tailMat.uniforms.uVis.value = 0.5 + 0.5 * near;
    for (let i = 0; i < TAIL_N; i++) {
      const tt = tailT[i];
      const spread = tt * tt * 0.9;
      tailPos[i * 3] = cp.x + dir.x * tt * tailLen + tailJit[i * 3] * spread;
      tailPos[i * 3 + 1] = tailJit[i * 3 + 1] * spread;
      tailPos[i * 3 + 2] = cp.z + dir.z * tt * tailLen + tailJit[i * 3 + 2] * spread;
    }
    tailGeo.attributes.position.needsUpdate = true;
    nucleus.rotation.y += dt * (rd === 0 ? 0 : 0.3);

    // Eclipses: actualizar esferas oclusoras con las posiciones actuales en mundo
    scene.updateMatrixWorld(true);
    for (const b of bodies) {
      if (!b.occ) continue;
      updateOccluders(b.occ, b.occSources);
      for (const m of b.moons) updateOccluders(m.occ, m.occSources);
    }

    // Seguimiento de la cámara
    focusWorldPos(focusPos);
    delta.copy(focusPos).sub(controls.target);
    if (transition > 0) {
      const k = 1 - Math.exp(-dt * 5);
      controls.target.add(delta.multiplyScalar(k));
      camera.position.lerp(desiredOffset().add(controls.target), k);
      transition -= dt;
    } else {
      controls.target.add(delta);
      camera.position.add(delta);
    }

    updateLabels();

    dateTimer += dt;
    if (dateTimer > 0.1) {
      dateTimer = 0;
      const rateName = state.paused ? t('solar.gui.pause') : `${state.reverse ? '◀ ' : ''}${t(`time.${state.rate}`)}`;
      dateEl.textContent = `${t('solar.date', { date: `${dateFmt.format(new Date(simMs))} UTC` })} · ${rateName}`;
    }
  });

  /* ---------- Selección por clic / doble toque ---------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null;
  function pick(e) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    if (!hit) return null;
    if (hit.object === sun) return 'sun';
    if (hit.object === cometHit) return 'comet';
    const mo = hit.object.userData.moonOf;
    if (mo) return moonKey(mo.planet, mo.moon);
    return hit.object.userData.bodyIndex;
  }
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 500;
    down = null;
    if (moved > 6 || !quick) return;
    const key = pick(e);
    if (key !== null) focusOn(key);
  });
  const offDouble = onDoubleTap(canvas, (e) => {
    if (pick(e) === null) {
      focusOn('sun');
      infoPanel.hidden = true;
    }
  });

  /* ---------- GUI ---------- */
  const gui = new GUI({ title: t('solar.gui.title'), container });
  gui.domElement.classList.add('stellar-gui');
  const fTime = gui.addFolder(t('solar.gui.time'));
  const rateOptions = Object.fromEntries(Object.keys(TIME_RATES).map((k) => [t(`time.${k}`), k]));
  fTime.add(state, 'rate', rateOptions).name(t('solar.gui.timeSpeed')).listen();
  fTime.add(state, 'reverse').name(t('solar.gui.reverse')).listen();
  fTime.add(state, 'paused').name(t('solar.gui.pause')).listen();
  const refreshGui = () => gui.controllersRecursive().forEach((c) => c.updateDisplay());
  fTime
    .add({ now: () => (syncToDate(Date.now()), refreshGui(), announce(t('solar.synced'))) }, 'now')
    .name(t('solar.gui.syncNow'));
  fTime
    .add(
      {
        real: () => {
          state.rate = 'real';
          state.reverse = false;
          state.paused = false;
          syncToDate(Date.now());
          refreshGui();
          announce(t('solar.synced'));
        },
      },
      'real'
    )
    .name(t('solar.gui.realTime'));
  fTime
    .add(state, 'dateText')
    .name(t('solar.gui.goToDate'))
    .onFinishChange((v) => {
      const ms = parseUtcDate(v);
      if (ms === null) {
        state.dateText = isoDay(simMs);
        refreshGui();
        return announce(t('solar.dateInvalid'));
      }
      syncToDate(ms);
      refreshGui();
    });
  const fOrbit = gui.addFolder(t('solar.gui.orbits'));
  const updateOrbits = () => {
    orbitLines.forEach((l) => (l.visible = state.orbits));
    cometOrbit.visible = state.orbits;
    moonOrbitLines.forEach((l) => (l.visible = state.orbits && state.moonOrbits));
  };
  fOrbit.add(state, 'orbits').name(t('solar.gui.planets')).onChange(updateOrbits);
  fOrbit.add(state, 'moonOrbits').name(t('solar.gui.moons')).onChange(updateOrbits);
  const fView = gui.addFolder(t('solar.gui.view'));
  fView.add(state, 'frontView').name(t('solar.gui.lit')).onChange(() => (transition = 1.6));
  fView.add(state, 'labels').name(t('solar.gui.labels'));
  fView.add(state, 'info').name(t('solar.gui.info')).onChange((v) => (v ? showInfo(focus.key) : (infoPanel.hidden = true)));
  fView
    .add(state, 'realScale')
    .name(t('solar.gui.scale'))
    .onChange((v) => {
      applyScale();
      if (focus.key === 'sun') camera.position.copy(home());
      focusOn(focus.key, { silent: true });
      announce(t(v ? 'solar.scaleReal' : 'solar.scaleDidactic'));
    });
  const updateBelts = () => {
    asteroidBelt.visible = kuiperBelt.visible = state.belts;
  };
  fView.add(state, 'belts').name(t('solar.gui.belts')).onChange(updateBelts);
  if (stage.hasBloom) fView.add(state, 'bloom').name(t('solar.gui.bloom')).onChange((v) => stage.setBloom(v));
  if (window.matchMedia('(max-width: 640px)').matches) gui.close();

  /* ---------- Teclado ---------- */
  function onKey(e) {
    if (e.target instanceof HTMLInputElement && e.target.type !== 'radio') return;
    if (e.code === 'Space') {
      e.preventDefault();
      state.paused = !state.paused;
    } else if (/^[0-9]$/.test(e.key)) {
      const c = choices[(Number(e.key) + 9) % 10];
      if (c) focusOn(c.key);
    }
  }
  window.addEventListener('keydown', onKey);

  /* ---------- Restauración de estado (cambio de idioma, etc.) ---------- */
  applyScale();
  syncToDate(restore?.simMs ?? Date.now());
  refreshGui();
  if (restore) {
    Object.assign(state, restore.state);
    applyScale();
    updateOrbits();
    updateBelts();
    stage.setBloom(state.bloom);
    gui.controllersRecursive().forEach((c) => c.updateDisplay());
    focus = { key: restore.focus };
    setPickerChecked(restore.focus);
    controls.minDistance = restore.focus === 'sun' ? 12 : Math.max(focusRadius() * 1.8, 0.35);
    camera.position.fromArray(restore.camera);
    controls.target.fromArray(restore.target);
    transition = 0;
    if (restore.focus !== 'sun') showInfo(restore.focus);
  } else if (!restore) {
    infoPanel.hidden = true;
  }
  updateOrbits();

  // Solo en desarrollo (Vite lo elimina del build): permite medir órbitas en los tests e2e
  if (import.meta.env?.DEV) {
    window.__stellar = {
      /** Medidas de todas las lunas: posición relativa a su planeta, distancia y cara visible. */
      moonsMeasure() {
        scene.updateMatrixWorld(true);
        const out = [];
        for (const b of bodies) {
          const pp = b.mesh.getWorldPosition(new THREE.Vector3());
          for (const m of b.moons) {
            const mp = m.mesh.getWorldPosition(new THREE.Vector3());
            const toPlanet = pp.clone().sub(mp).normalize();
            const face = m.mesh.localToWorld(new THREE.Vector3(1, 0, 0)).sub(mp).normalize();
            out.push({ planet: b.def.id, moon: m.def.id, rel: mp.sub(pp).toArray(), nearSideDot: face.dot(toPlanet), simMs });
          }
        }
        return out;
      },
      moonMeasure() {
        scene.updateMatrixWorld(true);
        const moon = earthBody.moons[0].mesh;
        const earth = earthBody.mesh;
        const mp = moon.getWorldPosition(new THREE.Vector3());
        const ep = earth.getWorldPosition(new THREE.Vector3());
        const toEarth = ep.clone().sub(mp).normalize();
        const face = moon.localToWorld(new THREE.Vector3(1, 0, 0)).sub(mp).normalize(); // meridiano 0 de la Luna
        const sunDir = ep.clone().negate().normalize(); // Tierra → Sol
        return { rel: mp.sub(ep).toArray(), nearSideDot: face.dot(toEarth), sunDir: sunDir.toArray(), simMs, moonAngle: earthBody.moons[0].angle, rate: state.rate };
      },
    };
  }

  const loader = showLoadingScreen(container, manager);
  startAmbient();

  return {
    hint: t('solar.hint'),
    getState: () => ({
      state: { ...state },
      simMs,
      focus: focus.key,
      camera: camera.position.toArray(),
      target: controls.target.toArray(),
    }),
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', onEscMenu, true);
      document.removeEventListener('pointerdown', onDocPointer);
      offDouble();
      stopAmbient();
      loader.hide();
      gui.destroy();
      labelLayer.remove();
      picker.remove();
      infoPanel.remove();
      dateEl.remove();
      stage.dispose();
      disposeProceduralTextures();
    },
  };
}
