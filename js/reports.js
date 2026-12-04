import { systems, readings } from './health.js?v=20261204b';
import { action, dateText, eventDate, empty, escape, icon, number, title, sourceLabel, recordNote } from './ui.js?v=20261204b';
import { careGuidance, latestReplacement, pressureLevel, replacementUsage, tirePositions } from './care.js?v=20261204b';

export const eventLabels = {
  oil: 'Oil change', coolant: 'Coolant top-up', brakes: 'Brake inspection',
  scan: 'Car check', tire: 'Tire service', symptom: 'Reported symptom', service: 'Maintenance',
  'brake-replacement': 'Brake pads replaced', 'tire-replacement': 'Tires replaced',
};

const limits = {
  engine: 'If your check engine light is on, a mechanic can help even when no code is listed here.',
  cooling: 'This shows temperature when a reading is available. It doesn’t tell you how much coolant is in the car.',
  battery: 'Battery voltage changes depending on how you measured it. If your car often struggles to start, have the battery checked.',
  brakes: 'Time since replacement alone can’t tell you how long the pads have left. Wear depends on how you drive and the thickness a mechanic measures.',
  tires: 'Check pressure and inspect the tread and sidewalls every month and before long trips. Measure when the tires are cold and use the pressure shown on the driver’s door label.',
  service: 'You can update your odometer in Manage garage and change the oil reminder interval in Settings.',
};

const odometerSource = vehicle => vehicle.odometerReported || vehicle.demoScenario === 'unknown' ? 'Reported by owner' : 'Preloaded mileage';

function reviewInterval(plan) {
  if (!plan) return '';
  const { distanceKm, months } = plan;
  const time = months > 0 && months % 12 === 0 ? months / 12 + (months === 12 ? ' year' : ' years') :
    months > 0 ? months + (months === 1 ? ' month' : ' months') : '';
  return [distanceKm ? number(distanceKm) + ' km' : '', time].filter(Boolean).join(' or ');
}

function replacementRows(vehicle, events, type) {
  const replacement = latestReplacement(events, vehicle.id, type);
  const { distanceKm, months } = replacementUsage(vehicle, replacement);
  const plan = vehicle.carePlans?.[type];
  const interval = reviewInterval(plan);
  const due = (plan?.distanceKm != null && distanceKm != null && distanceKm >= plan.distanceKm) ||
    (plan?.months != null && months != null && months >= plan.months);
  const elapsed = months === null ? 'Check soon' : months === 0 ? 'Less than a month' :
    (replacement.datePrecision === 'approximate' ? 'About ' : '') + months + (months === 1 ? ' month' : ' months');
  return [
    { label: 'Last replacement', value: replacement ? eventDate(replacement) : 'Check soon',
      source: replacement?.mileageKm != null ? number(replacement.mileageKm) + ' km at replacement' : 'Add the replacement date and odometer from your receipt' },
    { label: 'Time since replacement', value: elapsed, source: months === null ? 'Log the replacement date' : 'From the date you logged' },
    { label: 'Distance since replacement', value: distanceKm === null ? 'Check soon' : number(distanceKm) + ' km',
      source: distanceKm === null ? 'Enter the odometer at replacement and today’s reading to compare them' : 'From your odometer readings' },
    { label: 'Your review reminder', value: interval || 'Not set',
      source: due ? 'Check soon · Your reminder is due' : interval ? 'Uses the interval you entered' : 'Set a time or distance from your manual or mechanic' },
  ];
}

export function systemRows(system, health, vehicle) {
  const current = health.current;
  if (system.id === 'service') {
    const { remaining, interval, last } = health.service;
    return [
      { label: 'Odometer', value: vehicle.odometerKm === null ? 'Check soon' : number(vehicle.odometerKm) + ' km',
        source: vehicle.odometerKm === null ? 'Not recorded' : odometerSource(vehicle) },
      { label: 'Last oil service', value: last ? eventDate(last) : 'Check soon', source: last ? sourceLabel(last.source) : 'Unavailable' },
      { label: 'Next oil interval', value: remaining === null ? 'Check soon' : remaining > 0 ?
        number(remaining) + ' km remaining' : 'Reminder due', source: 'Estimated · ' + number(interval) + ' km reminder' },
    ];
  }
  if (system.id === 'brakes') return [{ label: 'Brake pad life left', value: 'Check soon', source: 'Needs a pad thickness measurement' }];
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
    label: readings[key][0], value: Number.isFinite(current?.metrics[key]) ? number(current.metrics[key]) + ' ' + readings[key][1] : 'Check soon',
    source: Number.isFinite(current?.metrics[key]) ? 'Preloaded reading' : 'Unavailable',
    previous: Number.isFinite(health.previous?.metrics[key]) ? number(health.previous.metrics[key]) + ' ' +
      readings[key][1] + ' · ' + dateText(health.previous.timestamp) : null,
  }));
  if (system.id === 'engine') rows.push({ label: 'Diagnostic codes', value: Array.isArray(current?.dtcs) ? current.dtcs.join(', ') || 'None listed' : 'Check soon',
    source: Array.isArray(current?.dtcs) ? 'Preloaded reading' : 'Unavailable' });
  if (system.id === 'cooling') rows.push({ label: 'Coolant level', value: 'Check soon', source: 'Unavailable' });
  return rows;
}

function readingList(rows, trend) {
  return '<dl class="readings">' + rows.map(item => '<div><dt>' + escape(item.label) + '</dt><dd><strong>' +
    escape(item.value) + '</strong><small>' + escape(item.source) + '</small>' +
    (trend && item.previous ? '<small>Earlier comparison: ' + escape(item.previous) + '</small>' : '') +
    '</dd></div>').join('') + '</dl>';
}

