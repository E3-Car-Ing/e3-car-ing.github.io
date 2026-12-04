import { systems, readings } from './health.js';
import { action, dateText, eventDate, empty, escape, icon, number, title } from './ui.js';

export const eventLabels = {
  oil: 'Oil change', coolant: 'Coolant top-up', brakes: 'Brake inspection',
  scan: 'Demo scan', tire: 'Tire service', symptom: 'Reported symptom', service: 'Maintenance',
};

const limits = {
  engine: 'Diagnostic codes and engine readings are samples. A zero-code result cannot establish vehicle safety.',
  cooling: 'Temperature is available only in compatible samples. Coolant level is unknown.',
  battery: 'Voltage can vary with load and conditions. These samples cannot confirm battery condition.',
  brakes: 'Direct pad wear and braking effectiveness are unknown. Use inspection records and professional checks.',
  tires: 'Sample pressure covers only the simulated compatible reading. Tread and physical condition are unknown.',
  service: 'Odometer values are reported or provided by the demo. Oil intervals are configurable examples.',
};

export function systemRows(system, health, vehicle) {
  const current = health.current;
  if (system.id === 'service') {
    const { remaining, interval, last } = health.service;
    return [
      { label: 'Odometer', value: number(vehicle.odometerKm) + ' km', source: 'Reported · ' + (vehicle.demoScenario === 'unknown' ? 'owner entry' : 'demo entry') },
      { label: 'Last oil service', value: last ? eventDate(last) : 'Unknown', source: last?.source || 'Unavailable' },
      { label: 'Next oil interval', value: remaining === null ? 'Unknown' : remaining > 0 ?
        number(remaining) + ' km remaining' : 'Due in demo', source: 'Estimated · ' + number(interval) + ' km example' },
    ];
  }
  if (system.id === 'brakes') return [{ label: 'Brake pad wear', value: 'Unknown', source: 'Unavailable' }];
  const rows = system.metrics.map(key => ({
    label: readings[key][0], value: Number.isFinite(current?.metrics[key]) ? number(current.metrics[key]) + ' ' + readings[key][1] : 'Unknown',
    source: Number.isFinite(current?.metrics[key]) ? 'Measured · simulated' : 'Unavailable',
    previous: Number.isFinite(health.previous?.metrics[key]) ? number(health.previous.metrics[key]) + ' ' +
      readings[key][1] + ' · ' + dateText(health.previous.timestamp) : null,
  }));
  if (system.id === 'engine') rows.push({ label: 'Diagnostic codes', value: Array.isArray(current?.dtcs) ? current.dtcs.join(', ') || 'None in sample' : 'Unknown',
    source: Array.isArray(current?.dtcs) ? 'Measured · simulated' : 'Unavailable' });
  if (system.id === 'cooling') rows.push({ label: 'Coolant level', value: 'Unknown', source: 'Unavailable' });
  return rows;
}

function readingList(rows, trend) {
  return '<dl class="readings">' + rows.map(item => '<div><dt>' + escape(item.label) + '</dt><dd><strong>' +
    escape(item.value) + '</strong><small>' + escape(item.source) + '</small>' +
    (trend && item.previous ? '<small>Earlier comparison: ' + escape(item.previous) + '</small>' : '') +
    '</dd></div>').join('') + '</dl>';
}

