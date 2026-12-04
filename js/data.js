import { evaluateSnapshot } from './health.js?v=20261204b';

const sampleReadings = {
  attention: [
    { metrics: { rpm: 790, load: 17, coolantTemp: 91, voltage: 12.6 }, dtcs: [] },
    { metrics: { rpm: 820, load: 19, coolantTemp: 92, voltage: 12.1 }, dtcs: [] },
  ],
  stable: [
    { metrics: { rpm: 770, load: 15, coolantTemp: 87, voltage: 12.7, pressure: 33 }, dtcs: [] },
    { metrics: { rpm: 780, load: 16, coolantTemp: 88, voltage: 12.8, pressure: 33 }, dtcs: [] },
  ],
  'camry-critical': [
    { metrics: { rpm: 730, load: 16, coolantTemp: 90, voltage: 12.6 }, dtcs: [] },
    { metrics: { rpm: 750, load: 18, coolantTemp: 118, voltage: 12.7 }, dtcs: [] },
  ],
};

const dates = ['2026-11-24T16:00:00.000Z', '2026-12-01T16:00:00.000Z'];
export const starterCamry = { id: 'demo-camry', make: 'Toyota', model: 'Camry', year: 2020, odometerKm: 78640, demoScenario: 'camry-critical' };

export function starterSnapshots(vehicle) {
  return (sampleReadings[vehicle.demoScenario] || []).map((sample, index) =>
    evaluateSnapshot({ ...sample, id: vehicle.id + (vehicle.id === starterCamry.id ? '-current' : '') + '-snapshot-' + index,
      vehicleId: vehicle.id, timestamp: dates[index] }));
}

export function starterCamryEvent() {
  return { id: 'seed-service-camry', vehicleId: starterCamry.id, type: 'service', date: '2026-10-12',
    datePrecision: 'day', mileageKm: 76400, notes: 'General maintenance visit.', source: 'Simulated', attachments: [] };
}

export function seed() {
  const defaults = { city: 'Monterrey', drivingProfile: 'mixed' };
  const vehicles = [
    { id: 'demo-mazda', make: 'Mazda', model: '3', year: 2021, odometerKm: 62480, demoScenario: 'attention' },
    { id: 'demo-march', make: 'Nissan', model: 'March', year: 2026, odometerKm: 2830, demoScenario: 'stable', drivingProfile: 'urban' },
    starterCamry,
  ].map(vehicle => ({ ...defaults, ...vehicle }));
  const snapshots = vehicles.flatMap(starterSnapshots);
  const events = [
    { id: 'seed-oil-mazda', vehicleId: 'demo-mazda', type: 'oil', date: '2026-08-15', datePrecision: 'approximate',
      mileageKm: 57000, notes: 'Oil and filter service.', source: 'Simulated', attachments: [] },
    { id: 'seed-brakes-mazda', vehicleId: 'demo-mazda', type: 'brakes', date: '2026-07-20', datePrecision: 'day',
      mileageKm: 54200, notes: 'Visual inspection. Pad thickness was not recorded.', source: 'Simulated', attachments: [] },
    starterCamryEvent(),
  ];
  return {
    version: 1, vehicles, activeId: vehicles[0].id, snapshots, events, messages: [],
    attachments: [], drafts: {},
    settings: { context: false, trips: false, reminders: true, interval: 8000, language: 'en', animations: true },
  };
}
