import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seed } from '../../js/data.js';
import { evaluateSnapshot, maintenance, simulateScan, vehicleHealth } from '../../js/health.js';
import { mechanicReport } from '../../js/reports.js';

test('Camry has its own preloaded readings and critical readings retain precedence', () => {
  const state = seed();
  const [mazda, nissan, camry] = state.vehicles;
  assert.deepEqual(state.vehicles.map(vehicle => vehicleHealth(state, vehicle).tone), ['attention', 'good', 'critical']);
  assert.equal(vehicleHealth(state, { ...mazda, id: 'new' }).score, null);
  assert.equal(vehicleHealth(state, camry).alerts[0].label, 'High coolant temperature');
  assert.equal(vehicleHealth(state, camry).current.metrics.voltage, 12.7);
  assert.equal(vehicleHealth(state, nissan).coverage, 4);
  const partial = evaluateSnapshot({ vehicleId: 'new', timestamp: new Date(0).toISOString(), metrics: { coolantTemp: 116 }, dtcs: null });
  assert.equal(partial.score, null);
  assert.equal(partial.status, 'critical');
});

test('oil interval uses scoped history and configurable preferences', () => {
  const state = seed();
  const [mazda, march] = state.vehicles;
  assert.equal(maintenance(state, mazda).remaining, 2520);
  assert.equal(maintenance(state, march).remaining, null);
  state.settings.interval = 10000;
  assert.equal(maintenance(state, mazda).remaining, 4520);
  state.settings.reminders = false;
  assert.equal(vehicleHealth(state, mazda).alerts.some(alert => alert.system === 'service'), false);
});

test('documented higher mileage can update the interval when the date is unknown', () => {
  const state = seed();
  const [mazda] = state.vehicles;
  state.events.push({ vehicleId: mazda.id, type: 'oil', date: null, datePrecision: 'unknown', mileageKm: 62480 });
  assert.equal(maintenance(state, mazda).remaining, 8000);
  assert.equal(maintenance(state, mazda).last.date, null);
});

test('canceled scan aborts the simulated sequence', async () => {
  const controller = new AbortController();
  let calls = 0;
  const result = simulateScan({
    signal: controller.signal, delay: 10, onStage() {
      calls += 1;
      queueMicrotask(() => controller.abort());
    },
  });
  await assert.rejects(result, { name: 'AbortError' });
  assert.equal(calls, 1);
});

test('mechanic report reflects readings, limits, sources and isolated events', () => {
  const state = seed();
  const camry = state.vehicles[2];
  const result = mechanicReport(state, camry, vehicleHealth(state, camry));
  assert.match(result, /Toyota Camry/);
  assert.match(result, /Diagnostic codes · None listed/);
  assert.match(result, /Odometer · 78,640 km \(Preloaded mileage\)/);
  assert.match(result, /General maintenance visit/);
  assert.match(result, /High coolant temperature.*118 °C.*Preloaded reading/);
  assert.match(result, /Coolant level · Check soon/);
  assert.doesNotMatch(result, /P0217|Coolant top-up/);
  assert.doesNotMatch(result, /Mazda|Example oil and filter service/);
});
