// Sonido sintetizado con WebAudio (sin archivos). Se activa tras un gesto del usuario.
import { settings } from './settings.js';

let ctx = null;
let master = null;
let ambient = null;
let wantAmbient = false;
let unlocked = false;

// Los navegadores exigen un gesto del usuario antes de iniciar audio.
function unlock() {
  if (unlocked) return;
  unlocked = true;
  window.removeEventListener('pointerdown', unlock, true);
  window.removeEventListener('keydown', unlock, true);
  if (wantAmbient && !ambient) startAmbient();
}
window.addEventListener('pointerdown', unlock, true);
window.addEventListener('keydown', unlock, true);

function ensure() {
  if (settings.muted || !unlocked) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 1;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function noiseBuffer(c, seconds = 2) {
  const buf = c.createBuffer(1, c.sampleRate * seconds, c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return buf;
}

export function startAmbient() {
  wantAmbient = true;
  const c = ensure();
  if (!c || ambient) return;
  const gain = c.createGain();
  gain.gain.value = 0;
  gain.gain.linearRampToValueAtTime(0.07, c.currentTime + 3);
  gain.connect(master);

  const nodes = [];
  for (const [type, freq, vol] of [['sine', 55, 0.5], ['sine', 55.5, 0.5], ['triangle', 110.3, 0.18], ['sine', 82.4, 0.2]]) {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = c.createGain();
    g.gain.value = vol;
    o.connect(g).connect(gain);
    o.start();
    nodes.push(o);
  }
  // Viento lejano: ruido filtrado con barrido lento
  const n = c.createBufferSource();
  n.buffer = noiseBuffer(c, 4);
  n.loop = true;
  const lp = c.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 400;
  const ng = c.createGain();
  ng.gain.value = 0.25;
  n.connect(lp).connect(ng).connect(gain);
  n.start();
  const lfo = c.createOscillator();
  lfo.frequency.value = 0.07;
  const lfoGain = c.createGain();
  lfoGain.gain.value = 250;
  lfo.connect(lfoGain).connect(lp.frequency);
  lfo.start();
  nodes.push(n, lfo);

  ambient = { gain, nodes };
}

export function stopAmbient() {
  wantAmbient = false;
  fadeAmbient();
}

function fadeAmbient() {
  if (!ambient || !ctx) return;
  const { gain, nodes } = ambient;
  ambient = null;
  gain.gain.cancelScheduledValues(ctx.currentTime);
  gain.gain.setValueAtTime(gain.gain.value, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.6);
  setTimeout(() => {
    nodes.forEach((n) => {
      try {
        n.stop();
      } catch {
        /* ya detenido */
      }
    });
    gain.disconnect();
  }, 800);
}

export function playWhoosh(duration = 1.8) {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime;
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c, 2);
  src.loop = true;
  const bp = c.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(200, t0);
  bp.frequency.exponentialRampToValueAtTime(3500, t0 + duration);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.35, t0 + duration * 0.7);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  src.connect(bp).connect(g).connect(master);
  src.start(t0);
  src.stop(t0 + duration + 0.1);
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(70, t0);
  o.frequency.exponentialRampToValueAtTime(420, t0 + duration);
  const og = c.createGain();
  og.gain.setValueAtTime(0.0001, t0);
  og.gain.exponentialRampToValueAtTime(0.18, t0 + duration * 0.8);
  og.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  o.connect(og).connect(master);
  o.start(t0);
  o.stop(t0 + duration + 0.1);
}

export function blip(freq = 660, duration = 0.18, vol = 0.12) {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime;
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(freq, t0);
  o.frequency.exponentialRampToValueAtTime(freq * 1.5, t0 + duration);
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + duration + 0.05);
}

export function boom() {
  const c = ensure();
  if (!c) return;
  const t0 = c.currentTime;
  const o = c.createOscillator();
  o.type = 'sine';
  o.frequency.setValueAtTime(120, t0);
  o.frequency.exponentialRampToValueAtTime(30, t0 + 0.5);
  const g = c.createGain();
  g.gain.setValueAtTime(0.3, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.5);
  o.connect(g).connect(master);
  o.start(t0);
  o.stop(t0 + 0.6);
}

export function applyMuted() {
  if (settings.muted) {
    fadeAmbient();
    if (ctx) ctx.suspend().catch(() => {});
  } else if (wantAmbient && !ambient) {
    startAmbient();
  }
}
