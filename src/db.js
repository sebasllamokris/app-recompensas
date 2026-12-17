import Dexie from 'dexie';
import { PHOTO_TTL_MS, planCapChange, effectiveCap } from './logic.js';
import { prefs } from './prefs.js';

// Prefijo propio: el origen <usuario>.github.io es compartido con AppGym.
export const db = new Dexie('recompensas_db');

db.version(1).stores({
  tasks: '++id',
  places: '++id',
  completions: '++id, taskId, timestamp',
  photos: '++id, expiraEn',
  rewards: '++id',
  redemptions: '++id, rewardId, timestamp',
  eventos: '++id, timestamp', // registro de borrados y cambios sensibles
});

const SEED_PLACES = ['Gimnasio', 'Facultad', 'Trabajo'];
// Chore de la casa: foto de la pileta limpia. Se repite después de cada comida (hasta 3 por día).
const LAVAR_PLATOS = { nombre: 'Lavar los platos', icono: 'platos', monedas: 10, frecuencia: 'xdia', vecesPorDia: 3, prueba: 'foto' };
// Aprobar con 60 % o más cualquier examen. Prueba: foto de la nota o del examen corregido.
// Hasta 3 por semana (y uno por día), que alcanza para semanas de parciales.
const EXAMEN = { nombre: 'Examen aprobado (60%+)', icono: 'examen', monedas: 40, frecuencia: 'xsemana', vecesPorSemana: 3, prueba: 'foto' };
// Ejercicio en general (correr, caminar rápido, entrenar en casa…). Vale menos que ir al gimnasio.
// Prueba: foto en el momento (por ejemplo la app o el reloj con la actividad terminada).
const EJERCICIO = { nombre: 'Hacer ejercicio', icono: 'zapatilla', monedas: 10, frecuencia: 'diaria', prueba: 'foto' };

const SEED_TASKS = [
  { nombre: 'Hacer la cama', icono: 'cama', monedas: 5, frecuencia: 'diaria', prueba: 'foto' },
  { nombre: 'Ordenar la pieza', icono: 'escoba', monedas: 10, frecuencia: 'diaria', prueba: 'foto' },
  { nombre: 'Lavar la ropa', icono: 'ropa', monedas: 15, frecuencia: 'xsemana', vecesPorSemana: 2, prueba: 'foto' },
  LAVAR_PLATOS,
  { nombre: 'Estudiar (1 h)', icono: 'libro', monedas: 15, frecuencia: 'diaria', prueba: 'ninguna' },
  EXAMEN,
  { nombre: 'Ir al gimnasio', icono: 'pesa', monedas: 20, frecuencia: 'diaria', prueba: 'ubicacion', lugar: 'Gimnasio' },
  EJERCICIO,
  { nombre: 'Ir a la facultad', icono: 'facultad', monedas: 10, frecuencia: 'diaria', prueba: 'ubicacion', lugar: 'Facultad' },
  { nombre: 'Ir a trabajar', icono: 'maletin', monedas: 10, frecuencia: 'diaria', prueba: 'ubicacion', lugar: 'Trabajo' },
];
// Algo material: ropa, calzado, tecnología… Caro a propósito: es un gusto grande.
const SHOPPING = { nombre: 'Shopping (ropa, calzado, tecno)', icono: 'shopping', precioMonedas: 300 };

const VIDEOJUEGOS = { nombre: 'Videojuegos (1 h)', icono: 'joystick', precioMonedas: 40 };

const SEED_REWARDS = [
  { nombre: 'Helado', icono: 'helado', precioMonedas: 30 },
  { nombre: 'Comida chatarra', icono: 'hamburguesa', precioMonedas: 50 },
  { nombre: 'Salir de farra', icono: 'fiesta', precioMonedas: 120 },
  VIDEOJUEGOS,
  SHOPPING,
];

// Versión de las semillas. Cada migración cambia los datos ya existentes una sola vez.
const SEED_VERSION = 8;
const MIGRATIONS = {
  // Agrega "Shopping" (si después lo borrás, no vuelve).
  2: async () => {
    const existe = (await db.rewards.toArray()).some((r) => r.icono === 'shopping' || /shopping/i.test(r.nombre));
    if (!existe) await db.rewards.add({ topeSemanalGs: null, ...SHOPPING });
  },
  // Se quitan las apuestas de la app. Los canjes pasados quedan en el LOG.
  3: async () => {
    const apuestas = (await db.rewards.toArray()).filter((r) => /apuesta/i.test(r.nombre));
    for (const r of apuestas) {
      await db.rewards.delete(r.id);
      await logEvento('item-eliminado', r.nombre);
    }
  },
  // Agrega la quest "Lavar los platos" (si después la borrás, no vuelve).
  4: async () => {
    const existe = (await db.tasks.toArray()).some((t) => /platos/i.test(t.nombre));
    if (!existe) await db.tasks.add({ vecesPorSemana: 3, ...LAVAR_PLATOS, lugarId: null, activa: true });
  },
  // Agrega "Videojuegos" a la SHOP (si después lo borrás, no vuelve).
  5: async () => {
    const existe = (await db.rewards.toArray()).some((r) => r.icono === 'joystick' || /videojuego/i.test(r.nombre));
    if (!existe) await db.rewards.add({ topeSemanalGs: null, ...VIDEOJUEGOS });
  },
  // Lavar los platos: hasta 3 por día. Lavar la ropa: hasta 2 por semana.
  // Solo si todavía tienen la frecuencia original (no pisa lo que hayas editado a mano).
  6: async () => {
    for (const t of await db.tasks.toArray()) {
      if (/platos/i.test(t.nombre) && t.frecuencia === 'diaria')
        await db.tasks.update(t.id, { frecuencia: 'xdia', vecesPorDia: 3 });
      if (/lavar la ropa/i.test(t.nombre) && t.frecuencia === 'semanal')
        await db.tasks.update(t.id, { frecuencia: 'xsemana', vecesPorSemana: 2 });
    }
  },
  // Agrega la quest "Examen aprobado (60%+)" (si después la borrás, no vuelve).
  7: async () => {
    const existe = (await db.tasks.toArray()).some((t) => /examen/i.test(t.nombre));
    if (!existe) await db.tasks.add({ vecesPorDia: 1, ...EXAMEN, lugarId: null, activa: true });
  },
  // Agrega la quest "Hacer ejercicio" (si después la borrás, no vuelve).
  8: async () => {
    const existe = (await db.tasks.toArray()).some((t) => /ejercicio/i.test(t.nombre));
    if (!existe) await db.tasks.add({ vecesPorSemana: 3, vecesPorDia: 1, ...EJERCICIO, lugarId: null, activa: true });
  },
};

