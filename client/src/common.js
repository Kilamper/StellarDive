import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader.js';
import { isLowPower } from './settings.js';

/** Perfil de calidad según el modo bajo consumo. */
export function qualityProfile() {
  const low = isLowPower();
  return {
    low,
    maxPixelRatio: low ? 1 : 2,
    stars: low ? 1200 : 3000,
    bloom: !low,
    asteroids: low ? 700 : 2200,
    kuiper: low ? 800 : 2500,
    seg: (n) => Math.max(10, Math.round(n * (low ? 0.5 : 1))),
  };
}

function createStarField(count) {
  const STAR_COUNT = count;
  const positions = new Float32Array(STAR_COUNT * 3);
  const sizes = new Float32Array(STAR_COUNT);
  const phases = new Float32Array(STAR_COUNT);
  const colors = new Float32Array(STAR_COUNT * 3);
  const tint = new THREE.Color();
  for (let i = 0; i < STAR_COUNT; i++) {
    // Distribución uniforme sobre una esfera
    const u = Math.random() * 2 - 1;
    const phi = Math.random() * Math.PI * 2;
    const r = 700 + Math.random() * 100;
    const s = Math.sqrt(1 - u * u);
    positions.set([r * s * Math.cos(phi), r * u, r * s * Math.sin(phi)], i * 3);
    sizes[i] = Math.random() < 0.04 ? 3.5 + Math.random() * 2 : 1 + Math.random() * 1.8;
    phases[i] = Math.random();
    tint.setHSL(Math.random() < 0.5 ? 0.6 : 0.08, 0.4 * Math.random(), 0.8 + Math.random() * 0.2);
    colors.set([tint.r, tint.g, tint.b], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uScale: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uScale;
      varying vec3 vColor;
      varying float vTw;
      void main() {
        vColor = aColor;
        vTw = 0.7 + 0.3 * sin(uTime * (0.5 + aPhase * 1.5) + aPhase * 40.0);
        gl_PointSize = aSize * uScale * (0.8 + 0.2 * vTw);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTw;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d) * vTw;
        gl_FragColor = vec4(vColor, a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const stars = new THREE.Points(geometry, material);
  stars.frustumCulled = false;
  stars.renderOrder = -1;
  return stars;
}

/**
 * Crea renderer, escena, cámara, controles, fondo estelar y bucle de animación.
 * Gestiona resize, pixel ratio, tiempo (delta acotado) y liberación de recursos.
 */
export function createStage(container, opts = {}) {
  const { fov = 60, position = [0, 20, 60], far = 2000, near = 0.1, minDistance = 2, maxDistance = 300, bloom = true } = opts;
  const profile = qualityProfile();

  const renderer = new THREE.WebGLRenderer({ antialias: !bloom || profile.low, powerPreference: 'high-performance' });
  let pixelRatio = Math.min(window.devicePixelRatio || 1, profile.maxPixelRatio);
  const maxPixelRatio = pixelRatio;
  renderer.setPixelRatio(pixelRatio);
  renderer.domElement.className = 'stage-canvas';
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010207);

  const camera = new THREE.PerspectiveCamera(fov, 1, near, far);
  camera.position.set(...position);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = minDistance;
  controls.maxDistance = maxDistance;

  const stars = createStarField(profile.stars);
  scene.add(stars);

  // Postprocesado (bloom). Solo si el hardware lo permite y no está en bajo consumo.
  let composer = null;
  let bloomPass = null;
  let bloomEnabled = false;
  if (bloom && profile.bloom) {
    const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
    composer = new EffectComposer(renderer, rt);
    composer.addPass(new RenderPass(scene, camera));
    bloomPass = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.55, 1.45);
    composer.addPass(bloomPass);
    composer.addPass(new ShaderPass(GammaCorrectionShader));
    bloomEnabled = true;
  }

  const clock = new THREE.Clock();
  const updaters = new Set();
  let raf = 0;
  let disposed = false;

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    if (composer) {
      composer.setPixelRatio(pixelRatio);
      composer.setSize(w, h);
    }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function setPixelRatio(pr) {
    pixelRatio = pr;
    renderer.setPixelRatio(pr);
    stars.material.uniforms.uScale.value = pr;
    resize();
  }

  // Calidad adaptativa: ajusta el pixel ratio según los FPS medidos.
  let fpsFrames = 0;
  let fpsTime = 0;
  let lastChange = 0;
  function adaptQuality(dt, t) {
    fpsFrames++;
    fpsTime += dt;
    if (fpsTime < 2) return;
    const fps = fpsFrames / fpsTime;
    fpsFrames = 0;
    fpsTime = 0;
    if (t < 4) return; // ignora la carga inicial
    if (fps < 38 && pixelRatio > 0.75) {
      setPixelRatio(Math.max(0.75, pixelRatio - 0.25));
      lastChange = t;
    } else if (fps < 24 && pixelRatio <= 0.75 && bloomEnabled) {
      bloomEnabled = false;
    } else if (fps > 57 && pixelRatio < maxPixelRatio && t - lastChange > 12) {
      setPixelRatio(Math.min(maxPixelRatio, pixelRatio + 0.25));
      lastChange = t;
    }
  }
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  function frame() {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 0.1);
    const t = clock.elapsedTime;
    stars.material.uniforms.uTime.value = t;
    stars.position.copy(camera.position);
    for (const fn of updaters) fn(dt, t);
    controls.update();
    adaptQuality(dt, t);
    if (composer && bloomEnabled) composer.render(dt);
    else renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    resizeObserver.disconnect();
    controls.dispose();
    updaters.clear();
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
      for (const m of mats) {
        for (const v of Object.values(m)) if (v && v.isTexture) v.dispose();
        if (m.uniforms) for (const u of Object.values(m.uniforms)) if (u.value && u.value.isTexture) u.value.dispose();
        m.dispose();
      }
    });
    composer?.dispose?.();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }

  return {
    THREE,
    renderer,
    scene,
    camera,
    controls,
    profile,
    setBloom(on) {
      if (composer) bloomEnabled = on;
    },
    get hasBloom() {
      return !!composer;
    },
    /** Render inmediato (para capturas de pantalla). */
    renderNow() {
      if (composer && bloomEnabled) composer.render(0);
      else renderer.render(scene, camera);
    },
    onUpdate(fn) {
      updaters.add(fn);
      return () => updaters.delete(fn);
    },
    dispose,
  };
}

