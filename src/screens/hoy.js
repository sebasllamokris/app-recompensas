import { db, savePhoto } from '../db.js';
import { taskStatus, checkGeofence, dayKey, MAX_GPS_ACCURACY_M } from '../logic.js';
import { spriteImg } from '../sprites.js';
import { capturePhoto } from '../camera.js';
import { getPosition, geoErrorText } from '../geo.js';
import { sfx } from '../sound.js';
import { h, alertDialog, confirmDialog, openModal, holdButton, busyDialog, floatText, banner, fmtFecha } from '../ui.js';

const PROOF_LABEL = { ninguna: 'HOLD', foto: 'FOTO', ubicacion: 'GPS', 'foto+ubicacion': 'GPS+FOTO' };
const PROOF_ICON = { ninguna: 'check', foto: 'camara', ubicacion: 'pin', 'foto+ubicacion': 'pin' };

let busy = false;

export async function render(root, app) {
  const { tasks, completions } = await app.data();
  const now = Date.now();
  const activas = tasks.filter((t) => t.activa);

  root.append(
    h('div', { class: 'screen-head' }, [
      h('h1', { class: 'title' }, 'QUESTS'),
      h('span', { class: 'subtitle' }, fmtFecha(now)),
    ]),
  );

  if (!activas.length) {
    root.append(
      h('div', { class: 'empty' }, [
        h('p', { class: 'blink big' }, 'INSERT COIN'),
        h('p', {}, 'No hay quests activas. Creá o activá tareas en CONFIG.'),
      ]),
    );
    return;
  }

  const items = activas.map((t) => ({ t, s: taskStatus(t, completions, now) }));
  items.sort((a, b) => Number(b.s.available) - Number(a.s.available));

  const pending = items.filter((x) => x.s.available).length;
  root.append(h('p', { class: 'hint' }, pending ? `${pending} QUEST${pending > 1 ? 'S' : ''} DISPONIBLE${pending > 1 ? 'S' : ''}` : '¡TODO CLEAR POR HOY!'));

  const list = h('div', { class: 'list' });
  for (const { t, s } of items) {
    const progress =
      t.frecuencia === 'diaria'
        ? null
        : h('span', { class: 'tag' }, `${s.done}/${s.limit} ${s.period === 'día' ? 'HOY' : 'SEM'}`);
    const right = s.available
      ? h('div', { class: 'card-right' }, [
          h('span', { class: 'reward' }, `+${t.monedas}`),
          h('span', { class: 'proof' }, [spriteImg(PROOF_ICON[t.prueba] || 'check', 16), PROOF_LABEL[t.prueba]]),
        ])
      : h('div', { class: 'card-right' }, [spriteImg('check', 24), h('span', { class: 'clear' }, 'CLEAR')]);

    const card = h(
      'button',
      {
        class: `card quest ${s.available ? '' : 'done'}`,
        disabled: !s.available,
        onclick: () => complete(t, app),
      },
      [
        spriteImg(t.icono, 40),
        h('div', { class: 'card-body' }, [h('div', { class: 'card-title' }, t.nombre), progress]),
        right,
      ],
    );
    list.append(card);
  }
  root.append(list);
}

async function stillAvailable(task) {
  const comps = await db.completions.where('taskId').equals(task.id).toArray();
  return taskStatus(task, comps).available;
}

/** Verificación por GPS. Devuelve { lat, lng, accuracy } o null. */
async function proveLocation(task) {
  const place = task.lugarId ? await db.places.get(task.lugarId) : null;
  if (!place || place.lat == null) {
    await alertDialog(
      'LUGAR SIN CONFIGURAR',
      `Esta quest necesita un lugar con coordenadas. Andá a CONFIG > LUGARES y, estando ahí, tocá "CAPTURAR UBICACIÓN".`,
      { error: true },
    );
    return null;
  }
  for (;;) {
    const m = busyDialog(`BUSCANDO SEÑAL GPS…\n${place.nombre.toUpperCase()}`);
    let pos;
    try {
      pos = await getPosition();
    } catch (e) {
      m.close();
      if (await confirmDialog('ERROR DE GPS', geoErrorText(e), { ok: 'REINTENTAR', cancel: 'SALIR' })) continue;
      return null;
    }
    m.close();
    const r = checkGeofence(place, pos);
    if (r.ok) return pos;
    if (r.reason === 'precision') {
      sfx.error();
      const again = await confirmDialog(
        'SEÑAL DÉBIL',
        `Precisión del GPS: ±${Math.round(pos.accuracy)} m (máx. ${MAX_GPS_ACCURACY_M} m). Salí a un lugar más abierto y reintentá.`,
        { ok: 'REINTENTAR', cancel: 'SALIR' },
      );
      if (again) continue;
      return null;
    }
    await alertDialog(
      'FUERA DE ZONA',
      `Estás a ${Math.round(r.distance)} m de ${place.nombre} (radio ${place.radioMetros} m). Sin geocerca no hay monedas.`,
      { error: true },
    );
    return null;
  }
}

/** Sin prueba: hay que mantener apretado un botón, no alcanza con un toque. */
function proveHonor(task) {
  return new Promise((resolve) => {
    const done = (v) => (m.close(), resolve(v));
    const m = openModal(
      [
        h('h2', { class: 'dlg-title' }, task.nombre.toUpperCase()),
        h('p', { class: 'dlg-text' }, '¿Lo hiciste de verdad? Mantené apretado para confirmar.'),
        holdButton('MANTENER: LO HICE', 1500, () => done(true)),
        h('button', { class: 'btn btn-ghost', onclick: () => done(false) }, 'CANCELAR'),
      ],
      { onDismiss: () => done(false) },
    );
  });
}

async function complete(task, app) {
  if (busy) return;
  busy = true;
  try {
    if (!(await stillAvailable(task))) {
      await alertDialog('YA ESTÁ', 'Esta quest ya se completó en este período.', { error: true });
      return;
    }
    let pos = null;
    let blob = null;
    if (task.prueba === 'ubicacion' || task.prueba === 'foto+ubicacion') {
      pos = await proveLocation(task);
      if (!pos) return;
    }
    if (task.prueba === 'foto' || task.prueba === 'foto+ubicacion') {
      blob = await capturePhoto(task.nombre.toUpperCase());
      if (!blob) return;
    }
    if (task.prueba === 'ninguna' && !(await proveHonor(task))) return;

    const ok = await db.transaction('rw', db.completions, db.photos, async () => {
      if (!(await stillAvailable(task))) return false;
      const fotoId = blob ? await savePhoto(blob) : null;
      await db.completions.add({
        taskId: task.id,
        taskNombre: task.nombre,
        timestamp: Date.now(), // siempre "ahora": no se pueden marcar fechas pasadas
        dia: dayKey(Date.now()),
        monedasOtorgadas: task.monedas,
        fotoId,
        lat: pos?.lat ?? null,
        lng: pos?.lng ?? null,
        precisionGps: pos?.accuracy ?? null,
      });
      return true;
    });
    if (!ok) {
      await alertDialog('YA ESTÁ', 'Esta quest ya se completó en este período.', { error: true });
      return;
    }
    sfx.quest();
    setTimeout(() => sfx.coin(), 380);
    banner('QUEST COMPLETE!', `+${task.monedas} COINS`);
    floatText(`+${task.monedas}`);
    await app.refreshCoins(true);
    await app.rerender();
  } finally {
    busy = false;
  }
}
