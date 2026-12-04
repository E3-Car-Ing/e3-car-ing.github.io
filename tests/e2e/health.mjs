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
async function scenario(name, body) {
  try {
    await body();
    results.push({ name, passed: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, passed: false });
    console.error(`FAIL ${name}\n${error.stack ?? error}`);
  }
}

const stateOf = page => page.evaluate(() => JSON.parse(localStorage.getItem('car-ing:v1')));
async function ensurePersistedSeed(page, active = 'demo-mazda') {
  const select = page.getByLabel('Vehicle', { exact: true });
  const current = await select.inputValue();
  const next = current === 'demo-mazda' ? 'demo-march' : 'demo-mazda';
  await select.selectOption(next);
  await select.selectOption(active);
}

try {
  const browser = edge.browser;
  await scenario('Cancel scan without recording a snapshot', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      const { page } = run;
      page.setDefaultTimeout(8000);
      await page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      await ensurePersistedSeed(page);
      const before = await stateOf(page);
      await page.getByText('Oil service reminder', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Check My Car', exact: true }).click();
      const status = page.getByRole('status');
      await status.waitFor();
      assert.ok((await status.innerText()).trim(), 'Scan progress status should be announced');
      await page.getByRole('button', { name: 'Cancel scan', exact: true }).click();
      const after = await stateOf(page);
      assert.equal(after.snapshots.length, before.snapshots.length, 'Canceled scan wrote a snapshot');
      assert.equal(after.activeId, before.activeId, 'Canceling scan changed the active vehicle');
      await expectNoRuntimeIssues('Canceled scan', run);
    } finally { await run.context.close(); }
  });

  await scenario('Complete scan and associate the result with its source vehicle', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      const { page } = run;
      page.setDefaultTimeout(8000);
      await page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      await ensurePersistedSeed(page);
      const before = await stateOf(page);
      await page.getByRole('button', { name: 'Check My Car', exact: true }).click();
      const completion = page.getByRole('status').filter({ hasText: 'Scan complete' });
      await completion.waitFor();
      const after = await stateOf(page);
      const newSnapshots = after.snapshots.filter(item => !before.snapshots.some(old => old.id === item.id));
      const newScanEvents = after.events.filter(item => !before.events.some(old => old.id === item.id) && item.type === 'scan');
      assert.equal(newSnapshots.length, 1, 'Completed scan must add exactly one snapshot');
      assert.equal(newSnapshots[0].vehicleId, before.activeId, 'Snapshot must retain scan source vehicle');
      assert.equal(newScanEvents.length, 1, 'Completed scan should record one demo scan event');
      assert.equal(newScanEvents[0].vehicleId, before.activeId, 'Scan event must retain source vehicle');
      await expectNoRuntimeIssues('Completed scan', run);
    } finally { await run.context.close(); }
  });

  await scenario('Switch vehicles during scan without cross-vehicle results', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      const { page } = run;
      page.setDefaultTimeout(8000);
      await page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      await ensurePersistedSeed(page);
      const before = await stateOf(page);
      const sourceVehicleId = before.activeId;
      await page.getByRole('button', { name: 'Check My Car', exact: true }).click();
      await page.getByRole('status').waitFor();
      const vehicleSelect = page.getByLabel('Vehicle', { exact: true });
      await vehicleSelect.selectOption('demo-camry');
      await page.waitForTimeout(2200);
      const after = await stateOf(page);
      assert.equal(after.activeId, 'demo-camry', 'Vehicle switch was not retained');
      const newSnapshots = after.snapshots.filter(item => !before.snapshots.some(old => old.id === item.id));
      assert.ok(newSnapshots.length === 0 || newSnapshots.every(item => item.vehicleId === sourceVehicleId),
        'Scan result was assigned to the vehicle selected after scan start');
      assert.ok(newSnapshots.length <= 1, 'A single scan created duplicate snapshots');
      if (newSnapshots.length) {
        assert.match(await page.getByRole('status').innerText(), /Scan complete/i, 'Completed scan has no completion status');
      }
      if (!newSnapshots.length) {
        const statusText = await page.getByRole('status').allInnerTexts();
        assert.ok(statusText.length === 0 || statusText.some(text => /cancel/i.test(text)),
          'Scan produced no result but did not report cancellation');
      }
      await expectNoRuntimeIssues('Vehicle switch during scan', run);
    } finally { await run.context.close(); }
  });

  await scenario('Camry shows a critical preloaded reading while new vehicles start blank', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      const { page } = run;
      page.setDefaultTimeout(8000);
      await page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      await page.getByLabel('Vehicle', { exact: true }).selectOption('demo-camry');
      await page.getByText('Critical warning', { exact: true }).first().waitFor();
      await page.getByRole('button', { name: 'Check My Car', exact: true }).waitFor();
      await page.getByText('High coolant temperature', { exact: true }).waitFor();

      await page.getByRole('button', { name: 'Manage garage', exact: true }).click();
      await page.getByRole('dialog', { name: 'Manage garage' }).getByRole('button', { name: 'Add vehicle', exact: true }).click();
      const form = page.getByRole('dialog', { name: 'Add vehicle' });
      await form.getByLabel('Make').fill('Local');
      await form.getByLabel('Model').fill('Car');
      await form.getByLabel('Year').fill('2024');
      await form.getByLabel('Odometer (km)').fill('0');
      await form.getByRole('button', { name: 'Save vehicle', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: '2024 Local Car' }).waitFor();
      await page.getByText('Check soon', { exact: true }).first().waitFor();
      assert.equal(await page.getByText('30/100', { exact: true }).count(), 0, 'Unknown vehicle inherited a health score');
      await expectNoRuntimeIssues('Critical and unknown health states', run);
    } finally { await run.context.close(); }
  });

  await scenario('Camry reports show its readings and provide print/download', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      const { page } = run;
      page.setDefaultTimeout(8000);
      await page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      await page.getByLabel('Vehicle', { exact: true }).selectOption('demo-camry');
      await page.getByRole('link', { name: 'Reports', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Reports' }).waitFor();
      await page.getByText('No pressure saved', { exact: true }).first().waitFor();
      await page.getByText('750 rpm', { exact: true }).waitFor();
      await page.getByText('12.7 V', { exact: true }).waitFor();
      await page.getByText('118 °C', { exact: true }).waitFor();

      await page.getByRole('button', { name: 'Mechanic report', exact: true }).click();
      const reportDialog = page.getByRole('dialog', { name: /Mechanic report/i });
      await reportDialog.waitFor();
      const reportText = await reportDialog.innerText();
      assert.match(reportText, /2020 Toyota Camry/, 'Report does not identify the selected vehicle');
      assert.match(reportText, /Odometer · 78,640 km \(Preloaded mileage\)/);
      assert.match(reportText, /High coolant temperature.*118 °C.*Preloaded reading/);
      assert.doesNotMatch(reportText, /P0217/);
      const printed = await page.evaluate(() => {
        window.__carIngPrintCalls = 0;
        window.print = () => { window.__carIngPrintCalls++; };
        return true;
      });
      assert.equal(printed, true);
      await reportDialog.getByRole('button', { name: /Print or save PDF/i }).click();
      assert.equal(await page.evaluate(() => window.__carIngPrintCalls), 1, 'Print action did not open the native print flow');

      const [download] = await Promise.all([
        page.waitForEvent('download'),
        reportDialog.getByRole('button', { name: 'Download report', exact: true }).click(),
      ]);
      assert.match(download.suggestedFilename(), /\.(html|txt|json)$/i, 'Expected a local report download');
      const reportPath = await download.path();
      assert.ok(reportPath, 'Downloaded report has no local path');
      const reportBody = await readFile(reportPath, 'utf8');
      assert.match(reportBody, /2020 Toyota Camry/, 'Report does not include selected vehicle');
      assert.match(reportBody, /Latest preloaded readings/);
      assert.match(reportBody, /General maintenance visit/);
      assert.match(reportBody, /High coolant temperature.*118 °C.*Preloaded reading/);
      assert.doesNotMatch(reportBody, /P0217/);
      await expectNoRuntimeIssues('Mechanic report', run);
    } finally { await run.context.close(); }
  });
  await scenario('Pressure checks persist per vehicle without borrowing readings', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      const { page } = run;
      page.setDefaultTimeout(8000);
      await page.goto(`${baseUrl}/Car-ing/#reports`);
      await page.getByLabel('Vehicle', { exact: true }).selectOption('demo-camry');
      await page.getByRole('button', { name: 'Log tire pressure', exact: true }).click();
      const form = page.getByRole('dialog', { name: /Log tire pressure/ });
      await form.getByLabel('Front left (psi)', { exact: true }).fill('31');
      await form.getByLabel('Rear right (psi)', { exact: true }).fill('34');
      await form.getByLabel('Front door-label target (psi)', { exact: true }).fill('33');
      await form.getByLabel('Rear door-label target (psi)', { exact: true }).fill('34');
      await form.getByRole('button', { name: 'Save pressure check' }).click();
      await page.reload();
      await page.getByText('31 psi', { exact: true }).waitFor();
      await page.getByText(/Below saved target/).waitFor();
      await page.getByText(/Matches saved target/).waitFor();
      await page.getByLabel('Vehicle', { exact: true }).selectOption('demo-march');
      await page.getByText('No pressure saved', { exact: true }).waitFor();
      assert.equal(await page.getByText('31 psi', { exact: true }).count(), 0);
      await expectNoRuntimeIssues('Tire pressure log', run);
    } finally { await run.context.close(); }
  });

  await scenario('Track actual tire and brake replacement mileage for all three vehicles', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      const { page } = run;
      page.setDefaultTimeout(8000);
      await page.goto(`${baseUrl}/Car-ing/#reports`);
      const date = new Date();
      date.setDate(1);
      date.setMonth(date.getMonth() - 6);
      const replacementDate = [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), '01'].join('-');
      const plans = [['Tires', '24000'], ['Brakes', '36000']];
      const vehicles = ['demo-mazda', 'demo-march', 'demo-camry'];
      for (const [index, id] of vehicles.entries()) {
        const odometer = 20000 + 1000 * index;
        await page.getByLabel('Vehicle', { exact: true }).selectOption(id);
        for (const [system, limit] of plans) {
          const details = page.getByRole('button', { name: 'View ' + system + ' details', exact: true });
          await details.click();
          let dialog = page.getByRole('dialog');
          await dialog.getByRole('button', { name: 'Log replacement', exact: true }).click();
          await dialog.getByLabel('Date', { exact: true }).fill(replacementDate);
          await dialog.getByLabel('Mileage (km)', { exact: true }).fill(String(odometer - 1500 - index));
          await dialog.getByRole('button', { name: 'Save event', exact: true }).click();
          await page.getByRole('link', { name: 'Reports', exact: true }).click();
          await details.click();
          await dialog.getByRole('button', { name: 'Set reminder or odometer', exact: true }).click();
          await dialog.getByLabel('Current odometer (km)', { exact: true }).fill(String(odometer));
          await dialog.getByLabel('Review after (km)', { exact: true }).fill(limit);
          await dialog.getByLabel('Review after (months)', { exact: true }).fill('24');
          await dialog.getByRole('button', { name: 'Save maintenance settings', exact: true }).click();
          await dialog.getByText(new Intl.NumberFormat('en-US').format(1500 + index) + ' km', { exact: true }).waitFor();
          await dialog.getByText(new Intl.NumberFormat('en-US').format(Number(limit)) + ' km or 2 years', { exact: true }).waitFor();
          await dialog.getByText('6 months', { exact: true }).waitFor();
          await dialog.getByRole('button', { name: 'Close', exact: true }).click();
        }
      }
      await page.reload();
      const saved = await stateOf(page);
      for (const id of vehicles) {
        const vehicle = saved.vehicles.find(item => item.id === id);
        assert.equal(vehicle.odometerReported, true);
        assert.equal(vehicle.carePlans['tire-replacement'].distanceKm, 24000);
        assert.equal(vehicle.carePlans['brake-replacement'].months, 24);
        assert.equal(saved.events.filter(item => item.vehicleId === id && item.type.endsWith('-replacement')).length, 2);
      }
      await expectNoRuntimeIssues('Replacement tracking', run);
    } finally { await run.context.close(); }
  });
} finally {
  await edge.close();
  server.closeAllConnections?.();
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

console.log(`Car-ing SPEC-002 health E2E: ${results.filter(({ passed }) => passed).length}/${results.length} scenarios passed`);
if (results.some(({ passed }) => !passed)) process.exitCode = 1;
