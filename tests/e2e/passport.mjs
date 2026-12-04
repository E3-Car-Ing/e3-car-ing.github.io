import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { serve } from '../../server.mjs';
import { expectNoRuntimeIssues, launchEdge, loadPlaywright, openIsolatedPage } from './playwright-support.mjs';

const { chromium } = await loadPlaywright();
const server = serve();
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolve);
});
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const edge = await launchEdge({ chromium });
const results = [];
const png1x1 = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4AWP8DwQMQMDEAAUAPfgEADYYS7QAAAAASUVORK5CYII=', 'base64');
function makePdf() {
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 72 72] /Resources << >> >>\nendobj\n',
  ];
  let document = '%PDF-1.4\n';
  const offsets = [0];
  for (const object of objects) {
    offsets.push(Buffer.byteLength(document));
    document += object;
  }
  const xrefOffset = Buffer.byteLength(document);
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n` +
    offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('') +
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(document, 'ascii');
}
const pdf = makePdf();

async function scenario(name, body) {
  if (process.env.PASSPORT_SCENARIO && !name.toLowerCase().includes(process.env.PASSPORT_SCENARIO.toLowerCase())) return;
  const run = await openIsolatedPage(edge.browser, baseUrl, { width: 1280, height: 900 });
  try {
    await run.page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
    run.page.setDefaultTimeout(8000);
    await body(run.page);
    await expectNoRuntimeIssues(name, run);
    results.push({ name, passed: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, passed: false });
    console.error(`FAIL ${name}\n${error.stack ?? error}\nUI: ${(await run.page.locator('#app').innerText().catch(() => '')).slice(0, 1600)}`);
  } finally {
    await run.context.close();
  }
}

async function persistFixture(page) {
  const vehicle = page.getByLabel('Vehicle', { exact: true });
  await vehicle.selectOption('demo-march');
  await vehicle.selectOption('demo-mazda');
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem('car-ing:v1'));
    state.events = state.events.filter(item => item.vehicleId !== 'demo-mazda');
    state.events.push(
      { id: 'qa-fixture-oil', vehicleId: 'demo-mazda', type: 'oil', date: '2026-10-10', datePrecision: 'day', mileageKm: 60000, notes: 'Synthetic oil service fixture.', source: 'Reported', attachments: [] },
      { id: 'qa-fixture-brakes', vehicleId: 'demo-mazda', type: 'brakes', date: '2026-10-15', datePrecision: 'day', mileageKm: 60500, notes: 'Synthetic brake inspection fixture.', source: 'Reported', attachments: [] },
    );
    localStorage.setItem('car-ing:v1', JSON.stringify(state));
  });
  await page.reload();
}

async function stateOf(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('car-ing:v1')));
}

async function injectPngFiles(page, count, size, prefix) {
  await page.evaluate(({ count, size, prefix, header }) => {
    const transfer = new DataTransfer();
    for (let index = 1; index <= count; index++) {
      const bytes = new Uint8Array(size);
      bytes.set(header);
      transfer.items.add(new File([bytes], `${prefix}-${index}.png`, { type: 'image/png' }));
    }
    const input = document.querySelector('#attachment-files');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { count, size, prefix, header: [...png1x1] });
}

async function indexedDbAttachmentCount(page) {
  return page.evaluate(async () => {
    const databases = await indexedDB.databases();
    let count = 0;
    for (const databaseInfo of databases) {
      const database = await new Promise((resolve, reject) => {
        const request = indexedDB.open(databaseInfo.name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const stores = [...database.objectStoreNames];
      const attachmentStore = stores.find(name => /attachment|blob|^files$/i.test(name));
      if (attachmentStore) {
        count += await new Promise((resolve, reject) => {
          const request = database.transaction(attachmentStore).objectStore(attachmentStore).count();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      }
      database.close();
    }
    return count;
  });
}

try {
  const { browser } = edge;
  await scenario('Add Event saves a service from the passport', async page => {
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await page.getByRole('button', { name: 'Event', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Add an event' });
    await editor.getByLabel('Notes', { exact: true }).fill('Replaced the air filter.');
    await editor.getByRole('button', { name: 'Save event', exact: true }).click();
    await page.getByText('Event added to your car’s history.', { exact: true }).waitFor();
    await page.reload();
    assert.equal((await stateOf(page)).events.find(item => item.notes === 'Replaced the air filter.')?.vehicleId, 'demo-mazda');
  });
  await scenario('History filters, edits, deletes with confirmation, and isolates vehicles', async page => {
    await persistFixture(page);
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await page.getByRole('heading', { level: 1, name: 'Digital Car Passport', exact: true }).waitFor();
    await page.getByLabel('Filter events', { exact: true }).selectOption('oil');
    await page.getByRole('heading', { name: 'Oil change', exact: true }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Brake inspection', exact: true }).count(), 0);
    const oilEvent = page.getByRole('heading', { name: 'Oil change', exact: true }).locator('xpath=ancestor::li').first();
    await oilEvent.getByText('Event details', { exact: true }).click();
    await oilEvent.getByRole('button', { name: 'Edit event', exact: true }).click();
    const editDialog = page.getByRole('dialog', { name: 'Edit event' });
    await editDialog.waitFor();
    await editDialog.getByLabel('Notes', { exact: true }).fill('Edited synthetic oil service note.');
    await editDialog.getByRole('button', { name: /Save|Update event/ }).click();
    await oilEvent.getByText('Event details', { exact: true }).click();
    await page.getByText('Edited synthetic oil service note.', { exact: true }).waitFor();
    assert.equal((await stateOf(page)).events.find(item => item.id === 'qa-fixture-oil').notes, 'Edited synthetic oil service note.');

    await oilEvent.getByRole('button', { name: 'Delete event', exact: true }).click();
    const deleteDialog = page.getByRole('dialog');
    await deleteDialog.waitFor();
    await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click();
    assert.equal((await stateOf(page)).events.some(item => item.id === 'qa-fixture-oil'), false, 'Deletion was not persisted');

    await page.getByLabel('Vehicle', { exact: true }).selectOption('demo-march');
    await page.getByText('No records yet', { exact: true }).waitFor();
    await page.getByLabel('Vehicle', { exact: true }).selectOption('demo-mazda');
    await page.reload();
    await page.getByRole('heading', { name: 'Brake inspection', exact: true }).waitFor();
  });

  await scenario('Attachments accumulate across batches, persist, link, preview, download and delete', async page => {
    await persistFixture(page);
    await page.getByRole('link', { name: 'History', exact: true }).click();
    const picker = page.getByLabel('Upload receipt or document', { exact: true });
    await picker.setInputFiles({ name: 'receipt-first.png', mimeType: 'image/png', buffer: png1x1 });
    await page.getByText('receipt-first.png', { exact: true }).waitFor();
    assert.equal(await indexedDbAttachmentCount(page), 1, 'First attachment blob was not stored in IndexedDB');

    await page.reload();
    await page.getByText('receipt-first.png', { exact: true }).waitFor();
    await picker.setInputFiles({ name: 'service-second.pdf', mimeType: 'application/pdf', buffer: pdf });
    await page.getByText('service-second.pdf', { exact: true }).waitFor();
    let state = await stateOf(page);
    assert.deepEqual(state.attachments.map(item => item.name).sort(), ['receipt-first.png', 'service-second.pdf']);
    assert.equal(await indexedDbAttachmentCount(page), 2, 'Second batch replaced the first blob');

    const pngItem = page.getByRole('heading', { name: 'receipt-first.png', exact: true }).locator('xpath=ancestor::li');
    await pngItem.getByRole('button', { name: 'Preview', exact: true }).click();
    const preview = page.getByRole('dialog');
    await preview.locator('img').waitFor();
    assert.equal(await preview.locator('img').count(), 1, 'Image preview did not render safely');
    await page.keyboard.press('Escape');
    const pdfItem = page.getByRole('heading', { name: 'service-second.pdf', exact: true }).locator('xpath=ancestor::li');
    await pdfItem.getByRole('button', { name: 'Preview', exact: true }).click();
    const pdfPreview = page.getByRole('dialog');
    await pdfPreview.locator('canvas[aria-label="First page of the PDF"]').waitFor();
    await pdfPreview.getByRole('status').filter({ hasText: 'First page of 1' }).waitFor();
    await page.keyboard.press('Escape');

    await pngItem.getByRole('button', { name: 'Link or add note', exact: true }).click();
    const linkDialog = page.getByRole('dialog', { name: 'Link attachment' });
    await linkDialog.waitFor();
    await linkDialog.getByLabel('Linked event', { exact: true }).selectOption('qa-fixture-brakes');
    await linkDialog.getByLabel('Attachment note', { exact: true }).fill('Synthetic receipt linked for QA.');
    await linkDialog.getByRole('button', { name: 'Save attachment', exact: true }).click();
    state = await stateOf(page);
    const linked = state.attachments.find(item => item.name === 'receipt-first.png');
    assert.equal(linked.eventId, 'qa-fixture-brakes');
    assert.equal(linked.note, 'Synthetic receipt linked for QA.');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      pdfItem.getByRole('button', { name: 'Download', exact: true }).click(),
    ]);
    assert.equal(download.suggestedFilename(), 'service-second.pdf');
    assert.deepEqual(await readFile(await download.path()), pdf);

    await pdfItem.getByRole('button', { name: 'Delete attachment', exact: true }).click();
    const deleteDialog = page.getByRole('dialog');
    await deleteDialog.waitFor();
    await deleteDialog.getByRole('button', { name: 'Delete', exact: true }).click();
    state = await stateOf(page);
    assert.deepEqual(state.attachments.map(item => item.name), ['receipt-first.png']);
    assert.equal(await indexedDbAttachmentCount(page), 1, 'Deleted attachment blob remains in IndexedDB');
  });

  await scenario('Invalid active files and files over the per-file limit are rejected without corrupting History', async page => {
    await persistFixture(page);
    await page.getByRole('link', { name: 'History', exact: true }).click();
    const picker = page.getByLabel('Upload receipt or document', { exact: true });
    await picker.setInputFiles({ name: 'bad.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg onload="alert(1)"></svg>') });
    await page.getByText(/matching file extension/i).waitFor();
    assert.equal(await page.getByText('bad.svg', { exact: true }).count(), 0);
    assert.equal(await page.locator('svg[onload]').count(), 0);
    const originalCount = (await stateOf(page)).attachments.length;
    await picker.setInputFiles({ name: 'truncated.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) });
    await page.getByText(/could not be opened as a complete image or PDF/i).waitFor();
    assert.equal((await stateOf(page)).attachments.length, originalCount, 'A truncated image was saved');
    await injectPngFiles(page, 1, 5 * 1024 * 1024 + 1, 'oversized');
    assert.equal((await stateOf(page)).attachments.length, originalCount);
    await page.getByText(/5 MB or smaller/i).waitFor();

    page.setDefaultTimeout(20000);
    await injectPngFiles(page, 4, 5 * 1024 * 1024, 'limit');
    await page.getByText(/4 attachments saved/i).waitFor();
    assert.equal((await stateOf(page)).attachments.reduce((sum, item) => sum + item.bytes, 0), 20 * 1024 * 1024);
    await picker.setInputFiles({ name: 'beyond-total.png', mimeType: 'image/png', buffer: png1x1 });
    await page.getByText(/cannot exceed 20 MB across the garage/i).waitFor();
    assert.equal((await stateOf(page)).attachments.length, 4, 'Total attachment limit allowed an overage');
    await page.getByRole('heading', { name: 'Oil change', exact: true }).waitFor();
  });

  await scenario('Settings persist consent, preferences, export JSON, and reset safely', async page => {
    await persistFixture(page);
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await page.getByLabel('Upload receipt or document', { exact: true }).setInputFiles({ name: 'reset-fixture.png', mimeType: 'image/png', buffer: png1x1 });
    await page.getByRole('link', { name: 'Settings', exact: true }).click();

    await page.getByRole('checkbox', { name: /Use city and driving profile in chat/ }).check();
    await page.getByRole('checkbox', { name: /Show preloaded trips/ }).check();
    await page.getByRole('heading', { name: 'Preloaded trips', exact: true }).waitFor();
    await page.getByRole('checkbox', { name: /Maintenance reminders/ }).uncheck();
    await page.getByRole('checkbox', { name: /Animate assistant replies/ }).uncheck();
    await page.getByLabel('Assistant language', { exact: true }).selectOption('es');
    await page.getByLabel('City', { exact: true }).fill('Saltillo');
    await page.getByLabel('Driving profile', { exact: true }).selectOption('urban');
    await page.getByRole('button', { name: 'Save profile', exact: true }).click();
    let state = await stateOf(page);
    assert.equal(state.settings.context, true);
    assert.equal(state.settings.trips, true);
    assert.equal(state.settings.reminders, false);
    assert.equal(state.settings.animations, false);
    assert.equal(state.settings.language, 'es');
    assert.equal(state.vehicles.find(item => item.id === 'demo-mazda').city, 'Saltillo');
    assert.equal(state.vehicles.find(item => item.id === 'demo-mazda').drivingProfile, 'urban');
    await page.reload();
    assert.equal((await stateOf(page)).settings.language, 'es', 'Preferences did not persist across reload');
    await page.getByRole('link', { name: 'Home', exact: true }).click();
    assert.equal(await page.getByText('Oil service reminder', { exact: true }).count(), 0, 'Disabled reminder remains in Home');
    await page.getByRole('button', { name: 'Ask Car-ing', exact: true }).click();
    await page.getByRole('button', { name: '¿Cómo está mi carro?', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'Settings', exact: true }).click();

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export history JSON', exact: true }).click(),
    ]);
    assert.match(download.suggestedFilename(), /\.json$/i);
    const exported = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.ok(exported.events.some(item => item.id === 'qa-fixture-brakes'));
    assert.ok(exported.attachments.some(item => item.name === 'reset-fixture.png'));

    await page.getByRole('button', { name: 'Restore starter garage', exact: true }).click();
    const resetDialog = page.getByRole('dialog');
    await resetDialog.waitFor();
    await page.keyboard.press('Escape');
    assert.ok((await stateOf(page)).events.some(item => item.id === 'qa-fixture-brakes'), 'Escape reset data before confirmation');
    await page.getByRole('button', { name: 'Restore starter garage', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click();
    await page.getByText('Starter garage restored. Local attachment files were cleared.', { exact: true }).waitFor();
    state = await stateOf(page);
    assert.equal(state.events.some(item => item.id?.startsWith('qa-fixture-')), false);
    assert.equal(state.attachments.length, 0);
    assert.equal(state.settings.context, false);
    assert.equal(state.settings.trips, false);
    assert.equal(state.settings.language, 'en');
    await page.waitForTimeout(200);
    assert.equal(await indexedDbAttachmentCount(page), 0, 'Reset left private attachment blobs in IndexedDB');
  });
} finally {
  await edge.close();
  server.closeAllConnections?.();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

console.log(`Car-ing SPEC-004 passport E2E: ${results.filter(item => item.passed).length}/${results.length} scenarios passed`);
if (results.some(item => !item.passed)) process.exitCode = 1;
