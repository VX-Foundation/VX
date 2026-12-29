import type { Cleanup } from './structural.js';
import { isURLAttribute, sanitizeURLAttribute, secureExternalRelation } from './security/url.js';
import { listenDOMEvent, setDOMAttribute, setDOMProperty, setDOMStyle, setDOMStyles } from './dom-target.js';
import { WIDGET_DEFAULT_ATTRIBUTES } from './widget-metadata.generated.js';
import { hasIconRenderer, loadIcon, renderIconNow } from './icon-source.js';
import {
  formatOptimizedImageSrcSet,
  formatOptimizedImageUrl,
  isOptimizableImageSource,
  parseImageQuality,
  scheduleResponsiveImageResolution
} from './image.js';
export { conditionalMount, collectionMount, listMount, matchViewPattern, matchesPattern, selectPatternBranch, structuralMount } from './structural.js';
export type { Cleanup, CollectionFallbackRenderers, CollectionInput, CollectionResource, MountBlock, MountOutput, StructuralKey, StructuralScope, StructuralSelection, StructuralTransition, StructuralTransitionInput, ViewPatternDescriptor } from './structural.js';
import { installOverlayPanel, lockPageScroll, overlayOpener, rememberPresses, whenRemoved } from './dom-overlay.js';
import { TEXT_BEHAVIOUR_PROPERTIES, fieldMetaStates, scheduleFieldMetaSync, setButtonLabel, setFieldGroupMeta, setTextBehaviour } from './dom-field-meta.js';


const unitlessStyleProperties = new Set([
  'opacity', 'zIndex', 'fontWeight', 'lineHeight', 'flexGrow', 'flexShrink', 'order'
]);

interface ImageRuntimeState {
  fallbackSrc: string | undefined;
  fallbackApplied: boolean;
  placeholder: 'none' | 'blur';
  rawSrc?: string | undefined;
  optimize: boolean;
  quality: number;
  intrinsicWidth?: number | undefined;
}

const imageRuntimeStates = new WeakMap<HTMLImageElement, ImageRuntimeState>();

export function setText(node: Node, value: unknown): void {
  const text = value == null ? '' : String(value);
  if (node.textContent !== text) node.textContent = text;
}

export function setAttribute(node: Element, attribute: string, value: unknown): void {
  setDOMAttribute(node, attribute, value);
}

export function setProperty(node: Element, property: string, value: unknown): void {
  setDOMProperty(node, property, value);
}

export function setStyle(node: Element, property: string, value: unknown, priority = ''): void {
  setDOMStyle(node, property, value, priority);
}

export function setStyles(node: Element, values: Readonly<Record<string, unknown>>): Cleanup {
  return setDOMStyles(node, values);
}

export function markWidget(node: HTMLElement, widgetName: string, scope?: string): void {
  node.dataset['vxWidget'] = widgetName;
  if (scope) node.dataset['vxScope'] = scope;
  // Installed with the first widget, so it already knows the press that opens an overlay created later.
  rememberPresses(node.ownerDocument);
  applyWidgetDefaults(node, widgetName);
  if (widgetName === 'Canvas') {
    // Tells the application the element exists and can be drawn on: `ready => draw($event)`.
    queueMicrotask(() => node.dispatchEvent(new Event('ready')));
  }
  if (widgetName === 'Image' && node instanceof HTMLImageElement) ensureImageRuntime(node);
  if (widgetName === 'Drawer') queueMicrotask(() => installOverlayPanel(node));
}

const dialogScrollUnlocks = new WeakMap<HTMLElement, () => void>();

type ClientIconProps = Readonly<{ size?: string; color?: string }>;

/**
 * Renders an icon into its host element without bundling icon data into the client runtime.
 * The application's icon source answers at once when its data is loaded; otherwise only the
 * provider that owns the icon is loaded on demand. Server-rendered icons are already in the DOM,
 * so hydration never reaches this path.
 */
function renderClientIcon(node: HTMLElement, iconName: string, props: ClientIconProps): void {
  // At once when the icon came with the code of the view, or when a renderer holds every icon.
  const svg = renderIconNow(iconName, props);
  if (svg) { node.innerHTML = svg; return; }
  if (hasIconRenderer()) return;
  // A name that only exists at run time: its icon set is loaded on demand.
  const pending = loadIcon(iconName, props);
  if (!pending) return;
  void pending
    .then((loaded) => {
      // The property may have changed while the provider chunk was loading.
      if (loaded && node.getAttribute('data-icon') === iconName) node.innerHTML = loaded;
    })
    .catch(() => { /* a missing icon chunk must not break rendering */ });
}

/** Links a concrete DOM node to its stable VX visual-source map entry. */
export function markViewSource(node: Node, sourceId: string): void {
  const element = node instanceof HTMLElement ? node : findFirstElement(node);
  if (element) element.dataset['vxSource'] = sourceId;
}

function findFirstElement(node: Node): HTMLElement | undefined {
  for (const child of Array.from(node.childNodes)) {
    if (child instanceof HTMLElement) return child;
    const nested = findFirstElement(child);
    if (nested) return nested;
  }
  return undefined;
}

const FLEX_DIRECTIONS: ReadonlySet<string> = new Set(['row', 'row-reverse', 'column', 'column-reverse']);

