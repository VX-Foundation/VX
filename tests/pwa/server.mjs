import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { extname, join } from 'node:path';
import { createMemoryMutationLedger } from '../../packages/types/dist/index.js';
import { createServerForm } from '../../packages/forms/dist/server.js';
import { schema } from '../../packages/forms/dist/index.js';
import { pwaFixtureOrigin, pwaFixturePort, pwaFixtureRoot } from './fixture-path.mjs';

if (!existsSync(join(pwaFixtureRoot, 'READY'))) throw new Error('P14 fixture is not prepared. Run node pwa/prepare-fixture.mjs first.');
const versions = Object.freeze({ v1: loadVersion('v1'), v2: loadVersion('v2') });
let epoch = 0;
let mutationLedger;
let mutationForm;
const state = {
  version: 'v1',
  fault: { mode: 'none', paths: [], delayMs: 0, failuresLeft: 0 },
  requestCounts: new Map(),
  mutationEffects: 0,
  mutationReplays: 0,
  mutationId: '',
  authGeneration: 0
};
resetState();

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url ?? '/', pwaFixtureOrigin);
    count(url.pathname);
    if (url.pathname === '/__vx_pwa/health') return send(response, 200, 'text/plain; charset=utf-8', 'ok', { 'cache-control': 'no-store' });
    if (url.pathname === '/__vx_pwa/state') return json(response, 200, publicState());
    if (url.pathname === '/__vx_pwa/control' && request.method === 'POST') return control(request, response);

    if (await applyFault(request, response, url.pathname)) return;
    const selected = versions[state.version];
    if (request.method === 'GET' || request.method === 'HEAD') {
      if (url.pathname === '/') return html(response, shellDocument('Home', selected, `<h1>VX PWA Stable fixture</h1><p id="fixture-version">${state.version}</p><a href="/products">Products</a><a href="/form">Form</a><a href="/account">Account</a>`), publicDocumentHeaders());
      if (url.pathname === '/products') return html(response, shellDocument('Products', selected, `<h1>Products</h1><p id="products-version">${state.version}</p><p id="mutation-effects">${state.mutationEffects}</p><img id="runtime-image" src="/runtime/runtime-image.svg" alt="Runtime image"><a href="/">Home</a>`), publicDocumentHeaders({ 'x-vx-render-tags': 'products,catalog' }));
      if (url.pathname === '/offline') return html(response, shellDocument('Offline', selected, '<h1>Offline fallback</h1><p id="offline-version">verified</p>'), publicDocumentHeaders());
      if (url.pathname === '/form') return html(response, formDocument(selected), publicDocumentHeaders());
      if (url.pathname === '/account') return account(request, response, selected);
      if (url.pathname === '/manifest.webmanifest') return file(response, selected.dir, 'manifest.webmanifest', 'application/manifest+json', 'public, max-age=0, must-revalidate');
      if (url.pathname === '/registration.js') return file(response, selected.dir, 'registration.js', 'text/javascript; charset=utf-8', 'no-cache');
      if (url.pathname === '/vx-service-worker.js') {
        response.setHeader('service-worker-allowed', '/');
        return file(response, selected.dir, 'vx-service-worker.js', 'text/javascript; charset=utf-8', 'no-cache');
      }
      if (url.pathname.startsWith('/vx.') && url.pathname.endsWith('.json')) return file(response, selected.dir, url.pathname.slice(1), 'application/json; charset=utf-8', 'no-cache');
      if (url.pathname.startsWith('/assets/')) return file(response, selected.dir, url.pathname.slice(1), mediaType(url.pathname), 'public, max-age=31536000, immutable');
      if (url.pathname === '/runtime/runtime-image.svg') return file(response, selected.dir, 'runtime/runtime-image.svg', 'image/svg+xml', 'public, max-age=300', { 'x-vx-pwa-cache': 'public' });
    }
    if (request.method === 'POST' && url.pathname === '/mutate') return mutation(request, response);
    if (request.method === 'POST' && url.pathname === '/login') return login(request, response);
    return send(response, 404, 'text/plain; charset=utf-8', 'Not found', { 'cache-control': 'no-store' });
  } catch (error) {
    if (!response.headersSent) send(response, 500, 'text/plain; charset=utf-8', error instanceof Error ? error.stack ?? error.message : String(error), { 'cache-control': 'no-store' });
    else response.destroy(error instanceof Error ? error : undefined);
  }
});

