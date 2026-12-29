import { createLogger, createServer, normalizePath, type InlineConfig, type Logger, type LogOptions } from 'vite';
import { loadExternalFrameworkPlugins, resolveSiteIcons, vitePluginVX, VX_DEV_STYLES_PATH, VX_FOUNDATION_STYLES_PATH, type VXPluginOptions } from './index.js';
import basicSsl from '@vitejs/plugin-basic-ssl';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { measureDevtools } from '@vx-foundation/runtime/devtools';
import type { DocumentLinkDescriptor, FaviconOption } from '@vx-foundation/types';
import { createDevelopmentDocumentPolicy, type DevelopmentDocumentPolicy } from './dev-document-policy.js';

/** The version shown in the startup banner: always the one of the installed package. */
const VX_VERSION = (createRequire(import.meta.url)('../package.json') as { version: string }).version;

export interface DevServerOptions {
  root: string;
  port?: number;
  /** Address to listen on. Defaults to the loopback address; `true` or `'0.0.0.0'` exposes the server to the network. */
  host?: string | boolean;
  strictPort?: boolean;
  https?: boolean;
  srcDir?: string;
  publicDir?: string;
  favicon?: FaviconOption;
  documentLinks?: readonly DocumentLinkDescriptor[];
  styles?: VXPluginOptions['styles'];
  designSystem?: VXPluginOptions['designSystem'];
  viewTransformers?: VXPluginOptions['viewTransformers'];
  routeMiddlewares?: VXPluginOptions['routeMiddlewares'];
  seo?: VXPluginOptions['seo'];
  externalFrameworkDiagnosticHints?: VXPluginOptions['externalFrameworkDiagnosticHints'];
}

/** Creates a VX-branded logger that masks Vite internals and silences virtual module noise. */
export function createVXDevLogger(_root?: string): Logger {
  const base = createLogger('info', { prefix: '[vx]' });
  const shouldSuppress = (msg: string): boolean => {
    return (
      msg.includes('/@id/__x00__') ||
      msg.includes('\0vx-') ||
      msg.includes('virtual:vx-') ||
      msg.includes('vx-browser-app')
    );
  };

  const sanitize = (msg: string): string => {
    return msg.replaceAll('[vite]', '[vx]');
  };

  return {
    ...base,
    info(msg: string, opts?: LogOptions) {
      if (shouldSuppress(msg)) return;
      base.info(sanitize(msg), opts);
    },
    warn(msg: string, opts?: LogOptions) {
      if (shouldSuppress(msg)) return;
      base.warn(sanitize(msg), opts);
    },
    warnOnce(msg: string, opts?: LogOptions) {
      if (shouldSuppress(msg)) return;
      base.warnOnce(sanitize(msg), opts);
    },
    error(msg: string, opts?: LogOptions) {
      base.error(sanitize(msg), opts);
    }
  };
}