/** Applies semantic widget properties to native DOM and CSS. */
export function setWidgetProperty(
  node: HTMLElement,
  widgetName: string,
  property: string,
  value: unknown
): void {
  if (property === 'text') {
    setText(node, value);
    return;
  }

  if (property === 'label' && widgetName === 'Button') {
    setButtonLabel(node, value);
    return;
  }

  if (widgetName === 'FieldGroup' && (property === 'label' || property === 'description')) {
    setFieldGroupMeta(node, property, value);
    return;
  }

  if (widgetName === 'ErrorSummary' && property === 'title') {
    // The heading shown above the list of errors, read by the form binding; not a tooltip.
    node.dataset['vxSummaryTitle'] = value == null ? '' : String(value);
    return;
  }

  if (widgetName === 'Canvas' && (property === 'width' || property === 'height')) {
    // The drawing surface is sized by the element attributes; a CSS size would only stretch it.
    const pixels = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''));
    if (Number.isFinite(pixels) && pixels > 0) node.setAttribute(property, String(Math.round(pixels)));
    else node.removeAttribute(property);
    return;
  }

  if (widgetName === 'Text' && TEXT_BEHAVIOUR_PROPERTIES.has(property)) {
    setTextBehaviour(node, property, value);
    return;
  }

  if (widgetName === 'ScrollView' && property === 'bounces') {
    // Without the bounce the scroll stops at its edge and does not pull the page behind it along.
    node.style.setProperty('overscroll-behavior', value === false ? 'none' : '');
    return;
  }

  if (widgetName === 'TextArea' && (property === 'rows' || property === 'minRows' || property === 'maxRows')) {
    const rows = typeof value === 'number' && value >= 1 ? Math.floor(value) : undefined;
    const growth = textAreaGrowth.get(node) ?? { listening: false };
    textAreaGrowth.set(node, growth);
    if (property === 'rows') {
      growth.rows = rows;
      setAttribute(node, 'rows', rows);
    } else if (property === 'minRows') growth.min = rows;
    else growth.max = rows;
    scheduleTextAreaFit(node, growth);
    return;
  }

  if (widgetName === 'List' && property === 'onEndReachedThreshold') {
    if (typeof value === 'number' && value >= 0) listEndThresholds.set(node, value);
    else listEndThresholds.delete(node);
    return;
  }

  if (widgetName === 'ScrollView' && (property === 'direction' || property === 'showsIndicators')) {
    if (property === 'direction') {
      const horizontal = value === 'horizontal';
      const both = value === 'both';
      node.style.setProperty('overflow-x', horizontal || both ? 'auto' : 'hidden');
      node.style.setProperty('overflow-y', horizontal ? 'hidden' : 'auto');
      setAttribute(node, 'data-direction', value == null ? undefined : String(value));
    } else {
      node.style.setProperty('scrollbar-width', value === false ? 'none' : '');
    }
    return;
  }

  if (property === 'size' && (widgetName === 'Button' || widgetName === 'Select')) {
    // A size variant, matched by the base styles; never a font size.
    setAttribute(node, widgetName === 'Button' ? 'size' : 'data-size', value == null ? undefined : String(value));
    return;
  }

  // The heading element is fixed when it is created; a level that differs from it is announced through ARIA.
  if (widgetName === 'Title' && property === 'level') {
    const level = Number(value);
    if (Number.isInteger(level) && level >= 1 && level <= 6 && node.tagName !== `H${level}`) node.setAttribute('aria-level', String(level));
    else node.removeAttribute('aria-level');
    return;
  }

  if (property === 'dataIcon' || property === 'data-icon') {
    const iconName = String(value);
    node.setAttribute('data-icon', iconName);
    if (!node.firstElementChild || node.firstElementChild.getAttribute('data-icon') !== iconName) {
      const sizeAttr = node.getAttribute('width') || node.getAttribute('height') || undefined;
      renderClientIcon(node, iconName, {
        ...(sizeAttr ? { size: sizeAttr } : {}),
        color: node.getAttribute('color') ?? 'currentColor'
      });
    }
    return;
  }

  if (property === 'decorative' && widgetName === 'Image') {
    const decorative = Boolean(value);
    setAttribute(node, 'aria-hidden', decorative);
    if (widgetName === 'Image' && decorative) setAttribute(node, 'alt', '');
    if (decorative) node.setAttribute('role', 'presentation');
    else if (node.getAttribute('role') === 'presentation') node.removeAttribute('role');
    return;
  }

  if (widgetName === 'Modal' && isDialogElement(node)) {
    if (property === 'open') { setDialogOpen(node, Boolean(value)); return; }
    if (property === 'dismissOnEscape' || property === 'dismissOnBackdrop') {
      // Behaviour switches, not HTML attributes: they are read by the dialog listeners below.
      installDialogBehavior(node);
      node.dataset[property === 'dismissOnEscape' ? 'vxDismissEscape' : 'vxDismissBackdrop'] = value === false ? 'false' : 'true';
      return;
    }
  }

  if (widgetName === 'Accordion' && property === 'expanded' && node.tagName === 'DETAILS') {
    // `<details>` is opened by its own property; `aria-expanded` on it has no effect.
    setProperty(node, 'open', Boolean(value));
    return;
  }

  if (property === 'trusted' && widgetName === 'IFrame') {
    if (value === true) node.removeAttribute('sandbox');
    else if (!node.hasAttribute('sandbox')) node.setAttribute('sandbox', '');
    return;
  }

  if (widgetName === 'Image' && node instanceof HTMLImageElement) {
    if (property === 'intrinsicWidth') { setImageIntrinsicDimension(node, 'width', value); return; }
    if (property === 'intrinsicHeight') { setImageIntrinsicDimension(node, 'height', value); return; }
    if (property === 'optimize') { setImageOptimize(node, value); return; }
    if (property === 'quality') { setImageQuality(node, value); return; }
    if (property === 'fallbackSrc') { setImageFallback(node, value); return; }
    if (property === 'responsive') { setImageResponsive(node, value); return; }
    if (property === 'placeholder') { setImagePlaceholder(node, value); return; }
    if (property === 'priority') { setImagePriority(node, value); return; }
    if (property === 'loading') { setImageLoading(node, value); return; }
    if (property === 'decoding') { setImageDecoding(node, value); return; }
  }

  if (widgetName === 'IFrame' && property === 'loading') {
    const mode = value == null ? undefined : String(value);
    if (mode !== undefined && mode !== 'lazy' && mode !== 'eager') throw new TypeError(`VX IFrame loading must be 'lazy' or 'eager'.`);
    setAttribute(node, 'loading', mode);
    return;
  }

  if (widgetName === 'Button' && (property === 'iconLeft' || property === 'iconRight')) {
    const side = property === 'iconLeft' ? 'left' : 'right';
    const iconName = value == null ? '' : String(value).trim();
    const existing = node.querySelector<HTMLElement>(`:scope > [data-vx-btn-icon="${side}"]`);
    if (!iconName) {
      existing?.remove();
      return;
    }
    const slot = existing ?? node.ownerDocument.createElement('span');
    slot.dataset['vxBtnIcon'] = side;
    slot.setAttribute('data-icon', iconName);
    slot.setAttribute('aria-hidden', 'true');
    renderClientIcon(slot, iconName, { size: '1em', color: 'currentColor' });
    if (!existing) {
      if (side === 'left') node.prepend(slot);
      else node.append(slot);
    }
    return;
  }

  if (widgetName === 'Select' && node instanceof HTMLSelectElement && (property === 'options' || property === 'placeholder' || property === 'value')) {
    const state = selectStates.get(node) ?? { options: [], placeholder: '' };
    if (property === 'value') {
      state.value = value == null ? '' : String(value);
      selectStates.set(node, state);
      applySelectValue(node, state);
      return;
    }
    if (property === 'options') state.options = Array.isArray(value) ? value : [];
    else state.placeholder = value == null ? '' : String(value);
    selectStates.set(node, state);
    syncSelectOptions(node, state);
    return;
  }

  if (widgetName === 'List' && (property === 'items' || property === 'emptyText')) {
    const state = listStates.get(node) ?? { items: [], emptyText: '' };
    if (property === 'items') state.items = Array.isArray(value) ? value : [];
    else state.emptyText = value == null ? '' : String(value);
    listStates.set(node, state);
    syncListItems(node, state);
    return;
  }

  if ((widgetName === 'Input' || widgetName === 'TextArea' || widgetName === 'Select') && (property === 'label' || property === 'helperText' || property === 'error')) {
    const state = fieldMetaStates.get(node) ?? { label: '', helperText: '', error: '' };
    const text = value == null ? '' : String(value);
    if (property === 'label') {
      state.label = text;
      if (text && !node.hasAttribute('aria-label')) node.setAttribute('aria-label', text);
    } else if (property === 'helperText') {
      state.helperText = text;
    } else {
      state.error = text;
      if (text) node.setAttribute('aria-invalid', 'true');
      else node.removeAttribute('aria-invalid');
    }
    fieldMetaStates.set(node, state);
    scheduleFieldMetaSync(node, state);
    return;
  }

  if (property === 'background') {
    const raw = value == null || value === false ? '' : String(value).trim();
    if (!raw || !/\b(?:url|expression)\s*\(/i.test(raw)) {
      node.style.setProperty('background', raw);
    }
    return;
  }

  const normalizedAttribute = normalizeAttribute(property);
  if (isURLAttribute(normalizedAttribute)) {
    const safe = sanitizeURLAttribute(value, { attribute: normalizedAttribute, tagName: node.tagName.toLowerCase() });
    if (safe === undefined) {
      node.removeAttribute(normalizedAttribute);
      node.dataset['vxBlockedUrl'] = normalizedAttribute;
    } else {
      delete node.dataset['vxBlockedUrl'];
      if (widgetName === 'Image' && property === 'src' && node instanceof HTMLImageElement) {
        const state = ensureImageRuntime(node);
        state.rawSrc = safe;
        state.fallbackApplied = false;
        if (state.optimize) {
          syncOptimizedImageDom(node, state);
          return;
        }
      }
      setAttribute(node, normalizedAttribute, safe);
      if (widgetName === 'Image' && property === 'src' && node instanceof HTMLImageElement && node.dataset['vxImageResponsive'] === 'true') {
        void scheduleResponsiveImageResolution(node);
      }
    }
    return;
  }

  if (property === 'target') {
    setAttribute(node, 'target', value);
    if (value === '_blank') setAttribute(node, 'rel', secureExternalRelation(node.getAttribute('rel')));
    return;
  }

  if (property === 'rel') {
    const relation = node.getAttribute('target') === '_blank' ? secureExternalRelation(value) : value;
    setAttribute(node, 'rel', relation);
    return;
  }

  if (property === 'value' && 'value' in node) {
    setProperty(node, 'value', value == null ? '' : String(value));
    // A value written by the application changes the rows a growing text area needs.
    if (textAreaGrowth.has(node)) fitTextArea(node);
    return;
  }

  if (['checked', 'selected', 'disabled', 'required', 'readOnly', 'muted', 'controls', 'loop', 'autoplay', 'autoPlay', 'playsInline'].includes(property)) {
    setProperty(node, normalizeDomProperty(property), Boolean(value));
    return;
  }

  if (property === 'loading') {
    setAttribute(node, 'aria-busy', Boolean(value));
    if (value) node.dataset['vxState'] = `${node.dataset['vxState'] ?? ''} loading`.trim();
    else node.dataset['vxState'] = (node.dataset['vxState'] ?? '').split(/\s+/).filter((state) => state && state !== 'loading').join(' ');
    return;
  }

  if (property === 'selected' || property === 'expanded' || property === 'invalid') {
    setAttribute(node, `aria-${property}`, Boolean(value));
  }

  if (property === 'layout') {
    node.style.setProperty('display', 'flex');
    node.style.setProperty('flex-direction', FLEX_DIRECTIONS.has(String(value)) ? String(value) : 'column');
    return;
  }

  const styleProperty = resolveStyleProperty(widgetName, property, value);
  if (styleProperty) {
    const [name, resolvedValue] = styleProperty;
    node.style.setProperty(toCssProperty(name), resolvedValue);
    return;
  }

  const attribute = normalizeAttribute(property);
  setAttribute(node, attribute, value);
}

