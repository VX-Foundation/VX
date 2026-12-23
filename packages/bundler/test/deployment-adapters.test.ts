import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runDeploymentAdapter } from '../src/adapters/registry.js';

const workspaces: string[] = [];

/** Echoes what the application actually received, so each adapter bridge can be asserted end to end. */
const APPLICATION = `export default function createVXServerApplication() {
  return {
    async handle(request) {
      return new Response(JSON.stringify({
        url: request.url,
        method: request.method,
        cookie: request.headers.get('cookie'),
        body: request.method === 'GET' || request.method === 'HEAD' ? null : await request.text()
      }), { headers: { 'content-type': 'application/json' } });
    }
  };
}
`;

function createBuild(): { outDir: string; clientDir: string; entry: string } {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-deployment-adapters-'));
  workspaces.push(outDir);
  const clientDir = path.join(outDir, 'client');
  fs.mkdirSync(path.join(clientDir, 'assets'), { recursive: true });
  fs.mkdirSync(path.join(clientDir, 'about'), { recursive: true });
  fs.writeFileSync(path.join(clientDir, 'assets', 'app.js'), 'export {};\n');
  fs.writeFileSync(path.join(clientDir, 'about', 'index.html'), '<!doctype html>');
  const entry = path.join(outDir, 'server', 'vx-server.mjs');
  fs.mkdirSync(path.dirname(entry), { recursive: true });
  fs.writeFileSync(entry, APPLICATION);
  return { outDir, clientDir, entry };
}

async function deploy(name: string): Promise<string> {
  const build = createBuild();
  const result = await runDeploymentAdapter(name, {
    outDir: build.outDir, clientDir: build.clientDir, serverEntry: build.entry, edgeEntry: build.entry, clientEntry: '/assets/vx-client.js', options: {}
  });
  if (!result.primaryEntry) throw new Error(`${name} adapter produced no entry.`);
  return result.primaryEntry;
}

afterEach(() => {
  vi.unstubAllGlobals();
  for (const workspace of workspaces.splice(0)) fs.rmSync(workspace, { recursive: true, force: true });
});

describe('AWS Lambda adapter', () => {
  it('forwards HTTP API v2 cookies and tolerates a forwarded-protocol list', async () => {
    const entry = await deploy('aws-lambda');
    const { handler } = await import(/* @vite-ignore */ pathToFileURL(entry).href) as { handler(event: unknown): Promise<{ statusCode: number; body: string }> };
    const response = await handler({
      rawPath: '/account',
      rawQueryString: 'tab=1',
      headers: { host: 'app.example', 'x-forwarded-proto': 'https,http' },
      cookies: ['session=abc', 'theme=dark'],
      requestContext: { http: { method: 'GET' } }
    });
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(Buffer.from(response.body, 'base64').toString('utf8'))).toMatchObject({
      url: 'https://app.example/account?tab=1',
      cookie: 'session=abc; theme=dark'
    });
  });
});

describe('Cloudflare adapter', () => {
  it('keeps mutation bodies away from the asset binding', async () => {
    const entry = await deploy('cloudflare-workers');
    const { default: worker } = await import(/* @vite-ignore */ pathToFileURL(entry).href) as { default: { fetch(request: Request, env: unknown): Promise<Response> } };
    const assetRequests: string[] = [];
    const env = {
      ASSETS: {
        async fetch(request: Request) {
          assetRequests.push(request.method);
          // A real binding reads the body it is handed, which is what used to break the application.
          if (request.body) await request.text();
          return new Response('Not Found', { status: 404 });
        }
      }
    };
    const post = await worker.fetch(new Request('https://app.example/submit', { method: 'POST', body: 'name=vx' }), env);
    expect(await post.json()).toMatchObject({ method: 'POST', body: 'name=vx' });
    expect(assetRequests).toEqual([]);

    await worker.fetch(new Request('https://app.example/page'), env);
    expect(assetRequests).toEqual(['GET']);
  });
});

describe('Deno adapter', () => {
  it('lets the application render paths that resolve to a directory', async () => {
    const entry = await deploy('deno');
    let serve: ((request: Request) => Promise<Response>) | undefined;
    vi.stubGlobal('Deno', {
      env: { get: () => undefined },
      errors: { NotFound: class NotFound extends Error {} },
      serve(_options: unknown, handler: (request: Request) => Promise<Response>) { serve = handler; },
      async stat(target: URL) { const stats = await fs.promises.stat(target); return { isFile: stats.isFile() }; },
      // Mirrors Deno: reading a directory fails with an error that is not NotFound.
      async readFile(target: URL) { return fs.promises.readFile(target); }
    });
    const runnable = path.join(path.dirname(entry), 'server.mjs');
    fs.copyFileSync(entry, runnable);
    await import(/* @vite-ignore */ pathToFileURL(runnable).href);
    if (!serve) throw new Error('Deno.serve was not called.');

    for (const pathname of ['/', '/about', '/missing']) {
      const response = await serve(new Request(`https://app.example${pathname}`));
      expect(response.headers.get('content-type')).toBe('application/json');
      expect(await response.json()).toMatchObject({ url: `https://app.example${pathname}` });
    }
    const asset = await serve(new Request('https://app.example/assets/app.js'));
    expect(asset.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
    expect(asset.headers.get('cache-control')).toContain('immutable');
  });
});
