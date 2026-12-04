import { systems, readings } from './health.js?v=20261205';
import { action, dateText, eventDate, empty, escape, icon, number, title, sourceLabel, recordNote } from './ui.js?v=20261204';
import { careGuidance, latestReplacement, pressureLevel, tirePositions } from './care.js?v=20261205';

export const eventLabels = {
  oil: 'Oil change', coolant: 'Coolant top-up', brakes: 'Brake inspection',
  scan: 'Car check', tire: 'Tire service', symptom: 'Reported symptom', service: 'Maintenance',
  'brake-replacement': 'Brake pads replaced', 'tire-replacement': 'Tires replaced',
};

const limits = {
  engine: 'These are example engine readings. If your check engine light is on, a mechanic can help even when no code is listed.',
  cooling: 'This shows temperature when a reading is available. It doesn’t tell you how much coolant is in the car.',
  battery: 'Battery voltage changes depending on how you measured it. If your car often struggles to start, have the battery checked.',
  brakes: 'Time since replacement alone can’t tell you how long the pads have left. Wear depends on how you drive and the thickness a mechanic measures.',
  tires: 'Check pressure and inspect the tread and sidewalls every month and before long trips. Measure when the tires are cold and use the pressure shown on the driver’s door label.',
  service: 'Mileage comes from your entry or the example car. You can change the oil reminder interval in Settings.',
};

export function systemRows(system, health, vehicle) {
  const current = health.current;
  if (system.id === 'service') {
    const { remaining, interval, last } = health.service;
    return [
      { label: 'Odometer', value: vehicle.odometerKm === null ? 'Unknown' : number(vehicle.odometerKm) + ' km',
        source: vehicle.odometerKm === null ? 'Not recorded' : vehicle.demoScenario === 'unknown' ? 'Reported by owner' : 'Example mileage' },
      { label: 'Last oil service', value: last ? eventDate(last) : 'Unknown', source: last ? sourceLabel(last.source) : 'Unavailable' },
      { label: 'Next oil interval', value: remaining === null ? 'Unknown' : remaining > 0 ?
        number(remaining) + ' km remaining' : 'Reminder due', source: 'Estimated · ' + number(interval) + ' km example' },
    ];
  }
  if (system.id === 'brakes') return [{ label: 'Brake pad life left', value: 'Unknown', source: 'Needs a pad thickness measurement' }];
  if (system.id === 'tires') {
    const check = vehicle.tireCheck;
    return tirePositions.map(({ key, en, axle }) => {
      const psi = check?.psi[key] ?? null;
      const target = check?.target[axle];
      return { label: en, value: psi === null ? 'Not recorded' : psi + ' psi',
        source: psi === null ? 'Measure when cold' :
          'Logged by you · ' + dateText(check.date) + ' · ' + pressureLevel(psi, target) + (target ? ' (' + target + ' psi)' : '') };
    });
  }
  const rows = system.metrics.map(key => ({
    label: readings[key][0], value: Number.isFinite(current?.metrics[key]) ? number(current.metrics[key]) + ' ' + readings[key][1] : 'Unknown',
    source: Number.isFinite(current?.metrics[key]) ? 'Example reading' : 'Unavailable',
    previous: Number.isFinite(health.previous?.metrics[key]) ? number(health.previous.metrics[key]) + ' ' +
      readings[key][1] + ' · ' + dateText(health.previous.timestamp) : null,
  }));
  if (system.id === 'engine') rows.push({ label: 'Diagnostic codes', value: Array.isArray(current?.dtcs) ? current.dtcs.join(', ') || 'None in sample' : 'Unknown',
    source: Array.isArray(current?.dtcs) ? 'Example reading' : 'Unavailable' });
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
  return '<div class="report-top"><p>Look through your car’s readings and see what to ask your mechanic.</p>' +
    action('Mechanic report', 'mechanic-report', { className: 'primary', icon: 'reports' }) + '</div><div class="system-grid">' +
    systems.map(system => {
      const rows = systemRows(system, health, vehicle);
      const alert = health.alerts.find(item => item.system === system.id);
      const status = alert ? alert.severity === 'recommended' ? 'Service reminder' : alert.severity === 'critical' ? 'Critical' : 'Attention' :
        system.id === 'tires' ? (vehicle.tireCheck ? 'Last check on ' + dateText(vehicle.tireCheck.date) : 'No pressure saved') :
          rows.some(item => item.value !== 'Unknown') ? 'Available' : 'Unknown';
      return '<section class="panel system-card"><div class="card-heading"><div class="tile">' + icon(system.icon) +
        '</div><div><h2>' + system.label + '</h2><p class="' + escape(alert?.severity || 'muted') + '">' + status + '</p></div></div>' +
        readingList(rows, false) + '<button type="button" class="button secondary" data-action="system-detail" data-system="' +
        system.id + '">View ' + system.label + ' details</button>' +
        (system.id === 'tires' ? action('Log tire pressure', 'tire-pressure') : '') + '</section>';
    }).join('') + '</div>';
}

