import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { VX_DEV_STYLES_PATH, VX_FOUNDATION_STYLES_PATH } from '../src/index.js';
import { createVXDevLogger, startDevServer } from '../src/dev-server.js';

describe('Dev Server', () => {
  it('exports startDevServer and createVXDevLogger', () => {
    expect(startDevServer).toBeTypeOf('function');
    expect(createVXDevLogger).toBeTypeOf('function');
  });

  it('silences internal virtual module noise and sanitizes [vite] to [vx]', () => {
    const logger = createVXDevLogger();
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    try {
      // Internal virtual module noise should be suppressed
      logger.info('hmr update /@id/__x00__vx-browser-app');
      expect(logSpy).not.toHaveBeenCalled();

      logger.info('hmr update virtual:vx-app');
      expect(logSpy).not.toHaveBeenCalled();

      // Real user project files should pass through with [vx] branding
      logger.info('page reload src/pages/reports/page.vx', { timestamp: true });
      expect(logSpy).toHaveBeenCalled();
      const output = logSpy.mock.calls[0]?.[0];
      expect(output).toContain('[vx]');
      expect(output).not.toContain('[vite]');
      expect(output).toContain('src/pages/reports/page.vx');
    } finally {
      logSpy.mockRestore();
    }
  });

  it('links compiler-extracted and configured styles into server-rendered development documents', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-dev-style-test-'));
    const pages = path.join(root, 'src', 'pages');
    fs.mkdirSync(pages, { recursive: true });
    fs.writeFileSync(path.join(root, 'global.css'), 'html { background: rgb(1 2 3); }');
    fs.writeFileSync(path.join(pages, 'route.json'), JSON.stringify({ render: 'server', hydration: 'none' }));
    fs.writeFileSync(path.join(pages, 'page.vx'), `#view
  View @page { Text("Styled") @title }
  @page { flow: vertical gap: md inset: xl }
  @title { typography: display.md tone: strong }
#end view`);

    const startupLog = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const server = await startDevServer({ root, port: 0, styles: { mode: 'static', files: ['global.css'] } });
    try {
      expect(startupLog).toHaveBeenCalledWith(expect.stringMatching(/^VX \d+\.\d+\.\d+/));
      expect(startupLog).toHaveBeenCalledWith(expect.stringContaining('Routes'));
      expect(startupLog).toHaveBeenCalledWith(expect.stringContaining('Ready'));
      const address = server.httpServer?.address();
      if (!address || typeof address === 'string') throw new Error('VX test server did not expose a TCP port.');
      const origin = `http://127.0.0.1:${address.port}`;
      const html = await (await fetch(`${origin}/`)).text();
      expect(html).toContain(`href="${VX_FOUNDATION_STYLES_PATH}"`);
      expect(html).toContain('href="/global.css"');
      expect(html).toContain(`href="${VX_DEV_STYLES_PATH}"`);

      const foundationCss = await (await fetch(`${origin}${VX_FOUNDATION_STYLES_PATH}`)).text();
      expect(foundationCss).toContain('box-sizing: border-box');
      expect(foundationCss).toContain('body { margin: 0');

      const visualCss = await (await fetch(`${origin}${VX_DEV_STYLES_PATH}`)).text();
      expect(visualCss).toContain('flex-direction: column');
      expect(visualCss).toContain('gap: 1rem');
    } finally {
      startupLog.mockRestore();
      await server.close();
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 60_000);
});

describe('request address', () => {
  it('never lets the request target choose the origin', async () => {
    const { requestURL } = await import('../src/dev-server.js');
    const origin = 'http://127.0.0.1:4000';
    for (const target of ['//evil.test/_vx/rpc/x', '/\\evil.test/_vx/rpc/x', '\\\\evil.test/x', 'http://evil.test/x', '///evil.test/x']) {
      expect(requestURL(target, origin).origin, target).toBe(origin);
    }
    expect(requestURL('/a/b?c=1', origin).href).toBe('http://127.0.0.1:4000/a/b?c=1');
    expect(requestURL(undefined, origin).pathname).toBe('/');
  });
});

describe('request lifetime', () => {
  it('aborts when the visitor leaves while the answer is still streaming', async () => {
    const { createRequestAbort } = await import('../src/dev-server.js');
    const { EventEmitter } = await import('node:events');
    const incoming = Object.assign(new EventEmitter(), { complete: true });
    const outgoing = Object.assign(new EventEmitter(), { writableEnded: false });
    const request = createRequestAbort(incoming as never, outgoing as never);
    expect(request.signal.aborted).toBe(false);
    outgoing.emit('close');
    expect(request.signal.aborted).toBe(true);
    request.dispose();
  });

  it('does not abort an answer that finished normally, and stops timing once it has started', async () => {
    const { createRequestAbort } = await import('../src/dev-server.js');
    const { EventEmitter } = await import('node:events');
    const incoming = Object.assign(new EventEmitter(), { complete: true });
    const outgoing = Object.assign(new EventEmitter(), { writableEnded: false });
    const request = createRequestAbort(incoming as never, outgoing as never, 20);
    request.responseStarted();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(request.signal.aborted).toBe(false);
    outgoing.writableEnded = true;
    outgoing.emit('close');
    expect(request.signal.aborted).toBe(false);
    request.dispose();
  });
});
