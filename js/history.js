import { eventLabels } from './reports.js';
import { fileLimits } from './file-config.js';
import { action, dateText, eventDate, empty, escape, icon, number } from './ui.js';

export function vehicleEvents(state, vehicle) {
  return state.events.filter(item => item.vehicleId === vehicle?.id).toReversed()
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export function eventSummary(event) {
  return eventDate(event) + ' · ' + (event.mileageKm === null ? 'Unknown mileage' : number(event.mileageKm) + ' km');
}

export const fileSize = bytes => bytes < 1024 ? number(bytes) + ' B' :
  bytes < 1024 * 1024 ? number(Math.round(bytes / 1024)) + ' KB' : number(Math.round(bytes / 1024 / 1024 * 10) / 10) + ' MB';

const control = (label, command, id) => '<button type="button" class="button secondary" data-action="' + command +
  '" data-id="' + escape(id) + '">' + label + '</button>';

function timelineItem(item, files) {
  const linked = files.filter(file => file.eventId === item.id);
  return '<li><div class="tile">' + icon(item.type === 'scan' ? 'activity' : 'wrench') + '</div><article><h3>' +
    escape(eventLabels[item.type] || item.type) + '</h3><p class="muted">' + escape(eventSummary(item)) +
    '</p>' + (item.notes ? '<p class="event-notes">' + escape(item.notes) + '</p>' : '') +
    '<small class="source-tag">' + escape(item.source) + '</small>' +
    (linked.length ? '<p class="muted">' + linked.map(file => escape(file.name)).join(' · ') + '</p>' : '') +
    '<div class="event-tools">' + (item.type === 'scan' ? '' : control('Edit event', 'event-edit', item.id)) +
    control('Delete event', 'event-delete', item.id) + '</div></article></li>';
}

function attachmentItem(file, events) {
  const linked = events.find(event => event.id === file.eventId);
  return '<li><div class="file-thumb tile">' + icon('file') +
    (file.mime.startsWith('image/') ? '<img hidden alt="" data-thumbnail="' + escape(file.id) + '">' : '') +
    '</div><article><h3>' + escape(file.name) + '</h3><p class="muted">' + fileSize(file.bytes) +
    ' · Added ' + dateText(file.timestamp) + '</p><p class="muted">' +
    (linked ? 'Linked to ' + escape(eventLabels[linked.type] || linked.type) : 'Unlinked') + '</p>' +
    (file.note ? '<p class="event-notes">' + escape(file.note) + '</p>' : '') +
    '<div class="event-tools">' + control('Preview', 'file-preview', file.id) +
    control('Link or add note', 'file-edit', file.id) + control('Download', 'file-download', file.id) +
    control('Delete attachment', 'file-delete', file.id) + '</div></article></li>';
}

export function historyView(state, vehicle, { filter, notice, busy } = {}) {
  const events = vehicleEvents(state, vehicle);
  const files = state.attachments.filter(item => item.vehicleId === vehicle?.id).reverse();
  if (!vehicle) return '<section class="panel">' + empty('No vehicle selected', 'Add a vehicle from Manage garage.') + '</section>';
  const filtered = events.filter(item => !filter || filter === 'all' || filter === item.type);
  const options = [['all', 'All events'], ...Object.entries(eventLabels)];
  return '<div class="passport-grid"><section class="panel history-panel" id="history-events"><div class="section-row"><h2>Digital car passport</h2>' +
    '<div class="history-filter"><label for="history-filter">Filter events</label><select id="history-filter">' +
    options.map(([value, label]) => '<option value="' + value + '"' + (value === filter ? ' selected' : '') +
      '>' + label + '</option>').join('') + '</select></div></div>' +
    (filtered.length ? '<ol class="timeline">' + filtered.map(item => timelineItem(item, files)).join('') + '</ol>' :
      empty(events.length ? 'No matching events' : 'No records yet', events.length ? 'Choose a different event type.' :
        'Confirm maintenance in Ask Car-ing or run Check My Car to start a history.')) +
    (!events.length ? '<p><a href="#home">Go to Home</a></p>' : '') + '</section>' +
    '<section class="panel history-panel"><div class="section-row"><h2>Attachments</h2></div>' +
    '<p class="local-copy">Stored on this device. Uploads are kept as files and are not read automatically.</p>' +
    '<div class="upload-label"><label for="attachment-files"><strong>Add attachments</strong></label>' +
    '<small id="attachment-limits">JPEG, PNG, WebP or PDF · ' + fileSize(fileLimits.file) + ' per file · ' + fileSize(fileLimits.total) + ' total</small></div>' +
    '<input id="attachment-files" type="file" aria-describedby="attachment-limits" multiple accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"' +
    (busy ? ' disabled' : '') + '>' +
    '<p class="settings-notice" id="attachment-status" role="status"' + (notice ? '' : ' hidden') + '>' +
    escape(notice) + '</p>' +
    (files.length ? '<ul class="timeline files">' + files.map(item => attachmentItem(item, events)).join('') + '</ul>' :
      empty('No attachments', 'Add a sample receipt or document for this vehicle.')) + '</section></div>';
}

export function eventLinkOptions(events, selectedId) {
  return '<option value="">Unlinked</option>' + events.map(event => '<option value="' +
    escape(event.id) + '"' + (event.id === selectedId ? ' selected' : '') + '>' +
    escape((eventLabels[event.type] || event.type) + ' · ' + eventSummary(event)) + '</option>').join('');
}

export function confirmContent(text, label, command, id) {
  return '<p>' + escape(text) + '</p><div class="dialog-actions">' +
    '<button type="button" class="button danger" data-action="' + command + '" data-id="' + escape(id) + '">' +
    label + '</button>' + action('Cancel', 'close') + '</div>';
}