export function reportsView(vehicle, health) {
  if (!vehicle) return '<section class="panel">' + empty('No vehicle selected', 'Add a vehicle from Manage garage.') + '</section>';
  return '<div class="report-top"><p>Available readings and maintenance for this vehicle.</p>' +
    action('Mechanic report', 'mechanic-report', { className: 'primary', icon: 'reports' }) + '</div><div class="system-grid">' +
    systems.map(system => {
      const rows = systemRows(system, health, vehicle);
      const alert = health.alerts.find(item => item.system === system.id);
      const status = alert ? alert.severity === 'recommended' ? 'Service reminder' : alert.severity === 'critical' ? 'Critical' : 'Attention' :
        rows.some(item => item.value !== 'Unknown') ? 'Available' : 'Unknown';
      return '<section class="panel system-card"><div class="card-heading"><div class="tile">' + icon(system.icon) +
        '</div><div><h2>' + system.label + '</h2><p class="' + escape(alert?.severity || 'muted') + '">' + status + '</p></div></div>' +
        readingList(rows, false) + '<button type="button" class="button secondary" data-action="system-detail" data-system="' +
        system.id + '">View ' + system.label + ' details</button></section>';
    }).join('') + '</div>';
}

export function systemDetail(system, health, vehicle, events) {
  const alert = health.alerts.find(item => item.system === system.id);
  const brakeEvent = system.id === 'brakes' ? events.filter(item => item.type === 'brakes')
    .toReversed().sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0] : null;
  return '<p>' + escape(limits[system.id]) + '</p><p class="muted">Latest demo snapshot · ' +
    dateText(health.current?.timestamp) + '</p>' + readingList(systemRows(system, health, vehicle), true) +
    (brakeEvent ? '<p>Latest inspection record · ' + escape(eventDate(brakeEvent)) + ' · ' + escape(brakeEvent.source) +
      '</p><p>' + escape(brakeEvent.notes) + '</p>' : '') +
    (alert ? '<p class="' + escape(alert.severity) + '"><strong>' + escape(alert.label) + '</strong> · ' +
      escape(alert.recommendedAction) + '</p>' : '') +
    '<div class="dialog-actions"><button type="button" class="button secondary" data-action="report-chat" data-system="' +
    system.id + '">' + icon('chat') + 'Ask Car-ing</button></div>';
}

export function mechanicReport(state, vehicle, health) {
  const events = state.events.filter(item => item.vehicleId === vehicle.id);
  const files = state.attachments.filter(item => item.vehicleId === vehicle.id);
  return [
    'CAR-ING · MECHANIC REPORT', title(vehicle), 'Odometer · ' + number(vehicle.odometerKm) + ' km (Reported)',
    'Assessment · ' + health.status + ' · Coverage ' + health.coverage + '/5 · Score ' + (health.score ?? 'Unknown') + ' (Estimated demo)',
    'Latest demo snapshot · ' + dateText(health.current?.timestamp),
    '', 'Simulation only. These demo readings cannot diagnose faults or establish that a vehicle is safe to drive.',
    '', 'NEEDS ATTENTION', ...(health.alerts.length ? health.alerts.map(item =>
      item.label + ' (' + item.severity + ') · ' + item.explanation + ' · ' + item.evidence + ' · ' + item.recommendedAction) : ['No alerts in available demo data.']),
    '', 'SYSTEM READINGS',
    ...systems.flatMap(system => [system.label, ...systemRows(system, health, vehicle).map(item =>
      '  ' + item.label + ' · ' + item.value + ' [' + item.source + ']')]),
    '', 'DIGITAL CAR PASSPORT',
    ...(events.length ? events.map(item => (eventLabels[item.type] || item.type) + ' · ' +
      eventDate(item) + ' · ' +
      (item.mileageKm === null ? 'Unknown km' : number(item.mileageKm) + ' km') + ' · ' + item.source + ' · ' + item.notes) : ['No events recorded.']),
    '', 'ATTACHMENTS (names only)',
    ...(files.length ? files.map(item => item.name + ' · ' + number(item.bytes) + ' bytes · ' + dateText(item.timestamp) +
      (item.eventId ? ' · ' + (eventLabels[events.find(event => event.id === item.eventId)?.type] || 'Linked event') : ' · Unlinked') +
      (item.note ? ' · Reported note: ' + item.note : '')) : ['No attachments.']),
  ].join('\n');
}

export function downloadFile(data, mime, name) {
  const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
