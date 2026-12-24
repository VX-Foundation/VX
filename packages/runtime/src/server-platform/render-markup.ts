import { assertExternalSerializable, normalizeExternalIslandStrategy, type ExternalIslandStrategy } from '@vx-foundation/interop/external';
import { renderIconByName } from '@vx-foundation/icons';
import { formatOptimizedImageSrcSet, formatOptimizedImageUrl, isOptimizableImageSource, parseImageQuality } from '../image.js';
import { isURLAttribute, sanitizeURLAttribute, secureExternalRelation } from '../security/url.js';
import type { DOMNamespace } from '../dom-target.js';
import { WIDGET_DEFAULT_ATTRIBUTES } from '../widget-metadata.generated.js';
import type { IslandHydrationStrategy, ServerQueryResource, ServerRenderContext } from './render.js';

export function renderText(value: unknown): string {
  return escapeHtml(value == null ? '' : String(value));
}

export function renderElement(
  tagName: string,
  attributes: Readonly<Record<string, unknown>>,
  children: string,
  sourceId?: string,
  widgetName?: string,
  namespace?: DOMNamespace
): string {
  const tag = validateTagName(tagName, namespace);
  const merged: Record<string, unknown> = { ...attributes };
  applyServerWidgetDefaults(tag, widgetName, merged);
  if (sourceId) merged['data-vx-source'] = sourceId;
  if (widgetName) merged['data-vx-widget'] = widgetName;
  if (merged['target'] === '_blank') merged['rel'] = secureExternalRelation(merged['rel']);
  if (merged['data-icon'] || merged['dataIcon']) {
    const iconName = String(merged['data-icon'] ?? merged['dataIcon']);
    merged['data-icon'] = iconName;
    delete merged['dataIcon'];
    if (!children) {
      const svg = renderIconByName(iconName, {
        size: (merged['size'] ?? merged['width'] ?? '1em') as string,
        color: (merged['color'] ?? 'currentColor') as string
      });
      if (svg) children = svg;
    }
  }
  if (widgetName === 'Button') {
    const leftIcon = merged['iconLeft'] == null ? '' : String(merged['iconLeft']).trim();
    const rightIcon = merged['iconRight'] == null ? '' : String(merged['iconRight']).trim();
    delete merged['iconLeft'];
    delete merged['iconRight'];
    if (leftIcon) {
      const svg = renderIconByName(leftIcon, { size: '1em', color: 'currentColor' }) ?? '';
      children = `<span data-vx-btn-icon="left" data-icon="${escapeAttribute(leftIcon)}" aria-hidden="true">${svg}</span>${children}`;
    }
    if (rightIcon) {
      const svg = renderIconByName(rightIcon, { size: '1em', color: 'currentColor' }) ?? '';
      children = `${children}<span data-vx-btn-icon="right" data-icon="${escapeAttribute(rightIcon)}" aria-hidden="true">${svg}</span>`;
    }
  }
  if (widgetName === 'FieldGroup') {
    // Same structure the client runtime builds: a legend, then an optional description.
    const legend = merged['label'] == null ? '' : String(merged['label']);
    const description = merged['description'] == null ? '' : String(merged['description']);
    delete merged['label'];
    delete merged['description'];
    const parts: string[] = [];
    if (legend) parts.push(`<legend class="vx-fieldgroup-legend" data-vx-field-meta="legend">${escapeHtml(legend)}</legend>`);
    if (description) parts.push(`<p class="vx-fieldgroup-description" data-vx-field-meta="description">${escapeHtml(description)}</p>`);
    children = `${parts.join('')}${children}`;
  }
  if ((widgetName === 'Input' || widgetName === 'TextArea' || widgetName === 'Select') && merged['label'] !== undefined) {
    // The visible label is added next to the field by the client runtime; the name is available at once.
    const label = merged['label'] == null ? '' : String(merged['label']);
    delete merged['label'];
    if (label && merged['ariaLabel'] === undefined && merged['aria-label'] === undefined) merged['ariaLabel'] = label;
  }
  if (widgetName === 'Select' && merged['size'] !== undefined) {
    merged['data-size'] = merged['size'];
    delete merged['size'];
  }
  if (widgetName === 'Select' && Array.isArray(merged['options'])) {
    const options = merged['options'] as readonly unknown[];
    const placeholder = merged['placeholder'] == null ? '' : String(merged['placeholder']);
    const selectedValue = merged['value'] == null ? '' : String(merged['value']);
    delete merged['options'];
    if (!children) {
      const parts: string[] = [];
      if (placeholder) {
        parts.push(`<option data-vx-option="true" data-vx-placeholder="true" value="" disabled hidden${selectedValue ? '' : ' selected'}>${escapeHtml(placeholder)}</option>`);
      }
      for (const item of options) {
        let optValue = '';
        let optLabel = '';
        let disabled = false;
        if (item !== null && typeof item === 'object') {
          const rec = item as Record<string, unknown>;
          optValue = String(rec['value'] ?? rec['id'] ?? rec['label'] ?? '');
          optLabel = String(rec['label'] ?? rec['text'] ?? rec['name'] ?? optValue);
          disabled = rec['disabled'] === true;
        } else {
          optValue = String(item ?? '');
          optLabel = optValue;
        }
        const sel = selectedValue && optValue === selectedValue ? ' selected' : '';
        const dis = disabled ? ' disabled' : '';
        parts.push(`<option data-vx-option="true" value="${escapeAttribute(optValue)}"${sel}${dis}>${escapeHtml(optLabel)}</option>`);
      }
      children = parts.join('');
    }
  }
  if (widgetName === 'List' && Array.isArray(merged['items'])) {
    const items = merged['items'] as readonly unknown[];
    const emptyText = merged['emptyText'] == null ? '' : String(merged['emptyText']);
    delete merged['items'];
    delete merged['emptyText'];
    if (!children) {
      if (items.length === 0 && emptyText) {
        children = `<li data-vx-list-auto="true">${escapeHtml(emptyText)}</li>`;
      } else {
        children = items.map((item) => {
          const text = item !== null && typeof item === 'object'
            ? String((item as Record<string, unknown>)['label'] ?? (item as Record<string, unknown>)['text'] ?? (item as Record<string, unknown>)['title'] ?? (item as Record<string, unknown>)['name'] ?? (item as Record<string, unknown>)['value'] ?? '')
            : String(item ?? '');
          return `<li data-vx-list-auto="true">${escapeHtml(text)}</li>`;
        }).join('');
      }
    }
  }
  if (merged['background'] !== undefined) {
    const bg = merged['background'] == null || merged['background'] === false ? '' : String(merged['background']).trim();
    delete merged['background'];
    if (bg && !/\b(?:url|expression)\s*\(/i.test(bg)) {
      const existingStyle = typeof merged['style'] === 'string' ? merged['style'].trim() : '';
      merged['style'] = existingStyle ? `${existingStyle}; background: ${bg}` : `background: ${bg}`;
    }
  }
  const serialized = Object.entries(merged)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, value]) => renderAttribute(name, value, tag))
    .filter(Boolean)
    .join('');
  if (VOID_ELEMENTS.has(tag)) return `<${tag}${serialized}>`;
  return `<${tag}${serialized}>${children}</${tag}>`;
}

