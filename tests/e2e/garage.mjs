import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve } from '../../server.mjs';
import { expectNoRuntimeIssues, launchEdge, loadPlaywright, openIsolatedPage } from './playwright-support.mjs';

const { chromium } = await loadPlaywright();
const server = serve();
await new Promise((resolveListen, reject) => {
  server.once('error', reject);
  server.listen(0, '127.0.0.1', resolveListen);
});
const baseUrl = `http://127.0.0.1:${server.address().port}`;
const edge = await launchEdge({ chromium });
const { browser } = edge;
const projectDirectory = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const evidenceDirectory = resolve(projectDirectory, 'docs', 'qa');
await mkdir(evidenceDirectory, { recursive: true });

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

try {
  await scenario('Responsive Home, accessible navigation, and browser back', async () => {
    const run = await openIsolatedPage(browser, baseUrl, { width: 1440, height: 1000 });
    try {
      await run.page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      run.page.setDefaultTimeout(8000);
      await run.page.getByRole('heading', { level: 1, name: /2021 Mazda 3|Mazda 3|Vehicle health/i }).waitFor();
      for (const name of ['Home', 'Reports', 'History', 'Settings']) {
        assert.equal(await run.page.getByRole('link', { name, exact: true }).count(), 1, `Missing ${name} navigation link`);
      }

      for (const width of [320, 375, 390, 768, 1024, 1440]) {
        await run.page.setViewportSize({ width, height: 900 });
        const documentWidth = await run.page.evaluate(() => document.documentElement.scrollWidth);
        assert.ok(documentWidth <= width, `Horizontal overflow at ${width}px: document is ${documentWidth}px`);
      }

      await run.page.setViewportSize({ width: 1440, height: 1000 });
      await run.page.screenshot({ path: resolve(evidenceDirectory, 'spec-001-home-desktop.png'), fullPage: true });
      await run.page.getByRole('link', { name: 'Reports', exact: true }).click();
      await run.page.getByRole('heading', { level: 1, name: 'Reports' }).waitFor();
      await run.page.goBack();
      await run.page.getByRole('heading', { level: 1, name: /2021 Mazda 3|Mazda 3|Vehicle health/i }).waitFor();

      await run.page.setViewportSize({ width: 390, height: 844 });
      await run.page.screenshot({ path: resolve(evidenceDirectory, 'spec-001-home-mobile.png'), fullPage: true });
      await expectNoRuntimeIssues('Responsive Home/navigation', run);
    } finally { await run.context.close(); }
  });

  await scenario('Garage dialog closes on Escape and restores focus', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      await run.page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      run.page.setDefaultTimeout(8000);
      const manageButton = run.page.getByRole('button', { name: 'Manage garage', exact: true });
      await manageButton.click();
      const dialog = run.page.getByRole('dialog', { name: 'Manage garage' });
      await dialog.waitFor();
      await run.page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'detached' });
      assert.equal(await manageButton.evaluate((element) => element === document.activeElement), true, 'Focus did not return to Manage garage');
      await expectNoRuntimeIssues('Garage dialog keyboard close', run);
    } finally { await run.context.close(); }
  });

  await scenario('Add, edit, persist, isolate, and remove a vehicle', async () => {
    const run = await openIsolatedPage(browser, baseUrl);
    try {
      const { page } = run;
      await page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      page.setDefaultTimeout(8000);
      const initialOptions = await page.getByLabel('Vehicle', { exact: true }).locator('option').allTextContents();
      for (const option of ['2021 Mazda 3', '2026 Nissan March', '2020 Toyota Camry']) {
        assert.ok(initialOptions.includes(option), `Missing seeded vehicle option ${option}`);
      }
      await page.getByRole('button', { name: 'Manage garage', exact: true }).click();
      await page.getByRole('dialog', { name: 'Manage garage' }).getByRole('button', { name: 'Add vehicle', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Add vehicle' });
      await dialog.getByLabel('Make').fill('Luna');
      await dialog.getByLabel('Model').fill('Roadster');
      await dialog.getByLabel('Year').fill('2024');
      await dialog.getByLabel('Odometer (km)').fill('100');
      await dialog.getByLabel('City').fill('Monterrey');
      const profile = dialog.getByLabel('Driving profile');
      if (await profile.count()) await profile.selectOption('mixed');
      await dialog.getByRole('button', { name: 'Save vehicle', exact: true }).click();

      await page.getByRole('heading', { level: 1, name: '2024 Luna Roadster' }).waitFor();
      await page.getByText('Check soon', { exact: true }).first().waitFor();
      const vehicleSelect = page.getByLabel('Vehicle', { exact: true });
      await vehicleSelect.selectOption({ label: '2021 Mazda 3' });
      await page.getByRole('heading', { level: 1, name: '2021 Mazda 3' }).waitFor();
      await vehicleSelect.selectOption({ label: '2024 Luna Roadster' });
      await page.getByRole('heading', { level: 1, name: '2024 Luna Roadster' }).waitFor();
      await page.getByRole('button', { name: 'Manage garage', exact: true }).click();
      await page.getByRole('button', { name: 'Edit vehicle', exact: true }).click();
      const editDialog = page.getByRole('dialog', { name: 'Edit vehicle' });
      await editDialog.getByLabel('Model').fill('Roadster X');
      await editDialog.getByRole('button', { name: 'Save vehicle', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: '2024 Luna Roadster X' }).waitFor();

      await page.reload();
      await page.getByRole('heading', { level: 1, name: '2024 Luna Roadster X' }).waitFor();
      await page.getByRole('button', { name: 'Manage garage', exact: true }).click();
      await page.getByRole('button', { name: 'Remove vehicle', exact: true }).click();
      const removeDialog = page.getByRole('dialog', { name: 'Remove vehicle' });
      await removeDialog.getByRole('button', { name: 'Remove', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: /2021 Mazda 3|Mazda 3|Vehicle health/i }).waitFor();
      assert.equal(await page.getByRole('option', { name: '2024 Luna Roadster X' }).count(), 0, 'Removed vehicle still appears');
      await expectNoRuntimeIssues('Garage CRUD and persistence', run);
    } finally { await run.context.close(); }
  });
} finally {
  await edge.close();
  await new Promise((resolveClose, reject) => server.close((error) => error ? reject(error) : resolveClose()));
}

console.log(`Car-ing SPEC-001 garage E2E: ${results.filter(({ passed }) => passed).length}/${results.length} scenarios passed`);
if (results.some(({ passed }) => !passed)) process.exitCode = 1;