export function systemDetail(system, health, vehicle, events) {
  const alert = health.alerts.find(item => item.system === system.id);
  const brakeEvent = system.id === 'brakes' ? events.filter(item => item.type === 'brakes')
    .toReversed().sort((a, b) => (b.date || '').localeCompare(a.date || ''))[0] : null;
  const maintenanceType = system.id === 'brakes' ? 'brake-replacement' : system.id === 'tires' ? 'tire-replacement' : '';
  const replacement = maintenanceType ? latestReplacement(events, vehicle.id, maintenanceType) : null;
  const record = replacement ? '<p>Last replacement you logged · ' + escape(eventDate(replacement)) +
    (replacement.mileageKm === null ? '' : ' · ' + number(replacement.mileageKm) + ' km') + '</p>' :
    maintenanceType ? '<p>No replacement date saved yet.</p>' : '';
  const date = maintenanceType ? '' : '<p class="muted">' + (health.current ?
    'Latest example readings · ' + dateText(health.current.timestamp) : 'No readings available for this car.') + '</p>';
  return '<p>' + escape(limits[system.id]) + '</p>' + record + date + readingList(systemRows(system, health, vehicle), true) +
    (brakeEvent ? '<p>Latest inspection record · ' + escape(eventDate(brakeEvent)) + ' · ' + escape(sourceLabel(brakeEvent.source)) +
      '</p><p>' + escape(brakeEvent.notes) + '</p>' : '') +
    (alert ? '<p class="' + escape(alert.severity) + '"><strong>' + escape(alert.label) + '</strong> · ' +
      escape(alert.recommendedAction) + '</p>' : '') +
    (maintenanceType ? '<p><a href="' + careGuidance[system.id] + '" target="_blank" rel="noopener noreferrer">Care guide</a></p>' : '') +
    '<div class="dialog-actions">' + (maintenanceType ?
      '<button type="button" class="button secondary" data-action="event-create" data-type="' + maintenanceType +
      '">Log replacement</button>' : '') + (system.id === 'tires' ? action('Log tire pressure', 'tire-pressure') : '') +
    '<button type="button" class="button secondary" data-action="report-chat" data-system="' + system.id +
    '">' + icon('chat') + 'Ask Car-ing</button></div>';
}

export function mechanicReport(state, vehicle, health) {
  const events = state.events.filter(item => item.vehicleId === vehicle.id);
  const files = state.attachments.filter(item => item.vehicleId === vehicle.id);
  return [
    'CAR-ING · MECHANIC REPORT', title(vehicle), 'Odometer · ' + (vehicle.odometerKm === null ? 'Not recorded' :
      number(vehicle.odometerKm) + ' km (' + (vehicle.demoScenario === 'unknown' ? 'Reported by owner' : 'Example mileage') + ')'),
    'Assessment · ' + health.status + ' · Coverage ' + health.coverage + '/5 · Score ' + (health.score ?? 'Unknown') + (health.current ? ' (Example data)' : ''),
    health.current ? 'Latest example readings · ' + dateText(health.current.timestamp) : 'Latest readings · Not available',
    '', 'A mechanic can check the car in person to confirm its condition.',
    '', 'NEEDS ATTENTION', ...(health.alerts.length ? health.alerts.map(item =>
      item.label + ' (' + item.severity + ') · ' + item.explanation + ' · ' + item.evidence + ' · ' + item.recommendedAction) : ['No alerts in the readings shown here.']),
    '', 'SYSTEM READINGS',
    ...systems.flatMap(system => [system.label, ...systemRows(system, health, vehicle).map(item =>
      '  ' + item.label + ' · ' + item.value + ' [' + item.source + ']')]),
    '', 'DIGITAL CAR PASSPORT',
    ...(events.length ? events.map(item => (eventLabels[item.type] || item.type) + ' · ' +
      eventDate(item) + ' · ' +
      (item.mileageKm === null ? 'Unknown km' : number(item.mileageKm) + ' km') + ' · ' + sourceLabel(item.source) + ' · ' + recordNote(item)) : ['No events recorded.']),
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
