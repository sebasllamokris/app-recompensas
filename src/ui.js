// Utilidades de interfaz: creación de elementos, diálogos tipo RPG, efectos de juego.
import { sfx } from './sound.js';

export function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
    else if (v === true) {
      el.setAttribute(k, '');
      if (k in el) el[k] = true;
    } else if (k === 'value') el.value = v;
    else el.setAttribute(k, v);
  }
  for (const c of [children].flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

const modalRoot = () => document.getElementById('modal-root');

/** Abre una caja de diálogo. Devuelve { close, el }. */
export function openModal(content, { onDismiss, full = false } = {}) {
  const box = h('div', { class: `dlg ${full ? 'dlg-full' : ''}`, role: 'dialog', 'aria-modal': 'true' }, content);
  const backdrop = h('div', { class: 'backdrop' }, box);
  let closed = false;
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop && onDismiss) onDismiss();
  });
  modalRoot().append(backdrop);
  return {
    el: box,
    close() {
      if (closed) return;
      closed = true;
      backdrop.remove();
    },
  };
}

export function alertDialog(titulo, texto, { ok = 'OK', error = false } = {}) {
  if (error) sfx.error();
  return new Promise((resolve) => {
    const m = openModal(
      [
        h('h2', { class: `dlg-title ${error ? 'txt-red' : ''}` }, titulo),
        texto ? h('p', { class: 'dlg-text' }, texto) : null,
        h('button', { class: 'btn btn-primary btn-big', onclick: () => (m.close(), resolve()) }, ok),
      ],
      { onDismiss: () => (m.close(), resolve()) },
    );
  });
}

export function confirmDialog(titulo, texto, { ok = 'SÍ', cancel = 'NO', danger = false } = {}) {
  return new Promise((resolve) => {
    const done = (v) => (m.close(), resolve(v));
    const m = openModal(
      [
        h('h2', { class: 'dlg-title' }, titulo),
        texto ? h('p', { class: 'dlg-text' }, texto) : null,
        h('div', { class: 'row' }, [
          h('button', { class: 'btn btn-ghost', onclick: () => done(false) }, cancel),
          h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, onclick: () => done(true) }, ok),
        ]),
      ],
      { onDismiss: () => done(false) },
    );
  });
}

/** Botón que hay que mantener apretado: confirmar sin prueba no debe ser un solo toque. */
export function holdButton(label, ms, onDone, cls = 'btn-primary') {
  const fill = h('span', { class: 'hold-fill' });
  const text = h('span', { class: 'hold-text' }, label);
  const btn = h('button', { class: `btn btn-big hold ${cls}` }, [fill, text]);
  let timer = null;
  let raf = null;
  let t0 = 0;
  const reset = () => {
    clearTimeout(timer);
    cancelAnimationFrame(raf);
    fill.style.width = '0%';
  };
  const step = () => {
    const p = Math.min(1, (performance.now() - t0) / ms);
    // avance en "bloques" de 10 %, estilo barra de carga retro
    fill.style.width = `${Math.floor(p * 10) * 10}%`;
    if (p < 1) raf = requestAnimationFrame(step);
  };
  btn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    t0 = performance.now();
    raf = requestAnimationFrame(step);
    timer = setTimeout(() => {
      reset();
      onDone();
    }, ms);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, reset));
  btn.addEventListener('contextmenu', (e) => e.preventDefault());
  return btn;
}

/** Diálogo de "procesando" (ej. esperando el GPS). */
export function busyDialog(texto) {
  const m = openModal([h('p', { class: 'dlg-text blink' }, texto)]);
  return m;
}

/** "+20" que sube y se desvanece cerca del contador. */
export function floatText(text, cls = 'float-plus') {
  const anchor = document.getElementById('hud-value').getBoundingClientRect();
  const el = h('div', { class: `float ${cls}` }, text);
  el.style.left = `${anchor.left}px`;
  el.style.top = `${anchor.bottom}px`;
  document.getElementById('fx').append(el);
  setTimeout(() => el.remove(), 1300);
}

/** Cartel grande tipo "QUEST COMPLETE!". */
export function banner(text, sub = '', cls = '') {
  const el = h('div', { class: `banner ${cls}` }, [h('div', { class: 'banner-main' }, text), sub ? h('div', { class: 'banner-sub' }, sub) : null]);
  document.getElementById('fx').append(el);
  setTimeout(() => el.remove(), 1800);
}

/** Anima el contador de monedas del HUD hasta el valor nuevo. */
let shown = null;
let counterRaf = null;
export function setCoins(value, animate = true) {
  const el = document.getElementById('hud-value');
  cancelAnimationFrame(counterRaf);
  if (shown == null || !animate) {
    shown = value;
    el.textContent = String(value);
    return;
  }
  const from = shown;
  const t0 = performance.now();
  const dur = Math.min(900, 120 + Math.abs(value - from) * 15);
  let lastTick = from;
  const tick = () => {
    const p = Math.min(1, (performance.now() - t0) / dur);
    const v = Math.round(from + (value - from) * p);
    el.textContent = String(v);
    if (v !== lastTick && value > from && (v - from) % 5 === 0) sfx.blip();
    lastTick = v;
    if (p < 1) counterRaf = requestAnimationFrame(tick);
    else shown = value;
  };
  counterRaf = requestAnimationFrame(tick);
  el.parentElement.classList.remove('bump');
  void el.offsetWidth;
  el.parentElement.classList.add('bump');
}

/** Transición de pantalla: fundido a negro en pasos. */
export function fadeTransition(swap) {
  const f = document.getElementById('fade');
  f.classList.add('on');
  setTimeout(async () => {
    await swap();
    f.classList.remove('on');
  }, 140);
}

export const fmtHora = (ts) =>
  new Date(ts).toLocaleTimeString('es-PY', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Asuncion' });
export const fmtFecha = (ts) =>
  new Date(ts)
    .toLocaleDateString('es-PY', { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'America/Asuncion' })
    .toUpperCase();