export function reportsView(vehicle, health, events = []) {
  if (!vehicle) return '<section class="panel">' + empty('No vehicle selected', 'Add a vehicle from Manage garage.') + '</section>';
  return '<div class="report-top"><p>Look through your records and see what to ask your mechanic.' +
    (health.current ? ' Preloaded figures are fictional. Car-ing does not connect to your car’s sensors.' : '') + '</p>' +
    action('Mechanic report', 'mechanic-report', { className: 'primary', icon: 'reports' }) + '</div><div class="system-grid">' +
    systems.map(system => {
      const rows = systemRows(system, health, vehicle);
      const alert = health.alerts.find(item => item.system === system.id);
      const type = system.id === 'brakes' ? 'brake-replacement' : system.id === 'tires' ? 'tire-replacement' : '';
      const replacement = type ? latestReplacement(events, vehicle.id, type) : null;
      const status = alert ? alert.severity === 'recommended' ? 'Service reminder' : alert.severity === 'critical' ? 'Critical' : 'Attention' :
        system.id === 'tires' ? (vehicle.tireCheck ? 'Last check on ' + dateText(vehicle.tireCheck.date) : 'No pressure saved') :
          rows.some(item => item.value !== 'Check soon') ? 'Available' : 'Check soon';
      return '<section class="panel system-card"><div class="card-heading"><div class="tile">' + icon(system.icon) +
        '</div><div><h2>' + system.label + '</h2><p class="' + escape(alert?.severity || 'muted') + '">' + status + '</p></div></div>' +
        (replacement?.date ? '<p class="muted">Replaced ' + escape(eventDate(replacement)) + '</p>' : '') +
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
  const record = maintenanceType ? readingList(replacementRows(vehicle, events, maintenanceType), false) : '';
  const date = maintenanceType ? '' : '<p class="muted">' + (health.current ?
    'Latest preloaded readings · ' + dateText(health.current.timestamp) : 'No readings available for this car.') + '</p>';
  return '<p>' + escape(limits[system.id]) + '</p>' + record + date + readingList(systemRows(system, health, vehicle), true) +
    (brakeEvent ? '<p>Latest inspection record · ' + escape(eventDate(brakeEvent)) + ' · ' + escape(sourceLabel(brakeEvent.source)) +
      '</p><p>' + escape(recordNote(brakeEvent)) + '</p>' : '') +
    (alert ? '<p class="' + escape(alert.severity) + '"><strong>' + escape(alert.label) + '</strong> · ' +
      escape(alert.recommendedAction) + '</p>' : '') +
    (maintenanceType ? '<p><a href="' + careGuidance[system.id] + '" target="_blank" rel="noopener noreferrer">Care guide</a></p>' : '') +
    '<div class="dialog-actions">' + (maintenanceType ?
      '<button type="button" class="button secondary" data-action="event-create" data-type="' + maintenanceType +
      '">Log replacement</button><button type="button" class="button secondary" data-action="care-plan" data-type="' +
      maintenanceType + '">Set reminder or odometer</button>' : '') + (system.id === 'tires' ? action('Log tire pressure', 'tire-pressure') : '') +
    '<button type="button" class="button secondary" data-action="report-chat" data-system="' + system.id +
    '">' + icon('chat') + 'Ask Car-ing</button></div>';
}

export function mechanicReport(state, vehicle, health) {
  const events = state.events.filter(item => item.vehicleId === vehicle.id);
  const files = state.attachments.filter(item => item.vehicleId === vehicle.id);
  return [
    'CAR-ING · MECHANIC REPORT', title(vehicle), 'Odometer · ' + (vehicle.odometerKm === null ? 'Not recorded' :
      number(vehicle.odometerKm) + ' km (' + odometerSource(vehicle) + ')'),
    'Assessment · ' + health.status + ' · Coverage ' + health.coverage + '/5 · Score ' + (health.score ?? 'Check soon') + (health.current ? ' (Preloaded data)' : ''),
    health.current ? 'Latest preloaded readings · ' + dateText(health.current.timestamp) : 'Latest readings · Not available',
    ...(health.current ? ['Preloaded figures are fictional. Car-ing does not connect to vehicle sensors.'] : []),
    '', 'A mechanic can check the car in person to confirm its condition.',
    '', 'NEEDS ATTENTION', ...(health.alerts.length ? health.alerts.map(item =>
      item.label + ' (' + item.severity + ') · ' + item.explanation + ' · ' + item.evidence + ' · ' + item.recommendedAction) : ['No alerts in the readings shown here.']),
    '', 'SYSTEM READINGS',
    ...systems.flatMap(system => [system.label, ...systemRows(system, health, vehicle).map(item =>
      '  ' + item.label + ' · ' + item.value + ' [' + item.source + ']')]),
    '', 'REPLACEMENT TRACKING', ...['tire-replacement', 'brake-replacement'].flatMap(type =>
      [eventLabels[type], ...replacementRows(vehicle, events, type).map(item =>
        '  ' + item.label + ' · ' + item.value + ' [' + item.source + ']')]),
    '', 'DIGITAL CAR PASSPORT',
    ...(events.length ? events.map(item => (eventLabels[item.type] || item.type) + ' · ' +
      eventDate(item) + ' · ' +
      (item.mileageKm === null ? 'Mileage · Check soon' : number(item.mileageKm) + ' km') + ' · ' + sourceLabel(item.source) + ' · ' + recordNote(item)) : ['No events recorded.']),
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
