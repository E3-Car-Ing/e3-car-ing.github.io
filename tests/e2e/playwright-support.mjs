import { dirname, isAbsolute, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

export async function loadPlaywright() {
  const nodeRoot = dirname(dirname(process.execPath));
  const candidates = [
    process.env.PLAYWRIGHT_MODULE,
    join(nodeRoot, 'node_modules', 'playwright', 'index.mjs'),
    join(nodeRoot, 'node_modules', 'playwright', 'index.js'),
    'playwright',
  ].filter(Boolean);
  let lastError;
  for (const candidate of candidates) {
    try {
      const specifier = isAbsolute(candidate) ? pathToFileURL(candidate).href : candidate;
      return await import(specifier);
    }
    catch (error) { lastError = error; }
  }
  throw new Error(`Playwright is unavailable in configured runtime: ${lastError?.message ?? 'module not found'}`);
}

function browserCandidates() {
  const configured = process.env.BROWSER_PATH || process.env.EDGE_PATH;
  if (configured) return [configured];
  if (process.platform === 'win32') return [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'msedge.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'chrome.exe',
  ];
  if (process.platform === 'darwin') return [
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'microsoft-edge', 'google-chrome', 'chromium', 'chromium-browser',
  ];
  return ['microsoft-edge', 'msedge', 'google-chrome', 'chromium', 'chromium-browser', 'chrome'];
}

function spawnBrowser(binary, args) {
  return new Promise((resolve, reject) => {
    let child;
    try { child = spawn(binary, args, { stdio: 'ignore', windowsHide: true }); }
    catch (error) { reject(error); return; }
    child.once('spawn', () => resolve(child));
    child.once('error', reject);
  });
}

// The managed Windows sandbox closes Playwright's --remote-debugging-pipe launch.
// Launch an installed browser directly and let Playwright control it over CDP.
export async function launchEdge(playwright) {
  const failures = [];
  for (const binary of browserCandidates()) {
    const profileDirectory = await mkdtemp(join(tmpdir(), 'car-ing-playwright-browser-'));
    let child;
    let browser;
    try {
      const args = [
        '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
        '--disable-background-networking', '--disable-extensions', '--remote-debugging-port=0',
        `--user-data-dir=${profileDirectory}`, 'about:blank',
      ];
      if (process.platform !== 'win32') args.push('--no-sandbox');
      child = await spawnBrowser(binary, args);
      let debuggingPort;
      for (let attempt = 0; attempt < 100; attempt++) {
        if (child.exitCode !== null) throw new Error(`${binary} exited with code ${child.exitCode}`);
        try {
          [debuggingPort] = (await readFile(join(profileDirectory, 'DevToolsActivePort'), 'utf8')).trim().split(/\r?\n/);
          const response = await fetch(`http://127.0.0.1:${debuggingPort}/json/version`);
          if (response.ok) break;
          debuggingPort = undefined;
        } catch { debuggingPort = undefined; }
        await delay(100);
      }
      if (!debuggingPort) throw new Error(`${binary} did not expose a DevTools endpoint`);
      browser = await playwright.chromium.connectOverCDP(`http://127.0.0.1:${debuggingPort}`);
      return {
        browser,
        binary,
        async close() {
          try {
            if (child.exitCode === null) {
              const stopped = new Promise(resolve => child.once('exit', resolve));
              child.kill();
              await Promise.race([stopped, delay(3000)]);
            }
            await Promise.race([browser.close().catch(() => {}), delay(1500)]);
          } finally {
            for (let attempt = 0; attempt < 5; attempt++) {
              try { await rm(profileDirectory, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); break; }
              catch (error) { if (attempt === 4) throw error; await delay(300); }
            }
          }
        },
      };
    } catch (error) {
      failures.push(`${binary}: ${error.message}`);
      if (child && child.exitCode === null) child.kill();
      await browser?.close().catch(() => {});
      await delay(300);
      await rm(profileDirectory, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }).catch(() => {});
    }
  }
  throw new Error(`No installed browser could be started for CDP: ${failures.join('; ')}`);
}

export async function openIsolatedPage(browser, baseUrl, viewport = { width: 1280, height: 900 }, contextOptions = {}) {
  const context = await browser.newContext({ viewport, ...contextOptions });
  const externalRequests = [];
  await context.route('**/*', async (route) => {
    const target = new URL(route.request().url());
    if (target.origin !== new URL(baseUrl).origin) {
      externalRequests.push(target.href);
      await route.abort('blockedbyclient');
      return;
    }
    await route.continue();
  });
  await context.addInitScript(() => {
    if (sessionStorage.getItem('__car_ing_e2e_reset') !== '1') {
      localStorage.removeItem('car-ing:v1');
      sessionStorage.setItem('__car_ing_e2e_reset', '1');
    }
  });
  const page = await context.newPage();
  const consoleErrors = [];
  const uncaughtErrors = [];
  page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('pageerror', (error) => uncaughtErrors.push(error.message));
  return { context, page, consoleErrors, uncaughtErrors, externalRequests };
}

export async function expectNoRuntimeIssues(label, run) {
  if (run.consoleErrors.length) throw new Error(`${label}: browser console errors: ${run.consoleErrors.join(' | ')}`);
  if (run.uncaughtErrors.length) throw new Error(`${label}: uncaught exceptions: ${run.uncaughtErrors.join(' | ')}`);
  if (run.externalRequests.length) throw new Error(`${label}: external requests: ${run.externalRequests.join(' | ')}`);
}
