import { db, changeCap, exportBackup, importBackup, logEvento } from '../db.js';
import { effectiveCap, formatGs, CAP_CHANGE_DELAY_MS } from '../logic.js';
import { TASK_ICONS, REWARD_ICONS } from '../sprite-data.js';
import { spriteImg } from '../sprites.js';
import { getPosition, geoErrorText } from '../geo.js';
import { prefs } from '../prefs.js';
import { sfx } from '../sound.js';
import { h, alertDialog, confirmDialog, openModal, busyDialog, fmtFecha } from '../ui.js';

const FREQ_LABEL = { diaria: 'DIARIA', xdia: 'X/DÍA', semanal: 'SEMANAL', xsemana: 'X/SEMANA' };
const PROOF_LABEL = { ninguna: 'SIN PRUEBA', foto: 'FOTO', ubicacion: 'UBICACIÓN', 'foto+ubicacion': 'FOTO+UBIC.' };

export async function render(root, app) {
  const { tasks, places, rewards } = await app.data();

  root.append(h('div', { class: 'screen-head' }, [h('h1', { class: 'title' }, 'CONFIG'), h('span', { class: 'subtitle' }, 'OPTIONS')]));

  // ---- Tareas
  root.append(
    section('QUESTS', () => editTask(null, places, app), [
      ...tasks.map((t) =>
        h('div', { class: `cfg-row ${t.activa ? '' : 'inactive'}` }, [
          spriteImg(t.icono, 32),
          h('button', { class: 'cfg-main', onclick: () => editTask(t, places, app) }, [
            h('div', { class: 'card-title' }, t.nombre),
            h('div', { class: 'cfg-meta' }, `+${t.monedas} · ${freqText(t)} · ${PROOF_LABEL[t.prueba]}`),
          ]),
          toggle(t.activa, async (v) => {
            await db.tasks.update(t.id, { activa: v });
            app.rerender();
          }),
        ]),
      ),
    ]),
  );

  // ---- Recompensas
  root.append(
    section('SHOP ITEMS', () => editReward(null, app), [
      ...rewards.map((r) => {
        const cap = effectiveCap(r);
        return h('div', { class: 'cfg-row' }, [
          spriteImg(r.icono, 32),
          h('button', { class: 'cfg-main', onclick: () => editReward(r, app) }, [
            h('div', { class: 'card-title' }, r.nombre),
            h('div', { class: 'cfg-meta' }, `${r.precioMonedas} COINS${cap != null ? ` · TOPE ${formatGs(cap)}/SEM` : ''}${r.topePendiente ? ' · CAMBIO PENDIENTE' : ''}`),
          ]),
        ]);
      }),
    ]),
  );

  // ---- Lugares
  root.append(
    section('LUGARES', () => editPlace(null, tasks, app), [
      ...places.map((p) =>
        h('div', { class: 'cfg-row' }, [
          spriteImg('pin', 32),
          h('button', { class: 'cfg-main', onclick: () => editPlace(p, tasks, app) }, [
            h('div', { class: 'card-title' }, p.nombre),
            h('div', { class: `cfg-meta ${p.lat == null ? 'txt-red' : ''}` }, p.lat == null ? 'SIN UBICACIÓN: TOCÁ PARA CAPTURAR' : `RADIO ${p.radioMetros} m · GUARDADO`),
          ]),
        ]),
      ),
    ]),
  );

  // ---- Respaldo
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'hidden' });
  fileInput.addEventListener('change', () => doImport(fileInput, app));
  root.append(
    h('section', { class: 'cfg-section' }, [
      h('h2', { class: 'section-title' }, 'SAVE / LOAD'),
      h('p', { class: 'hint-small' }, 'El respaldo incluye tareas, recompensas, lugares, completions y canjes. Las fotos no se exportan.'),
      h('div', { class: 'row' }, [
        h('button', { class: 'btn btn-primary', onclick: doExport }, 'EXPORTAR'),
        h('button', { class: 'btn', onclick: () => fileInput.click() }, 'IMPORTAR'),
      ]),
      fileInput,
    ]),
  );

  // ---- Opciones
  const persisted = (await navigator.storage?.persisted?.()) ?? null;
  root.append(
    h('section', { class: 'cfg-section' }, [
      h('h2', { class: 'section-title' }, 'SISTEMA'),
      h('div', { class: 'cfg-row' }, [
        h('div', { class: 'cfg-main' }, [h('div', { class: 'card-title' }, 'Líneas CRT'), h('div', { class: 'cfg-meta' }, 'Efecto de pantalla retro')]),
        toggle(prefs.get('crt', true), (v) => {
          prefs.set('crt', v);
          document.body.classList.toggle('crt', v);
        }),
      ]),
      h('p', { class: 'hint-small' }, [
        `Almacenamiento persistente: ${persisted == null ? 'no soportado' : persisted ? 'SÍ' : 'NO (instalá la app en Inicio)'}`,
        h('br'),
        'Todo vive en este teléfono. Cero red, cero cuentas.',
      ]),
    ]),
  );
}