export function renderAttribute(name: string, value: unknown, tagName?: string): string {
  const normalized = normalizeAttributeName(name);
  // ARIA states are enumerated strings: `false` is a value to announce, and a bare attribute is invalid.
  if (normalized && typeof value === 'boolean' && normalized.startsWith('aria-')) value = String(value);
  if (!normalized || value === undefined || value === null || value === false) return '';
  if (isURLAttribute(normalized)) {
    const safe = sanitizeURLAttribute(value, { attribute: normalized, ...(tagName ? { tagName } : {}) });
    if (safe === undefined) return '';
    value = safe;
  }
  if (value === true) return ` ${normalized}`;
  if (typeof value === 'object') {
    if (normalized === 'style' && isRecord(value)) return ` style="${escapeAttribute(renderStyle(value))}"`;
    return ` ${normalized}="${escapeAttribute(JSON.stringify(value))}"`;
  }
  if (normalized === 'style') {
    const safeStyle = renderStyleString(String(value));
    return safeStyle ? ` style="${escapeAttribute(safeStyle)}"` : '';
  }
  return ` ${normalized}="${escapeAttribute(String(value))}"`;
}

export function renderComment(value: string): string {
  // An HTML comment ends at `-->` or `--!>`, and `<!-->` / `<!--->` are complete comments on
  // their own. Neutralize every sequence that could close the comment early.
  const safe = value
    .replace(/--/g, '—')
    .replace(/^-?>/, (match) => match.replace('>', '&gt;'))
    .replace(/-$/, '—');
  return `<!--${safe}-->`;
}