server.listen(pwaFixturePort, '127.0.0.1', () => console.log(`VX PWA P14 fixture listening at ${pwaFixtureOrigin}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));

function resetState() {
  epoch += 1;
  state.version = 'v1';
  state.fault = { mode: 'none', paths: [], delayMs: 0, failuresLeft: 0 };
  state.requestCounts.clear();
  state.mutationEffects = 0;
  state.mutationReplays = 0;
  state.mutationId = `p14-mutation-${String(epoch).padStart(8, '0')}`;
  state.authGeneration += 1;
  mutationLedger = createMemoryMutationLedger({ maxEntries: 128 });
  mutationForm = createServerForm({
    schema: schema.object({ quantity: schema.number().min(1).max(10) }),
    method: 'POST',
    authorization: 'public',
    csrf: 'same-origin',
    expectedOrigin: pwaFixtureOrigin,
    operationId: 'p14-products-mutation',
    applicationId: 'vx-p14',
    mutationScope: 'browser-e2e',
    mutationLedger,
    action: ({ values }) => {
      state.mutationEffects += values.quantity;
      return { ok: true, status: 200, redirect: '/products' };
    }
  });
}

async function control(request, response) {
  const body = await readJsonBody(request);
  if (body.reset === true) resetState();
  if (body.version !== undefined) {
    if (body.version !== 'v1' && body.version !== 'v2') return json(response, 400, { error: 'invalid version' });
    state.version = body.version;
  }
  if (body.fault !== undefined) {
    const fault = body.fault ?? {};
    const mode = fault.mode ?? 'none';
    if (!['none', 'slow', 'timeout', 'flaky', 'down'].includes(mode)) return json(response, 400, { error: 'invalid fault mode' });
    state.fault = {
      mode,
      paths: Array.isArray(fault.paths) ? fault.paths.filter((value) => typeof value === 'string' && value.startsWith('/')).slice(0, 16) : [],
      delayMs: Number.isFinite(fault.delayMs) ? Math.max(0, Math.min(5_000, Math.trunc(fault.delayMs))) : mode === 'timeout' ? 1_200 : mode === 'slow' ? 150 : 0,
      failuresLeft: Number.isFinite(fault.failuresLeft) ? Math.max(0, Math.min(16, Math.trunc(fault.failuresLeft))) : mode === 'flaky' ? 1 : 0
    };
  }
  return json(response, 200, publicState());
}

async function applyFault(request, response, pathname) {
  const fault = state.fault;
  if (fault.mode === 'none' || (fault.paths.length && !fault.paths.includes(pathname))) return false;
  if (fault.mode === 'slow' || fault.mode === 'timeout') await sleep(fault.delayMs);
  // A browser repeats a request whose connection was dropped, without telling the page. 'flaky' therefore
  // drops a counted number of connections, and 'down' drops every one: the origin cannot be reached at all.
  if (fault.mode === 'down') {
    request.socket.destroy();
    return true;
  }
  if (fault.mode === 'flaky' && fault.failuresLeft > 0) {
    fault.failuresLeft -= 1;
    request.socket.destroy();
    return true;
  }
  return false;
}

async function mutation(request, response) {
  const webRequest = await toWebRequest(request);
  const result = await mutationForm(webRequest);
  if (result.headers.get('x-vx-mutation-replayed') === '1') state.mutationReplays += 1;
  return pipeWebResponse(response, result);
}

async function login(request, response) {
  await drain(request);
  response.statusCode = 303;
  response.setHeader('location', '/account');
  response.setHeader('set-cookie', `vx_p14_auth=${state.authGeneration}; Path=/; HttpOnly; SameSite=Lax`);
  response.setHeader('cache-control', 'no-store');
  response.end();
}

function account(request, response, selected) {
  const authenticated = String(request.headers.cookie ?? '').includes(`vx_p14_auth=${state.authGeneration}`);
  if (!authenticated) {
    return html(response, `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Login</title></head><body><main><h1>Sign in</h1><form action="/login" method="post"><button type="submit">Sign in</button></form></main></body></html>`, { 'cache-control': 'private, no-store' });
  }
  return html(response, shellDocument('Account', selected, '<h1>Private account</h1><p id="private-marker">PRIVATE-P14</p>'), { 'cache-control': 'private, no-store', 'set-cookie': `vx_p14_seen=${state.authGeneration}; Path=/; SameSite=Lax` });
}

function formDocument(selected) {
  const body = `<h1>Product mutation</h1><output id="queue-state" aria-live="polite"></output><form id="mutation-form" action="/mutate" method="post" enctype="application/x-www-form-urlencoded"><input type="hidden" name="_vx_mutation" value="${state.mutationId}"><label for="quantity">Quantity</label><input id="quantity" name="quantity" type="number" value="1" min="1" max="10"><button type="submit">Mutate</button></form>`;
  return shellDocument('Form', selected, body, enhancedFormScript());
}

function enhancedFormScript() {
  return `<script>
  (() => {
    const form = document.getElementById('mutation-form');
    const output = document.getElementById('queue-state');
    const key = 'vx-p14-pending-mutation';
    const serialize = () => new URLSearchParams(new FormData(form)).toString();
    const send = async (body, replay = false) => {
      const response = await fetch('/mutate', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body });
      if (!response.ok) throw new Error('mutation failed: ' + response.status);
      const result = await response.json();
      if (!replay) {
        const duplicate = await fetch('/mutate', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded;charset=UTF-8' }, body });
        if (!duplicate.ok) throw new Error('duplicate replay failed: ' + duplicate.status);
      }
      localStorage.removeItem(key); output.textContent = replay ? 'replayed' : 'committed';
      if (result.redirect) location.assign(result.redirect);
    };
    form.addEventListener('submit', async (event) => {
      event.preventDefault(); const body = serialize();
      try { await send(body, false); }
      catch { localStorage.setItem(key, body); output.textContent = 'queued'; }
    });
    window.addEventListener('online', () => { const body = localStorage.getItem(key); if (body) void send(body, true).catch(() => undefined); });
  })();
  </script>`;
}

function shellDocument(title, selected, body, extraScript = '') {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="theme-color" content="#111111"><link rel="manifest" href="/manifest.webmanifest"><link rel="stylesheet" href="${selected.meta.cssPath}"><title>VX P14 — ${title}</title></head><body><main>${body}</main><script src="${selected.meta.appPath}"></script><script src="/registration.js"></script>${extraScript}</body></html>`;
}

// A public document the browser must fetch again on every visit: the HTTP cache of the browser sits in
// front of the service worker, and a document it may still reuse would never reach the origin, whatever
// the worker does. What these suites exercise is the cache the worker manages.
function publicDocumentHeaders(extra = {}) {
  return { 'cache-control': 'public, max-age=0', 'x-vx-pwa-cache': 'public', ...extra };
}
function html(response, body, headers = {}) { return send(response, 200, 'text/html; charset=utf-8', body, headers); }
function json(response, status, value) { return send(response, status, 'application/json; charset=utf-8', `${JSON.stringify(value)}\n`, { 'cache-control': 'no-store' }); }
function file(response, root, relativePath, type, cacheControl, extra = {}) {
  const path = join(root, relativePath);
  if (!existsSync(path)) return send(response, 404, 'text/plain; charset=utf-8', 'Not found', { 'cache-control': 'no-store' });
  return send(response, 200, type, readFileSync(path), { 'cache-control': cacheControl, ...extra });
}
function send(response, status, type, body, headers = {}) {
  response.statusCode = status;
  response.setHeader('content-type', type);
  response.setHeader('x-content-type-options', 'nosniff');
  for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
  if (Buffer.isBuffer(body) || typeof body === 'string') response.setHeader('content-length', Buffer.byteLength(body));
  response.end(body);
}
function mediaType(pathname) {
  switch (extname(pathname)) {
    case '.js': return 'text/javascript; charset=utf-8';
    case '.css': return 'text/css; charset=utf-8';
    case '.svg': return 'image/svg+xml';
    case '.json': return 'application/json; charset=utf-8';
    default: return 'application/octet-stream';
  }
}
function loadVersion(version) { const dir = join(pwaFixtureRoot, version); return Object.freeze({ dir, meta: JSON.parse(readFileSync(join(dir, 'fixture-meta.json'), 'utf8')) }); }
function count(pathname) { state.requestCounts.set(pathname, (state.requestCounts.get(pathname) ?? 0) + 1); }
function publicState() { const selected = versions[state.version]; return { version: state.version, selectedEffectiveRevision: selected.meta.effectiveRevision, selectedConfigurationRevision: selected.meta.configurationRevision, fault: state.fault, mutationEffects: state.mutationEffects, mutationReplays: state.mutationReplays, mutationId: state.mutationId, requestCounts: Object.fromEntries([...state.requestCounts.entries()].sort()) }; }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
async function drain(request) { for await (const _chunk of request) { /* drain */ } }
async function readJsonBody(request) { const chunks = []; for await (const chunk of request) chunks.push(chunk); return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}; }
async function toWebRequest(request) {
  const chunks = []; for await (const chunk of request) chunks.push(chunk);
  const headers = new Headers(); for (const [name, value] of Object.entries(request.headers)) if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  return new Request(new URL(request.url ?? '/', pwaFixtureOrigin), { method: request.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
}
async function pipeWebResponse(response, webResponse) {
  response.statusCode = webResponse.status;
  for (const [name, value] of webResponse.headers) response.setHeader(name, value);
  response.end(Buffer.from(await webResponse.arrayBuffer()));
}