function freqText(t) {
  if (t.frecuencia === 'xsemana') return `${t.vecesPorSemana}×SEM`;
  if (t.frecuencia === 'xdia') return `${t.vecesPorDia}×DÍA`;
  return FREQ_LABEL[t.frecuencia];
}

function section(title, onAdd, rows) {
  return h('section', { class: 'cfg-section' }, [
    h('div', { class: 'section-head' }, [
      h('h2', { class: 'section-title' }, title),
      h('button', { class: 'btn btn-small', onclick: onAdd }, '+ NUEVO'),
    ]),
    rows.length ? rows : h('p', { class: 'hint-small' }, 'Vacío.'),
  ]);
}

function toggle(value, onChange) {
  const btn = h('button', { class: `toggle ${value ? 'on' : ''}`, role: 'switch', 'aria-checked': String(!!value) }, value ? 'ON' : 'OFF');
  btn.addEventListener('click', () => {
    value = !value;
    btn.classList.toggle('on', value);
    btn.textContent = value ? 'ON' : 'OFF';
    btn.setAttribute('aria-checked', String(value));
    sfx.blip();
    onChange(value);
  });
  return btn;
}

function field(label, input, hint) {
  return h('label', { class: 'field' }, [h('span', { class: 'field-label' }, label), input, hint ? h('span', { class: 'hint-small' }, hint) : null]);
}