export function renderStructuralRange(kind: string, id: string, html: string): string {
  return `${renderComment(`vx:${kind}:${id}:start`)}${html}${renderComment(`vx:${kind}:${id}:end`)}`;
}

export function renderResumableBoundary(
  context: ServerRenderContext,
  moduleId: string,
  state: unknown,
  html: string
): string {
  if (context.hydration === 'none') return html;
  const id = context.registerResumableBoundary(moduleId, state);
  return `${renderComment(`vx:resume:${id}:start`)}${html}${renderComment(`vx:resume:${id}:end`)}`;
}

export function renderIsland(
  context: ServerRenderContext,
  moduleId: string,
  props: unknown,
  html: string,
  strategy: IslandHydrationStrategy = 'load'
): string {
  if (context.hydration === 'none') return html;
  const id = context.registerIsland(moduleId, props, strategy);
  return `${renderComment(`vx:island:${id}:start`)}${html}${renderComment(`vx:island:${id}:end`)}`;
}


/**
 * Owns the server-side VX External Island boundary. Optional libraries return
 * inner HTML only; VX validates props, selects client activation, registers the
 * hydration state, and emits the island range.
 */
export function renderExternalIsland(
  context: ServerRenderContext,
  moduleId: string,
  props: Readonly<Record<string, unknown>>,
  html: string,
  strategyInput: ExternalIslandStrategy | string = 'visible'
): string {
  assertExternalSerializable(props);
  const strategy = normalizeExternalIslandStrategy(strategyInput);
  if (strategy === 'none' || context.hydration === 'none') return html;
  return renderIsland(context, moduleId, props, html, strategy);
}

export function renderContent(
  providers: Readonly<Record<string, unknown>>,
  name: string,
  context: ServerRenderContext
): Promise<string> {
  const provider = providers[name];
  if (!provider) return Promise.resolve('');
  const list = Array.isArray(provider) ? provider : [provider];
  return Promise.all(list.map(async (item) => {
    if (typeof item !== 'function') throw new TypeError(`VX content provider '${name}' is not callable.`);
    return String(await item(context));
  })).then((parts) => parts.join(''));
}

export async function renderCollection<T>(
  context: ServerRenderContext,
  sourceId: string,
  input: unknown,
  renderItem: (item: T, index: number) => string | Promise<string>,
  fallbacks: {
    loading?: () => string | Promise<string>;
    empty?: () => string | Promise<string>;
    error?: (error: unknown) => string | Promise<string>;
  } = {}
): Promise<string> {
  const resource = asServerResource<T>(input);
  if (resource?.pending && context.streaming === 'stream') {
    const fallback = fallbacks.loading ? await fallbacks.loading() : '';
    context.defer(sourceId, resource.pending.then(
      () => renderCollection(context, sourceId, resource.data ?? [], renderItem, fallbacks),
      (cause) => fallbacks.error ? fallbacks.error(resource.error ?? cause) : ''
    ));
    return renderStructuralRange('stream', sourceId, fallback);
  }
  if (resource?.pending) {
    try { await resource.pending; } catch { /* rendered through resource.error */ }
  }
  if (resource?.error) return fallbacks.error ? await fallbacks.error(resource.error) : '';
  const source = resource ? resource.data : input;
  if (source === undefined || source === null) {
    const fallback = resource?.loading && fallbacks.loading ? await fallbacks.loading() : fallbacks.empty ? await fallbacks.empty() : '';
    return fallback;
  }
  if (!isIterable(source)) throw new TypeError('VX server collection input must be iterable or a query resource.');
  const values = [...source] as T[];
  if (values.length === 0) return fallbacks.empty ? await fallbacks.empty() : '';
  const html = (await Promise.all(values.map((item, index) => renderItem(item, index)))).join('');
  return html;
}

