import { newId } from './store.js?v=20261204d';
import { attachmentGeneration, databaseName, fileLimits } from './file-config.js';
import { inspectPdf } from './pdf-preview.js';

const MiB = 1024 * 1024;
const objectStore = 'files';
const formats = {
  'image/jpeg': { extension: /\.jpe?g$/i, matches: b => b[0] === 255 && b[1] === 216 && b[2] === 255 },
  'image/png': { extension: /\.png$/i, matches: b => [137,80,78,71,13,10,26,10].every((value, i) => b[i] === value) },
  'image/webp': { extension: /\.webp$/i, matches: b => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP' },
  'application/pdf': { extension: /\.pdf$/i, matches: b => ascii(b, 0, 5) === '%PDF-' },
};
const ascii = (bytes, start, end) => String.fromCharCode(...bytes.slice(start, end));

export async function checkAttachmentHeader(file, limits = fileLimits) {
  if (!file || typeof file.name !== 'string' || !file.name.trim() || file.name.length > 255 ||
      /[\u0000-\u001f\u007f]/.test(file.name)) return 'Choose a file with a valid name.';
  if (file.size > limits.file) return 'Each file must be ' + limits.file / MiB + ' MB or smaller.';
  if (file.size === 0) return 'Empty files cannot be saved.';
  const format = Object.hasOwn(formats, file.type) ? formats[file.type] : null;
  if (!format || !format.extension.test(file.name)) return 'Choose a JPEG, PNG, WebP, or PDF with the matching file extension.';
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  return format.matches(header) ? '' : 'The file contents do not match its declared format.';
}

async function validateAttachment(file, limits) {
  const warning = await checkAttachmentHeader(file, limits);
  if (warning) return warning;
  try {
    if (file.type === 'application/pdf') await inspectPdf(file);
    else {
      const image = await createImageBitmap(file);
      const pixels = image.width * image.height;
      image.close();
      if (pixels > 24000000) return 'Choose an image smaller than 24 megapixels.';
    }
  } catch {
    return 'The attachment could not be opened as a complete image or PDF.';
  }
  return '';
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(objectStore);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('Attachment storage is blocked by another tab.'));
    };
  });
}

async function transaction(mode, callback) {
  const db = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(objectStore, mode);
      tx.onabort = () => reject(tx.error || Error('Attachment transaction canceled.'));
      tx.onerror = () => reject(tx.error || Error('Attachment transaction could not finish.'));
      const request = callback(tx.objectStore(objectStore));
      tx.oncomplete = () => resolve(request?.result);
    });
  } finally {
    db.close();
  }
}

export function readBlob(file) {
  return transaction('readonly', object => object.get(file.blobRef));
}

export async function removeBlobs(files) {
  if (files.length === 0) return;
  await transaction('readwrite', object => {
    for (const file of files) object.delete(file.blobRef);
  });
}

export function clearBlobs(currentGeneration) {
  return transaction('readwrite', object => {
    const cursor = object.openKeyCursor();
    cursor.onsuccess = () => {
      const entry = cursor.result;
      if (!entry) return;
      if (!String(entry.primaryKey).startsWith(currentGeneration + '/')) object.delete(entry.primaryKey);
      entry.continue();
    };
  });
}

export function withAttachmentLock(task) {
  return navigator.locks ? navigator.locks.request(databaseName, task) : task();
}

export function updateAttachmentRefs(state) {
  for (const event of state.events) event.attachments = state.attachments.filter(file =>
    file.vehicleId === event.vehicleId && file.eventId === event.id).map(file => file.id);
}

export function saveFiles(store, vehicleId, files, limits = fileLimits) {
  store.refresh();
  const generation = attachmentGeneration(store.getState());
  return withAttachmentLock(() => saveBatch(store, vehicleId, files, limits, generation));
}

async function saveBatch(store, vehicleId, files, limits, generation) {
  if (!files.length) return 0;
  store.refresh();
  const resetText = 'The starter garage was restored. Pick the files again for the car you want.';
  if (attachmentGeneration(store.getState()) !== generation) throw new Error(resetText);
  for (const file of files) {
    const error = await validateAttachment(file, limits);
    if (error) throw new Error(error + ' (' + file.name + ')');
  }
  const addedBytes = files.reduce((total, item) => total + item.size, 0);
  const inUse = state => state.attachments.reduce((total, item) => total + item.bytes, 0);
  const limitText = 'Attachments cannot exceed ' + limits.total / MiB + ' MB across the garage.';
  if (inUse(store.getState()) + addedBytes > limits.total) throw new Error(limitText);
  const timestamp = new Date().toISOString();
  const entries = files.map(file => {
    const id = newId();
    const metadata = { id, vehicleId, eventId: null, name: file.name, mime: file.type,
      bytes: file.size, blobRef: generation + '/' + id, timestamp, note: '' };
    return { metadata, data: file.slice(0, file.size, file.type) };
  });
  const metadata = entries.map(item => item.metadata);
  try {
    await transaction('readwrite', object => {
      for (const entry of entries) object.add(entry.data, entry.metadata.blobRef);
    });
  } catch {
    throw new Error('Attachment storage is unavailable. No files were added.');
  }
  let error = 'The attachment list could not be saved locally.';
  const saved = store.dispatch(state => {
    if (attachmentGeneration(state) !== generation) {
      error = resetText;
      return;
    }
    if (!state.vehicles.some(vehicle => vehicle.id === vehicleId)) {
      error = 'The original vehicle is no longer in the garage.';
      return;
    }
    if (inUse(state) + addedBytes > limits.total) {
      error = limitText;
      return;
    }
    state.attachments.push(...metadata);
    return state;
  }, { durable: true });
  if (!saved) {
    try { await removeBlobs(metadata); }
    catch { throw new Error(error + ' The browser could not clean up the temporary files.'); }
    throw new Error(error);
  }
  return entries.length;
}
