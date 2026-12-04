export const systems = [
  { id: 'engine', label: 'Engine', icon: 'activity', metrics: ['rpm', 'load'] },
  { id: 'cooling', label: 'Cooling', icon: 'temp', metrics: ['coolantTemp'] },
  { id: 'battery', label: 'Battery', icon: 'battery', metrics: ['voltage'] },
  { id: 'brakes', label: 'Brakes', icon: 'shield', metrics: [] },
  { id: 'tires', label: 'Tires', icon: 'car', metrics: ['pressure'] },
  { id: 'service', label: 'Mileage / Maintenance', icon: 'wrench', metrics: [] },
];
export const readings = {
  rpm: ['Engine speed', 'rpm'], load: ['Engine load', '%'],
  coolantTemp: ['Coolant temperature', '°C'], voltage: ['Battery voltage', 'V'],
  pressure: ['Sample tire pressure', 'psi'],
};
const safetyAction = 'If this happens while driving, pull over safely and seek professional assistance.';

export function evaluateSnapshot({ id, vehicleId, timestamp, metrics, dtcs }) {
  const availableSignals = Object.keys(readings).filter(key => Number.isFinite(metrics[key]));
  const coverage = systems.filter(system => system.metrics.some(key => availableSignals.includes(key)) ||
    (system.id === 'engine' && Array.isArray(dtcs))).length;
  const critical = metrics.coolantTemp >= 115;
  const attention = (Number.isFinite(metrics.voltage) && metrics.voltage < 12.4) || Boolean(dtcs?.length);
  const penalty = (Number.isFinite(metrics.voltage) && metrics.voltage < 12.4 ? 18 : 0) +
    (dtcs?.length ? 10 : 0) + (critical ? 55 : 0);
  const score = coverage >= 2 ? Math.min(critical ? 35 : 100, 100 - penalty) : null;
  const status = critical ? 'critical' : coverage < 2 ? 'unknown' : attention ? 'attention' : 'good';
  return { id, vehicleId, timestamp, availableSignals, metrics, dtcs, status, score, coverage };
}

export function measurements(state, vehicleId) {
  return state.snapshots.filter(item => item.vehicleId === vehicleId).toReversed().sort((a, b) =>
    b.timestamp.localeCompare(a.timestamp));
}

export function maintenance(state, vehicle) {
  const oil = state.events.filter(item => item.vehicleId === vehicle?.id && item.type === 'oil')
    .toReversed().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const dated = oil.find(item => item.date !== null);
  const undated = oil.filter(item => item.date === null && item.mileageKm !== null)
    .sort((a, b) => b.mileageKm - a.mileageKm)[0];
  const last = dated && undated && dated.mileageKm !== null && undated.mileageKm > dated.mileageKm ?
    undated : dated || undated || oil[0] || null;
  const interval = state.settings.interval;
  const remaining = last?.mileageKm != null && vehicle.odometerKm >= last.mileageKm ?
    last.mileageKm + interval - vehicle.odometerKm : null;
  return { last, remaining, interval };
}

export function alertsFor(state, vehicle, current, previous) {
  if (!vehicle) return [];
  const make = (id, system, severity, label, explanation, evidence, recommendedAction) => ({
    id, vehicleId: vehicle.id, system, severity, label, explanation, evidence, recommendedAction,
  });
  const alerts = [];
  if (current?.status === 'critical') alerts.push(make('overheat', 'cooling', 'critical', 'High coolant temperature',
    'This demo scenario contains a high coolant temperature reading.', current.metrics.coolantTemp + ' °C · Measured, simulated', safetyAction));
  if (current?.dtcs?.length) alerts.push(make('diagnostic-code', 'engine', 'attention', 'Simulated engine code',
    'The demo displays ' + current.dtcs.join(', ') + '. A code is a clue for inspection.',
    'DTC · Measured, simulated', 'Share the code and any symptoms with a mechanic.'));
  if (Number.isFinite(current?.metrics.voltage) && current.metrics.voltage < 12.4) {
    const prior = previous?.metrics.voltage;
    const trend = Number.isFinite(prior) ? 'Earlier comparison ' + prior.toFixed(1) + ' V. ' : '';
    alerts.push(make('battery-trend', 'battery', 'attention', 'Battery voltage trend',
      trend + 'The current sample is ' + current.metrics.voltage.toFixed(1) + ' V.',
      'Measured · simulated', 'If starting problems recur, ask for a battery and charging-system check.'));
  }
  const service = maintenance(state, vehicle);
  if (state.settings.reminders && service.remaining !== null && service.remaining <= Math.min(3000, service.interval * .375)) {
    const detail = service.remaining > 0 ? new Intl.NumberFormat('en-US').format(service.remaining) +
      ' km to the next demo oil interval.' : 'The configured demo oil interval has been reached.';
    alerts.push(make('oil-reminder', 'service', 'recommended', 'Oil service reminder', detail,
      'Estimated · configured example interval', 'Compare this reminder with your owner’s manual and service records.'));
  }
  return alerts;
}

export function vehicleHealth(state, vehicle) {
  const [current, ...older] = vehicle ? measurements(state, vehicle.id) : [];
  const previous = older.find(snapshot => JSON.stringify(snapshot.metrics) !== JSON.stringify(current.metrics) ||
    JSON.stringify(snapshot.dtcs) !== JSON.stringify(current.dtcs)) || older[0];
  const tone = current?.status || 'unknown';
  const alerts = alertsFor(state, vehicle, current, previous);
  const labels = {
    good: ['Good condition', 'No urgent issues appear in the available demo readings.'],
    attention: ['Needs attention', 'Review the flagged demo readings and your service reminders.'],
    critical: ['Critical warning', safetyAction],
    unknown: ['Unknown', 'There is not enough information to assess this vehicle.'],
  };
  const [status, body] = labels[tone];
  return { current, previous, alerts, status, body, tone: tone === 'unknown' ? 'muted' : tone,
    score: current?.score ?? null, coverage: current?.coverage ?? 0, service: maintenance(state, vehicle) };
}

export const scanStages = ['Reviewing compatible signals…', 'Checking simulated readings…', 'Preparing the summary…'];

export async function simulateScan({ signal, onStage, delay = 485 }) {
  for (const [index, label] of scanStages.entries()) {
    signal.throwIfAborted();
    onStage(index, label);
    await new Promise((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer);
        reject(signal.reason);
      };
      const timer = setTimeout(() => {
        signal.removeEventListener('abort', abort);
        resolve();
      }, delay);
      signal.addEventListener('abort', abort, { once: true });
    });
  }
  signal.throwIfAborted();
}