/** Starts the route-aware VX development server with SSR, endpoints, actions, and Vite HMR. */
export async function startDevServer(options: DevServerOptions) {
  const startedAt = performance.now();
  const externalPlugins = await loadExternalFrameworkPlugins(resolve(options.root), options.srcDir ?? 'src', VX_VERSION, options.externalFrameworkDiagnosticHints ?? []);
  const documentPolicy = createDevelopmentDocumentPolicy();
  const config: InlineConfig = {
    root: resolve(options.root),
    html: { cspNonce: documentPolicy.placeholder },
    publicDir: resolve(options.root, options.publicDir ?? 'public'),
    customLogger: createVXDevLogger(resolve(options.root)),
    server: {
      host: options.host ?? '127.0.0.1',
      port: options.port ?? 4000,
      strictPort: options.strictPort ?? false,
      ...(options.https ? { https: {} } : {})
    },
    plugins: [...externalPlugins, vitePluginVX({
      pagesDir: `${options.srcDir ?? 'src'}/pages`,
      ...(options.styles ? { styles: options.styles } : {}),
      ...(options.designSystem ? { designSystem: options.designSystem } : {}),
      ...(options.viewTransformers ? { viewTransformers: options.viewTransformers } : {}),
      ...(options.routeMiddlewares ? { routeMiddlewares: options.routeMiddlewares } : {}),
      ...(options.seo ? { seo: options.seo } : {}),
      ...(options.externalFrameworkDiagnosticHints ? { externalFrameworkDiagnosticHints: options.externalFrameworkDiagnosticHints } : {})
    }) as unknown as NonNullable<InlineConfig['plugins']>[number]],
    appType: 'custom'
  };

  if (options.https) config.plugins!.push(basicSsl());
  const server = await createServer(config);
  let activeFactory: ((options?: Readonly<Record<string, unknown>>) => { handle(request: Request): Promise<Response>; shutdown?(): Promise<void> }) | undefined;
  let activeApplication: { handle(request: Request): Promise<Response>; shutdown?(): Promise<void> } | undefined;
  const publicDirectory = resolve(options.root, options.publicDir ?? 'public');
  server.watcher.on('all', (_event, filePath) => {
    // Only files inside the public folder count: a project under `C:\\Users\\Public` or a `publications` module must keep hot reload.
    const isPublic = `${normalizePath(filePath)}/`.startsWith(`${normalizePath(publicDirectory)}/`);
    const isVx = filePath.endsWith('.vx');
    const isFavicon = isFaviconCandidate(publicDirectory, filePath, options.favicon);
    if (!isVx && !isPublic && !isFavicon) return;
    const previous = activeApplication;
    activeFactory = undefined;
    activeApplication = undefined;
    void previous?.shutdown?.().catch(() => {});

    // Invalidate virtual:vx-server-app so server.ssrLoadModule re-evaluates the fresh route tree
    const serverAppModule = server.moduleGraph.getModuleById('\0vx-server-app') ?? server.moduleGraph.getModuleById('virtual:vx-server-app');
    if (serverAppModule) {
      server.moduleGraph.invalidateModule(serverAppModule);
    }

    if (isPublic || isFavicon || _event === 'add' || _event === 'unlink') {
      server.ws.send({ type: 'full-reload', path: '*' });
    }
  });
  server.httpServer?.once('close', () => {
    void activeApplication?.shutdown?.().catch(() => {});
  });

  // The application answers a failed request with a bare status 500. While developing, the cause
  // (a compile or type error, a failing loader) is what the developer needs to see.
  const requestFailures = new WeakMap<Request, unknown>();
  server.middlewares.use(async (incoming: IncomingMessage, outgoing: ServerResponse, next: (error?: unknown) => void) => {
    if (!isApplicationRequest(incoming)) return next();
    const requestAbort = createRequestAbort(incoming, outgoing);
    try {
      const serverModule = await server.ssrLoadModule('virtual:vx-server-app') as {
        createVXServerApplication(options?: Readonly<Record<string, unknown>>): { handle(request: Request): Promise<Response>; shutdown?(): Promise<void> };
      };
      if (!activeApplication || activeFactory !== serverModule.createVXServerApplication) {
        const previous = activeApplication;
        activeFactory = serverModule.createVXServerApplication;
        activeApplication = serverModule.createVXServerApplication({
          clientEntry: '/@id/__x00__vx-browser-app',
          styles: devDocumentStyles(options.styles?.files ?? []),
          ...(options.documentLinks?.length ? { documentLinks: options.documentLinks } : {}),
          icons: resolveSiteIcons({
            root: resolve(options.root),
            publicDir: resolve(options.root, options.publicDir ?? 'public'),
            ...(options.favicon !== undefined ? { favicon: options.favicon } : {})
          }),
          contentSecurityPolicy: false,
          devtools: true,
          onError: (error: unknown, request: Request) => { requestFailures.set(request, error); }
        });
        if (previous) {
          await previous.shutdown?.().catch(() => {});
        }
      }
      const request = toRequest(incoming, requestAbort.signal);
      const response = await activeApplication.handle(request);
      const failure = requestFailures.get(request);
      if (failure !== undefined && response.status >= 500) {
        // No page was rendered for the failure: hand the cause to the error page of the dev server.
        if (response.headers.get('content-type')?.startsWith('text/plain')) throw failure;
        // The application rendered its own error page: keep it, and still show the cause in the terminal.
        server.config.logger.error(failure instanceof Error ? failure.stack ?? failure.message : String(failure), { timestamp: true });
      }
      requestAbort.responseStarted();
      if (response.status === 404 && !acceptsApplicationDocument(incoming.method, incoming.url, incoming.headers.accept)) return next();
      await writeResponse(server, documentPolicy, incoming, outgoing, response);
    } catch (cause) {
      server.ssrFixStacktrace(cause as Error);
      next(cause);
    } finally {
      requestAbort.dispose();
    }
  });

  await server.listen();
  let routeCount = 0;
  try {
    const application = await server.ssrLoadModule('virtual:vx-server-app') as { routes?: readonly unknown[] };
    routeCount = application.routes?.length ?? 0;
  } catch {
    // The dev server remains usable when the application graph is not yet loadable.
  }
  const readyMs = Math.max(0, performance.now() - startedAt);
  measureDevtools('vx.dev.startup', readyMs, 'ms', {
    routes: routeCount,
    root: resolve(options.root),
    https: Boolean(options.https)
  });
  const localURL = server.resolvedUrls?.local?.[0] ?? `${options.https ? 'https' : 'http'}://localhost:${options.port ?? 4000}/`;
  console.log(`VX ${VX_VERSION}
  Local     ${localURL}
  Routes    ${routeCount}
  Ready     ${Math.round(readyMs)}ms`);
  return server;
}

