import { dehydrateQueryClient } from '../query/serialization.js';
import { serializeServerValue } from './serialization.js';
import type { ServerRenderContext } from './render.js';

export interface ServerResourceHint {
  relation: 'modulepreload' | 'preload' | 'prefetch';
  href: string;
  as?: 'script' | 'style' | 'font' | 'image' | 'video' | 'audio' | 'worker' | 'fetch';
  type?: string;
  crossOrigin?: 'anonymous';
  integrity?: string;
}

export interface ServerDocumentLink {
  rel: 'manifest';
  href: string;
  crossOrigin?: 'anonymous' | 'use-credentials';
}

export interface ServerStyleAsset {
  href: string;
  integrity?: string;
  crossOrigin?: 'anonymous';
}

export interface ServerIconAsset {
  rel: 'icon' | 'apple-touch-icon';
  href: string;
  type?: 'image/svg+xml' | 'image/png' | 'image/vnd.microsoft.icon';
  sizes?: string;
}

export interface RenderDocumentOptions {
  context: ServerRenderContext;
  html: string;
  head?: string;
  language?: string;
  title?: string;
  csrfToken?: string;
  clientEntry?: string;
  clientEntryIntegrity?: string;
  styles?: readonly string[];
  styleAssets?: readonly ServerStyleAsset[];
  icons?: readonly ServerIconAsset[];
  documentLinks?: readonly ServerDocumentLink[];
  resourceHints?: readonly ServerResourceHint[];
  status?: number;
  headers?: HeadersInit;
  onComplete?: () => void;
}

export interface RenderedDocument {
  status: number;
  headers: Headers;
  html: string;
  stream?: ReadableStream<Uint8Array>;
}

interface DeferredBoundaryLike {
  id: string;
  promise: Promise<string>;
}

export function renderDocument(options: RenderDocumentOptions): RenderedDocument {
  const context = options.context;
  const head = buildHead(options);
  const nonceAttribute = context.nonce ? ` nonce="${escapeAttribute(context.nonce)}"` : '';
  const streamBootstrap = context.streaming === 'stream' && context.nonce ? createStreamBootstrap(context.nonce) : '';
  const opening = `<!doctype html><html lang="${escapeAttribute(options.language ?? 'en')}"><head>${head}${streamBootstrap}</head><body><main id="vx-app" data-vx-ssr="${escapeAttribute(context.routeId)}">`;
  const closing = (): string => {
    const state = serializeServerValue({
      routeId: context.routeId,
      url: context.requestURL.href,
      hydration: context.hydration,
      queries: dehydrateQueryClient(context.runtime.queryClient),
      islands: context.islands,
      resumable: context.resumable,
      forms: context.formStates
    });
    const stateScript = context.hydration === 'none' ? '' : `<script type="application/json" id="__VX_STATE__"${nonceAttribute}>${state}</script>`;
    const clientScript = context.hydration === 'none' || !options.clientEntry
      ? ''
      : `<script type="module" src="${escapeAttribute(options.clientEntry)}"${options.clientEntryIntegrity ? ` integrity="${escapeAttribute(options.clientEntryIntegrity)}" crossorigin="anonymous"` : ''}${nonceAttribute}></script>`;
    return `</main>${stateScript}${clientScript}</body></html>`;
  };
  const headers = new Headers(options.headers);
  if (!headers.has('content-type')) headers.set('content-type', 'text/html; charset=utf-8');
  if (!headers.has('x-content-type-options')) headers.set('x-content-type-options', 'nosniff');

  if (context.streaming === 'stream' && context.deferred.length > 0) {
    return {
      status: options.status ?? 200,
      headers,
      html: `${opening}${options.html}${closing()}`,
      stream: createDocumentStream(opening, options.html, closing, context.deferred, context.nonce, context.signal, options.onComplete)
    };
  }
  return { status: options.status ?? 200, headers, html: `${opening}${options.html}${closing()}` };
}

function createStreamBootstrap(nonce?: string): string {
  const nonceAttribute = nonce ? ` nonce="${escapeAttribute(nonce)}"` : '';
  const code = `(()=>{const a=s=>{try{const e=JSON.parse(s.textContent||'{}');const p=e&&e.version===1?e.value:null;if(!p||typeof p.id!=='string'){s.remove();return}if(typeof p.html==='string'){const w=document.createTreeWalker(document,NodeFilter.SHOW_COMMENT);let b=null,d=null;while(w.nextNode()){const c=w.currentNode;if(c.data==='vx:stream:'+p.id+':start')b=c;if(c.data==='vx:stream:'+p.id+':end'){d=c;break}}if(b&&d&&b.parentNode===d.parentNode){const r=document.createRange();r.setStartAfter(b);r.setEndBefore(d);r.deleteContents();const t=document.createElement('template');t.innerHTML=p.html;d.parentNode.insertBefore(t.content,d)}}s.remove()}catch{s.remove()}};const q=n=>{if(n.nodeType===1){if(n.matches&&n.matches('script[data-vx-stream]'))a(n);if(n.querySelectorAll)n.querySelectorAll('script[data-vx-stream]').forEach(a)}};new MutationObserver(rs=>rs.forEach(r=>r.addedNodes.forEach(q))).observe(document.documentElement,{childList:true,subtree:true});})();`;
  return `<script${nonceAttribute}>${code}</script>`;
}