export function on(
  node: EventTarget,
  event: string,
  handler: (event: Event) => void,
  options: AddEventListenerOptions & { signal?: AbortSignal } = {}
): Cleanup {
  return listenDOMEvent(node, event, handler, options);
}

/**
 * Normalizes semantic VX widget events. `$event` receives the useful value for
 * value controls, and the native Event object for ordinary DOM events.
 */
export function onWidgetEvent(
  node: HTMLElement,
  widgetName: string,
  eventName: string,
  handler: (eventValue: unknown, nativeEvent: Event) => void
): Cleanup {
  if (eventName === 'pressOutside') {
    // A press anywhere on the page that is not inside this element: how floating panels close.
    const doc = node.ownerDocument;
    const listener = (event: Event): void => {
      if (event.target instanceof Node && !node.contains(event.target)) handler(undefined, event);
    };
    doc.addEventListener('pointerdown', listener, true);
    return () => doc.removeEventListener('pointerdown', listener, true);
  }
  if (widgetName === 'List' && eventName === 'onEndReached') return onListEndReached(node, (event) => handler(undefined, event));
  const nativeName = normalizeEventName(widgetName, eventName);
  const outputName = widgetOutputBaseName(eventName);
  return on(node, nativeName, (event) => {
    let value: unknown = event;
    const target = event.currentTarget;

    if (widgetName === 'Modal' && nativeName === 'close' && programmaticDialogCloses.delete(node)) {
      // The dialog closed because the application set `open` to false: there is nothing to report back.
      return;
    }
    if (outputName !== undefined) {
      // A widget output (`onChange`, `onSearch`, `onSelect`): the value is what the control inside it holds,
      // or the detail of a custom event dispatched from the widget content.
      const source = event.target;
      if (typeof CustomEvent !== 'undefined' && event instanceof CustomEvent) value = event.detail;
      else if (source instanceof HTMLInputElement) value = source.type === 'checkbox' || source.type === 'radio' ? source.checked : source.type === 'file' ? source.files : source.value;
      else if (source instanceof HTMLTextAreaElement || source instanceof HTMLSelectElement) value = source.value;
      handler(value, event);
      return;
    }

    if (eventName === 'change' && target instanceof HTMLInputElement) {
      value = target.type === 'checkbox' || target.type === 'radio' ? target.checked : target.type === 'range' ? target.valueAsNumber : target.type === 'file' ? target.files : target.value;
    } else if (eventName === 'change' && target instanceof HTMLSelectElement && target.multiple) {
      value = [...target.selectedOptions].map((option) => option.value);
    } else if (eventName === 'change' && (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement)) {
      value = target.value;
    } else if (eventName === 'keyDown' || eventName === 'keyUp') {
      value = event instanceof KeyboardEvent ? event.key : event;
    } else if (eventName === 'timeUpdate' && target instanceof HTMLMediaElement) {
      value = target.currentTime;
    } else if (eventName === 'error' && target instanceof HTMLMediaElement) {
      value = target.error?.message || 'The media could not be played.';
    } else if (eventName === 'ready' && widgetName === 'Canvas') {
      value = target;
    }

    handler(value, event);
  });
}

