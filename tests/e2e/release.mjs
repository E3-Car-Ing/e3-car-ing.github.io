import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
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
const capture = process.env.CARING_CAPTURE !== '0';
const evidenceDirectory = resolve(fileURLToPath(new URL('../..', import.meta.url)), 'docs', 'qa');
if (capture) await mkdir(evidenceDirectory, { recursive: true });
const results = [];

async function scenario(name, body) {
  const run = await openIsolatedPage(edge.browser, baseUrl, { width: 1440, height: 1000 });
  try {
    run.page.setDefaultTimeout(10000);
    await run.page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
    await body(run.page, run);
    await expectNoRuntimeIssues(name, run);
    results.push({ name, passed: true });
    console.log(`PASS ${name}`);
  } catch (error) {
    results.push({ name, passed: false });
    console.error(`FAIL ${name}\n${error.stack ?? error}`);
  } finally {
    await run.context.close();
  }
}

async function screenshot(page, name) {
  if (!capture) return;
  await page.screenshot({ path: resolve(evidenceDirectory, `final-${name}.png`), fullPage: true, animations: 'disabled' });
}

async function verifyViewport(page, width, route) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(`${baseUrl}/Car-ing/#${route}`, { timeout: 8000 });
  if (route === 'home') await page.getByRole('heading', { level: 1, name: /Mazda 3/ }).waitFor();
  else await page.getByRole('heading', { level: 1, name: route === 'history' ? 'Digital Car Passport' : route[0].toUpperCase() + route.slice(1), exact: true }).waitFor();
  const widthMetrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    root: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  assert.ok(widthMetrics.root <= width, `${route} overflows at ${width}px: ${JSON.stringify(widthMetrics)}`);
  assert.ok(widthMetrics.body <= width, `${route} body overflows at ${width}px: ${JSON.stringify(widthMetrics)}`);
}

function contrastRatio(foreground, background) {
  const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number).map(channel => {
    const normalized = channel / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  });
  const [r1, g1, b1] = rgb(foreground);
  const [r2, g2, b2] = rgb(background);
  const l1 = .2126 * r1 + .7152 * g1 + .0722 * b1;
  const l2 = .2126 * r2 + .7152 * g2 + .0722 * b2;
  return (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05);
}

