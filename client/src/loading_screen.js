import * as THREE from 'three';
import { t } from './i18n.js';
import { playWhoosh } from './audio.js';

/**
 * Pantalla de carga con salto hiperespacial (shader).
 * Se cierra cuando el LoadingManager termina (y pasó el tiempo mínimo) o al saltarla.
 * Devuelve { hide, done }.
 */
export function showLoadingScreen(container, manager, { minMs = 1800 } = {}) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const minTime = reduceMotion ? 300 : minMs;

  const overlay = document.createElement('div');
  overlay.className = 'loader';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');
  overlay.innerHTML = `
    <div class="loader-panel">
      <p class="loader-title"></p>
      <div class="loader-bar"><span></span></div>
      <p class="loader-text"></p>
      <button type="button" class="btn btn-ghost loader-skip"></button>
    </div>`;
  overlay.querySelector('.loader-title').textContent = t('loader.title');
  overlay.querySelector('.loader-skip').textContent = t('loader.skip');
  const bar = overlay.querySelector('.loader-bar span');
  const text = overlay.querySelector('.loader-text');
  text.textContent = t('loader.progress', { pct: 0 });
  const skip = overlay.querySelector('.loader-skip');

  const renderer = new THREE.WebGLRenderer({ alpha: false, antialias: false });
  renderer.setPixelRatio(1);
  renderer.domElement.className = 'loader-canvas';
  overlay.prepend(renderer.domElement);
  container.appendChild(overlay);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uAspect: { value: 1 }, uCalm: { value: reduceMotion ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAspect;
      uniform float uCalm;
      varying vec2 vUv;
      void main() {
        vec2 uv = (vUv - 0.5) * vec2(uAspect, 1.0);
        float r = length(uv);
        float a = atan(uv.y, uv.x);
        float speed = mix(14.0, 1.0, uCalm);
        float streaks = abs(sin(a * 40.0 - uTime * speed * 0.15)) / (r * 2.0 + 0.1);
        streaks *= 0.5 + 0.5 * sin(a * 13.0 + uTime * speed * 0.4 + r * 20.0);
        float flash = exp(-r * r * 50.0) * (0.6 + 0.4 * sin(uTime * 8.0));
        vec3 col = vec3(0.55, 0.78, 1.0) * streaks * 0.9 + vec3(flash);
        col *= exp(-r * 3.2);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    material.uniforms.uAspect.value = w / h;
  }
  const ro = new ResizeObserver(resize);
  ro.observe(container);
  resize();

  playWhoosh(Math.max(1, minTime / 1000));
  const start = performance.now();
  let raf = 0;
  let hidden = false;
  let loaded = false;
  let resolveDone;
  const done = new Promise((res) => (resolveDone = res));

  function frame() {
    raf = requestAnimationFrame(frame);
    material.uniforms.uTime.value = (performance.now() - start) / 1000;
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  function hide() {
    if (hidden) return;
    hidden = true;
    cancelAnimationFrame(raf);
    ro.disconnect();
    window.removeEventListener('keydown', onKey);
    overlay.classList.add('is-hiding');
    const finish = () => {
      overlay.remove();
      material.dispose();
      scene.children[0].geometry.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      resolveDone();
    };
    overlay.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 800); // red de seguridad
  }

  function tryHide() {
    if (!loaded) return;
    const wait = Math.max(0, minTime - (performance.now() - start));
    setTimeout(hide, wait);
  }

  function onKey(e) {
    if (e.key === 'Enter') hide();
  }
  window.addEventListener('keydown', onKey);
  skip.addEventListener('click', hide);
  skip.focus({ preventScroll: true });

  manager.onProgress = (_url, loadedItems, total) => {
    const pct = total ? Math.round((loadedItems / total) * 100) : 100;
    bar.style.width = pct + '%';
    text.textContent = t('loader.progress', { pct });
  };
  manager.onLoad = () => {
    bar.style.width = '100%';
    text.textContent = t('loader.ready');
    loaded = true;
    tryHide();
  };

  return { hide, done };
}