const installedStyles = new Map<string, { element: HTMLStyleElement; references: number }>();

export function installStyles(scope: string, css: string): Cleanup {
  if (!css || typeof document === 'undefined' || !document.head) return () => {};
  const existing = installedStyles.get(scope);
  if (existing) {
    existing.references += 1;
    return () => releaseStyle(scope);
  }

  const element = document.createElement('style');
  element.dataset['vxStyle'] = scope;
  element.textContent = css;
  document.head.appendChild(element);
  installedStyles.set(scope, { element, references: 1 });
  return () => releaseStyle(scope);
}

function releaseStyle(scope: string): void {
  const entry = installedStyles.get(scope);
  if (!entry) return;
  entry.references -= 1;
  if (entry.references > 0) return;
  if (typeof entry.element.remove === 'function') entry.element.remove();
  else entry.element.parentNode?.removeChild(entry.element);
  installedStyles.delete(scope);
}

function ensureImageRuntime(node: HTMLImageElement): ImageRuntimeState {
  const existing = imageRuntimeStates.get(node);
  if (existing) return existing;
  const state: ImageRuntimeState = { fallbackSrc: undefined, fallbackApplied: false, placeholder: 'none', optimize: false, quality: 75 };
  imageRuntimeStates.set(node, state);
  node.addEventListener('load', () => {
    node.dataset['vxImageStatus'] = 'ready';
  });
  node.addEventListener('error', () => {
    if (state.fallbackSrc && !state.fallbackApplied) {
      state.fallbackApplied = true;
      node.dataset['vxImageStatus'] = 'loading';
      setAttribute(node, 'src', state.fallbackSrc);
      return;
    }
    node.dataset['vxImageStatus'] = 'error';
  });
  return state;
}

