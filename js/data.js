import { evaluateSnapshot } from './health.js';

const sampleReadings = {
  attention: [
    { metrics: { rpm: 790, load: 17, coolantTemp: 91, voltage: 12.6 }, dtcs: [] },
    { metrics: { rpm: 820, load: 19, coolantTemp: 92, voltage: 12.1 }, dtcs: [] },
  ],
  stable: [
    { metrics: { rpm: 770, load: 15, coolantTemp: 87, voltage: 12.7, pressure: 33 }, dtcs: [] },
    { metrics: { rpm: 780, load: 16, coolantTemp: 88, voltage: 12.8, pressure: 33 }, dtcs: [] },
  ],
  critical: [
    { metrics: { coolantTemp: 99 }, dtcs: [] },
    { metrics: { coolantTemp: 119 }, dtcs: ['P0217'] },
  ],
};

const dates = ['2026-11-24T16:00:00.000Z', '2026-12-01T16:00:00.000Z'];

export function seed() {
  const defaults = { city: 'Monterrey', drivingProfile: 'mixed' };
  const vehicles = [
    { id: 'demo-mazda', make: 'Mazda', model: '3', year: 2021, odometerKm: 62480, demoScenario: 'attention' },
    { id: 'demo-march', make: 'Nissan', model: 'March', year: 2026, odometerKm: 2830, demoScenario: 'stable', drivingProfile: 'urban' },
    { id: 'demo-camry', make: 'Toyota', model: 'Camry', year: 2020, odometerKm: 74910, demoScenario: 'critical' },
  ].map(vehicle => ({ ...defaults, ...vehicle }));
  const snapshots = vehicles.flatMap(vehicle => sampleReadings[vehicle.demoScenario].map((sample, index) =>
    evaluateSnapshot({ ...sample, id: vehicle.id + '-snapshot-' + index, vehicleId: vehicle.id, timestamp: dates[index] })));
  const events = [
    { id: 'seed-oil-mazda', vehicleId: 'demo-mazda', type: 'oil', date: '2026-08-15', datePrecision: 'approximate',
      mileageKm: 57000, notes: 'Example oil and filter service.', source: 'Simulated', attachments: [] },
    { id: 'seed-brakes-mazda', vehicleId: 'demo-mazda', type: 'brakes', date: '2026-07-20', datePrecision: 'day',
      mileageKm: 54200, notes: 'Example visual inspection. Pad thickness was not recorded.', source: 'Simulated', attachments: [] },
    { id: 'seed-coolant-camry', vehicleId: 'demo-camry', type: 'coolant', date: '2026-11-22', datePrecision: 'approximate',
      mileageKm: null, notes: 'Example coolant top-up.', source: 'Simulated', attachments: [] },
  ];
  return {
    version: 1, vehicles, activeId: vehicles[0].id, snapshots, events, messages: [],
    attachments: [], drafts: {},
    settings: { context: false, trips: false, reminders: true, interval: 8000, language: 'en', animations: true },
  };
}
