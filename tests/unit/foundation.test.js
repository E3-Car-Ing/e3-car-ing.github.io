import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSnapshot } from '../../js/health.js';
import { seed } from '../../js/data.js';
import { createStore, validState, validVehicle } from '../../js/store.js';
import { route } from '../../js/router.js';
import { serve } from '../../server.mjs';

const memory = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key,value) => data.set(key,value) };
};

test('versioned deterministic seed and validation', () => {
  assert.deepEqual(seed(), seed());
  assert.ok(validState(seed()));
  assert.equal(validVehicle({ ...seed().vehicles[0], odometerKm: -1 }), false);
  assert.equal(validState({ ...seed(), activeId: 'foreign' }), false);
  assert.ok(validState({ ...seed(), activeId: null, vehicles: [], snapshots: [], events: [] }));
  for (const key of ['snapshots', 'events', 'messages', 'attachments']) {
    assert.equal(validState({ ...seed(), [key]: [{ id: 'incomplete', vehicleId: 'demo-mazda' }] }), false);
  }
  const altered = seed();
  const hot = evaluateSnapshot({ id: 'hot', vehicleId: 'demo-camry', timestamp: '2026-12-01T16:00:00.000Z',
    metrics: { coolantTemp: 119 }, dtcs: ['P0217'] });
  altered.snapshots.push({ ...hot, status: 'good' });
  assert.equal(validState(altered), false);
});

test('selection persists and store snapshots are detached', () => {
  const storage = memory();
  const store = createStore(storage);
  store.dispatch(state => ({ ...state, activeId: state.vehicles[1].id }));
  const reloaded = createStore(storage);
  assert.equal(reloaded.getState().activeId, 'demo-march');
  reloaded.getState().vehicles.pop();
  assert.equal(reloaded.getState().vehicles.length, 3);
});

test('Camry migration replaces old readings and keeps owner records', () => {
  const storage = memory();
  const state = seed();
  const camry = state.vehicles.find(vehicle => vehicle.id === 'demo-camry');
  camry.demoScenario = 'critical';
  camry.odometerKm = 74910;
  camry.tireCheck = { date: '2026-12-01', psi: { frontLeft: 32, frontRight: null, rearLeft: null, rearRight: null },
    target: { front: 33, rear: null } };
  state.snapshots.push(evaluateSnapshot({ id: 'old-hot', vehicleId: camry.id, timestamp: '2026-12-01T16:00:00.000Z',
    metrics: { coolantTemp: 119 }, dtcs: ['P0217'] }));
  state.events.push({ ...state.events[0], vehicleId: camry.id, id: 'owner-replacement',
    source: 'Reported', type: 'brake-replacement' });
  storage.setItem('car-ing:v1', JSON.stringify(state));
  const saved = createStore(storage).getState();
  const updated = saved.vehicles.find(vehicle => vehicle.id === camry.id);
  assert.equal(updated.demoScenario, 'camry-critical');
  assert.equal(updated.odometerKm, 78640);
  assert.deepEqual(updated.tireCheck, camry.tireCheck);
  assert.equal(saved.snapshots.filter(item => item.vehicleId === camry.id).length, 2);
  assert.ok(saved.snapshots.every(item => !item.dtcs?.includes('P0217')));
  assert.ok(saved.events.some(item => item.id === 'owner-replacement'));

  camry.demoScenario = 'unknown';
  camry.odometerKm = 81000;
  state.snapshots = state.snapshots.filter(item => item.vehicleId !== camry.id);
  storage.setItem('car-ing:v1', JSON.stringify(state));
  const migrated = createStore(storage);
  const ownerVehicle = migrated.getState().vehicles.find(vehicle => vehicle.id === camry.id);
  assert.equal(ownerVehicle.odometerKm, 81000);
  assert.equal(ownerVehicle.odometerReported, true);
  migrated.dispatch(value => value);
  assert.equal(createStore(storage).getState().snapshots.filter(item => item.vehicleId === camry.id).length, 2);

  camry.demoScenario = 'camry';
  state.snapshots.push(evaluateSnapshot({ id: 'previous-scan', vehicleId: camry.id, timestamp: '2026-12-03T16:00:00.000Z',
    metrics: { coolantTemp: 90 }, dtcs: [] }));
  storage.setItem('car-ing:v1', JSON.stringify(state));
  const reloaded = createStore(storage).getState();
  assert.equal(reloaded.vehicles.find(vehicle => vehicle.id === camry.id).odometerKm, 81000);
  assert.deepEqual(reloaded.snapshots.filter(item => item.vehicleId === camry.id).map(item => item.status), ['good', 'critical']);
  assert.ok(reloaded.events.some(item => item.id === 'owner-replacement'));
});

test('corrupt and unavailable storage keeps UI state and rejects durable mutation', () => {
  const storage = { getItem: () => '{', setItem: () => { throw Error('quota'); } };
  const store = createStore(storage);
  assert.match(store.getWarning(), /starter garage/i);
  assert.equal(store.dispatch(state => ({ ...state, activeId: 'demo-march' }), { durable: true }), false);
  assert.equal(store.getState().activeId, 'demo-mazda');
  assert.match(store.getWarning(), /unavailable/);
});

test('hash routes and static server work at root and repository path', async t => {
  assert.equal(route('#reports'), 'reports');
  assert.equal(route('#unexpected'), 'home');
  const server = serve();
  t.after(() => server.close());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const prefix of ['', '/Car-ing']) {
    assert.match(await (await fetch(base + prefix + '/')).text(), /\.\/js\/app\.js/);
    assert.match((await fetch(base + prefix + '/js/app.js')).headers.get('content-type'), /javascript/);
  }
});