function applyServerWidgetDefaults(tag: string, widgetName: string | undefined, attributes: Record<string, unknown>): void {
  if (widgetName) {
    for (const [property, value] of Object.entries(WIDGET_DEFAULT_ATTRIBUTES[widgetName] ?? {})) {
      if (attributes[property] === undefined) attributes[property] = value;
    }
  }
  if (widgetName === 'Image') {
    normalizeServerImageAttributes(attributes);
    if (attributes['decorative'] === true) {
      attributes['alt'] = '';
      attributes['ariaHidden'] = true;
      attributes['role'] = 'presentation';
    }
    delete attributes['decorative'];
  }
  if (widgetName === 'Title' && 'level' in attributes) {
    // The compiler picks the heading element for a literal level; any other level is announced through ARIA.
    const level = Number(attributes['level']);
    delete attributes['level'];
    if (Number.isInteger(level) && level >= 1 && level <= 6 && tag !== `h${level}`) attributes['ariaLevel'] = level;
  }
  if (widgetName === 'Modal') {
    // Behaviour switches read by the client runtime, not HTML attributes.
    delete attributes['dismissOnEscape'];
    delete attributes['dismissOnBackdrop'];
  }
  if (widgetName === 'Accordion' && tag === 'details' && 'expanded' in attributes) {
    attributes['open'] = attributes['expanded'] === true;
    delete attributes['expanded'];
  }
  if (widgetName === 'IFrame') {
    if (attributes['trusted'] === true) delete attributes['sandbox'];
    delete attributes['trusted'];
  }
  if (tag === 'a' && attributes['target'] === '_blank') attributes['rel'] = secureExternalRelation(attributes['rel']);
}

function normalizeServerImageAttributes(attributes: Record<string, unknown>): void {
  const intrinsicWidth = positiveImageDimension(attributes['intrinsicWidth'], 'intrinsicWidth');
  const intrinsicHeight = positiveImageDimension(attributes['intrinsicHeight'], 'intrinsicHeight');
  if (intrinsicWidth !== undefined) attributes['width'] = intrinsicWidth;
  if (intrinsicHeight !== undefined) attributes['height'] = intrinsicHeight;
  delete attributes['intrinsicWidth'];
  delete attributes['intrinsicHeight'];

  const loading = attributes['loading'];
  if (loading !== undefined && loading !== 'lazy' && loading !== 'eager') throw new TypeError(`VX Image loading must be 'lazy' or 'eager'.`);
  const decoding = attributes['decoding'];
  if (decoding !== undefined && decoding !== 'async' && decoding !== 'sync' && decoding !== 'auto') throw new TypeError(`VX Image decoding must be 'async', 'sync', or 'auto'.`);

  const priority = attributes['priority'] ?? 'auto';
  if (priority !== 'auto' && priority !== 'high' && priority !== 'low') throw new TypeError(`VX Image priority must be 'auto', 'high', or 'low'.`);
  if (priority !== 'auto') attributes['fetchpriority'] = priority;
  delete attributes['priority'];

  const responsive = attributes['responsive'] === true;
  if (responsive) attributes['data-vx-image-responsive'] = 'true';
  delete attributes['responsive'];

  const quality = parseImageQuality(attributes['quality']);
  delete attributes['quality'];

  const optimize = attributes['optimize'] === true;
  delete attributes['optimize'];
  if (optimize) {
    attributes['data-vx-image-optimized'] = 'endpoint';
    const safeSrc = sanitizeURLAttribute(attributes['src'], { attribute: 'src', tagName: 'img' });
    if (safeSrc && isOptimizableImageSource(safeSrc)) {
      attributes['src'] = formatOptimizedImageUrl(safeSrc, intrinsicWidth ?? 1080, quality);
      if (attributes['srcset'] === undefined) {
        attributes['srcset'] = formatOptimizedImageSrcSet(safeSrc, intrinsicWidth, quality);
      }
      if (attributes['sizes'] === undefined) {
        attributes['sizes'] = intrinsicWidth ? `(max-width: ${intrinsicWidth}px) 100vw, ${intrinsicWidth}px` : '100vw';
      }
    }
  }

  const placeholder = attributes['placeholder'] ?? 'none';
  if (placeholder !== 'none' && placeholder !== 'blur') throw new TypeError(`VX Image placeholder must be 'none' or 'blur'.`);
  if (placeholder === 'blur') {
    attributes['data-vx-image-placeholder'] = 'blur';
    attributes['data-vx-image-status'] = 'loading';
  }
  delete attributes['placeholder'];

  const fallback = attributes['fallbackSrc'];
  if (fallback !== undefined && sanitizeURLAttribute(fallback, { attribute: 'src', tagName: 'img' }) === undefined) {
    throw new TypeError('VX Image fallbackSrc must be a safe image URL.');
  }
  delete attributes['fallbackSrc'];
}

function positiveImageDimension(value: unknown, property: 'intrinsicWidth' | 'intrinsicHeight'): number | undefined {
  if (value === undefined || value === null || value === false || value === '') return undefined;
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(numeric) || numeric <= 0) throw new TypeError(`VX Image ${property} must be a positive safe integer.`);
  return numeric;
}