/** Carga los valores iniciales solo la primera vez. Los lugares no traen coordenadas: se capturan en el teléfono. */
export async function seedIfNeeded() {
  if (prefs.get('seeded')) {
    for (let v = (prefs.get('seedVersion') ?? 1) + 1; v <= SEED_VERSION; v++) {
      await MIGRATIONS[v]?.();
      prefs.set('seedVersion', v);
    }
    return;
  }
  prefs.set('seedVersion', SEED_VERSION);
  await db.transaction('rw', db.tasks, db.places, db.rewards, async () => {
    if ((await db.tasks.count()) > 0) return;
    const placeIds = {};
    for (const nombre of SEED_PLACES) {
      placeIds[nombre] = await db.places.add({ nombre, lat: null, lng: null, radioMetros: 100 });
    }
    for (const { lugar, ...t } of SEED_TASKS) {
      await db.tasks.add({ vecesPorSemana: 3, vecesPorDia: 1, ...t, lugarId: lugar ? placeIds[lugar] : null, activa: true });
    }
    for (const r of SEED_REWARDS) {
      await db.rewards.add({ topeSemanalGs: null, ...r });
    }
  });
  prefs.set('seeded', true);
}

/** Borra las fotos vencidas (48 h). La completion queda; solo se va la imagen. */
export async function purgeExpiredPhotos(now = Date.now()) {
  return db.photos.where('expiraEn').belowOrEqual(now).delete();
}

/** Aplica cambios de tope cuya espera de 7 días ya terminó. */
export async function applyDueCapChanges(now = Date.now()) {
  const rewards = await db.rewards.toArray();
  for (const r of rewards) {
    if (r.topePendiente && now >= r.topePendiente.aplicaDesde) {
      await db.rewards.update(r.id, { topeSemanalGs: effectiveCap(r, now), topePendiente: null });
      await logEvento('tope-aplicado', `${r.nombre}: tope ${r.topePendiente.valor ?? 'sin tope'}`);
    }
  }
}

export async function logEvento(tipo, detalle) {
  return db.eventos.add({ tipo, detalle, timestamp: Date.now() });
}

export async function savePhoto(blob) {
  const now = Date.now();
  return db.photos.add({ blob, creadaEn: now, expiraEn: now + PHOTO_TTL_MS });
}

/** Borrar una completion: quita sus monedas del saldo y deja registro. */
export async function deleteCompletion(c) {
  await db.transaction('rw', db.completions, db.photos, db.eventos, async () => {
    await db.completions.delete(c.id);
    if (c.fotoId) await db.photos.delete(c.fotoId);
    await logEvento('completion-borrada', `${c.taskNombre} (-${c.monedasOtorgadas} coins)`);
  });
}

export async function changeCap(reward, nuevo) {
  const plan = planCapChange(reward, nuevo);
  await db.rewards.update(reward.id, { topeSemanalGs: plan.topeSemanalGs, topePendiente: plan.topePendiente });
  await logEvento('tope-cambio', `${reward.nombre}: ${plan.inmediato ? 'aplicado' : 'programado a 7 días'}`);
  return plan;
}

// ---------- Respaldo (sin fotos) ----------

const BACKUP_TABLES = ['tasks', 'places', 'completions', 'rewards', 'redemptions', 'eventos'];

export async function exportBackup() {
  const data = { app: 'recompensas', version: 1, exportadoEn: new Date().toISOString() };
  for (const t of BACKUP_TABLES) data[t] = await db.table(t).toArray();
  data.completions = data.completions.map(({ fotoId, ...c }) => c);
  return data;
}

export async function importBackup(data) {
  if (!data || data.app !== 'recompensas' || data.version !== 1) throw new Error('Archivo no válido');
  for (const t of BACKUP_TABLES) if (!Array.isArray(data[t])) throw new Error(`Falta "${t}"`);
  await db.transaction('rw', [...BACKUP_TABLES, 'photos'].map((t) => db.table(t)), async () => {
    for (const t of BACKUP_TABLES) {
      await db.table(t).clear();
      await db.table(t).bulkAdd(data[t]);
    }
    await db.photos.clear(); // las fotos no viajan en el respaldo
  });
  await logEvento('importacion', `Respaldo del ${data.exportadoEn}`);
}
