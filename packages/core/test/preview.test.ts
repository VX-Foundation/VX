import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startPreview, type PreviewHandle } from '../src/preview.js';

function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      probe.close(() => (address && typeof address === 'object' ? resolvePort(address.port) : reject(new Error('No port.'))));
    });
  });
}

/** A request whose path is sent as written: `fetch` would tidy `..` away before the server sees it. */
function raw(url: string, path: string): Promise<{ status: number; body: string }> {
  const { hostname, port } = new URL(url);
  return new Promise((resolveResponse, reject) => {
    const outgoing = request({ hostname, port, path, method: 'GET' }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => { body += chunk; });
      response.on('end', () => resolveResponse({ status: response.statusCode ?? 0, body }));
    });
    outgoing.once('error', reject);
    outgoing.end();
  });
}

describe('vx preview of a static build', () => {
  let root: string;
  let preview: PreviewHandle;

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'vx-preview-'));
    mkdirSync(join(root, 'dist/client/assets'), { recursive: true });
    mkdirSync(join(root, 'dist/client/about'), { recursive: true });
    writeFileSync(join(root, 'dist/client/index.html'), '<h1>Home</h1>');
    writeFileSync(join(root, 'dist/client/about/index.html'), '<h1>About</h1>');
    writeFileSync(join(root, 'dist/client/assets/app.js'), 'export {};');
    writeFileSync(join(root, 'dist/client/data.bin'), 'bytes');
    // Outside the folder that is served: nothing may reach it.
    writeFileSync(join(root, 'dist/secret.txt'), 'private');
    preview = await startPreview({ root, outDir: 'dist', port: await freePort() });
  });

  afterAll(async () => {
    await preview.close();
    rmSync(root, { recursive: true, force: true });
  });

  it('serves the page of a folder, and a page that changes is never kept by the browser', async () => {
    const home = await fetch(`${preview.url}/`);
    expect(home.status).toBe(200);
    expect(await home.text()).toBe('<h1>Home</h1>');
    expect(home.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(home.headers.get('cache-control')).toBe('no-cache');
    expect(home.headers.get('x-content-type-options')).toBe('nosniff');
    expect(home.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(await (await fetch(`${preview.url}/about`)).text()).toBe('<h1>About</h1>');
  });

  it('lets the browser keep the files under assets, whose names change with their content', async () => {
    const asset = await fetch(`${preview.url}/assets/app.js`);
    expect(asset.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(asset.headers.get('cache-control')).toBe('public, max-age=31536000, immutable');
    expect(asset.headers.get('content-length')).toBe('10');
  });

  it('sends a file of an unknown kind as plain bytes and answers 404 for what is not there', async () => {
    expect((await fetch(`${preview.url}/data.bin`)).headers.get('content-type')).toBe('application/octet-stream');
    const missing = await fetch(`${preview.url}/nowhere`);
    expect(missing.status).toBe(404);
    expect(await missing.text()).toBe('Not Found');
  });

  it('never serves a file outside the built site', async () => {
    for (const path of ['/../secret.txt', '/%2e%2e/secret.txt', '/..%2fsecret.txt', '/assets/../../secret.txt']) {
      const response = await raw(preview.url, path);
      expect([400, 404], path).toContain(response.status);
      expect(response.body, path).not.toContain('private');
    }
    // A backslash, a null byte and a broken escape are refused outright.
    for (const path of ['/..%5csecret.txt', '/index.html%00.png', '/%E0%A4%A']) {
      expect((await raw(preview.url, path)).status, path).toBe(400);
    }
  });
});

describe('vx preview start', () => {
  it('refuses a port that is not one and a project that was not built', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-preview-'));
    try {
      await expect(startPreview({ root, outDir: 'dist', port: 70000 })).rejects.toThrow("Invalid preview port '70000'.");
      await expect(startPreview({ root, outDir: 'dist', port: 0.5 })).rejects.toThrow('Invalid preview port');
      await expect(startPreview({ root, outDir: 'dist', port: await freePort() })).rejects.toThrow("Run 'vx build' first.");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('shows localhost when it listens on every address', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-preview-'));
    mkdirSync(join(root, 'dist/client'), { recursive: true });
    writeFileSync(join(root, 'dist/client/index.html'), 'ok');
    const port = await freePort();
    const preview = await startPreview({ root, outDir: 'dist', host: '0.0.0.0', port });
    try {
      expect(preview.url).toBe(`http://localhost:${port}`);
      expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('ok');
    } finally {
      await preview.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('runs the server of a build that has one, with the address it was given, and stops it', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-preview-'));
    mkdirSync(join(root, 'dist/server'), { recursive: true });
    writeFileSync(join(root, 'dist/server/server.mjs'), [
      "import { createServer } from 'node:http';",
      "createServer((request, response) => response.end(`${process.env.NODE_ENV}:${process.env.HOST}:${process.env.PORT}`))",
      '  .listen(Number(process.env.PORT), process.env.HOST);'
    ].join('\n'));
    const port = await freePort();
    const preview = await startPreview({ root, outDir: 'dist', port });
    try {
      expect(preview.url).toBe(`http://127.0.0.1:${port}`);
      let answer = '';
      for (let attempt = 0; attempt < 50 && !answer; attempt += 1) {
        try { answer = await (await fetch(preview.url)).text(); }
        catch { await new Promise((resolveWait) => setTimeout(resolveWait, 100)); }
      }
      expect(answer).toBe(`production:127.0.0.1:${port}`);
    } finally {
      await preview.close();
      // Closing twice is harmless: the process is already gone.
      await preview.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
    await expect(fetch(preview.url)).rejects.toThrow();
  });
});
