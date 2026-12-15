// Efectos chiptune generados con Web Audio API: sin archivos, sin red.
// En iOS el AudioContext solo arranca después de un toque: se desbloquea en el primer pointerdown.
import { prefs } from './prefs.js';

let ctx = null;
let muted = prefs.get('mute', false);

export function initAudioUnlock() {
  const unlock = () => {
    try {
      ctx ??= new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
    } catch {
      /* sin audio */
    }
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('touchend', unlock, { passive: true });
}

export const isMuted = () => muted;
export function setMuted(v) {
  muted = v;
  prefs.set('mute', v);
}

function tone(freq, start, dur, { type = 'square', vol = 0.08, slideTo } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + start;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.linearRampToValueAtTime(slideTo, t0 + dur);
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.setValueAtTime(vol, t0 + dur * 0.7);
  gain.gain.linearRampToValueAtTime(0, t0 + dur);
  osc.connect(gain).connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

export const sfx = {
  blip: () => tone(660, 0, 0.04, { vol: 0.04 }),
  coin: () => {
    tone(988, 0, 0.07);
    tone(1319, 0.07, 0.25);
  },
  quest: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, 0.12)),
  buy: () => {
    tone(784, 0, 0.08);
    tone(587, 0.08, 0.08);
    tone(392, 0.16, 0.2, { type: 'triangle', vol: 0.12 });
  },
  error: () => {
    tone(220, 0, 0.12, { type: 'sawtooth', vol: 0.06 });
    tone(165, 0.13, 0.22, { type: 'sawtooth', vol: 0.06 });
  },
  shutter: () => tone(1800, 0, 0.05, { type: 'square', vol: 0.05, slideTo: 400 }),
};
