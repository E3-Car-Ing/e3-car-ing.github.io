import assert from 'node:assert/strict';
import { serve } from '../../server.mjs';
import { expectNoRuntimeIssues, launchEdge, loadPlaywright, openIsolatedPage } from './playwright-support.mjs';

const server = serve();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = 'http://127.0.0.1:' + server.address().port;
const edge = await launchEdge(await loadPlaywright());
const sample = {
  name: 'local-sample.png', mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4AWP8DwQMQMDEAAUAPfgEADYYS7QAAAAASUVORK5CYII=', 'base64'),
};

function blobCount(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('car-ing-attachments', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const count = database.transaction('files').objectStore('files').count();
      count.onsuccess = () => { database.close(); resolve(count.result); };
      count.onerror = () => { database.close(); reject(count.error); };
    };
  }));
}

try {
  const run = await openIsolatedPage(edge.browser, base);
  try {
    const { page } = run;
    await page.goto(base + '/Car-ing/#history');
    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'car-ing:v1') throw new DOMException('Fixture quota fault', 'QuotaExceededError');
        return original.call(this, key, value);
      };
    });
    await page.locator('#attachment-files').setInputFiles(sample);
    await page.getByText('The attachment list could not be saved locally.').waitFor();
    assert.equal(await blobCount(page), 0);
    assert.equal(await page.getByRole('heading', { name: sample.name, exact: true }).count(), 0);
    await expectNoRuntimeIssues('Metadata quota rollback', run);
    console.log('PASS Metadata quota fault rolls back attachment bytes');
  } finally { await run.context.close(); }

  const context = await edge.browser.newContext();
  try {
    const first = await context.newPage();
    const second = await context.newPage();
    await first.goto(base + '/Car-ing/#settings');
    await second.goto(base + '/Car-ing/#history');
    await first.evaluate(() => new Promise(resolve => {
      navigator.locks.request('car-ing-attachments', () => new Promise(release => {
        window.releaseFixtureLock = release;
        resolve();
      }));
    }));
    await first.getByRole('button', { name: 'Restore starter garage' }).click();
    await first.getByRole('dialog').getByRole('button', { name: 'Reset', exact: true }).click();
    await first.waitForFunction(async () => (await navigator.locks.query()).pending.length === 1);
    await second.locator('#attachment-files').setInputFiles(sample);
    await first.waitForFunction(async () => (await navigator.locks.query()).pending.length === 2);
    await first.evaluate(() => window.releaseFixtureLock());
    await first.getByText('Starter garage restored. Local attachment files were cleared.').waitFor();
    await second.getByText(/starter garage was restored/i).waitFor();
    const saved = await second.evaluate(() => JSON.parse(localStorage.getItem('car-ing:v1')));
    assert.equal(saved.attachments.length, 0);
    assert.equal(await blobCount(second), 0);
    console.log('PASS Reset invalidates a queued upload from a different browser tab');
  } finally { await context.close(); }
} finally {
  await edge.close();
  await new Promise(resolve => server.close(resolve));
}
