import * as THREE from 'three';
import { GUI } from 'three/examples/jsm/libs/lil-gui.module.min.js';
import { createStage, createTextureLoader, createGlow, createAtmosphere } from './common.js';
import { showLoadingScreen } from './loading_screen.js';
import { solar_system_textures as TEX } from './textures.js';
import { SUN, PLANETS, orbitPosition, orbitPoints } from './planets_data.js';

const HOME_OFFSET = new THREE.Vector3(0, 46, 112);
const rad = (deg) => (deg * Math.PI) / 180;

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

// Día/noche con terminador suave, brillo especular en océanos y halo en el limbo.
const earthFragment = /* glsl */ `
  uniform sampler2D dayMap;
  uniform sampler2D nightMap;
  uniform sampler2D specMap;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(-vWorldPos);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float d = dot(N, L);
    float dayAmt = smoothstep(-0.1, 0.25, d);
    vec3 day = texture2D(dayMap, vUv).rgb * (0.05 + 1.15 * max(d, 0.0));
    vec3 night = texture2D(nightMap, vUv).rgb * 1.3;
    float spec = pow(max(dot(N, normalize(L + V)), 0.0), 40.0) * texture2D(specMap, vUv).r * 0.7;
    float rim = pow(1.0 - max(dot(N, V), 0.0), 3.0);
    vec3 col = mix(night, day + vec3(spec), dayAmt) + vec3(0.25, 0.5, 1.0) * rim * (0.15 + 0.85 * dayAmt) * 0.7;
    gl_FragColor = vec4(col, 1.0);
    #include <encodings_fragment>
  }
`;

