// SPEC-000 smoke test using the installed Microsoft Edge and its DevTools Protocol.
// This intentionally has no npm, Playwright, or network dependency.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const projectRoot = resolve(import.meta.dirname, '../..');
const edgePath = process.env.EDGE_PATH ?? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const mimeTypes = new Map([
  ['.css', 'text/css; charset=utf-8'], ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'], ['.json', 'application/json; charset=utf-8'],
  ['.png', 'image/png'], ['.svg', 'image/svg+xml'], ['.webp', 'image/webp'],
]);

function startServer() {
  const server = createServer(async (request, response) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname); }
    catch { response.writeHead(400).end('Bad path'); return; }

    // Serve the same project at / and /Car-ing/ to emulate GitHub Pages project root.
    if (pathname === '/Car-ing' || pathname === '/Car-ing/') pathname = '/';
    else if (pathname.startsWith('/Car-ing/')) pathname = pathname.slice('/Car-ing'.length);
    if (pathname.endsWith('/')) pathname += 'index.html';
    const relative = normalize(pathname.replace(/^\/+/, ''));
    const file = resolve(projectRoot, relative);
    if (file !== projectRoot && !file.startsWith(projectRoot + sep)) {
      response.writeHead(403).end('Forbidden'); return;
    }
    try {
      const data = await readFile(file);
      response.writeHead(200, { 'content-type': mimeTypes.get(extname(file).toLowerCase()) ?? 'application/octet-stream', 'cache-control': 'no-store' });
      response.end(data);
    } catch {
      response.writeHead(404).end('Not found');
    }
  });
  return new Promise((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolvePromise({ server, port: server.address().port }));
  });
}

async function waitForDevTools(portFile, child) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error(`Edge exited with code ${child.exitCode}`);
    try {
      const [port] = (await readFile(portFile, 'utf8')).trim().split(/\r?\n/);
      const response = await fetch(`http://127.0.0.1:${port}/json`);
      if (response.ok) return { port: Number(port), tabs: await response.json() };
    } catch { /* Edge is still starting. */ }
    await delay(100);
  }
  throw new Error('Timed out waiting for Edge DevTools endpoint');
}

function connectCdp(url) {
  const socket = new WebSocket(url);
  const pending = new Map();
  const listeners = new Map();
  let nextId = 0;
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (message.id && pending.has(message.id)) {
      const { resolve: done, reject } = pending.get(message.id);
      pending.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : done(message.result);
    }
    if (message.method) for (const callback of listeners.get(message.method) ?? []) callback(message.params);
  });
  const ready = new Promise((resolvePromise, reject) => {
    socket.addEventListener('open', resolvePromise, { once: true });
    socket.addEventListener('error', () => reject(new Error('Could not connect to Edge DevTools')), { once: true });
  });
  return {
    ready,
    on(method, callback) {
      const callbacks = listeners.get(method) ?? [];
      callbacks.push(callback);
      listeners.set(method, callbacks);
    },
    send(method, params = {}) {
      const id = ++nextId;
      socket.send(JSON.stringify({ id, method, params }));
      return new Promise((resolvePromise, reject) => pending.set(id, { resolve: resolvePromise, reject }));
    },
    close() { socket.close(); },
  };
}

const { server, port } = await startServer();
const tempProfile = await mkdtemp(join(tmpdir(), 'car-ing-edge-'));
let browser;
let cdp;
let failed = false;
const issues = [];
const checks = [];
const check = (condition, description) => {
  checks.push({ description, passed: Boolean(condition) });
  if (!condition) { failed = true; issues.push(description); }
};

