import { clearBlobs, readBlob, removeBlobs, saveFiles, updateAttachmentRefs, withAttachmentLock } from './attachments.js?v=20261204e';
import { eventFields } from './chat.js?v=20261204e';
import { seed } from './data.js?v=20261204e';
import { confirmContent, eventLinkOptions, fileSize, historyView, vehicleEvents } from './history.js?v=20261204b';
import { renderPdfPreview } from './pdf-preview.js';
import { recordFields, validRecord } from './records.js?v=20261204e';
import { downloadFile, eventLabels } from './reports.js?v=20261204b';
import { settingsView } from './settings.js?v=20261204b';
import { newId, validVehicle } from './store.js?v=20261204e';
import { action, dateText, escape, title } from './ui.js?v=20261204b';

const preferenceNames = new Set(['context', 'trips', 'animations', 'reminders', 'language']);

export function createPassport({ store, dialog, modal, render, selected, onReset }) {
  let filter = 'all';
  let vehicleId;
  let noteHistory;
  let noteSettings = '';
  let busy = false;
  let clearPreview;
  let storageWarning = '';
  const thumbnails = new Set();

  function invalidatePreview() {
    clearPreview?.();
    clearPreview = undefined;
  }

  function currentState(state, vehicle) {
    if (vehicleId !== vehicle?.id) {
      vehicleId = vehicle?.id;
      filter = 'all';
      noteSettings = '';
    }
    return {
      history: () => historyView(state, vehicle, {
        filter, busy, notice: noteHistory?.id === vehicle?.id ? noteHistory?.text : '',
      }),
      settings: () => settingsView(state, vehicle, noteSettings),
    };
  }

  function afterRender(page, state) {
    for (const url of thumbnails) URL.revokeObjectURL(url);
    thumbnails.clear();
    if (page !== 'history') return;
    for (const image of document.querySelectorAll('[data-thumbnail]')) {
      const file = state.attachments.find(item => item.id === image.dataset.thumbnail && item.vehicleId === vehicleId);
      if (!file) continue;
      void readBlob(file).then(blob => {
        if (!image.isConnected || !(blob instanceof Blob)) return;
        const url = URL.createObjectURL(blob);
        thumbnails.add(url);
        image.src = url;
        image.hidden = false;
      }).catch(() => {});
    }
  }

  function showHistory(id, text) {
    noteHistory = { id, text };
    render();
  }

  function showSettings(text) {
    noteSettings = text;
    render();
  }

  async function addFiles(vehicle, files) {
    if (busy || !vehicle || !files.length) return;
    busy = true;
    noteHistory = { id: vehicle.id, text: 'Saving your receipts and documents…' };
    const picker = document.querySelector('#attachment-files');
    const status = document.querySelector('#attachment-status');
    if (picker) picker.disabled = true;
    if (status) {
      status.hidden = false;
      status.textContent = noteHistory.text;
    }
    let notice;
    try {
      const count = await saveFiles(store, vehicle.id, files);
      notice = count === 1 ? 'Attachment saved on this device.' : count + ' attachments saved on this device.';
    } catch (error) {
      notice = error.message || 'Attachments could not be saved.';
    } finally {
      busy = false;
      showHistory(vehicle.id, notice);
    }
  }

  function change(event) {
    const field = event.target;
    if (field.id === 'history-filter') {
      filter = field.value;
      render();
      return true;
    }
    if (field.id === 'attachment-files') {
      void addFiles(selected(), [...field.files]);
      return true;
    }
    if (field.hasAttribute('data-preference') && preferenceNames.has(field.name)) {
      const value = field.type === 'checkbox' ? field.checked : field.value;
      if (field.name === 'language' && !['en', 'es'].includes(value)) return true;
      const saved = store.dispatch(state => {
        state.settings[field.name] = value;
        return state;
      }, { durable: true });
      const name = field.name;
      showSettings(saved ? 'Preference saved.' : 'The browser could not save this preference.');
      document.querySelector('[data-preference][name="' + name + '"]')?.focus();
      return true;
    }
    return false;
  }

  function submit(event) {
    const form = event.target;
    const vehicle = selected();
    if (form.id === 'new-event-form') {
      event.preventDefault();
      const record = recordFields(form);
      const id = form.dataset.vehicleId;
      const error = form.querySelector('.form-error');
      if (!validRecord(record) || (record.type === 'symptom' && !record.notes)) {
        error.textContent = 'Check the date and mileage. If you noticed something, add a short note.';
        return true;
      }
      const saved = store.dispatch(state => {
        if (state.activeId !== id) return;
        state.events.push({ ...record, id: newId(), vehicleId: id, source: 'Reported', attachments: [] });
        return state;
      }, { durable: true });
      if (!saved) {
        error.textContent = 'We couldn’t save this event. Check that the right car is selected and try again.';
        return true;
      }
      filter = 'all';
      dialog.close();
      showHistory(id, 'Event added to your car’s history.');
      return true;
    }
    if (form.id === 'event-form') {
      event.preventDefault();
      const record = recordFields(form);
      if (!validRecord(record)) {
        form.querySelector('.form-error').textContent = 'Check the date and mileage.';
        return true;
      }
      const saved = store.dispatch(state => {
        const item = state.events.find(item => item.vehicleId === vehicle?.id && item.id === form.dataset.id);
        if (!item || item.type === 'scan') return;
        Object.assign(item, record, { source: 'Reported' });
        return state;
      }, { durable: true });
      if (saved) dialog.close();
      else form.querySelector('.form-error').textContent = 'The event could not be saved.';
      showHistory(vehicle?.id, saved ? 'Event updated.' : 'The event could not be saved.');
      return true;
    }
    if (form.id === 'attachment-form') {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const saved = store.dispatch(state => {
        const file = state.attachments.find(item => item.vehicleId === vehicle?.id && item.id === form.dataset.id);
        if (!file || values.note.length > 500 || (values.eventId && !state.events.some(event =>
          event.id === values.eventId && event.vehicleId === file.vehicleId))) return;
        file.eventId = values.eventId || null;
        file.note = values.note.trim();
        updateAttachmentRefs(state);
        return state;
      }, { durable: true });
      if (saved) dialog.close();
      else form.querySelector('.form-error').textContent = 'The attachment link could not be saved.';
      showHistory(vehicle?.id, saved ? 'Attachment updated.' : 'The attachment link could not be saved.');
      return true;
    }
    if (form.id === 'profile-form') {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const saved = store.dispatch(state => {
        const current = state.vehicles.find(item => item.id === vehicle?.id);
        if (!current) return;
        const profile = { ...current, city: values.city.trim(), drivingProfile: values.drivingProfile };
        if (!validVehicle(profile)) return;
        Object.assign(current, profile);
        return state;
      }, { durable: true });
      showSettings(saved ? 'Vehicle profile saved.' : 'The browser could not save this vehicle profile.');
      return true;
    }
    if (form.id === 'interval-form') {
      event.preventDefault();
      const interval = Number(new FormData(form).get('interval'));
      const saved = store.dispatch(state => {
        if (!Number.isInteger(interval) || interval < 100 || interval > 100000) return;
        state.settings.interval = interval;
        return state;
      }, { durable: true });
      showSettings(saved ? 'Oil change reminder updated.' : 'Enter an oil change interval between 100 and 100,000 km.');
      return true;
    }
    return false;
  }

  async function preview(file, trigger) {
    modal(file.name, '<p class="muted">' + fileSize(file.bytes) + ' · Added ' + dateText(file.timestamp) +
      '</p><p class="preview-status" role="status">Loading local preview…</p><div class="file-preview"></div>' +
      '<div class="dialog-actions"><button type="button" class="button secondary" data-action="file-download" data-id="' +
      escape(file.id) + '">Download</button></div>', trigger);
    const content = dialog.querySelector('.file-preview');
    const status = dialog.querySelector('.preview-status');
    const controller = new AbortController();
    let blobUrl;
    clearPreview = () => {
      controller.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    try {
      const blob = await readBlob(file);
      if (!dialog.open || !content.isConnected || controller.signal.aborted) return;
      if (!(blob instanceof Blob) || blob.type !== file.mime) throw new Error('Missing attachment');
      if (file.mime === 'application/pdf') {
        const canvas = document.createElement('canvas');
        canvas.setAttribute('aria-label', 'First page of the PDF');
        content.append(canvas);
        const pages = await renderPdfPreview(blob, canvas, controller.signal);
        if (!controller.signal.aborted) status.textContent = 'First page of ' + pages + ' · Local preview';
      } else {
        const image = document.createElement('img');
        image.alt = file.name;
        blobUrl = URL.createObjectURL(blob);
        image.src = blobUrl;
        await image.decode();
        if (controller.signal.aborted) return;
        content.append(image);
        status.textContent = 'Local image preview';
      }
    } catch {
      if (controller.signal.aborted) return;
      content.replaceChildren();
      status.textContent = 'Preview unavailable. The original file may still be available for download.';
    }
  }

  async function download(file) {
    try {
      const blob = await readBlob(file);
      if (!(blob instanceof Blob) || selected()?.id !== file.vehicleId || !store.getState().attachments.some(item =>
        item.id === file.id && item.vehicleId === file.vehicleId && item.blobRef === file.blobRef)) {
        throw new Error('Missing attachment');
      }
      downloadFile(blob, file.mime, file.name);
    } catch {
      showHistory(file.vehicleId, 'The attachment could not be downloaded from this browser.');
    }
  }

  async function cleanup(files, id) {
    try {
      await removeBlobs(files);
      return true;
    } catch {
      storageWarning = 'The attachment reference was removed. The browser could not clear the stored file. You can retry cleanup with Restore starter garage.';
      if (selected()?.id === id) showHistory(id, storageWarning);
      else render();
      return false;
    }
  }

  async function removeFile(file) {
    const saved = store.dispatch(state => {
      state.attachments = state.attachments.filter(item => item.id !== file.id || item.vehicleId !== file.vehicleId);
      updateAttachmentRefs(state);
      return state;
    }, { durable: true });
    dialog.close();
    if (!saved) showHistory(file.vehicleId, 'The browser could not remove this attachment.');
    else if (await cleanup([file], file.vehicleId)) showHistory(file.vehicleId, 'Attachment deleted.');
  }

  async function resetDemo() {
    if (busy) {
      showSettings('Wait for the attachment operation to finish before resetting.');
      return;
    }
    busy = true;
    try {
      await withAttachmentLock(async () => {
        const generation = newId();
        if (!store.dispatch(() => ({ ...seed(), generation }), { durable: true })) {
          showSettings('The browser could not reset local data.');
          return;
        }
        onReset();
        dialog.close();
        try {
          await clearBlobs(generation);
          storageWarning = '';
          showSettings('Starter garage restored. Local attachment files were cleared.');
        } catch {
          showSettings('Starter garage restored. The browser could not clear the stored attachment files.');
        }
      });
    } catch {
      showSettings('The browser could not reset local data.');
    } finally {
      busy = false;
      render();
    }
  }

  function click(button) {
    const command = button.dataset.action;
    if (!/^(event-|file-|export-history$|reset-)/.test(command)) return false;
    const vehicle = selected();
    const state = store.getState();
    const { id } = button.dataset;
    const events = vehicleEvents(state, vehicle);
    const event = events.find(item => item.id === id);
    const file = state.attachments.find(item => item.id === id && item.vehicleId === vehicle?.id);
    switch (command) {
      case 'event-create':
        if (vehicle) modal('Add an event', '<p>' + escape(title(vehicle)) + '</p><form id="new-event-form" data-vehicle-id="' +
          escape(vehicle.id) + '">' + eventFields({ type: button.dataset.type || 'service' }) +
          '<div class="dialog-actions"><button class="button primary">Save event</button>' +
          action('Cancel', 'close') + '</div></form>', button);
        break;
      case 'event-edit':
        if (event && event.type !== 'scan') modal('Edit event', '<form id="event-form" data-id="' + escape(event.id) +
          '">' + eventFields(event) + '<div class="dialog-actions"><button class="button primary">Save event</button>' +
          action('Cancel', 'close') + '</div></form>', button);
        break;
      case 'event-delete':
        if (event) modal('Delete event', confirmContent('Delete this history event? Linked files will remain as unlinked attachments.',
          'Delete', 'event-delete-confirm', id), button);
        break;
      case 'event-delete-confirm':
        if (event) {
          const saved = store.dispatch(next => {
            next.events = next.events.filter(item => item.id !== id || item.vehicleId !== vehicle.id);
            for (const item of next.attachments) if (item.vehicleId === vehicle.id && item.eventId === id) item.eventId = null;
            updateAttachmentRefs(next);
            return next;
          }, { durable: true });
          dialog.close();
          showHistory(vehicle.id, saved ? 'Event deleted.' : 'The browser could not delete this event.');
        }
        break;
      case 'file-preview': if (file) void preview(file, button); break;
      case 'file-download': if (file) void download(file); break;
      case 'file-edit':
        if (file) modal('Link attachment', '<form id="attachment-form" data-id="' + escape(id) +
          '"><div class="notes-label"><label for="linked-event">Linked event</label><select id="linked-event" name="eventId">' +
          eventLinkOptions(events, file.eventId) + '</select></div><label class="notes-label">Attachment note' +
          '<textarea rows="3" name="note" maxlength="500">' + escape(file.note) +
          '</textarea></label><p class="form-error" role="alert"></p><div class="dialog-actions">' +
          '<button class="button primary">Save attachment</button>' + action('Cancel', 'close') + '</div></form>', button);
        break;
      case 'file-delete':
        if (file) modal('Delete attachment', confirmContent('Delete ' + file.name + ' from this browser?',
          'Delete', 'file-delete-confirm', id), button);
        break;
      case 'file-delete-confirm': if (file) void removeFile(file); break;
      case 'export-history':
        if (vehicle) downloadFile(JSON.stringify({
          version: 1, exportedAt: new Date().toISOString(), vehicle: title(vehicle), odometerKm: vehicle.odometerKm,
          events, attachments: state.attachments.filter(item => item.vehicleId === vehicle.id)
            .map(({ blobRef, ...item }) => item),
        }, null, 2), 'application/json;charset=utf-8', 'Car-ing-history.json');
        break;
      case 'reset-demo':
        modal('Restore starter garage', confirmContent('Restore the starter garage? This clears the changes, messages, settings and files saved on this device.',
          'Reset', 'reset-confirm', ''), button);
        break;
      case 'reset-confirm': void resetDemo(); break;
    }
    return true;
  }

  return { currentState, afterRender, change, submit, click, invalidatePreview, cleanup, warning: () => storageWarning };
}