function setImageIntrinsicDimension(node: HTMLImageElement, attribute: 'width' | 'height', value: unknown): void {
  const state = ensureImageRuntime(node);
  if (value === undefined || value === null || value === false || value === '') {
    node.removeAttribute(attribute);
    if (attribute === 'width') {
      state.intrinsicWidth = undefined;
      if (state.optimize) syncOptimizedImageDom(node, state);
    }
    return;
  }
  const numeric = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(numeric) || numeric <= 0) throw new TypeError(`VX Image ${attribute === 'width' ? 'intrinsicWidth' : 'intrinsicHeight'} must be a positive safe integer.`);
  setAttribute(node, attribute, numeric);
  if (attribute === 'width') {
    state.intrinsicWidth = numeric;
    if (state.optimize) syncOptimizedImageDom(node, state);
  }
}

function setImageOptimize(node: HTMLImageElement, value: unknown): void {
  const state = ensureImageRuntime(node);
  state.optimize = Boolean(value);
  if (state.optimize) {
    syncOptimizedImageDom(node, state);
  } else {
    delete node.dataset['vxImageOptimized'];
    node.removeAttribute('srcset');
    if (state.rawSrc) setAttribute(node, 'src', state.rawSrc);
  }
}

function setImageQuality(node: HTMLImageElement, value: unknown): void {
  const state = ensureImageRuntime(node);
  state.quality = parseImageQuality(value);
  if (state.optimize) syncOptimizedImageDom(node, state);
}

function syncOptimizedImageDom(node: HTMLImageElement, state: ImageRuntimeState): void {
  node.dataset['vxImageOptimized'] = 'endpoint';
  const rawSrc = state.rawSrc ?? node.getAttribute('src') ?? undefined;
  if (!rawSrc || !isOptimizableImageSource(rawSrc)) return;
  state.rawSrc = rawSrc;
  setAttribute(node, 'src', formatOptimizedImageUrl(rawSrc, state.intrinsicWidth ?? 1080, state.quality));
  setAttribute(node, 'srcset', formatOptimizedImageSrcSet(rawSrc, state.intrinsicWidth, state.quality));
  if (!node.hasAttribute('sizes')) {
    setAttribute(node, 'sizes', state.intrinsicWidth ? `(max-width: ${state.intrinsicWidth}px) 100vw, ${state.intrinsicWidth}px` : '100vw');
  }
}

function setImageFallback(node: HTMLImageElement, value: unknown): void {
  const state = ensureImageRuntime(node);
  if (value === undefined || value === null || value === false || value === '') {
    state.fallbackSrc = undefined;
    state.fallbackApplied = false;
    return;
  }
  const safe = sanitizeURLAttribute(value, { attribute: 'src', tagName: 'img' });
  if (safe === undefined) throw new TypeError('VX Image fallbackSrc must be a safe image URL.');
  state.fallbackSrc = safe;
  state.fallbackApplied = false;
}

function setImageResponsive(node: HTMLImageElement, value: unknown): void {
  const enabled = Boolean(value);
  if (enabled) {
    node.dataset['vxImageResponsive'] = 'true';
    void scheduleResponsiveImageResolution(node);
  } else {
    delete node.dataset['vxImageResponsive'];
    node.removeAttribute('srcset');
    delete node.dataset['vxImageOptimized'];
  }
}

function setImagePlaceholder(node: HTMLImageElement, value: unknown): void {
  const mode = value == null ? 'none' : String(value);
  if (mode !== 'none' && mode !== 'blur') throw new TypeError(`VX Image placeholder must be 'none' or 'blur'.`);
  const state = ensureImageRuntime(node);
  state.placeholder = mode;
  if (mode === 'none') {
    delete node.dataset['vxImagePlaceholder'];
    delete node.dataset['vxImageStatus'];
    return;
  }
  node.dataset['vxImagePlaceholder'] = mode;
  node.dataset['vxImageStatus'] = node.complete && node.naturalWidth > 0 ? 'ready' : 'loading';
}

