import type { DefinedEndpoint } from './endpoints.js';
import type { CompiledModuleGraph, ServerModule } from './modules.js';
import {
  generateOpenApiDocument,
  type OpenApiDocument,
  type OpenApiGeneratorOptions,
  type OpenApiRuntimeEndpointDescriptor
} from './openapi.js';
import { json } from './responses.js';
import type { ServerHandler, ServerRequestContext } from './types.js';

export type OpenApiUiTheme = 'swagger' | 'scalar' | 'explorer';

export interface OpenApiHandlerOptions extends OpenApiGeneratorOptions {
  readonly specPath?: string;
  readonly docsPath?: string;
  readonly ui?: OpenApiUiTheme;
}

export function createOpenApiHandler(
  moduleOrGraph: ServerModule | CompiledModuleGraph | { readonly moduleGraph?: CompiledModuleGraph } | undefined,
  options: OpenApiHandlerOptions
): {
  readonly specPath: string;
  readonly docsPath: string;
  readonly document: OpenApiDocument;
  dispatch(context: ServerRequestContext): Response | Promise<Response | undefined> | undefined;
  handler: ServerHandler;
} {
  const specPath = options.specPath ?? '/api/openapi.json';
  const docsPath = options.docsPath ?? '/api/docs';
  const uiTheme: OpenApiUiTheme = options.ui ?? 'swagger';
  let currentDocument = generateOpenApiDocument(moduleOrGraph, options);
  let runtimeLoaded = !(options.runtimeEndpoints?.some((ep) => typeof ep.load === 'function'));

  const ensureRuntimeEndpointsLoaded = async (): Promise<OpenApiDocument> => {
    if (runtimeLoaded) return currentDocument;
    runtimeLoaded = true;
    const discoveredDefined: DefinedEndpoint[] = [...(options.endpoints ?? [])];
    const remainingRuntime: OpenApiRuntimeEndpointDescriptor[] = [];

    for (const ep of options.runtimeEndpoints ?? []) {
      if (typeof ep.load === 'function') {
        try {
          const mod = await ep.load();
          const candidate = (mod['default'] ?? mod['endpoint']) as DefinedEndpoint | undefined;
          if (candidate && typeof candidate === 'object' && candidate.kind === 'vx.server.endpoint') {
            discoveredDefined.push(
              Object.freeze({
                ...candidate,
                contract: Object.freeze({
                  ...candidate.contract,
                  path: candidate.contract.path ?? ep.path
                })
              })
            );
            continue;
          }
        } catch {
          /* fall back to static descriptor */
        }
      }
      remainingRuntime.push(ep);
    }

    currentDocument = generateOpenApiDocument(moduleOrGraph, {
      ...options,
      endpoints: discoveredDefined,
      runtimeEndpoints: remainingRuntime
    });
    return currentDocument;
  };

  const renderForPath = (doc: OpenApiDocument, context: ServerRequestContext): Response | undefined => {
    if (context.url.pathname === specPath) {
      return json(doc);
    }
    if (context.url.pathname === docsPath) {
      const html = renderOpenApiExplorerHtml(doc, specPath, uiTheme);
      return new Response(context.request.method === 'HEAD' ? null : html, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store'
        }
      });
    }
    return undefined;
  };

  const dispatch = (context: ServerRequestContext): Response | Promise<Response | undefined> | undefined => {
    if (context.request.method !== 'GET' && context.request.method !== 'HEAD') return undefined;
    if (context.url.pathname !== specPath && context.url.pathname !== docsPath) return undefined;
    if (runtimeLoaded) {
      return renderForPath(currentDocument, context);
    }
    return ensureRuntimeEndpointsLoaded().then((doc) => renderForPath(doc, context));
  };

  return Object.freeze({
    specPath,
    docsPath,
    get document() {
      return currentDocument;
    },
    dispatch,
    async handler(context: ServerRequestContext): Promise<Response> {
      const response = await dispatch(context);
      if (response) return response;
      return new Response('Not Found', { status: 404 });
    }
  });
}

export function renderOpenApiExplorerHtml(
  document: OpenApiDocument,
  specPath = '/api/openapi.json',
  ui: OpenApiUiTheme = 'swagger'
): string {
  const title = escapeHtml(document.info.title);
  const version = escapeHtml(document.info.version);
  const description = document.info.description ? escapeHtml(document.info.description) : '';
  const safeSpecPath = escapeHtml(specPath);

  if (ui === 'scalar') {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} v${version} — API Reference</title>
</head>
<body>
  <script id="api-reference" data-url="${safeSpecPath}"></script>
  <script src="https://cdn.jsdelivr.net/npm/@scalar/api-reference"></script>
</body>
</html>`;
  }

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title} v${version} — OpenAPI Explorer</title>
  <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  <style>
    body { margin: 0; background: #fafafa; font-family: system-ui, -apple-system, sans-serif; }
    .vx-openapi-banner { background: #0f172a; color: #f8fafc; padding: 12px 24px; display: flex; align-items: center; justify-content: space-between; font-size: 13px; }
    .vx-openapi-banner a { color: #38bdf8; text-decoration: none; font-family: monospace; }
  </style>
</head>
<body>
  <div class="vx-openapi-banner">
    <div><strong>${title}</strong> <span>v${version}</span> ${description ? `— <span>${description}</span>` : ''}</div>
    <div>OpenAPI 3.1.0 Spec: <a href="${safeSpecPath}">${safeSpecPath}</a></div>
  </div>
  <div id="swagger-ui"></div>
  <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
  <script>
    window.onload = function() {
      if (window.SwaggerUIBundle) {
        window.SwaggerUIBundle({
          url: ${JSON.stringify(specPath)},
          dom_id: '#swagger-ui',
          deepLinking: true,
          presets: [window.SwaggerUIBundle.presets.apis]
        });
      }
    };
  </script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