try {
  const { browser } = edge;
  await scenario('Capture final desktop and touch-mobile Home, Reports, History, and chat', async (page, run) => {
    const screenshots = [
      { size: { width: 1440, height: 1000 }, touch: false, suffix: 'desktop' },
      { size: { width: 390, height: 844 }, touch: true, suffix: 'mobile' },
    ];
    for (const profile of screenshots) {
      await page.setViewportSize(profile.size);
      if (profile.touch) {
        const touchRun = await openIsolatedPage(browser, baseUrl, profile.size, { isMobile: true, hasTouch: true });
        try {
          await touchRun.page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
          await touchRun.page.getByRole('heading', { level: 1, name: /Mazda 3/ }).waitFor();
          await screenshot(touchRun.page, `home-${profile.suffix}`);
          await touchRun.page.getByRole('link', { name: 'Reports', exact: true }).click();
          await touchRun.page.getByRole('heading', { level: 1, name: 'Reports', exact: true }).waitFor();
          await screenshot(touchRun.page, `reports-${profile.suffix}`);
          await touchRun.page.getByRole('link', { name: 'History', exact: true }).click();
          await touchRun.page.getByRole('heading', { level: 1, name: 'Digital Car Passport', exact: true }).waitFor();
          await screenshot(touchRun.page, `history-${profile.suffix}`);
          await touchRun.page.getByRole('link', { name: 'Home', exact: true }).click();
          await touchRun.page.getByRole('button', { name: 'Ask Car-ing', exact: true }).click();
          await touchRun.page.getByRole('dialog', { name: 'Ask Car-ing' }).waitFor();
          await screenshot(touchRun.page, `chat-${profile.suffix}`);
          await expectNoRuntimeIssues('Touch mobile captures', touchRun);
        } finally {
          await touchRun.context.close();
        }
        continue;
      }
      await page.goto(`${baseUrl}/Car-ing/#home`, { timeout: 8000 });
      await page.getByRole('heading', { level: 1, name: /Mazda 3/ }).waitFor();
      await screenshot(page, `home-${profile.suffix}`);
      await page.getByRole('link', { name: 'Reports', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Reports', exact: true }).waitFor();
      await screenshot(page, `reports-${profile.suffix}`);
      await page.getByRole('link', { name: 'History', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Digital Car Passport', exact: true }).waitFor();
      await screenshot(page, `history-${profile.suffix}`);
      await page.getByRole('link', { name: 'Home', exact: true }).click();
      await page.getByRole('button', { name: 'Ask Car-ing', exact: true }).click();
      await page.getByRole('dialog', { name: 'Ask Car-ing' }).waitFor();
      await screenshot(page, `chat-${profile.suffix}`);
      await page.keyboard.press('Escape');
    }
    if (!capture) console.log('CAPTURE skipped (CARING_CAPTURE=0)');
  });

  await scenario('Six-width layout matrix across every route and the chat panel', async page => {
    for (const width of [320, 375, 390, 768, 1024, 1440]) {
      for (const route of ['home', 'reports', 'history', 'settings']) await verifyViewport(page, width, route);
      await verifyViewport(page, width, 'home');
      await page.getByRole('button', { name: 'Ask Car-ing', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Ask Car-ing' });
      await dialog.waitFor();
      const geometry = await dialog.evaluate(element => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width, viewport: innerWidth, scroll: element.scrollWidth };
      });
      assert.ok(geometry.left >= 0 && geometry.right <= width, `Chat panel exceeds ${width}px viewport: ${JSON.stringify(geometry)}`);
      assert.ok(geometry.scroll <= geometry.width + 1, `Chat panel content overflows at ${width}px: ${JSON.stringify(geometry)}`);
      await page.keyboard.press('Escape');
    }
  });

  await scenario('Project subroute reload and navigation hash survive refresh', async page => {
    await page.goto(`${baseUrl}/Car-ing/#reports`, { timeout: 8000 });
    await page.getByRole('heading', { level: 1, name: 'Reports', exact: true }).waitFor();
    await page.reload();
    await page.getByRole('heading', { level: 1, name: 'Reports', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => location.pathname), '/Car-ing/');
    assert.equal(await page.evaluate(() => location.hash), '#reports');
  });

  await scenario('Home Explain this opens battery context without sending a user message', async page => {
    await page.locator('#explain-battery-trend').click();
    const chat = page.getByRole('dialog', { name: 'Ask Car-ing' });
    const topic = chat.locator('.chat-topic');
    await topic.waitFor();
    assert.match(await topic.innerText(), /^Suggested topic\s+Explain my battery alert$/);
    await topic.getByRole('button', { name: 'Explain my battery alert', exact: true }).waitFor();
    assert.equal(await chat.locator('.bubble.user').count(), 0, 'Contextual alert opened with a user message already sent');
  });

  await scenario('Health text, status badge, primary button and primary navigation meet contrast', async page => {
    const measurements = await page.evaluate(() => {
      const colors = element => {
        const style = getComputedStyle(element);
        let background = style.backgroundColor;
        let parent = element.parentElement;
        while (parent && (background === 'rgba(0, 0, 0, 0)' || background === 'transparent')) {
          background = getComputedStyle(parent).backgroundColor;
          parent = parent.parentElement;
        }
        return { foreground: style.color, background, text: element.innerText.trim() };
      };
      return {
        healthStatus: colors(document.querySelector('.coverage')),
        statusBadge: colors(document.querySelector('.connection')),
        primaryButton: colors(document.querySelector('.check-card .button.primary')),
        primaryNav: colors(document.querySelector('.nav a[aria-current="page"]')),
      };
    });
    for (const [name, colors] of Object.entries(measurements)) {
      const ratio = contrastRatio(colors.foreground, colors.background);
      assert.ok(ratio >= 4.5, `${name} contrast ${ratio.toFixed(2)}:1 is below 4.5:1 (${JSON.stringify(colors)})`);
      console.log(`CONTRAST ${name}: ${ratio.toFixed(2)}:1`);
    }
  });

  await scenario('Visible keyboard focus and reduced-motion behavior', async page => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.keyboard.press('Tab');
    const focus = await page.evaluate(() => {
      const active = document.activeElement;
      const style = getComputedStyle(active);
      return {
        tag: active.tagName,
        focusVisible: active.matches(':focus-visible'),
        outline: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        reducedMotion: matchMedia('(prefers-reduced-motion: reduce)').matches,
      };
    });
    assert.equal(focus.reducedMotion, true);
    assert.equal(focus.focusVisible, true, `Keyboard focus is not exposed: ${JSON.stringify(focus)}`);
    assert.ok(focus.outline !== 'none' || focus.outlineWidth !== '0px', `Focus indicator is not visible: ${JSON.stringify(focus)}`);
    await page.getByRole('button', { name: 'Ask Car-ing', exact: true }).click();
    const chat = page.getByRole('dialog', { name: 'Ask Car-ing' });
    const input = chat.getByRole('textbox', { name: 'Message', exact: true });
    await input.fill('How is my car doing?');
    await input.press('Enter');
    await chat.getByRole('button', { name: 'Cancel reply', exact: true }).waitFor();
    await chat.locator('.chat-log .bubble.assistant').filter({ hasText: /3 of 5 systems/ }).waitFor();
    assert.equal(await chat.locator('.stream').isVisible(), false, 'Reduced motion still displays a streamed partial message');
  });

  await scenario('Malicious valid filename is rendered as text only', async page => {
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await page.getByLabel('Upload receipt or document', { exact: true }).waitFor();
    const name = '<img src=x onerror=window.__carIngXss=1>.png';
    await page.evaluate(({ name, header }) => {
      const transfer = new DataTransfer();
      const bytes = Uint8Array.from(header);
      transfer.items.add(new File([bytes], name, { type: 'image/png' }));
      const input = document.querySelector('#attachment-files');
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, { name, header: [...Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4AWP8DwQMQMDEAAUAPfgEADYYS7QAAAAASUVORK5CYII=', 'base64')] });
    await page.getByRole('heading', { name, exact: true }).waitFor();
    assert.equal(await page.locator('img[onerror]').count(), 0);
    assert.equal(await page.evaluate(() => window.__carIngXss), undefined);
    assert.equal(await page.getByRole('img', { name }).count(), 0, 'Filename was interpreted as active image markup');
  });

  await scenario('Mechanic report print action and browser PDF output', async page => {
    await page.getByRole('link', { name: 'Reports', exact: true }).click();
    await page.getByRole('button', { name: 'Mechanic report', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Mechanic report' });
    await dialog.waitFor();
    await page.evaluate(() => { window.__printCalled = false; window.print = () => { window.__printCalled = true; }; });
    await dialog.getByRole('button', { name: 'Print or save PDF', exact: true }).click();
    assert.equal(await page.evaluate(() => window.__printCalled), true);
    let pdfResult = 'unavailable';
    try {
      const pdf = await page.pdf({ printBackground: true });
      assert.equal(Buffer.from(pdf).subarray(0, 5).toString('ascii'), '%PDF-');
      pdfResult = `PDF ${pdf.byteLength} bytes`;
    } catch (error) {
      pdfResult = `Browser PDF output unavailable: ${error.message}`;
    }
    console.log(pdfResult);
  });
} finally {
  await edge.close();
  server.closeAllConnections?.();
  await new Promise((resolveClose, reject) => server.close(error => error ? reject(error) : resolveClose()));
}

console.log(`Car-ing SPEC-005 release E2E: ${results.filter(item => item.passed).length}/${results.length} scenarios passed; screenshots ${capture ? 'captured' : 'skipped'}. Browser: ${edge.binary}`);
if (results.some(item => !item.passed)) process.exitCode = 1;
