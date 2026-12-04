import { isoDay, newId, nullableKm } from './store.js?v=20261204e';

export const editableTypes = ['oil', 'coolant', 'brakes', 'brake-replacement', 'tire', 'tire-replacement', 'symptom', 'service'];
export const precisions = ['day', 'approximate', 'unknown'];

export function recordFields(form) {
  const data = Object.fromEntries(new FormData(form));
  const date = data.date || null;
  return {
    type: data.type, date, datePrecision: data.datePrecision === 'approximate' ? 'approximate' : date ? 'day' : 'unknown',
    dateLabel: !date && data.datePrecision === 'approximate' ? (data.dateLabel || '').trim() : '',
    mileageKm: data.mileageKm === '' ? null : Number(data.mileageKm), notes: data.notes.trim(),
  };
}

export function validRecord(record) {
  return record && editableTypes.includes(record.type) && precisions.includes(record.datePrecision) &&
    (record.date === null ? record.datePrecision !== 'day' : record.datePrecision !== 'unknown' && isoDay(record.date)) &&
    (record.dateLabel === undefined || (typeof record.dateLabel === 'string' && record.dateLabel.length <= 80)) &&
    nullableKm(record.mileageKm) &&
    typeof record.notes === 'string' && record.notes.length <= 1000;
}

export function makeDraft(vehicleId, record, previous, language) {
  const datePrecision = record.datePrecision === 'approximate' ? 'approximate' : record.date ? 'day' : 'unknown';
  return { ...record, datePrecision, dateLabel: record.dateLabel || '', vehicleId,
    id: previous?.id || newId(), source: 'Reported', attachments: [], language };
}

export function sameRecord(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

export function commitDraft(store, vehicleId, draftId, reviewed) {
  let outcome = 'missing';
  const saved = store.dispatch(state => {
    const draft = state.drafts[vehicleId];
    if (reviewed && !sameRecord(draft, reviewed)) {
      outcome = 'changed';
      return;
    }
    if (!draft || draft.id !== draftId || draft.vehicleId !== vehicleId ||
        !state.vehicles.some(vehicle => vehicle.id === vehicleId) || !validRecord(draft)) return;
    const duplicate = state.events.some(event => event.vehicleId === vehicleId &&
      (event.id === draft.id || (draft.datePrecision === 'day' && draft.mileageKm !== null &&
        event.type === draft.type && event.date === draft.date && event.mileageKm === draft.mileageKm &&
        event.notes === draft.notes && event.source === 'Reported')));
    if (!duplicate) {
      const { language, ...record } = draft;
      state.events.push(record);
    }
    delete state.drafts[vehicleId];
    outcome = duplicate ? 'duplicate' : 'saved';
    return state;
  }, { durable: true });
  return !saved && outcome !== 'changed' && (outcome !== 'missing' || store.getWarning()) ? 'failed' : outcome;
}