function setImagePriority(node: HTMLImageElement, value: unknown): void {
  const priority = value == null ? 'auto' : String(value);
  if (priority !== 'auto' && priority !== 'high' && priority !== 'low') throw new TypeError(`VX Image priority must be 'auto', 'high', or 'low'.`);
  if (priority === 'auto') node.removeAttribute('fetchpriority');
  else setAttribute(node, 'fetchpriority', priority);
}

function setImageLoading(node: HTMLImageElement, value: unknown): void {
  const mode = value == null ? 'lazy' : String(value);
  if (mode !== 'lazy' && mode !== 'eager') throw new TypeError(`VX Image loading must be 'lazy' or 'eager'.`);
  setAttribute(node, 'loading', mode);
}

function setImageDecoding(node: HTMLImageElement, value: unknown): void {
  const mode = value == null ? 'async' : String(value);
  if (mode !== 'async' && mode !== 'sync' && mode !== 'auto') throw new TypeError(`VX Image decoding must be 'async', 'sync', or 'auto'.`);
  setAttribute(node, 'decoding', mode);
}

/** `onTabChange` -> `tabchange`: the DOM event a widget output listens to. Plain events (`click`) are not outputs. */
function widgetOutputBaseName(eventName: string): string | undefined {
  return /^on[A-Z]/.test(eventName) ? eventName.slice(2).toLowerCase() : undefined;
}

const WIDGET_OUTPUT_NATIVE_EVENTS: Readonly<Record<string, string>> = Object.freeze({
  // The native `select` event is about text selection; choosing files is a `change`.
  'FileUpload:onSelect': 'change',
  'Combobox:onSearch': 'input'
});

function isDialogElement(node: HTMLElement): node is HTMLDialogElement {
  return node.tagName === 'DIALOG';
}

const dialogBehaviors = new WeakSet<HTMLElement>();
const dialogDesiredOpen = new WeakMap<HTMLElement, boolean>();
const programmaticDialogCloses = new WeakSet<HTMLElement>();

/** Escape and backdrop dismissal for a modal dialog, honouring the widget's switches. */
function installDialogBehavior(node: HTMLDialogElement): void {
  if (dialogBehaviors.has(node)) return;
  dialogBehaviors.add(node);
  node.addEventListener('cancel', (event) => {
    if (node.dataset['vxDismissEscape'] === 'false') event.preventDefault();
  });
  node.addEventListener('click', (event) => {
    // A click on the backdrop is delivered to the dialog itself; one on its content has another target.
    if (event.target !== node || node.dataset['vxDismissBackdrop'] === 'false') return;
    const box = node.getBoundingClientRect();
    const inside = box.width > 0 && box.height > 0
      && event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
    if (inside) return;
    if (typeof node.close === 'function') node.close();
    else { node.removeAttribute('open'); node.dispatchEvent(new Event('close')); }
  });
}

function setDialogOpen(node: HTMLDialogElement, open: boolean): void {
  installDialogBehavior(node);
  dialogDesiredOpen.set(node, open);
  const apply = (): void => {
    if (dialogDesiredOpen.get(node) !== open) return;
    if (open) {
      if (typeof node.showModal !== 'function' || !node.isConnected) { node.setAttribute('open', ''); return; }
      if (node.dataset['vxModal'] === 'true' && node.open) return;
      // Opened by the server markup or by the attribute: still an ordinary box, without backdrop or focus containment.
      if (node.hasAttribute('open')) node.removeAttribute('open');
      const doc = node.ownerDocument;
      const opener = overlayOpener(doc);
      node.showModal();
      // The browser returns the focus only to an element that had it; a clicked button may never have.
      node.addEventListener('close', () => {
        if (opener?.isConnected && (doc.activeElement === doc.body || doc.activeElement === null)) opener.focus({ preventScroll: true });
      }, { once: true });
      node.dataset['vxModal'] = 'true';
      // The page behind a modal window does not scroll; any way of closing it gives the scrolling back.
      const unlock = lockPageScroll(node);
      dialogScrollUnlocks.set(node, unlock);
      node.addEventListener('close', unlock, { once: true });
      // A window written inside an `if` leaves the page without a close event.
      whenRemoved(node, unlock);
      return;
    }
    dialogScrollUnlocks.get(node)?.();
    dialogScrollUnlocks.delete(node);
    const wasModal = node.dataset['vxModal'] === 'true';
    delete node.dataset['vxModal'];
    if (wasModal && node.open && typeof node.close === 'function') {
      programmaticDialogCloses.add(node);
      node.close();
    } else node.removeAttribute('open');
  };
  // A dialog can only become modal once it is in the document; the template is built detached.
  if (open && !node.isConnected) {
    node.setAttribute('open', '');
    queueMicrotask(apply);
    return;
  }
  apply();
}

function normalizeEventName(widgetName: string, eventName: string): string {
  if (eventName === 'change' && ['Input', 'TextArea', 'Slider'].includes(widgetName)) return 'input';
  const output = widgetOutputBaseName(eventName);
  if (output !== undefined) return WIDGET_OUTPUT_NATIVE_EVENTS[`${widgetName}:${eventName}`] ?? output;
  const aliases: Record<string, string> = {
    mouseEnter: 'mouseenter',
    mouseLeave: 'mouseleave',
    keyDown: 'keydown',
    keyUp: 'keyup',
    timeUpdate: 'timeupdate',
    dragStart: 'pointerdown',
    dragEnd: 'pointerup',
    scrollBeginDrag: 'pointerdown',
    scrollEndDrag: 'pointerup',
    end: 'ended'
  };
  return aliases[eventName] ?? eventName.toLowerCase();
}

