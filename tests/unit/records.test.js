import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commitDraft, makeDraft, validRecord } from '../../js/records.js';
import { createStore } from '../../js/store.js';

const vehicleId = 'demo-mazda';
const record = { type: 'oil', date: '2026-12-01', datePrecision: 'day', mileageKm: 62480, notes: 'Test entry' };

function prepare() {
  let saved = null;
  let fail = false;
  const store = createStore({
    getItem: () => saved,
    setItem: (_, value) => {
      if (fail) throw new Error('quota');
      saved = value;
    },
  });
  const addDraft = () => {
    const draft = makeDraft(vehicleId, record);
    store.dispatch(state => {
      state.drafts[vehicleId] = draft;
      return state;
    });
    return draft;
  };
  return { store, addDraft, setFailure: value => { fail = value; } };
}

test('confirmation commits exactly once and preserves scope', () => {
  const { store, addDraft } = prepare();
  const draft = addDraft();
  assert.equal(commitDraft(store, 'demo-march', draft.id), 'missing');
  assert.equal(commitDraft(store, vehicleId, draft.id), 'saved');
  assert.equal(commitDraft(store, vehicleId, draft.id), 'missing');
  assert.equal(commitDraft(store, vehicleId, addDraft().id), 'duplicate');
  assert.equal(store.getState().events.filter(item => item.notes === record.notes).length, 1);
});

test('storage failure leaves draft and prevents success', () => {
  const { store, addDraft, setFailure } = prepare();
  const draft = addDraft();
  setFailure(true);
  assert.equal(commitDraft(store, vehicleId, draft.id), 'failed');
  assert.equal(store.getState().drafts[vehicleId].id, draft.id);
  assert.equal(store.getState().events.some(item => item.id === draft.id), false);
  setFailure(false);
  assert.equal(commitDraft(store, vehicleId, draft.id), 'saved');
});

test('record fields preserve missing or approximate dates and reject invalid values', () => {
  assert.equal(validRecord({ ...record, date: null, datePrecision: 'unknown', mileageKm: null }), true);
  assert.equal(validRecord({ ...record, datePrecision: 'approximate' }), true);
  assert.equal(validRecord({ ...record, date: null, datePrecision: 'approximate', dateLabel: 'last week' }), true);
  assert.equal(validRecord({ ...record, date: '2026-02-30' }), false);
  assert.equal(validRecord({ ...record, mileageKm: -1 }), false);
});

test('a stale tab changing selection keeps a previously confirmed record', () => {
  let raw = null;
  const shared = { getItem: () => raw, setItem: (_, update) => { raw = update; } };
  const first = createStore(shared);
  const second = createStore(shared);
  const draft = makeDraft(vehicleId, record);
  first.dispatch(state => { state.drafts[vehicleId] = draft; return state; });
  assert.equal(commitDraft(first, vehicleId, draft.id), 'saved');
  assert.equal(second.dispatch(state => ({ ...state, activeId: 'demo-march' })), true);
  const reloaded = createStore(shared).getState();
  assert.equal(reloaded.activeId, 'demo-march');
  assert.ok(reloaded.events.some(item => item.id === draft.id));
});

test('confirmation requires the version of the draft the driver reviewed', () => {
  const { store, addDraft } = prepare();
  const reviewed = addDraft();
  store.dispatch(state => { state.drafts[vehicleId].mileageKm = 12; return state; });
  assert.equal(commitDraft(store, vehicleId, reviewed.id, reviewed), 'changed');
  assert.equal(store.getState().events.some(item => item.id === reviewed.id), false);
});
