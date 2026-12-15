import { db, deleteCompletion } from '../db.js';
import { dayKey, weekKey, formatGs } from '../logic.js';
import { spriteImg } from '../sprites.js';
import { h, confirmDialog, openModal, fmtHora, fmtFecha } from '../ui.js';

const MAX_ITEMS = 400;

export async function render(root, app) {
  const [completions, redemptions, eventos, photos, tasks, rewards] = await Promise.all([
    db.completions.toArray(),
    db.redemptions.toArray(),
    db.eventos.toArray(),
    db.photos.toArray(),
    db.tasks.toArray(),
    db.rewards.toArray(),
  ]);
  const now = Date.now();
  const urls = [];
  const photoById = new Map(photos.filter((p) => p.expiraEn > now).map((p) => [p.id, p]));
  const taskIcon = new Map(tasks.map((t) => [t.id, t.icono]));
  const rewardIcon = new Map(rewards.map((r) => [r.id, r.icono]));

  const week = weekKey(now);
  const ganadas = completions.filter((c) => weekKey(c.timestamp) === week).reduce((s, c) => s + c.monedasOtorgadas, 0);
  const gastadas = redemptions.filter((r) => weekKey(r.timestamp) === week).reduce((s, r) => s + r.monedasGastadas, 0);
  const total = completions.reduce((s, c) => s + c.monedasOtorgadas, 0);

  root.append(
    h('div', { class: 'screen-head' }, [h('h1', { class: 'title' }, 'LOG'), h('span', { class: 'subtitle' }, 'HIGH SCORES')]),
    h('div', { class: 'stats' }, [
      stat('SEMANA +', ganadas, 'txt-green'),
      stat('SEMANA -', gastadas, 'txt-red'),
      stat('TOTAL', total, 'txt-yellow'),
    ]),
  );

  const items = [
    ...completions.map((c) => ({ kind: 'c', ts: c.timestamp, c })),
    ...redemptions.map((r) => ({ kind: 'r', ts: r.timestamp, r })),
    ...eventos.map((e) => ({ kind: 'e', ts: e.timestamp, e })),
  ]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, MAX_ITEMS);

  if (!items.length) {
    root.append(h('div', { class: 'empty' }, [h('p', { class: 'blink big' }, 'NO DATA'), h('p', {}, 'Completá tu primera quest.')]));
    return;
  }

  let lastDay = null;
  const list = h('div', { class: 'log' });
  for (const it of items) {
    const d = dayKey(it.ts);
    if (d !== lastDay) {
      lastDay = d;
      list.append(h('div', { class: 'log-day' }, fmtFecha(it.ts)));
    }
    if (it.kind === 'c') list.append(completionRow(it.c, photoById, taskIcon, urls, app, now));
    else if (it.kind === 'r') list.append(redemptionRow(it.r, rewardIcon));
    else list.append(h('div', { class: 'log-row log-event' }, [h('span', { class: 'log-time' }, fmtHora(it.ts)), h('span', {}, `⚑ ${eventLabel(it.e)}`)]));
  }
  root.append(list);

  return () => urls.forEach((u) => URL.revokeObjectURL(u));
}

function stat(label, value, cls) {
  return h('div', { class: 'stat' }, [h('div', { class: 'stat-label' }, label), h('div', { class: `stat-value ${cls}` }, String(value))]);
}

function eventLabel(e) {
  const t = { 'completion-borrada': 'BORRADA', 'tope-cambio': 'TOPE', 'tope-aplicado': 'TOPE APLICADO', importacion: 'IMPORTACIÓN', 'lugar-capturado': 'LUGAR', 'tarea-editada': 'QUEST EDITADA', 'item-eliminado': 'ITEM QUITADO' }[e.tipo] || e.tipo.toUpperCase();
  return `${t}: ${e.detalle}`;
}

function completionRow(c, photoById, taskIcon, urls, app, now) {
  const photo = c.fotoId ? photoById.get(c.fotoId) : null;
  let thumb = null;
  if (photo) {
    const url = URL.createObjectURL(photo.blob);
    urls.push(url);
    const horas = Math.max(0, Math.ceil((photo.expiraEn - now) / 3600000));
    thumb = h('button', { class: 'thumb', onclick: () => showPhoto(url, c, horas), 'aria-label': 'Ver foto' }, [
      h('img', { src: url, alt: '' }),
      h('span', { class: 'thumb-ttl' }, `${horas}H`),
    ]);
  } else if (c.fotoId) {
    thumb = h('span', { class: 'thumb thumb-gone' }, 'FOTO EXPIRADA');
  }
  const geo = c.precisionGps != null ? h('span', { class: 'tag' }, `GPS ±${Math.round(c.precisionGps)}m`) : null;
  return h('div', { class: 'log-row' }, [
    h('span', { class: 'log-time' }, fmtHora(c.timestamp)),
    spriteImg(taskIcon.get(c.taskId) || 'estrella', 24),
    h('div', { class: 'log-body' }, [h('div', {}, c.taskNombre), h('div', { class: 'log-meta' }, [geo, thumb])]),
    h('span', { class: 'txt-green log-amount' }, `+${c.monedasOtorgadas}`),
    h(
      'button',
      {
        class: 'btn-x',
        'aria-label': 'Borrar',
        onclick: async () => {
          const ok = await confirmDialog(
            '¿BORRAR?',
            `Se borra "${c.taskNombre}" y se descuentan ${c.monedasOtorgadas} COINS. Queda registrado en el LOG.`,
            { ok: 'BORRAR', danger: true },
          );
          if (!ok) return;
          await deleteCompletion(c);
          await app.refreshCoins(true);
          await app.rerender();
        },
      },
      '×',
    ),
  ]);
}

function redemptionRow(r, rewardIcon) {
  return h('div', { class: 'log-row' }, [
    h('span', { class: 'log-time' }, fmtHora(r.timestamp)),
    spriteImg(rewardIcon.get(r.rewardId) || 'regalo', 24),
    h('div', { class: 'log-body' }, [h('div', {}, r.rewardNombre), r.montoGs ? h('div', { class: 'log-meta' }, formatGs(r.montoGs)) : null]),
    h('span', { class: 'txt-red log-amount' }, `-${r.monedasGastadas}`),
    h('span', { class: 'btn-x-placeholder' }),
  ]);
}

function showPhoto(url, c, horas) {
  const m = openModal(
    [
      h('h2', { class: 'dlg-title' }, c.taskNombre.toUpperCase()),
      h('img', { class: 'photo-full', src: url, alt: 'Foto de prueba' }),
      h('p', { class: 'dlg-text' }, `${fmtFecha(c.timestamp)} ${fmtHora(c.timestamp)} · se borra en ${horas} h`),
      h('button', { class: 'btn btn-primary', onclick: () => m.close() }, 'CERRAR'),
    ],
    { onDismiss: () => m.close(), full: true },
  );
}
