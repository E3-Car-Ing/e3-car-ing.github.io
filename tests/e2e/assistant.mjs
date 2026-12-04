import assert from 'node:assert/strict';
import { serve } from '../../server.mjs';
import { expectNoRuntimeIssues, launchEdge, loadPlaywright, openIsolatedPage } from './playwright-support.mjs';

const server = serve();
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port;
const edge = await launchEdge(await loadPlaywright());
let count = 0;

async function scenario(name, check) {
  const run = await openIsolatedPage(edge.browser, url, { width: 390, height: 844 });
  try {
    await run.page.goto(url + '/Car-ing/#home');
    await check(run.page);
    await expectNoRuntimeIssues(name, run);
    count += 1;
    console.log('PASS ' + name);
  } catch (error) {
    console.error('FAIL ' + name, error);
    process.exitCode = 1;
  } finally {
    await run.context.close();
  }
}

async function send(page, text) {
  const input = page.getByRole('textbox', { name: 'Message', exact: true });
  await input.fill(text);
  await input.press('Enter');
}

try {
  await scenario('Contextual Reports handoff, Spanish oil confirmation and History reload', async page => {
    await page.getByRole('link', { name: 'Reports', exact: true }).click();
    await page.getByRole('button', { name: 'View Battery details' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Ask Car-ing' }).click();
    const chat = page.getByRole('dialog', { name: 'Ask Car-ing' });
    await chat.getByText('Demo assistant · simulated responses').waitFor();
    await chat.getByText('Suggested topic').waitFor();
    assert.equal(await chat.locator('.bubble.user').count(), 0);
    await send(page, 'Cambié el aceite ayer a 62,480 km');
    await chat.getByRole('heading', { name: 'Oil change' }).waitFor();
    await chat.getByRole('button', { name: 'Confirm', exact: true }).evaluate(button => {
      button.click();
      button.click();
    });
    await chat.getByText(/Guardé el registro/).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await page.reload();
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem('car-ing:v1')));
    assert.equal(state.events.filter(item => item.type === 'oil' && item.source === 'Reported').length, 1);
    assert.equal(state.events.find(item => item.type === 'oil' && item.source === 'Reported').vehicleId, 'demo-mazda');
    await page.locator('.timeline').getByText(/62,480 km/).waitFor();
  });

  await scenario('Cancel and retry one safe message, retain keyboard compose, isolate vehicles', async page => {
    await page.getByRole('button', { name: 'Ask Car-ing', exact: true }).click();
    const input = page.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('<img src=x onerror="window.__carIngXss=1">');
    await input.press('Shift+Enter');
    assert.match(await input.inputValue(), /\n$/);
    await input.press('Enter');
    await page.getByRole('button', { name: 'Cancel reply' }).click();
    await page.getByText('Reply canceled.').waitFor();
    await page.getByRole('button', { name: 'Retry reply' }).click();
    await page.locator('.bubble.assistant').filter({ hasText: /Car-ing/ }).waitFor();
    assert.equal(await page.locator('.bubble.user').count(), 1);
    assert.equal(await page.locator('.bubble img').count(), 0);
    assert.equal(await page.evaluate(() => window.__carIngXss), undefined);
    await page.keyboard.press('Escape');
    await page.getByLabel('Vehicle', { exact: true }).selectOption('demo-march');
    await page.getByRole('button', { name: 'Ask Car-ing', exact: true }).click();
    await page.getByRole('dialog').getByText('2026 Nissan March').waitFor();
    assert.equal(await page.locator('.bubble.user').count(), 0);
  });

  await scenario('Quota failure keeps the reviewed draft and permits one successful retry', async page => {
    await page.getByRole('button', { name: 'Ask Car-ing', exact: true }).click();
    await send(page, 'I changed the oil last week at 62480 km');
    await page.getByRole('heading', { name: 'Oil change' }).waitFor();
    await page.locator('.draft-card').getByText(/last week/i).waitFor();
    await page.evaluate(() => {
      window.carIngOriginalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'car-ing:v1') throw new DOMException('Test quota failure', 'QuotaExceededError');
        return window.carIngOriginalSetItem.call(this, key, value);
      };
    });
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await page.getByText(/could not save the record/).waitFor();
    assert.ok(await page.getByRole('heading', { name: 'Oil change' }).isVisible());
    await page.evaluate(() => { Storage.prototype.setItem = window.carIngOriginalSetItem; });
    await page.getByRole('button', { name: 'Confirm', exact: true }).click();
    await page.getByText(/Saved to this vehicle/).waitFor();
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem('car-ing:v1')));
    const records = state.events.filter(item => item.source === 'Reported');
    assert.equal(records.length, 1);
    assert.equal(records[0].date, null);
    assert.equal(records[0].datePrecision, 'approximate');
  });
} finally {
  await edge.close();
  await new Promise(resolve => server.close(resolve));
}
console.log('Car-ing SPEC-003 assistant E2E: ' + count + '/3 scenarios passed');
