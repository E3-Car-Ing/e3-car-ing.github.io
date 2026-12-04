import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateAttachmentRefs, checkAttachmentHeader } from '../../js/attachments.js';
import { fileLimits } from '../../js/file-config.js';
import { seed } from '../../js/data.js';
import { validState } from '../../js/store.js';
import { engine } from '../../js/assistant.js';
import { tripsFor } from '../../js/settings.js';

const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const sample = (data, name, type) => new File([data], name, { type });

test('attachment precheck requires consistent MIME, extension and signature', async () => {
  assert.equal(await checkAttachmentHeader(sample(png, 'receipt.PNG', 'image/png')), '');
  assert.equal(await checkAttachmentHeader(sample('%PDF-1.4', 'receipt.pdf', 'application/pdf')), '');
  assert.equal(await checkAttachmentHeader(sample(new Uint8Array([255, 216, 255]), 'receipt.jpg', 'image/jpeg')), '');
  assert.equal(await checkAttachmentHeader(sample('RIFF0000WEBP', 'receipt.webp', 'image/webp')), '');
  assert.match(await checkAttachmentHeader(sample('<script>', 'invalid.png', 'image/png')), /contents/);
  assert.match(await checkAttachmentHeader(sample(png, 'wrong.jpg', 'image/png')), /extension/);
  assert.match(await checkAttachmentHeader(sample('<svg/>', 'active.svg', 'image/svg+xml')), /matching/);
  assert.match(await checkAttachmentHeader(sample('', 'empty.png', 'image/png')), /Empty/);
  assert.match(await checkAttachmentHeader(sample(png, 'too-big.png', 'image/png'), { file: 4 }), /or smaller/);
  assert.equal(fileLimits.total, 4 * fileLimits.file);
});

test('attachment references cannot attach to a foreign event', () => {
  const state = seed();
  state.attachments = [
    { id: 'image-a', vehicleId: 'demo-mazda', eventId: 'seed-oil-mazda' },
    { id: 'image-b', vehicleId: 'demo-march', eventId: 'seed-oil-mazda' },
  ];
  updateAttachmentRefs(state);
  assert.deepEqual(state.events.find(item => item.id === 'seed-oil-mazda').attachments, ['image-a']);
});

test('a corrupt blob reference cannot expose files in a different vehicle', () => {
  const state = seed();
  const values = { eventId: null, name: 'receipt.png', mime: 'image/png', bytes: 64,
    timestamp: '2026-12-01T17:00:00.000Z' };
  state.attachments = [
    { ...values, id: 'file-a', vehicleId: 'demo-mazda', blobRef: 'initial/file-a' },
    { ...values, id: 'file-b', vehicleId: 'demo-march', blobRef: 'initial/file-b' },
  ];
  assert.equal(validState(state), true);
  state.attachments[1].blobRef = 'initial/file-a';
  assert.equal(validState(state), false);
  state.attachments[1].blobRef = 'initial/file-b';
  state.attachments[1].eventId = 'seed-oil-mazda';
  assert.equal(validState(state), false);
});

test('Profile context is opt-in and stored trips never supply vehicle mileage', () => {
  const { settings, vehicles: [vehicle] } = seed();
  const reply = message => engine.reply({
    vehicleId: vehicle.id, message, context: { vehicle, settings, trips: tripsFor({ trips: true }, vehicle.id) },
  }).text;
  assert.doesNotMatch(reply('Before a road trip'), /Monterrey/);
  assert.doesNotMatch(reply('Tell me my mileage'), /54 km/);
  settings.context = true;
  settings.trips = true;
  assert.match(reply('Before a road trip'), /Monterrey/);
  assert.doesNotMatch(reply('Tell me my mileage'), /54 km/);
  assert.ok(tripsFor(settings, vehicle.id).length > 0);
  assert.deepEqual(tripsFor(settings, 'custom-vehicle'), []);
});
