import { action, dateText, empty, escape, icon, number } from './ui.js?v=20261204';

const sampleTrips = {
  'demo-mazda': [
    { date: '2026-11-28', distanceKm: 15, drivingProfile: 'Urban' },
    { date: '2026-11-29', distanceKm: 39, drivingProfile: 'Mixed' },
  ],
  'demo-march': [{ date: '2026-11-30', distanceKm: 12, drivingProfile: 'Urban' }],
  'demo-camry': [{ date: '2026-11-24', distanceKm: 27, drivingProfile: 'Mixed' }],
};

export const tripsFor = (settings, vehicleId) => settings.trips ? sampleTrips[vehicleId] || [] : [];
const useOptions = [['', 'Optional'], ['mixed', 'Mixed'], ['urban', 'Urban'], ['highway', 'Highway']];
export const drivingProfileFields = vehicle =>
  '<label>City<input name="city" maxlength="80" value="' + escape(vehicle.city) + '" placeholder="Optional"></label>' +
  '<div class="field-group"><label for="settings-driving-profile">Driving profile</label><select id="settings-driving-profile" name="drivingProfile">' +
  useOptions.map(([value, label]) => '<option value="' + value + '"' + (vehicle.drivingProfile === value ? ' selected' : '') +
    '>' + label + '</option>').join('') + '</select></div>';

function toggle(settings, id, label, description) {
  return '<label class="toggle-row"><span><strong id="label-' + id + '">' + label + '</strong><small id="help-' + id + '">' + description +
    '</small></span><input type="checkbox" aria-labelledby="label-' + id + '" aria-describedby="help-' + id +
    '" name="' + id + '" data-preference' + (settings[id] ? ' checked' : '') + '></label>';
}

export function settingsView(state, vehicle, notice) {
  const settings = state.settings;
  const trips = tripsFor(settings, vehicle?.id);
  return (notice ? '<p class="settings-notice" role="status">' + escape(notice) + '</p>' : '') +
    '<div class="settings-grid"><section class="panel settings-card"><div class="card-heading"><div class="tile">' +
    icon('car') + '</div><div><h2>Vehicle profile</h2><p>Optional context for this vehicle</p></div></div>' +
    (vehicle ? '<form id="profile-form"><div class="form-grid">' + drivingProfileFields(vehicle) +
      '</div><div class="dialog-actions"><button class="button primary">Save profile</button></div></form>' :
      empty('No vehicle selected', 'Add a vehicle to save an optional profile.')) + '</section>' +
    '<section class="panel settings-card"><div class="card-heading"><div class="tile">' + icon('shield') +
    '</div><div><h2>Privacy and context</h2><p>Optional data access</p></div></div>' +
    toggle(settings, 'context', 'Use city and driving profile in chat', 'Allows contextual replies for your selected vehicle.') +
    toggle(settings, 'trips', 'Show example trips', 'See what a trip history looks like with example trips. Car-ing doesn’t use GPS.') +
    (settings.trips ? '<div class="trip-preview"><h3>Example trips</h3>' + (trips.length ? '<ul>' +
      trips.map(trip => '<li>' + dateText(trip.date) + ' · ' + number(trip.distanceKm) + ' km · ' +
        trip.drivingProfile + '</li>').join('') + '</ul>' : '<p>No sample trips for this vehicle.</p>') + '</div>' : '') +
    '</section>' +
    '<section class="panel settings-card"><div class="card-heading"><div class="tile">' + icon('activity') +
    '</div><div><h2>Preferences</h2><p>Maintenance and assistant</p></div></div>' +
    toggle(settings, 'reminders', 'Maintenance reminders', 'Shows configured example oil reminders in Home.') +
    toggle(settings, 'animations', 'Animate assistant replies', 'Controls activity animation and progressive reply text.') +
    '<div class="preference-field"><label for="assistant-language">Assistant language</label><select id="assistant-language" name="language" data-preference>' +
    '<option value="en"' + (settings.language === 'en' ? ' selected' : '') + '>English</option>' +
    '<option value="es"' + (settings.language === 'es' ? ' selected' : '') + '>Spanish</option></select></div>' +
    '<form id="interval-form" class="preference-field"><label>Oil change reminder interval (km)<input name="interval" type="number" min="100" max="100000" required value="' +
    settings.interval + '"></label><button class="button secondary">Save interval</button></form>' +
    '</section>' +
    '<section class="panel settings-card"><div class="card-heading"><div class="tile">' + icon('download') +
    '</div><div><h2>Local data</h2><p>Stored on this device</p></div></div><p class="local-copy">' +
    'This browser stores vehicle profiles, readings, history, conversations, and preferences. Attachment files use browser file storage. Clearing this site’s data removes your changes.</p>' +
    '<dl class="data-summary"><div><dt>Vehicles</dt><dd>' + state.vehicles.length + '</dd></div><div><dt>History entries</dt><dd>' +
    state.events.length + '</dd></div><div><dt>Attachments</dt><dd>' + state.attachments.length + '</dd></div></dl>' +
    '<div class="dialog-actions">' + (vehicle ? action('Export history JSON', 'export-history', { icon: 'download' }) : '') +
    action('Restore example cars', 'reset-demo') + '</div></section></div>';
}
