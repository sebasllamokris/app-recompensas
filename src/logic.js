// Lógica pura, sin DOM ni IndexedDB: fechas en Asunción, geocerca, frecuencias, topes.
// Se prueba con `npm test`.

export const TZ = 'America/Asuncion';
export const DAY_MS = 24 * 60 * 60 * 1000;
export const PHOTO_TTL_MS = 48 * 60 * 60 * 1000;
export const MAX_GPS_ACCURACY_M = 100;
export const CAP_CHANGE_DELAY_MS = 7 * DAY_MS;

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  weekday: 'short',
});
const WEEKDAYS = { Mon: 0, Tue: 1, Wed: 2, Thu: 3, Fri: 4, Sat: 5, Sun: 6 };

/** Fecha civil en Asunción: { y, m, d, wd } con wd 0 = lunes. */
export function civilDate(ts) {
  const p = Object.fromEntries(partsFmt.formatToParts(new Date(ts)).map((x) => [x.type, x.value]));
  return { y: +p.year, m: +p.month, d: +p.day, wd: WEEKDAYS[p.weekday] };
}

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' del día en Asunción. */
export function dayKey(ts) {
  const { y, m, d } = civilDate(ts);
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** 'YYYY-MM-DD' del lunes de la semana (lunes 00:00 a domingo 23:59, Asunción). */
export function weekKey(ts) {
  const { y, m, d, wd } = civilDate(ts);
  const monday = new Date(Date.UTC(y, m - 1, d) - wd * DAY_MS);
  return `${monday.getUTCFullYear()}-${pad(monday.getUTCMonth() + 1)}-${pad(monday.getUTCDate())}`;
}

/** Distancia en metros entre dos coordenadas (Haversine). */
export function haversine(lat1, lng1, lat2, lng2) {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Evalúa una posición contra una geocerca.
 * @returns {{ok: boolean, reason?: 'precision'|'lejos'|'sin-lugar', distance?: number}}
 */
export function checkGeofence(place, pos) {
  if (!place || place.lat == null || place.lng == null) return { ok: false, reason: 'sin-lugar' };
  if (!(pos.accuracy <= MAX_GPS_ACCURACY_M)) return { ok: false, reason: 'precision', accuracy: pos.accuracy };
  const distance = haversine(place.lat, place.lng, pos.lat, pos.lng);
  const radius = place.radioMetros || 100;
  return distance <= radius ? { ok: true, distance } : { ok: false, reason: 'lejos', distance };
}

/**
 * Cuántas veces se puede completar una tarea y cuántas lleva en el período actual.
 * frecuencia: 'diaria' | 'xdia' (con vecesPorDia) | 'semanal' | 'xsemana' (con vecesPorSemana).
 * En 'xsemana' además se permite como máximo una por día.
 */
export function taskStatus(task, completions, now = Date.now()) {
  const today = dayKey(now);
  const week = weekKey(now);
  const mine = completions.filter((c) => c.taskId === task.id);
  const todayCount = mine.filter((c) => dayKey(c.timestamp) === today).length;
  const weekCount = mine.filter((c) => weekKey(c.timestamp) === week).length;

  if (task.frecuencia === 'xdia') {
    const limit = Math.max(1, task.vecesPorDia | 0);
    return { done: todayCount, limit, period: 'día', available: todayCount < limit };
  }
  if (task.frecuencia === 'semanal') {
    return { done: weekCount, limit: 1, period: 'semana', available: weekCount < 1 };
  }
  if (task.frecuencia === 'xsemana') {
    const limit = Math.max(1, task.vecesPorSemana | 0);
    const available = weekCount < limit && todayCount < 1;
    return { done: weekCount, limit, period: 'semana', available, doneToday: todayCount > 0 };
  }
  return { done: todayCount, limit: 1, period: 'día', available: todayCount < 1 };
}

/** Saldo = completions − redemptions. Nunca se guarda suelto. */
export function balance(completions, redemptions) {
  const earned = completions.reduce((s, c) => s + (c.monedasOtorgadas || 0), 0);
  const spent = redemptions.reduce((s, r) => s + (r.monedasGastadas || 0), 0);
  return earned - spent;
}

/**
 * Tope semanal vigente de una recompensa. Subir o quitar el tope tarda 7 días;
 * bajarlo es inmediato (lo hace más estricto).
 * reward.topeSemanalGs: número | null; reward.topePendiente: { valor: número|null, aplicaDesde: ts } | undefined
 */
export function effectiveCap(reward, now = Date.now()) {
  const p = reward.topePendiente;
  if (p && now >= p.aplicaDesde) return p.valor ?? null;
  return reward.topeSemanalGs ?? null;
}

/** Planifica un cambio de tope. Devuelve los campos a guardar en la recompensa. */
export function planCapChange(reward, nuevo, now = Date.now()) {
  const actual = effectiveCap(reward, now);
  const valor = nuevo == null || nuevo === '' || Number(nuevo) <= 0 ? null : Math.round(Number(nuevo));
  if (valor === actual) return { topeSemanalGs: actual, topePendiente: null, inmediato: true };
  const masEstricto = actual == null ? valor != null : valor != null && valor < actual;
  if (masEstricto) return { topeSemanalGs: valor, topePendiente: null, inmediato: true };
  return { topeSemanalGs: actual, topePendiente: { valor, aplicaDesde: now + CAP_CHANGE_DELAY_MS }, inmediato: false };
}

/** Guaraníes usados esta semana en una recompensa con tope. */
export function capUsedThisWeek(rewardId, redemptions, now = Date.now()) {
  const week = weekKey(now);
  return redemptions
    .filter((r) => r.rewardId === rewardId && weekKey(r.timestamp) === week)
    .reduce((s, r) => s + (r.montoGs || 0), 0);
}

/**
 * Valida un canje. Devuelve null si es válido o un código de error.
 */
export function validateRedemption(reward, saldo, redemptions, montoGs, now = Date.now()) {
  if (saldo < reward.precioMonedas) return 'saldo';
  const cap = effectiveCap(reward, now);
  if (cap != null) {
    if (!(montoGs > 0)) return 'monto';
    const restante = cap - capUsedThisWeek(reward.id, redemptions, now);
    if (montoGs > restante) return 'tope';
  }
  return null;
}

export const formatGs = (n) => `${Math.round(n).toLocaleString('es-PY')} Gs`;
