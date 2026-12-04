import { test } from 'node:test';
import assert from 'node:assert/strict';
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
  altered.snapshots.find(item => item.status === 'critical').status = 'good';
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

test('corrupt and unavailable storage keeps UI state and rejects durable mutation', () => {
  const storage = { getItem: () => '{', setItem: () => { throw Error('quota'); } };
  const store = createStore(storage);
  assert.match(store.getWarning(), /example cars/i);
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