export function mount(container) {
  const manager = new THREE.LoadingManager();
  const stage = createStage(container, { fov: 60, position: HOME_OFFSET.toArray(), minDistance: 12, maxDistance: 400 });
  const { scene, camera, controls, renderer } = stage;
  const load = createTextureLoader(manager, renderer);

  const state = {
    translation: 1,
    rotation: 1,
    paused: false,
    orbits: true,
    moonOrbits: false,
    labels: true,
    frontView: true,
  };

  /* ---------- Sol ---------- */
  const sun = new THREE.Mesh(
    new THREE.SphereGeometry(SUN.radius, 64, 48),
    new THREE.MeshBasicMaterial({ map: load(TEX.sun) })
  );
  scene.add(sun);
  const glow1 = createGlow(0xffb347, SUN.radius * 5.5);
  const glow2 = createGlow(0xff7a1a, SUN.radius * 10);
  glow2.material.opacity = 0.45;
  sun.add(glow1, glow2);

  scene.add(new THREE.AmbientLight(0xffffff, 0.12));
  scene.add(new THREE.PointLight(0xffffff, 2.2, 0, 0));

  /* ---------- Planetas ---------- */
  const bodies = [];
  const pickables = [sun];
  const orbitLines = [];
  const moonOrbitLines = [];

  PLANETS.forEach((def, index) => {
    const pivot = new THREE.Group();
    scene.add(pivot);
    const tilt = new THREE.Group();
    tilt.rotation.z = rad(def.tilt);
    pivot.add(tilt);

    let material;
    if (def.id === 'earth') {
      material = new THREE.ShaderMaterial({
        uniforms: {
          dayMap: { value: load(TEX.earth) },
          nightMap: { value: load(TEX.earth_night) },
          specMap: { value: load(TEX.earth_spec, { srgb: false }) },
        },
        vertexShader: earthVertex,
        fragmentShader: earthFragment,
      });
    } else {
      material = new THREE.MeshPhongMaterial({ map: load(TEX[def.texture]), shininess: 6 });
    }
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(def.radius, 64, 48), material);
    mesh.userData.bodyIndex = index;
    tilt.add(mesh);
    pickables.push(mesh);

    let cloud = null;
    if (def.cloudLayer) {
      const c = def.cloudLayer;
      const map = load(TEX[c.texture], { srgb: !c.alpha });
      const mat = new THREE.MeshPhongMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: c.opacity,
        depthWrite: false,
        ...(c.alpha ? { alphaMap: map } : { map }),
      });
      cloud = new THREE.Mesh(new THREE.SphereGeometry(def.radius * c.scale, 64, 48), mat);
      tilt.add(cloud);
    }

    if (def.glow) pivot.add(createAtmosphere(def.radius, def.glow.color, def.glow.scale));

    if (def.rings) tilt.add(createRings(def));

    let moon = null;
    if (def.moon) {
      const m = def.moon;
      const moonMesh = new THREE.Mesh(
        new THREE.SphereGeometry(m.radius, 32, 24),
        new THREE.MeshPhongMaterial({ map: load(TEX[m.texture]), shininess: 4 })
      );
      pivot.add(moonMesh);
      const pts = [];
      for (let i = 0; i < 64; i++) {
        const a = (i / 64) * Math.PI * 2;
        pts.push(new THREE.Vector3(Math.cos(a) * m.distance, 0, Math.sin(a) * m.distance));
      }
      const line = new THREE.LineLoop(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineBasicMaterial({ color: 0x9fb4d0, transparent: true, opacity: 0.35 })
      );
      line.visible = state.moonOrbits && state.orbits;
      pivot.add(line);
      moonOrbitLines.push(line);
      moon = { mesh: moonMesh, def: m, angle: 1 };
    }

    const orbitLine = new THREE.LineLoop(
      new THREE.BufferGeometry().setFromPoints(orbitPoints(def).map((p) => new THREE.Vector3(p.x, 0, p.z))),
      new THREE.LineBasicMaterial({ color: 0x8ab4ff, transparent: true, opacity: 0.28 })
    );
    scene.add(orbitLine);
    orbitLines.push(orbitLine);

    bodies.push({ def, pivot, mesh, cloud, moon, angle: index * 1.9 + 0.5 });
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
    const mat = new THREE.MeshBasicMaterial({
      map: makeRingTexture(),
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(geo, mat);
    ring.rotation.x = -Math.PI / 2;
    return ring;
  }

  // Anillos procedurales: bandas con la división de Cassini
  function makeRingTexture() {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 4;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(1024, 4);
    for (let x = 0; x < 1024; x++) {
      const t = x / 1023;
      let a = 0.35 + 0.35 * Math.sin(t * 90) * Math.sin(t * 37 + 1) + 0.2 * Math.sin(t * 250);
      a *= Math.min(1, t * 14) * Math.min(1, (1 - t) * 10);
      if (t > 0.58 && t < 0.64) a *= 0.08; // división de Cassini
      if (t < 0.12) a *= 0.3;
      a = Math.max(0, Math.min(1, a));
      const shade = 190 + 50 * Math.sin(t * 60);
      for (let y = 0; y < 4; y++) {
        const i = (y * 1024 + x) * 4;
        img.data[i] = shade;
        img.data[i + 1] = shade * 0.92;
        img.data[i + 2] = shade * 0.78;
        img.data[i + 3] = a * 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /* ---------- Etiquetas HTML ---------- */
  const labelLayer = document.createElement('div');
  labelLayer.className = 'labels';
  container.appendChild(labelLayer);
  const labelTargets = [
    { name: 'Sol', object: sun, el: makeLabel('Sol') },
    ...bodies.map((b) => ({ name: b.def.name, object: b.pivot, el: makeLabel(b.def.name) })),
  ];
  function makeLabel(name) {
    const el = document.createElement('span');
    el.className = 'label-tag';
    el.textContent = name;
    labelLayer.appendChild(el);
    return el;
  }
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
  picker.innerHTML = '<p class="planet-bar-title" id="pickerTitle">Punto de vista</p><div class="planet-bar-list" role="radiogroup" aria-labelledby="pickerTitle"></div>';
  const list = picker.querySelector('.planet-bar-list');
  const choices = [{ key: 'sun', name: 'Sol' }, ...bodies.map((b, i) => ({ key: i, name: b.def.name }))];
  choices.forEach((c, i) => {
    const label = document.createElement('label');
    label.className = 'planet-choice';
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = 'planet-radio';
    input.value = String(c.key);
    input.checked = c.key === 'sun';
    input.addEventListener('change', () => focusOn(c.key));
    const span = document.createElement('span');
    span.textContent = c.name;
    span.title = `Tecla ${i + 1 <= 9 ? i + 1 : ''}`.trim();
    label.append(input, span);
    list.appendChild(label);
  });
  container.appendChild(picker);

  /* ---------- Cámara: seguimiento suave ---------- */
  let focus = { type: 'sun', body: null };
  let transition = 0; // segundos restantes de interpolación
  const desired = new THREE.Vector3();
  const delta = new THREE.Vector3();

  function focusOn(key) {
    picker.querySelectorAll('input').forEach((i) => (i.checked = i.value === String(key)));
    if (key === 'sun') {
      focus = { type: 'sun', body: null };
      controls.minDistance = 12;
    } else {
      focus = { type: 'planet', body: bodies[key] };
      controls.minDistance = Math.max(bodies[key].def.radius * 1.8, 2);
    }
    transition = 1.6;
  }

  function desiredOffset() {
    if (focus.type === 'sun') return desired.copy(HOME_OFFSET);
    const p = focus.body.pivot.position;
    const r = focus.body.def.radius;
    // Frontal: la cámara mira desde el lado del Sol (cara iluminada)
    const side = state.frontView ? -1 : 1;
    desired.set(p.x, 0, p.z).normalize().multiplyScalar(side * (r * 4.2 + 3));
    desired.y = r * 1.2 + 1;
    return desired;
  }

  stage.onUpdate((dt) => {
    const sdt = state.paused ? 0 : dt;

    sun.rotation.y += SUN.spin * sdt * state.rotation;

    for (const b of bodies) {
      b.angle -= b.def.orbitSpeed * sdt * state.translation;
      const p = orbitPosition(b.def, b.angle);
      b.pivot.position.set(p.x, 0, p.z);
      b.mesh.rotation.y += b.def.spin * sdt * state.rotation;
      if (b.cloud) b.cloud.rotation.y += b.def.cloudLayer.spin * sdt * state.rotation;
      if (b.moon) {
        b.moon.angle -= b.moon.def.orbitSpeed * sdt * state.translation;
        b.moon.mesh.position.set(Math.cos(b.moon.angle) * b.moon.def.distance, 0, Math.sin(b.moon.angle) * b.moon.def.distance);
        b.moon.mesh.rotation.y = -b.moon.angle; // rotación síncrona
      }
    }

    // El objetivo de la cámara sigue al cuerpo seleccionado
    const targetPos = focus.type === 'sun' ? tmpV.set(0, 0, 0) : tmpV.copy(focus.body.pivot.position);
    delta.copy(targetPos).sub(controls.target);
    if (transition > 0) {
      const k = 1 - Math.exp(-dt * 5);
      controls.target.add(delta.multiplyScalar(k));
      const wanted = desiredOffset().add(controls.target);
      camera.position.lerp(wanted, k);
      transition -= dt;
    } else {
      // seguimiento rígido: conserva el desplazamiento elegido por el usuario
      controls.target.add(delta);
      camera.position.add(delta);
    }

    updateLabels();
  });

  /* ---------- Selección por clic ---------- */
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let down = null;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY, t: performance.now() }));
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
    const quick = performance.now() - down.t < 500;
    down = null;
    if (moved > 6 || !quick) return;
    const rect = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    if (!hit) return;
    focusOn(hit.object === sun ? 'sun' : hit.object.userData.bodyIndex);
  });

  /* ---------- GUI ---------- */
  const gui = new GUI({ title: 'Controles', container });
  gui.domElement.classList.add('stellar-gui');
  const fSpeed = gui.addFolder('Velocidad');
  fSpeed.add(state, 'translation', -10, 10, 0.1).name('Traslación');
  fSpeed.add(state, 'rotation', -5, 5, 0.1).name('Rotación');
  fSpeed.add(state, 'paused').name('Pausa').listen();
  const fOrbit = gui.addFolder('Órbitas');
  const updateOrbits = () => {
    orbitLines.forEach((l) => (l.visible = state.orbits));
    moonOrbitLines.forEach((l) => (l.visible = state.orbits && state.moonOrbits));
  };
  fOrbit.add(state, 'orbits').name('Planetas').onChange(updateOrbits);
  fOrbit.add(state, 'moonOrbits').name('Lunas').onChange(updateOrbits);
  const fView = gui.addFolder('Vista');
  fView.add(state, 'frontView').name('Lado iluminado').onChange(() => (transition = 1.6));
  fView.add(state, 'labels').name('Etiquetas');
  if (window.matchMedia('(max-width: 640px)').matches) gui.close();

  /* ---------- Teclado ---------- */
  function onKey(e) {
    if (e.target instanceof HTMLInputElement && e.target.type !== 'radio') return;
    if (e.code === 'Space') {
      e.preventDefault();
      state.paused = !state.paused;
    } else if (/^[1-9]$/.test(e.key)) {
      const c = choices[Number(e.key) - 1];
      if (c) focusOn(c.key);
    }
  }
  window.addEventListener('keydown', onKey);

  const loader = showLoadingScreen(container, manager);

  return {
    hint: 'Arrastra para girar · rueda para acercar · clic en un astro para seguirlo · Espacio pausa',
    dispose() {
      window.removeEventListener('keydown', onKey);
      loader.hide();
      gui.destroy();
      labelLayer.remove();
      picker.remove();
      stage.dispose();
    },
  };
}