function normalizeDomProperty(property: string): string {
  if (property === 'readonly') return 'readOnly';
  if (property === 'autoPlay') return 'autoplay';
  return property;
}

function normalizeAttribute(property: string): string {
  const aliases: Record<string, string> = {
    className: 'class',
    htmlFor: 'for',
    autoComplete: 'autocomplete',
    autoFocus: 'autofocus',
    crossOrigin: 'crossorigin',
    referrerPolicy: 'referrerpolicy',
    allowFullScreen: 'allowfullscreen',
    autoPlay: 'autoplay',
    playsInline: 'playsinline',
    fetchPriority: 'fetchpriority',
    maxLength: 'maxlength',
    minLength: 'minlength',
    tabIndex: 'tabindex',
    readOnly: 'readonly',
    dataTestId: 'data-testid'
  };
  if (aliases[property]) return aliases[property];
  if (/^aria[A-Z]/.test(property)) return `aria-${property.slice(4).toLowerCase()}`;
  if (property === 'noValidate') return 'novalidate';
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}


function applyWidgetDefaults(node: HTMLElement, widgetName: string): void {
  if (!node || typeof node.hasAttribute !== 'function') return;
  for (const [property, value] of Object.entries(WIDGET_DEFAULT_ATTRIBUTES[widgetName] ?? {})) {
    const attribute = normalizeAttribute(property);
    if (!node.hasAttribute(attribute)) node.setAttribute(attribute, value);
  }
}

function resolveStyleProperty(widgetName: string, property: string, value: unknown): [string, string] | null {
  const aliases: Record<string, string> = {
    background: 'background',
    cornerRadius: 'borderRadius',
    shadow: 'boxShadow',
    align: 'alignItems',
    justify: 'justifyContent',
    spacing: 'gap',
    size: widgetName === 'Text' ? 'fontSize' : 'fontSize',
    weight: 'fontWeight',
    color: 'color',
    lineHeight: 'lineHeight',
    letterSpacing: 'letterSpacing',
    textDecoration: 'textDecoration',
    textTransform: 'textTransform',
    fontFamily: 'fontFamily',
    objectFit: 'objectFit',
    objectPosition: 'objectPosition'
  };

  if (property === 'wrap') return ['flexWrap', value ? 'wrap' : 'nowrap'];

  const directStyle = new Set([
    'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight',
    'padding', 'margin', 'border', 'opacity', 'overflow', 'position', 'zIndex',
    'cursor', 'fontSize', 'fontWeight', 'textAlign', 'resize'
  ]);
  const styleName = aliases[property] ?? (directStyle.has(property) ? property : undefined);
  if (!styleName) return null;

  if (value == null || value === false) return [styleName, ''];
  const normalized = typeof value === 'number' && !unitlessStyleProperties.has(String(styleName)) ? `${value}px` : String(value);
  return [styleName, normalized];
}

function toCssProperty(property: string): string {
  return property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
}

interface SelectRenderState {
  options: readonly unknown[];
  placeholder: string;
  /** The value the application asked for; kept so it can be applied once the options exist. */
  value?: string;
}

function applySelectValue(node: HTMLSelectElement, state: SelectRenderState): void {
  if (state.value === undefined) return;
  if (node.multiple) return;
  const wanted = state.value;
  const match = [...node.options].find((option) => option.value === wanted && !(option.dataset['vxPlaceholder'] === 'true' && wanted !== ''));
  if (match) { node.value = wanted; return; }
  const placeholder = [...node.options].find((option) => option.dataset['vxPlaceholder'] === 'true');
  if (placeholder && wanted === '') placeholder.selected = true;
}
const selectStates = new WeakMap<HTMLSelectElement, SelectRenderState>();

function syncSelectOptions(node: HTMLSelectElement, state: SelectRenderState): void {
  const doc = node.ownerDocument;
  const currentValue = state.value ?? (node.value || node.getAttribute('value') || '');
  const generated = [...node.querySelectorAll('option[data-vx-option="true"]')];
  if (generated.length === 0 && node.options.length > 0) return;
  for (const el of generated) el.remove();

  if (state.placeholder) {
    const placeholderOption = doc.createElement('option');
    placeholderOption.dataset['vxOption'] = 'true';
    placeholderOption.dataset['vxPlaceholder'] = 'true';
    placeholderOption.value = '';
    placeholderOption.disabled = true;
    placeholderOption.hidden = true;
    placeholderOption.textContent = state.placeholder;
    node.appendChild(placeholderOption);
  }

  for (const item of state.options) {
    const option = doc.createElement('option');
    option.dataset['vxOption'] = 'true';
    if (item !== null && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const optValue = rec['value'] ?? rec['id'] ?? rec['label'] ?? '';
      const optLabel = rec['label'] ?? rec['text'] ?? rec['name'] ?? optValue;
      option.value = String(optValue);
      option.textContent = String(optLabel);
      if (rec['disabled'] === true) option.disabled = true;
    } else {
      option.value = String(item ?? '');
      option.textContent = String(item ?? '');
    }
    node.appendChild(option);
  }
  if (state.value !== undefined) applySelectValue(node, state);
  else if (currentValue) node.value = currentValue;
  else if (state.placeholder) {
    const placeholder = node.options[0];
    if (placeholder) placeholder.selected = true;
  }
}