export function createTextureLoader(manager, renderer) {
  const loader = new THREE.TextureLoader(manager);
  const anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  return (url, { srgb = true } = {}) => {
    const tex = loader.load(url, undefined, undefined, () => console.warn('No se pudo cargar la textura', url));
    if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = anisotropy;
    return tex;
  };
}

/** Halo suave aditivo (sol, coronas). */
export function createGlow(color, size) {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  const col = new THREE.Color(color);
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
  g.addColorStop(0, `rgba(${rgb},1)`);
  g.addColorStop(0.25, `rgba(${rgb},0.55)`);
  g.addColorStop(0.6, `rgba(${rgb},0.12)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })
  );
  sprite.scale.set(size, size, 1);
  return sprite;
}

/** Atmósfera: resplandor en el limbo del planeta (esfera ligeramente mayor, cara trasera). */
export function createAtmosphere(radius, color, scale = 1.12) {
  const material = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      void main() {
        vN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec3 vN;
      void main() {
        float t = clamp(-vN.z, 0.0, 1.0);
        float k = pow(smoothstep(0.0, 0.6, t), 2.0);
        gl_FragColor = vec4(uColor * k, k);
      }
    `,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius * scale, 48, 32), material);
}

/** Detecta doble clic / doble toque sobre el canvas (sin movimiento entre ambos). */
export function onDoubleTap(element, callback) {
  let last = null;
  const handler = (e) => {
    const now = performance.now();
    if (last && now - last.t < 320 && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 24) {
      last = null;
      callback(e);
    } else last = { t: now, x: e.clientX, y: e.clientY };
  };
  element.addEventListener('pointerup', handler);
  return () => element.removeEventListener('pointerup', handler);
}
