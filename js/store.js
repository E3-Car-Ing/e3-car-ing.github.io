import { seed, starterCamry, starterCamryEvent, starterSnapshots } from './data.js?v=20261204e';
import { evaluateSnapshot, readings } from './health.js?v=20261204b';
import { allowedMimes, attachmentGeneration, fileLimits } from './file-config.js';
import { tirePositions, validPsi, validTargetPsi } from './care.js?v=20261204b';

export const storageKey = 'car-ing:v1';
export const newId = () => crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');

export function validVehicle(vehicle) {
  return vehicle && typeof vehicle.id === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)+$/i.test(vehicle.id) &&
    [vehicle.make, vehicle.model].every(value => typeof value === 'string' && value.trim() && value.length <= 60) &&
    Number.isInteger(vehicle.year) && vehicle.year >= 1886 && vehicle.year <= new Date().getFullYear() + 2 &&
    nullableKm(vehicle.odometerKm) &&
    (vehicle.odometerReported === undefined || typeof vehicle.odometerReported === 'boolean') &&
    (vehicle.carePlans === undefined || Boolean(vehicle.carePlans && !Array.isArray(vehicle.carePlans) &&
      typeof vehicle.carePlans === 'object' && Object.entries(vehicle.carePlans).every(([type, plan]) =>
        carePlanTypes.includes(type) && validCarePlan(plan)))) &&
    typeof vehicle.city === 'string' && vehicle.city.length <= 80 &&
    ['','mixed','urban','highway'].includes(vehicle.drivingProfile) &&
    ['unknown','attention','stable','critical','camry','camry-critical'].includes(vehicle.demoScenario) &&
    (vehicle.tireCheck === undefined || validTireCheck(vehicle.tireCheck));
}

const collections = ['snapshots', 'events', 'messages', 'attachments'];
export const carePlanTypes = ['tire-replacement', 'brake-replacement'];
export function validCarePlan(plan) {
  return Boolean(plan &&
    (plan.distanceKm === null || (Number.isInteger(plan.distanceKm) && plan.distanceKm >= 1 && plan.distanceKm <= 2000000)) &&
    (plan.months === null || (Number.isInteger(plan.months) && plan.months >= 1 && plan.months <= 1200)));
}
export const isoDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  new Date(value).toJSON()?.slice(0, 10) === value;
export function validTireCheck(check) {
  return Boolean(check && isoDay(check.date) && check.psi && check.target &&
    tirePositions.every(({ key }) => validPsi(check.psi[key])) &&
    ['front', 'rear'].every(axle => validTargetPsi(check.target[axle])) &&
    tirePositions.some(({ key }) => check.psi[key] !== null));
}
const isoTimestamp = value => typeof value === 'string' && new Date(value).toJSON() === value;
export const nullableKm = value => value === null || (Number.isInteger(value) && value >= 0 && value <= 2000000);
function validSnapshot(item) {
  if (!isoTimestamp(item.timestamp) || !Array.isArray(item.availableSignals) ||
      !item.metrics || typeof item.metrics !== 'object' || Array.isArray(item.metrics) ||
      !Object.entries(item.metrics).every(([key, value]) => Object.hasOwn(readings, key) && Number.isFinite(value)) ||
      (item.dtcs !== null && (!Array.isArray(item.dtcs) || !item.dtcs.every(code =>
        typeof code === 'string' && /^[A-Z][0-9A-F]{4}$/.test(code))))) return false;
  const expected = evaluateSnapshot(item);
  return item.status === expected.status && item.score === expected.score &&
    item.coverage === expected.coverage && item.availableSignals.length === expected.availableSignals.length &&
    item.availableSignals.every((signal, index) => signal === expected.availableSignals[index]);
}
const validators = {
  snapshots: validSnapshot,
  events: item => typeof item.type === 'string' && (item.date === null || isoDay(item.date)) &&
    ['day','approximate','unknown'].includes(item.datePrecision) && nullableKm(item.mileageKm) &&
    (item.datePrecision === 'approximate' || (item.date === null) === (item.datePrecision === 'unknown')) &&
    (item.dateLabel === undefined || (typeof item.dateLabel === 'string' && item.dateLabel.length <= 80)) &&
    typeof item.notes === 'string' &&
    ['Reported','Simulated'].includes(item.source) && Array.isArray(item.attachments),
  messages: item => ['user','assistant'].includes(item.role) && typeof item.text === 'string' && isoTimestamp(item.timestamp),
  attachments: item => (item.eventId === null || typeof item.eventId === 'string') &&
    typeof item.name === 'string' && item.name.trim() && item.name.length <= 255 &&
    allowedMimes.includes(item.mime) && Number.isInteger(item.bytes) && item.bytes > 0 && item.bytes <= fileLimits.file &&
    (item.note === undefined || (typeof item.note === 'string' && item.note.length <= 500)) && isoTimestamp(item.timestamp),
};