interface ListRenderState {
  items: readonly unknown[];
  emptyText: string;
}
const listStates = new WeakMap<HTMLElement, ListRenderState>();

/** How close to its end a list counts as there, as a share of the visible length. */
const listEndThresholds = new WeakMap<HTMLElement, number>();
const DEFAULT_LIST_END_THRESHOLD = 0.5;

/**
 * Tells when scrolling brings the end of a list near: once each time it comes near, and again only
 * after it went away, which is what happens when the application adds more items.
 * The list may scroll by itself, inside a scrolling ancestor or with the page, so every scroll of
 * the document is watched: a scroll event does not bubble, but it is seen while capturing.
 */
function onListEndReached(node: HTMLElement, notify: (event: Event) => void): Cleanup {
  const doc = node.ownerDocument;
  let reached = false;
  const check = (event: Event): void => {
    const view = doc.defaultView;
    if (!view || !node.isConnected) return;
    const scroller = scrollingAncestor(node, view);
    const visible = scroller ? scroller.clientHeight : view.innerHeight;
    const remaining = scroller === node
      ? node.scrollHeight - node.scrollTop - node.clientHeight
      : node.getBoundingClientRect().bottom - (scroller ? scroller.getBoundingClientRect().bottom : view.innerHeight);
    const near = remaining <= visible * (listEndThresholds.get(node) ?? DEFAULT_LIST_END_THRESHOLD);
    if (near && !reached) notify(event);
    reached = near;
  };
  const options = { capture: true, passive: true };
  doc.addEventListener('scroll', check, options);
  return () => doc.removeEventListener('scroll', check, options);
}

/** The element that scrolls `node` vertically: itself, an ancestor, or none when the page does. */
function scrollingAncestor(node: HTMLElement, view: Window): HTMLElement | undefined {
  for (let current: HTMLElement | null = node; current && current !== node.ownerDocument.body; current = current.parentElement) {
    const overflow = view.getComputedStyle(current).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && current.scrollHeight > current.clientHeight) return current;
  }
  return undefined;
}

interface TextAreaGrowth {
  rows?: number | undefined;
  min?: number | undefined;
  max?: number | undefined;
  listening: boolean;
}

const textAreaGrowth = new WeakMap<HTMLElement, TextAreaGrowth>();

function scheduleTextAreaFit(node: HTMLElement, growth: TextAreaGrowth): void {
  if (growth.min === undefined && growth.max === undefined) return;
  if (!growth.listening) {
    growth.listening = true;
    node.addEventListener('input', () => fitTextArea(node));
  }
  // The text is measured, so the area must be on the page: a frame later when it is not there yet.
  queueMicrotask(() => {
    if (node.isConnected) fitTextArea(node);
    else node.ownerDocument.defaultView?.requestAnimationFrame(() => fitTextArea(node));
  });
}

/** Gives a text area the rows its text needs, between `minRows` and `maxRows`. */
function fitTextArea(node: HTMLElement): void {
  const growth = textAreaGrowth.get(node);
  const view = node.ownerDocument.defaultView;
  if (!growth || !view || !(node instanceof view.HTMLTextAreaElement)) return;
  if (growth.min === undefined && growth.max === undefined) return;
  const floor = growth.min ?? growth.rows ?? 1;
  const ceiling = Math.max(floor, growth.max ?? Number.POSITIVE_INFINITY);
  const style = view.getComputedStyle(node);
  const fontSize = Number.parseFloat(style.fontSize) || 16;
  const lineHeight = Number.parseFloat(style.lineHeight) || fontSize * 1.2;
  const padding = (Number.parseFloat(style.paddingTop) || 0) + (Number.parseFloat(style.paddingBottom) || 0);
  // The number of rows decides the height, so the minimum height of the base style steps aside.
  node.style.setProperty('min-height', '0');
  // Measured at the smallest size: a taller area reports its own height, never less than it.
  node.rows = floor;
  // The browser reports the height as a whole number of pixels: one pixel of rounding is not a new line.
  const needed = Math.ceil((node.scrollHeight - padding - 1) / lineHeight);
  node.rows = Math.min(ceiling, Math.max(floor, Number.isFinite(needed) ? needed : floor));
}

function syncListItems(node: HTMLElement, state: ListRenderState): void {
  const doc = node.ownerDocument;
  const hasManualChildren = [...node.children].some((child) => !(child instanceof HTMLElement && child.dataset['vxListAuto'] === 'true'));
  if (hasManualChildren) return;
  for (const child of [...node.children]) child.remove();

  if (state.items.length === 0) {
    if (state.emptyText) {
      const li = doc.createElement('li');
      li.dataset['vxListAuto'] = 'true';
      li.textContent = state.emptyText;
      node.appendChild(li);
    }
    return;
  }

  for (const item of state.items) {
    const li = doc.createElement('li');
    li.dataset['vxListAuto'] = 'true';
    if (item !== null && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      li.textContent = String(rec['label'] ?? rec['text'] ?? rec['title'] ?? rec['name'] ?? rec['value'] ?? '');
    } else {
      li.textContent = String(item ?? '');
    }
    node.appendChild(li);
  }
}
