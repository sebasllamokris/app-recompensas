import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dayKey, weekKey, haversine, checkGeofence, taskStatus, balance,
  effectiveCap, planCapChange, capUsedThisWeek, validateRedemption, DAY_MS,
} from '../src/logic.js';

// Asunción es UTC-3 (sin horario de verano desde 2024).
const asu = (iso) => Date.parse(iso + '-03:00');

test('dayKey usa la hora de Asunción', () => {
  assert.equal(dayKey(asu('2026-12-15T23:30:00')), '2026-12-15');
  assert.equal(dayKey(asu('2026-12-16T00:10:00')), '2026-12-16');
});

test('weekKey: lunes 00:00 a domingo 23:59', () => {
  assert.equal(weekKey(asu('2026-12-14T00:00:00')), '2026-12-14'); // lunes
  assert.equal(weekKey(asu('2026-12-20T23:59:00')), '2026-12-14'); // domingo
  assert.equal(weekKey(asu('2026-12-21T00:00:00')), '2026-12-21'); // lunes siguiente
  assert.equal(weekKey(asu('2027-01-01T12:00:00')), '2026-12-28'); // cruza año
});

test('haversine aproximada', () => {
  const d = haversine(-25.2637, -57.5759, -25.2637, -57.5749); // ~100 m al este
  assert.ok(d > 95 && d < 105, d);
});

test('geocerca: dentro, lejos, mala precisión, sin lugar', () => {
  const place = { lat: -25.3, lng: -57.6, radioMetros: 100 };
  assert.equal(checkGeofence(place, { lat: -25.3003, lng: -57.6, accuracy: 20 }).ok, true);
  assert.equal(checkGeofence(place, { lat: -25.302, lng: -57.6, accuracy: 20 }).reason, 'lejos');
  assert.equal(checkGeofence(place, { lat: -25.3, lng: -57.6, accuracy: 300 }).reason, 'precision');
  assert.equal(checkGeofence({ lat: null }, { lat: 0, lng: 0, accuracy: 5 }).reason, 'sin-lugar');
});

test('frecuencias', () => {
  const now = asu('2026-12-16T10:00:00'); // miércoles
  const diaria = { id: 1, frecuencia: 'diaria' };
  const semanal = { id: 2, frecuencia: 'semanal' };
  const tres = { id: 3, frecuencia: 'xsemana', vecesPorSemana: 3 };
  const c = [
    { taskId: 1, timestamp: asu('2026-12-15T10:00:00') },
    { taskId: 2, timestamp: asu('2026-12-14T08:00:00') },
    { taskId: 3, timestamp: asu('2026-12-14T08:00:00') },
    { taskId: 3, timestamp: asu('2026-12-16T08:00:00') },
  ];
  assert.equal(taskStatus(diaria, c, now).available, true);
  assert.equal(taskStatus(diaria, [...c, { taskId: 1, timestamp: now - 1000 }], now).available, false);
  assert.equal(taskStatus(semanal, c, now).available, false);
  assert.equal(taskStatus(tres, c, now).available, false); // ya hecha hoy
  assert.equal(taskStatus(tres, c, now + DAY_MS).available, true); // mañana, 2/3
});

test('varias veces por día (lavar los platos)', () => {
  const now = asu('2026-12-16T21:00:00');
  const platos = { id: 5, frecuencia: 'xdia', vecesPorDia: 3 };
  const hechas = [asu('2026-12-16T08:00:00'), asu('2026-12-16T13:00:00')].map((ts) => ({ taskId: 5, timestamp: ts }));
  assert.deepEqual(
    { done: taskStatus(platos, hechas, now).done, available: taskStatus(platos, hechas, now).available },
    { done: 2, available: true },
  );
  const tres = [...hechas, { taskId: 5, timestamp: asu('2026-12-16T20:30:00') }];
  assert.equal(taskStatus(platos, tres, now).available, false);
  assert.equal(taskStatus(platos, tres, asu('2026-12-17T08:00:00')).available, true); // al otro día se reinicia
});

test('lavar la ropa: hasta 2 por semana', () => {
  const ropa = { id: 6, frecuencia: 'xsemana', vecesPorSemana: 2 };
  const c = [asu('2026-12-14T10:00:00'), asu('2026-12-16T10:00:00')].map((ts) => ({ taskId: 6, timestamp: ts }));
  assert.equal(taskStatus(ropa, c.slice(0, 1), asu('2026-12-16T09:00:00')).available, true);
  assert.equal(taskStatus(ropa, c, asu('2026-12-18T10:00:00')).available, false);
  assert.equal(taskStatus(ropa, c, asu('2026-12-21T10:00:00')).available, true); // semana nueva
});

test('saldo = completions - redemptions', () => {
  assert.equal(balance([{ monedasOtorgadas: 20 }, { monedasOtorgadas: 5 }], [{ monedasGastadas: 10 }]), 15);
});

test('tope: bajar es inmediato, subir/quitar tarda 7 días', () => {
  const now = asu('2026-12-16T10:00:00');
  const r = { id: 9, topeSemanalGs: 37500 };
  const bajar = planCapChange(r, 20000, now);
  assert.equal(bajar.inmediato, true);
  assert.equal(bajar.topeSemanalGs, 20000);
  const quitar = planCapChange(r, null, now);
  assert.equal(quitar.inmediato, false);
  const r2 = { ...r, ...quitar };
  assert.equal(effectiveCap(r2, now + DAY_MS), 37500);
  assert.equal(effectiveCap(r2, now + 7 * DAY_MS), null);
});

test('canje de apuesta bloqueado por tope semanal', () => {
  const now = asu('2026-12-16T10:00:00');
  const r = { id: 4, precioMonedas: 60, topeSemanalGs: 37500 };
  const reds = [{ rewardId: 4, timestamp: asu('2026-12-14T20:00:00'), montoGs: 30000 }];
  assert.equal(capUsedThisWeek(4, reds, now), 30000);
  assert.equal(validateRedemption(r, 100, reds, 7500, now), null);
  assert.equal(validateRedemption(r, 100, reds, 8000, now), 'tope');
  assert.equal(validateRedemption(r, 50, reds, 1000, now), 'saldo');
  assert.equal(validateRedemption(r, 100, reds, 0, now), 'monto');
  // semana siguiente: no se acumula, vuelve a 37.500
  assert.equal(validateRedemption(r, 100, reds, 37500, asu('2026-12-21T00:01:00')), null);
  assert.equal(validateRedemption(r, 100, reds, 37501, asu('2026-12-21T00:01:00')), 'tope');
});