function isApplicationRequest(request: IncomingMessage): boolean {
  const rawURL = request.url ?? '/';
  const pathname = rawURL.split(/[?#]/, 1)[0] ?? '/';
  if (pathname === '/robots.txt' || pathname === '/sitemap.xml') return true;
  if (pathname.startsWith('/@') || pathname.startsWith('/__vite') || pathname.startsWith('/node_modules/') || pathname.startsWith('/src/')) return false;
  if (pathname.startsWith('/_vx/rpc/') || pathname === '/api' || pathname.startsWith('/api/') || pathname.startsWith('/.well-known/')) return true;
  if (request.method !== 'GET' && request.method !== 'HEAD') return true;
  if (acceptsApplicationDocument(request.method, rawURL, request.headers.accept)) return true;
  if (!/\.[A-Za-z0-9]+$/.test(pathname)) return true;
  // A dot does not make a file: `/users/john.doe` and `/docs/v1.2` are pages. A browser opening a page asks for HTML,
  // and the application's "not found" still falls through to the file server.
  const accept = Array.isArray(request.headers.accept) ? request.headers.accept.join(',') : request.headers.accept;
  return Boolean(accept?.includes('text/html'));
}

function toRequest(incoming: IncomingMessage, signal: AbortSignal): Request {
  const host = incoming.headers.host ?? 'localhost';
  const protocol = 'encrypted' in incoming.socket && incoming.socket.encrypted ? 'https' : 'http';
  const headers = new Headers();
  for (const [name, value] of Object.entries(incoming.headers)) {
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else if (value !== undefined) headers.set(name, value);
  }
  const method = incoming.method ?? 'GET';
  const init: RequestInit & { duplex?: 'half' } = { method, headers, signal };
  if (method !== 'GET' && method !== 'HEAD') {
    init.body = Readable.toWeb(incoming) as ReadableStream<Uint8Array>;
    init.duplex = 'half';
  }
  return new Request(requestURL(incoming.url, `${protocol}://${host}`), init);
}

/**
 * Builds the request address from the path alone. A target such as `//other.test/x`, `/\other.test/x` or an absolute
 * `http://other.test/x` would otherwise replace the host, and every same-origin check downstream would compare
 * against an origin the caller chose.
 */
export function requestURL(target: string | undefined, origin: string): URL {
  const raw = target ?? '/';
  const path = raw.startsWith('/') || raw.startsWith('\\') ? raw.replace(/^[/\\]+/, '/') : '/';
  return new URL(`${origin}${path}`);
}

export function createRequestAbort(
  incoming: Pick<IncomingMessage, 'once' | 'removeListener' | 'complete'>,
  outgoing?: Pick<ServerResponse, 'once' | 'removeListener' | 'writableEnded'>,
  timeoutMs = 120_000
): { signal: AbortSignal; responseStarted(): void; dispose(): void } {
  const controller = new AbortController();
  const abort = (): void => {
    if (!controller.signal.aborted) controller.abort(new DOMException('Client request disconnected.', 'AbortError'));
  };
  const close = (): void => { if (!incoming.complete) abort(); };
  // The request of a GET is complete as soon as its headers arrive, so a visitor who leaves while the
  // answer is still streaming is only visible on the response side.
  const responseClosed = (): void => { if (!outgoing?.writableEnded) abort(); };
  const timeout = setTimeout(() => {
    if (!controller.signal.aborted) controller.abort(new DOMException('Request timed out.', 'TimeoutError'));
  }, timeoutMs);
  incoming.once('aborted', abort);
  incoming.once('close', close);
  outgoing?.once('close', responseClosed);
  return {
    signal: controller.signal,
    // The limit is for producing an answer; a stream that has started may stay open as long as it is read.
    responseStarted() { clearTimeout(timeout); },
    dispose() {
      clearTimeout(timeout);
      incoming.removeListener('aborted', abort);
      incoming.removeListener('close', close);
      outgoing?.removeListener('close', responseClosed);
    }
  };
}

async function writeResponse(
  server: { transformIndexHtml(url: string, html: string): Promise<string> },
  documentPolicy: DevelopmentDocumentPolicy,
  incoming: IncomingMessage,
  outgoing: ServerResponse,
  response: Response
): Promise<void> {
  const headers: Record<string, string | string[]> = {};
  response.headers.forEach((value, name) => {
    if (name.toLowerCase() !== 'set-cookie') headers[name] = value;
  });
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (cookies.length > 0) headers['set-cookie'] = cookies;
  else if (response.headers.has('set-cookie')) headers['set-cookie'] = response.headers.get('set-cookie')!;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('text/html')) {
    const html = await response.text();
    const transformed = documentPolicy.apply(await server.transformIndexHtml(incoming.url ?? '/', html), headers);
    headers['content-length'] = String(Buffer.byteLength(transformed));
    outgoing.writeHead(response.status, headers);
    if (incoming.method === 'HEAD') outgoing.end();
    else outgoing.end(transformed);
    return;
  }
  outgoing.writeHead(response.status, headers);
  if (!response.body || incoming.method === 'HEAD') { outgoing.end(); return; }
  const stream = Readable.fromWeb(response.body as unknown as Parameters<typeof Readable.fromWeb>[0]);
  try {
    // `pipeline` settles when the visitor leaves too, and cancels the application stream instead of leaving it running.
    await pipeline(stream, outgoing);
  } catch (cause) {
    if (outgoing.destroyed || (cause as NodeJS.ErrnoException | undefined)?.code === 'ERR_STREAM_PREMATURE_CLOSE') return;
    throw cause;
  }
}

function devDocumentStyles(files: readonly string[]): readonly string[] {
  return Object.freeze([
    VX_FOUNDATION_STYLES_PATH,
    ...files.map((file) => devStylePath(file)),
    VX_DEV_STYLES_PATH
  ]);
}

function devStylePath(file: string): string {
  const normalized = file.replaceAll('\\', '/').replace(/^\.\//, '');
  if (!normalized || normalized.startsWith('/') || normalized.split('/').includes('..') || normalized.includes('\0')) {
    throw new TypeError(`VX style file '${file}' must be a safe project-relative path.`);
  }
  return `/${normalized}`;
}

function isFaviconCandidate(publicDir: string, filePath: string, config: FaviconOption | undefined): boolean {
  const candidate = relative(publicDir, filePath);
  if (!candidate || candidate === '..' || candidate.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || candidate.startsWith('../') || candidate.startsWith('..\\')) return false;
  const publicRelative = candidate.replaceAll('\\', '/');
  if (typeof config === 'string') return publicRelative === config.replace(/^\.\//, '').replaceAll('\\', '/');
  if (config && typeof config === 'object') {
    const configured = [config.source, config.fallback === false ? undefined : config.fallback, config.appleTouchIcon === false ? undefined : config.appleTouchIcon]
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.replace(/^\.\//, '').replaceAll('\\', '/'));
    if (configured.includes(publicRelative)) return true;
  }
  const name = publicRelative.split('/').at(-1) ?? '';
  return /^(?:favicon(?:-\d{1,4}x\d{1,4})?\.(?:svg|png|ico)|apple-touch-icon\.png)$/i.test(name);
}

function acceptsApplicationDocument(method: string | undefined, url: string | undefined, accept: string | string[] | undefined): boolean {
  if (method !== 'GET' && method !== 'HEAD') return false;
  if (!url) return false;
  const pathname = url.split(/[?#]/, 1)[0] ?? '/';
  if (/\.[A-Za-z0-9]+$/.test(pathname)) return false;
  const value = Array.isArray(accept) ? accept.join(',') : accept;
  return !value || value.includes('text/html') || value.includes('*/*');
}