function select(options, value) {
  const s = h('select', { class: 'input' }, options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = value;
  return s;
}

function iconPicker(icons, value) {
  let current = value || icons[0];
  const wrap = h('div', { class: 'icon-picker' });
  const paint = () => wrap.querySelectorAll('button').forEach((b) => b.classList.toggle('sel', b.dataset.icon === current));
  for (const ic of icons) {
    const b = h('button', { type: 'button', 'data-icon': ic, 'aria-label': ic }, spriteImg(ic, 32));
    b.addEventListener('click', () => {
      current = ic;
      paint();
      sfx.blip();
    });
    wrap.append(b);
  }
  paint();
  return { el: wrap, get value() { return current; } };
}

const intOf = (input) => parseInt(String(input.value).replace(/\D/g, ''), 10);

function formModal(title, body, onSave, onDelete) {
  const err = h('p', { class: 'form-error' });
  const m = openModal(
    [
      h('h2', { class: 'dlg-title' }, title),
      h('div', { class: 'form' }, body),
      err,
      h('div', { class: 'row' }, [
        h('button', { class: 'btn btn-ghost', onclick: () => m.close() }, 'CANCELAR'),
        h(
          'button',
          {
            class: 'btn btn-primary',
            onclick: async () => {
              const e = await onSave();
              if (e) {
                err.textContent = e;
                sfx.error();
              } else m.close();
            },
          },
          'GUARDAR',
        ),
      ]),
      onDelete
        ? h('button', { class: 'btn btn-danger btn-small', onclick: async () => (await onDelete()) && m.close() }, 'ELIMINAR')
        : null,
    ],
    { full: true },
  );
  return m;
}

// ---------- Tareas ----------

function editTask(task, places, app) {
  const t = task || { nombre: '', icono: 'estrella', monedas: 10, frecuencia: 'diaria', vecesPorSemana: 3, vecesPorDia: 2, prueba: 'foto', lugarId: null, activa: true };
  const nombre = h('input', { class: 'input', value: t.nombre, maxlength: 40, placeholder: 'Ej: Hacer la cama' });
  const icon = iconPicker(TASK_ICONS, t.icono);
  const monedas = h('input', { class: 'input', type: 'text', inputmode: 'numeric', value: String(t.monedas) });
  const freq = select(
    [['diaria', 'Diaria (1 por día)'], ['xdia', 'Varias veces por día'], ['semanal', 'Semanal (1 por semana)'], ['xsemana', 'X veces por semana']],
    t.frecuencia,
  );
  const veces = h('input', { class: 'input', type: 'text', inputmode: 'numeric', value: String(t.vecesPorSemana || 3) });
  const vecesField = field('VECES POR SEMANA', veces, 'Máximo una por día.');
  const vecesDia = h('input', { class: 'input', type: 'text', inputmode: 'numeric', value: String(t.vecesPorDia || 2) });
  const vecesDiaField = field('VECES POR DÍA', vecesDia, 'Máximo 10. Cada vez pide su propia prueba.');
  const prueba = select([['foto', 'Foto en el momento'], ['ubicacion', 'Ubicación (geocerca)'], ['foto+ubicacion', 'Foto + ubicación'], ['ninguna', 'Sin prueba (mantener apretado)']], t.prueba);
  const lugar = select([['', '— Elegí un lugar —'], ...places.map((p) => [String(p.id), p.nombre])], t.lugarId ? String(t.lugarId) : '');
  const lugarField = field('LUGAR', lugar, places.length ? null : 'Primero creá un lugar en LUGARES.');
  const sync = () => {
    vecesField.classList.toggle('hidden', freq.value !== 'xsemana');
    vecesDiaField.classList.toggle('hidden', freq.value !== 'xdia');
    lugarField.classList.toggle('hidden', !prueba.value.includes('ubicacion'));
  };
  freq.addEventListener('change', sync);
  prueba.addEventListener('change', sync);
  sync();

  formModal(
    task ? 'EDITAR QUEST' : 'NUEVA QUEST',
    [
      field('NOMBRE', nombre),
      field('ÍCONO', icon.el),
      field('MONEDAS', monedas, 'No premies lo que ya hacés sin esfuerzo: infla la moneda.'),
      field('FRECUENCIA', freq),
      vecesDiaField,
      vecesField,
      field('PRUEBA', prueba),
      lugarField,
    ],
    async () => {
      const data = {
        nombre: nombre.value.trim(),
        icono: icon.value,
        monedas: intOf(monedas),
        frecuencia: freq.value,
        vecesPorSemana: Math.min(7, Math.max(1, intOf(veces) || 1)),
        vecesPorDia: Math.min(10, Math.max(1, intOf(vecesDia) || 1)),
        prueba: prueba.value,
        lugarId: prueba.value.includes('ubicacion') ? Number(lugar.value) || null : null,
        activa: t.activa ?? true,
      };
      if (!data.nombre) return 'Poné un nombre.';
      if (!(data.monedas > 0 && data.monedas <= 1000)) return 'Monedas entre 1 y 1000.';
      if (data.prueba.includes('ubicacion') && !data.lugarId) return 'Elegí un lugar.';
      if (task) {
        await db.tasks.update(task.id, data);
        if (task.prueba !== data.prueba || task.monedas !== data.monedas || freqText(task) !== freqText(data))
          await logEvento('tarea-editada', `${data.nombre}: ${PROOF_LABEL[data.prueba]}, +${data.monedas}, ${freqText(data)}`);
      } else await db.tasks.add(data);
      app.rerender();
    },
    task
      ? async () => {
          const ok = await confirmDialog('¿ELIMINAR QUEST?', 'Su historial se conserva en el LOG. Si solo querés pausarla, mejor desactivala.', { ok: 'ELIMINAR', danger: true });
          if (!ok) return false;
          await db.tasks.delete(task.id);
          app.rerender();
          return true;
        }
      : null,
  );
}

// ---------- Recompensas ----------

function editReward(reward, app) {
  const r = reward || { nombre: '', icono: 'regalo', precioMonedas: 50, topeSemanalGs: null };
  const capActual = reward ? effectiveCap(reward) : null;
  const nombre = h('input', { class: 'input', value: r.nombre, maxlength: 40, placeholder: 'Ej: Helado' });
  const icon = iconPicker(REWARD_ICONS, r.icono);
  const precio = h('input', { class: 'input', type: 'text', inputmode: 'numeric', value: String(r.precioMonedas) });
  const tope = h('input', { class: 'input', type: 'text', inputmode: 'numeric', value: capActual != null ? String(capActual) : '', placeholder: 'Vacío = sin tope' });
  const pend = reward?.topePendiente
    ? `Cambio pendiente: ${reward.topePendiente.valor == null ? 'sin tope' : formatGs(reward.topePendiente.valor)} desde ${fmtFecha(reward.topePendiente.aplicaDesde)}. `
    : '';

  formModal(
    reward ? 'EDITAR ITEM' : 'NUEVO ITEM',
    [
      field('NOMBRE', nombre),
      field('ÍCONO', icon.el),
      field('PRECIO (COINS)', precio, 'Fijalo según cuán seguido QUERÉS darte el gusto, no cuán seguido lo hacés hoy.'),
      field('TOPE SEMANAL EN Gs (OPCIONAL)', tope, `${pend}Bajar el tope es inmediato. Subirlo o quitarlo tarda ${CAP_CHANGE_DELAY_MS / 86400000} días.`),
    ],
    async () => {
      const data = { nombre: nombre.value.trim(), icono: icon.value, precioMonedas: intOf(precio) };
      if (!data.nombre) return 'Poné un nombre.';
      if (!(data.precioMonedas > 0 && data.precioMonedas <= 100000)) return 'Precio inválido.';
      const topeVal = tope.value.trim() ? intOf(tope) : null;
      if (tope.value.trim() && !(topeVal > 0)) return 'Tope inválido.';
      if (!reward) {
        await db.rewards.add({ ...data, topeSemanalGs: topeVal, topePendiente: null });
      } else {
        await db.rewards.update(reward.id, data);
        if (topeVal !== capActual) {
          const plan = await changeCap({ ...reward, ...data }, topeVal);
          if (!plan.inmediato)
            await alertDialog('CAMBIO PROGRAMADO', `El nuevo tope se aplica el ${fmtFecha(plan.topePendiente.aplicaDesde)}. Hasta entonces sigue ${formatGs(capActual)}.`);
        }
      }
      app.rerender();
    },
    reward
      ? async () => {
          if (effectiveCap(reward) != null) {
            await alertDialog('NO SE PUEDE', 'Un item con tope no se puede eliminar. Primero programá quitar el tope (tarda 7 días).', { error: true });
            return false;
          }
          const ok = await confirmDialog('¿ELIMINAR ITEM?', 'Los canjes pasados quedan en el LOG.', { ok: 'ELIMINAR', danger: true });
          if (!ok) return false;
          await db.rewards.delete(reward.id);
          app.rerender();
          return true;
        }
      : null,
  );
}

// ---------- Lugares ----------

function editPlace(place, tasks, app) {
  const p = place || { nombre: '', lat: null, lng: null, radioMetros: 100 };
  let coords = p.lat != null ? { lat: p.lat, lng: p.lng, accuracy: null } : null;
  let recapturado = false;
  const nombre = h('input', { class: 'input', value: p.nombre, maxlength: 40, placeholder: 'Ej: Gimnasio' });
  const radio = h('input', { class: 'input', type: 'text', inputmode: 'numeric', value: String(p.radioMetros || 100) });
  const estado = h('p', { class: 'hint-small' });
  const paint = () => {
    estado.textContent = coords
      ? `UBICACIÓN GUARDADA${coords.accuracy ? ` (precisión ±${Math.round(coords.accuracy)} m)` : ''}.`
      : 'SIN UBICACIÓN. Estando en el lugar, tocá CAPTURAR.';
    estado.classList.toggle('txt-red', !coords);
  };
  paint();
  const capturar = h(
    'button',
    {
      type: 'button',
      class: 'btn btn-big',
      onclick: async () => {
        const m = busyDialog('LEYENDO GPS…');
        try {
          const pos = await getPosition();
          m.close();
          if (pos.accuracy > 100) {
            await alertDialog('SEÑAL DÉBIL', `Precisión ±${Math.round(pos.accuracy)} m. Reintentá en un lugar más abierto para guardar un punto confiable.`, { error: true });
            return;
          }
          coords = pos;
          recapturado = true;
          sfx.coin();
          paint();
        } catch (e) {
          m.close();
          await alertDialog('ERROR DE GPS', geoErrorText(e), { error: true });
        }
      },
    },
    [spriteImg('pin', 16), ' ESTOY ACÁ: CAPTURAR'],
  );

  formModal(
    place ? 'EDITAR LUGAR' : 'NUEVO LUGAR',
    [field('NOMBRE', nombre), field('RADIO (METROS)', radio, 'Por defecto 100 m.'), capturar, estado],
    async () => {
      const data = { nombre: nombre.value.trim(), radioMetros: Math.min(1000, Math.max(30, intOf(radio) || 100)) };
      if (!data.nombre) return 'Poné un nombre.';
      if (coords) Object.assign(data, { lat: coords.lat, lng: coords.lng });
      else Object.assign(data, { lat: null, lng: null });
      if (place) await db.places.update(place.id, data);
      else await db.places.add(data);
      if (recapturado) await logEvento('lugar-capturado', `${data.nombre} (radio ${data.radioMetros} m)`);
      app.rerender();
    },
    place
      ? async () => {
          const usado = tasks.filter((t) => t.lugarId === place.id);
          if (usado.length) {
            await alertDialog('EN USO', `Lo usan: ${usado.map((t) => t.nombre).join(', ')}. Cambiá esas quests primero.`, { error: true });
            return false;
          }
          if (!(await confirmDialog('¿ELIMINAR LUGAR?', null, { ok: 'ELIMINAR', danger: true }))) return false;
          await db.places.delete(place.id);
          app.rerender();
          return true;
        }
      : null,
  );
}

// ---------- Respaldo ----------

async function doExport() {
  const data = await exportBackup();
  const name = `recompensas-${new Date().toISOString().slice(0, 10)}.backup.json`;
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  // En iOS, la hoja de compartir permite "Guardar en Archivos". Todo queda en el dispositivo.
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if (e?.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

async function doImport(input, app) {
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return alertDialog('ARCHIVO INVÁLIDO', 'No es un JSON válido.', { error: true });
  }
  const ok = await confirmDialog(
    '¿IMPORTAR?',
    `Se REEMPLAZAN todos los datos actuales por el respaldo del ${data?.exportadoEn?.slice(0, 10) ?? '?'}. Las fotos actuales se borran.`,
    { ok: 'IMPORTAR', danger: true },
  );
  if (!ok) return;
  try {
    await importBackup(data);
  } catch (e) {
    return alertDialog('ERROR', e.message, { error: true });
  }
  await alertDialog('LOAD OK', 'Respaldo restaurado.');
  await app.refreshCoins(false);
  app.rerender();
}
