import { eventLabels } from './reports.js?v=20261204b';
import { fileLimits } from './file-config.js';
import { action, dateText, eventDate, empty, escape, icon, number, sourceLabel, recordNote } from './ui.js?v=20261204b';

export function vehicleEvents(state, vehicle) {
  return state.events.filter(item => item.vehicleId === vehicle?.id).toReversed()
    .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}

export function eventSummary(event) {
  return [event.date || event.dateLabel || event.datePrecision === 'approximate' ? eventDate(event) : '',
    event.mileageKm === null ? '' : number(event.mileageKm) + ' km', sourceLabel(event.source)].filter(Boolean).join(' · ');
}

export const fileSize = bytes => bytes < 1024 ? number(bytes) + ' B' :
  bytes < 1024 * 1024 ? number(Math.round(bytes / 1024)) + ' KB' : number(Math.round(bytes / 1024 / 1024 * 10) / 10) + ' MB';

const control = (label, command, id) => '<button type="button" class="button secondary" data-action="' + command +
  '" data-id="' + escape(id) + '">' + label + '</button>';

function timelineItem(item, files) {
  const linked = files.filter(file => file.eventId === item.id);
  return '<li><article><h3>' + escape(eventLabels[item.type] || item.type) +
    '</h3><p class="muted">' + escape(eventSummary(item)) + '</p>' +
    (linked.length ? '<p class="muted">' + linked.map(file => escape(file.name)).join(' · ') + '</p>' : '') +
    '<details class="event-details"><summary>Event details</summary>' +
    (item.notes ? '<p class="event-notes">' + escape(recordNote(item)) + '</p>' : '') +
    '<div class="event-tools">' + (item.type === 'scan' ? '' : control('Edit event', 'event-edit', item.id)) +
    control('Delete event', 'event-delete', item.id) + '</div></details></article></li>';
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
  if (!vehicle) return '<section class="panel"><h1>Digital Car Passport</h1>' +
    empty('Add a car to get started', 'Use Manage garage to keep records for your car.') + '</section>';
  const filtered = events.filter(item => !filter || filter === 'all' || filter === item.type);
  const options = [['all', 'All events'], ...Object.entries(eventLabels)];
  return '<div class="passport-grid"><section class="panel history-panel" id="history-events"><div class="passport-heading">' +
    '<div><h1>Digital Car Passport</h1><p class="muted">Maintenance history and documents</p></div>' +
    action('Event', 'event-create', { icon: 'plus', className: 'passport-action', id: 'add-history-event' }) + '</div>' +
    (events.length ? '<div class="history-filter"><label for="history-filter">Filter events</label><select id="history-filter">' +
    options.map(([value, label]) => '<option value="' + value + '"' + (value === filter ? ' selected' : '') +
      '>' + label + '</option>').join('') + '</select></div>' : '') +
    (filtered.length ? '<ol class="timeline service-timeline">' + filtered.map(item => timelineItem(item, files)).join('') + '</ol>' :
      empty(events.length ? 'No matching events' : 'No records yet', events.length ? 'Choose a different event type.' :
        'Tap Event to add your first service or note.')) + '</section>' +
    '<section class="panel history-panel receipt-panel"><h2>Receipts &amp; documents</h2>' +
    (files.length ? '<ul class="timeline files">' + files.map(item => attachmentItem(item, events)).join('') + '</ul>' :
      '<div class="receipt-empty">' + icon('file') + '<p>No receipt<br>uploaded yet</p></div>') +
    '<label class="receipt-upload passport-action" for="attachment-files">' +
    '<input id="attachment-files" type="file" aria-describedby="attachment-limits attachment-privacy" multiple ' +
    'accept="image/jpeg,image/png,image/webp,application/pdf,.jpg,.jpeg,.png,.webp,.pdf"' +
    (busy ? ' disabled' : '') + '>' + icon('plus') +
    '<span>' + (busy ? 'Saving your files…' : 'Upload receipt or document') + '</span></label>' +
    '<p class="local-copy" id="attachment-privacy">Your photos and documents stay on this device.</p>' +
    '<small id="attachment-limits">JPEG, PNG, WebP or PDF · ' + fileSize(fileLimits.file) + ' each · ' + fileSize(fileLimits.total) + ' total</small>' +
    '<p class="settings-notice" id="attachment-status" role="status"' + (notice ? '' : ' hidden') + '>' +
    escape(notice) + '</p></section></div>';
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