export function validState(state) {
  if (!state || state.version !== 1 || !Array.isArray(state.vehicles) || !state.vehicles.every(validVehicle)) return false;
  if (state.generation !== undefined && (typeof state.generation !== 'string' ||
    !/^[a-z\d-]{1,64}$/i.test(state.generation))) return false;
  const ids = new Set(state.vehicles.map(vehicle => vehicle.id));
  const settings = state.settings;
  return ids.size === state.vehicles.length && (ids.size ? ids.has(state.activeId) : state.activeId === null) &&
    settings && ['en','es'].includes(settings.language) &&
    Number.isInteger(settings.interval) && settings.interval >= 100 && settings.interval <= 100000 &&
    ['context','trips','reminders','animations'].every(key => typeof settings[key] === 'boolean') &&
    state.drafts && typeof state.drafts === 'object' && !Array.isArray(state.drafts) &&
    Object.entries(state.drafts).every(([id, item]) => ids.has(id) && item?.vehicleId === id &&
      typeof item.id === 'string' && item.source === 'Reported' && validators.events(item)) &&
    collections.every(key => Array.isArray(state[key]) && state[key].every(item =>
      item && typeof item.id === 'string' && ids.has(item.vehicleId) && validators[key](item)) &&
      new Set(state[key].map(item => item.id)).size === state[key].length) &&
    state.attachments.reduce((sum, item) => sum + item.bytes, 0) <= fileLimits.total &&
    state.attachments.every(item =>
      (item.blobRef === item.id || item.blobRef === attachmentGeneration(state) + '/' + item.id) &&
      (item.eventId === null || state.events.some(event =>
        event.id === item.eventId && event.vehicleId === item.vehicleId && event.attachments.includes(item.id)))) &&
    new Set(state.attachments.map(item => item.blobRef)).size === state.attachments.length &&
    state.events.every(event => new Set(event.attachments).size === event.attachments.length &&
      event.attachments.every(id => state.attachments.some(item =>
        item.id === id && item.vehicleId === event.vehicleId && item.eventId === event.id)));
}

export function createStore(storage) {
  let state = seed();
  let warning = '';
  let persistedRaw = null;
  let dirty = false;
  const readState = raw => {
    const parsed = raw === null ? seed() : JSON.parse(raw);
    if (!validState(parsed)) throw new Error('Invalid state');
    const camry = parsed.vehicles.find(vehicle => vehicle.id === starterCamry.id);
    if (camry?.demoScenario === 'critical') {
      camry.demoScenario = 'unknown';
      if (camry.odometerKm === 74910 && !camry.odometerReported) camry.odometerKm = null;
      parsed.snapshots = parsed.snapshots.filter(item => item.vehicleId !== camry.id);
      // Drop the old fictitious entry only if it was never edited or linked to a receipt.
      parsed.events = parsed.events.filter(item => item.id !== 'seed-coolant-camry' ||
        item.source !== 'Simulated' || item.attachments.length);
    }
    if (camry?.demoScenario === 'camry') {
      camry.demoScenario = starterCamry.demoScenario;
      // Scan snapshots replay the starter readings. Replace them together with the preset.
      parsed.snapshots = parsed.snapshots.filter(item => item.vehicleId !== camry.id).concat(starterSnapshots(camry));
    } else if (camry?.demoScenario === 'unknown') {
      camry.demoScenario = starterCamry.demoScenario;
      if (camry.odometerKm === null) camry.odometerKm = starterCamry.odometerKm;
      else camry.odometerReported = true;
      parsed.snapshots = parsed.snapshots.filter(item => item.vehicleId !== camry.id).concat(starterSnapshots(camry));
      if (!parsed.events.some(item => item.vehicleId === camry.id)) parsed.events.push(starterCamryEvent());
    }
    return parsed;
  };
  try {
    persistedRaw = storage.getItem(storageKey);
    state = readState(persistedRaw);
  } catch {
    warning = 'We couldn’t read your saved data, so we opened the starter garage.';
  }

  function refresh() {
    let latest;
    try { latest = storage.getItem(storageKey); }
    catch { return 'unavailable'; }
    if (latest === persistedRaw) return 'same';
    try {
      if (dirty) throw new Error('Unsaved local changes');
      state = readState(latest);
      persistedRaw = latest;
      warning = '';
      return 'updated';
    } catch {
      warning = 'Stored data changed in another tab. Reload before saving.';
      return 'conflict';
    }
  }

  return {
    getState: () => structuredClone(state),
    getWarning: () => warning,
    refresh,
    dispatch(update, { durable = false } = {}) {
      const freshness = refresh();
      if (freshness === 'conflict') return false;
      const next = update(structuredClone(state));
      if (next === undefined) return false;
      if (!validState(next)) {
        if (freshness === 'updated') {
          warning = 'The selected data changed in another tab. Review it and try again.';
          return false;
        }
        throw new Error('Invalid state update');
      }
      try {
        const serialized = JSON.stringify(next);
        storage.setItem(storageKey, serialized);
        persistedRaw = serialized;
        dirty = false;
        warning = '';
      } catch {
        warning = 'Local storage is unavailable. Changes may be lost when you reload.';
        if (durable) return false;
        dirty = true;
      }
      state = next;
      return true;
    },
  };
}