function asServerResource<T>(value: unknown): ServerQueryResource<Iterable<T>> | undefined {
  if (!isRecord(value) || !('status' in value) || !('data' in value)) return undefined;
  return value as unknown as ServerQueryResource<Iterable<T>>;
}

function isIterable(value: unknown): value is Iterable<unknown> {
  return typeof value === 'object' && value !== null && Symbol.iterator in value && typeof (value as Iterable<unknown>)[Symbol.iterator] === 'function';
}

function normalizeAttributeName(name: string): string | undefined {
  if (BLOCKED_ATTRIBUTES.has(name.toLowerCase())) return undefined;
  const map: Record<string, string> = { className: 'class', htmlFor: 'for', tabIndex: 'tabindex', readOnly: 'readonly', dataTestId: 'data-testid', autoComplete: 'autocomplete', autoFocus: 'autofocus', crossOrigin: 'crossorigin', referrerPolicy: 'referrerpolicy', allowFullScreen: 'allowfullscreen', autoPlay: 'autoplay', playsInline: 'playsinline', fetchPriority: 'fetchpriority', maxLength: 'maxlength', minLength: 'minlength' };
  const normalized = map[name]
    ?? (/^aria[A-Z]/.test(name) ? `aria-${name.slice(4).toLowerCase()}` : name === 'noValidate' ? 'novalidate' : name.replace(/[A-Z]/g, (character) => `-${character.toLowerCase()}`));
  if (!/^[A-Za-z_:][A-Za-z0-9:._-]*$/.test(normalized) || /^on/i.test(normalized) || BLOCKED_ATTRIBUTES.has(normalized.toLowerCase())) return undefined;
  return normalized;
}

function validateTagName(value: string, namespace?: DOMNamespace): string {
  const pattern = namespace && namespace !== 'html' ? /^[A-Za-z][A-Za-z0-9._:-]*$/ : /^[a-z][a-z0-9-]*$/;
  if (!pattern.test(value)) throw new TypeError(`Invalid SSR element name '${value}'.`);
  return value;
}

function isSafeCssDeclaration(name: string, item: string): boolean {
  return /^-{0,2}[A-Za-z_][A-Za-z0-9_-]*$/.test(name)
    && !/[;{}<>]/.test(item.replace(/url\([^)]*\)/gi, ''))
    && !/[{}<>]|expression\s*\(|javascript\s*:|vbscript\s*:|@import|behavior\s*:|-moz-binding/i.test(item);
}

function renderStyle(value: Record<string, unknown>): string {
  return Object.entries(value)
    .sort(([left], [right]) => left.localeCompare(right))
    .filter(([, item]) => item !== undefined && item !== null)
    .map(([name, item]) => [name.replace(/[A-Z]/g, (character) => `-${character.toLowerCase()}`), String(item)] as const)
    // One object entry is one declaration: a value must not smuggle further declarations,
    // rule terminators, or legacy script-capable CSS functions.
    // (`url(...)` is checked separately because data URLs legitimately contain `;`.)
    .filter(([name, item]) => isSafeCssDeclaration(name, item))
    .map(([name, item]) => `${name}:${item}`)
    .join(';');
}

function renderStyleString(value: string): string {
  const declarations: string[] = [];
  for (const part of splitCssDeclarations(value)) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const colon = trimmed.indexOf(':');
    if (colon <= 0) continue;
    const name = trimmed.slice(0, colon).trim().toLowerCase();
    const item = trimmed.slice(colon + 1).trim();
    if (isSafeCssDeclaration(name, item)) declarations.push(`${name}:${item}`);
  }
  return declarations.join(';');
}

/** Splits on the `;` between declarations, not the ones inside `url(data:image/png;base64,...)` or a quoted string. */
function splitCssDeclarations(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let index = 0; index < value.length; index += 1) {
    const character = value[index]!;
    if (quote) {
      if (character === '\\') index += 1;
      else if (character === quote) quote = '';
      continue;
    }
    if (character === '"' || character === "'") quote = character;
    else if (character === '(') depth += 1;
    else if (character === ')' && depth > 0) depth -= 1;
    else if (character === ';' && depth === 0) {
      parts.push(value.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(value.slice(start));
  return parts;
}

const BLOCKED_ATTRIBUTES = new Set(['srcdoc', 'innerhtml', 'outerhtml']);

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const VOID_ELEMENTS = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