try {
  browser = spawn(edgePath, [
    '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-extensions', '--remote-debugging-port=0',
    `--user-data-dir=${tempProfile}`, 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const { tabs } = await waitForDevTools(join(tempProfile, 'DevToolsActivePort'), browser);
  const page = tabs.find((tab) => tab.type === 'page');
  if (!page) throw new Error('Edge did not open a page target');
  cdp = connectCdp(page.webSocketDebuggerUrl);
  await cdp.ready;
  const consoleErrors = [];
  const exceptions = [];
  const failedRequests = [];
  const externalRequests = [];
  const documentResponses = [];
  cdp.on('Runtime.exceptionThrown', (event) => exceptions.push(event.exceptionDetails?.text ?? 'uncaught exception'));
  cdp.on('Log.entryAdded', ({ entry }) => { if (entry.level === 'error') consoleErrors.push(entry.text); });
  cdp.on('Network.responseReceived', ({ response }) => {
    if (response.status >= 400) failedRequests.push(`${response.status} ${response.url}`);
  });
  cdp.on('Network.responseReceived', ({ type, response }) => {
    if (type === 'Document') documentResponses.push({ url: response.url, status: response.status, mimeType: response.mimeType });
  });
  cdp.on('Network.requestWillBeSent', ({ request }) => {
    const url = new URL(request.url);
    if (!['127.0.0.1', 'localhost'].includes(url.hostname)) externalRequests.push(request.url);
  });
  await Promise.all([cdp.send('Page.enable'), cdp.send('Runtime.enable'), cdp.send('Log.enable'), cdp.send('Network.enable')]);

  for (const route of ['/', '/Car-ing/']) {
    const targetUrl = `http://127.0.0.1:${port}${route}`;
    const priorDocumentCount = documentResponses.length;
    const navigation = await cdp.send('Page.navigate', { url: targetUrl });
    check(!navigation.errorText, `${route} navigation completed`);
    await delay(500);
    const evaluation = await cdp.send('Runtime.evaluate', {
      expression: `({title: document.title, ready: document.readyState, body: Boolean(document.body && document.body.children.length), pathname: location.pathname})`,
      returnByValue: true,
    });
    const pageState = evaluation.result?.value;
    check(pageState?.ready === 'complete' && pageState.body, `${route} rendered a document`);
    check(Boolean(pageState?.title?.trim()), `${route} has a document title`);
    check(pageState?.pathname === route, `${route} retains the requested pathname`);
    const documentResponse = documentResponses.slice(priorDocumentCount).find(({ url }) => url === targetUrl);
    check(documentResponse?.status === 200 && documentResponse.mimeType === 'text/html', `${route} returns HTML with HTTP 200`);
    if (route === '/Car-ing/') {
      const hashNavigation = await cdp.send('Runtime.evaluate', { expression: `location.hash = '#home'; location.hash`, returnByValue: true });
      await delay(100);
      check(hashNavigation.result?.value === '#home', 'hash navigation works under /Car-ing/');
    }
  }
  await delay(300);
  check(consoleErrors.length === 0, `no browser console errors${consoleErrors.length ? `: ${consoleErrors.join('; ')}` : ''}`);
  check(exceptions.length === 0, `no uncaught page exceptions${exceptions.length ? `: ${exceptions.join('; ')}` : ''}`);
  check(failedRequests.length === 0, `no failed page resources${failedRequests.length ? `: ${failedRequests.join('; ')}` : ''}`);
  check(externalRequests.length === 0, `no external network requests${externalRequests.length ? `: ${externalRequests.join('; ')}` : ''}`);
} finally {
  cdp?.close();
  if (browser && browser.exitCode === null) {
    const stopped = new Promise((resolvePromise) => browser.once('exit', resolvePromise));
    browser.kill();
    await Promise.race([stopped, delay(3000)]);
  }
  await new Promise((resolvePromise) => server.close(resolvePromise));
  for (let attempt = 0; attempt < 5; attempt++) {
    try { await rm(tempProfile, { recursive: true, force: true, maxRetries: 4, retryDelay: 200 }); break; }
    catch (error) { if (attempt === 4) throw error; await delay(300); }
  }
}

console.log(`Car-ing Edge smoke: ${checks.filter(({ passed }) => passed).length}/${checks.length} checks passed`);
for (const { passed, description } of checks) console.log(`${passed ? 'PASS' : 'FAIL'} ${description}`);
if (failed) process.exitCode = 1;