function createDocumentStream(
  opening: string,
  shell: string,
  closing: () => string,
  deferred: readonly DeferredBoundaryLike[],
  nonce?: string,
  signal?: AbortSignal,
  onComplete?: () => void
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let completed = false;
  let cancelled = false;
  let aborted: unknown;
  let terminate = (): void => undefined;
  const termination = new Promise<undefined>((resolve) => { terminate = () => resolve(undefined); });
  const abort = (): void => { aborted = signal?.reason ?? new DOMException('Request aborted.', 'AbortError'); terminate(); };
  if (signal?.aborted) abort();
  else signal?.addEventListener('abort', abort, { once: true });
  const complete = (): void => { if (!completed) { completed = true; onComplete?.(); } };
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        if (aborted) { controller.error(aborted); return; }
        controller.enqueue(encoder.encode(`${opening}${shell}`));
        const pending = deferred.map((boundary, index) => boundary.promise.then(
          (html) => ({ index, id: boundary.id, html }),
          () => ({ index, id: boundary.id, error: true as const })
        ));
        const active = new Map(pending.map((promise, index) => [index, promise]));
        while (active.size > 0) {
          const result = await Promise.race([...active.values(), termination]);
          if (!result) {
            if (aborted && !cancelled) controller.error(aborted);
            return;
          }
          active.delete(result.index);
          const payload = 'html' in result
            ? serializeServerValue({ id: result.id, html: result.html })
            : serializeServerValue({ id: result.id, html: '', error: true });
          const nonceAttribute = nonce ? ` nonce="${escapeAttribute(nonce)}"` : '';
          controller.enqueue(encoder.encode(`<script type="application/json" data-vx-stream${nonceAttribute}>${payload}</script>`));
        }
        if (cancelled || aborted) return;
        controller.enqueue(encoder.encode(closing()));
        controller.close();
      } finally {
        signal?.removeEventListener('abort', abort);
        complete();
      }
    },
    cancel() { cancelled = true; terminate(); complete(); }
  });
}

function buildHead(options: RenderDocumentOptions): string {
  const pieces = ['<meta charset="utf-8">', '<meta name="viewport" content="width=device-width,initial-scale=1">'];
  if (options.title) pieces.push(`<title>${escapeHtml(options.title)}</title>`);
  if (options.csrfToken) pieces.push(`<meta name="vx-csrf" content="${escapeAttribute(options.csrfToken)}">`);
  for (const hint of options.resourceHints ?? []) pieces.push(renderResourceHint(hint));
  for (const href of options.styles ?? []) pieces.push(`<link rel="stylesheet" href="${escapeAttribute(href)}">`);
  for (const style of options.styleAssets ?? []) pieces.push(`<link rel="stylesheet" href="${escapeAttribute(style.href)}"${style.integrity ? ` integrity="${escapeAttribute(style.integrity)}" crossorigin="${style.crossOrigin ?? 'anonymous'}"` : ''}>`);
  for (const icon of options.icons ?? []) pieces.push(renderIconAsset(icon));
  for (const link of options.documentLinks ?? []) pieces.push(renderDocumentLink(link));
  if (options.head) pieces.push(options.head);
  return pieces.join('');
}


function renderDocumentLink(link: ServerDocumentLink): string {
  const attributes = [`rel="${link.rel}"`, `href="${escapeAttribute(link.href)}"`];
  if (link.crossOrigin) attributes.push(`crossorigin="${link.crossOrigin}"`);
  return `<link ${attributes.join(' ')}>`;
}

function renderIconAsset(icon: ServerIconAsset): string {
  const attributes = [`rel="${icon.rel}"`, `href="${escapeAttribute(icon.href)}"`];
  if (icon.type) attributes.push(`type="${escapeAttribute(icon.type)}"`);
  if (icon.sizes) attributes.push(`sizes="${escapeAttribute(icon.sizes)}"`);
  return `<link ${attributes.join(' ')}>`;
}

function renderResourceHint(hint: ServerResourceHint): string {
  const attributes = [`rel="${hint.relation}"`, `href="${escapeAttribute(hint.href)}"`];
  if (hint.as) attributes.push(`as="${hint.as}"`);
  if (hint.type) attributes.push(`type="${escapeAttribute(hint.type)}"`);
  if (hint.crossOrigin) attributes.push(`crossorigin="${hint.crossOrigin}"`);
  if (hint.integrity) attributes.push(`integrity="${escapeAttribute(hint.integrity)}"`);
  return `<link ${attributes.join(' ')}>`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
