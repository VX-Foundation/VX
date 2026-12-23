import { matchRoute } from '@vx-foundation/router/matcher';
import type {
  DevtoolsApplicationManifest,
  DevtoolsComponentManifest,
  DevtoolsRouteManifest,
  DevtoolsSnapshot,
  DevtoolsSourceLocation
} from './protocol.js';

export interface DOMInspectorNode {
  id: string;
  depth: number;
  tag: string;
  widget?: string;
  sourceId?: string;
  source?: DevtoolsSourceLocation;
  component?: DevtoolsComponentManifest;
  layoutRole?: string;
  semanticRole?: string;
  state?: string;
  text?: string;
}

export interface AccessibilityIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  sourceId?: string;
  source?: DevtoolsSourceLocation;
}

export interface SEOInspectorSnapshot {
  title: string;
  description?: string;
  robots?: string;
  canonical?: string;
  language?: string;
  openGraph: Readonly<Record<string, string>>;
  twitter: Readonly<Record<string, string>>;
}

export interface HydrationInspectorSnapshot {
  mode: string;
  ssrRoute?: string;
  islands: readonly Readonly<Record<string, unknown>>[];
  externalIslands: readonly Readonly<Record<string, unknown>>[];
  interactiveComponents: number;
  estimatedInteractiveSourceBytes: number;
}

export interface MatchedCSSRule {
  selector: string;
  declarations: readonly Readonly<{ property: string; value: string }>[];
  source?: string;
}

export function sourceIndex(manifest: DevtoolsApplicationManifest | undefined): Map<string, { component: DevtoolsComponentManifest; source: DevtoolsSourceLocation }> {
  const index = new Map<string, { component: DevtoolsComponentManifest; source: DevtoolsSourceLocation }>();
  for (const component of manifest?.components ?? []) {
    for (const source of component.sources) index.set(source.id, { component, source: source.source });
  }
  return index;
}

export function inspectDOM(root: ParentNode, manifest?: DevtoolsApplicationManifest): DOMInspectorNode[] {
  return inspectMountedDOM(root, manifest).map(({ node }) => node);
}

const instanceIds = new WeakMap<Element, string>();
let nextInstanceId = 0;

export function domInstanceId(element: Element): string {
  let id = instanceIds.get(element);
  if (!id) {
    id = `dom:${++nextInstanceId}`;
    instanceIds.set(element, id);
  }
  return id;
}

export interface MountedDOMNode {
  node: DOMInspectorNode;
  element: HTMLElement;
}

export function inspectMountedDOM(root: ParentNode, manifest?: DevtoolsApplicationManifest): MountedDOMNode[] {
  const index = sourceIndex(manifest);
  const candidates = root.querySelectorAll<HTMLElement>('[data-vx-source],[data-vx-widget]');
  return Array.from(candidates, (element) => {
    const sourceId = element.dataset['vxSource'];
    const mapped = sourceId ? index.get(sourceId) : undefined;
    const node: DOMInspectorNode = {
      id: domInstanceId(element),
      depth: sourceDepth(element, root),
      tag: element.localName,
      ...(element.dataset['vxWidget'] ? { widget: element.dataset['vxWidget'] } : {}),
      ...(sourceId ? { sourceId } : {}),
      ...(mapped ? { source: mapped.source, component: mapped.component } : {}),
      ...(element.dataset['vxLayout'] ? { layoutRole: element.dataset['vxLayout'] } : {}),
      ...(element.dataset['vxRole'] ? { semanticRole: element.dataset['vxRole'] } : {}),
      ...(element.dataset['vxState'] ? { state: element.dataset['vxState'] } : {}),
      ...(element.childElementCount === 0 && element.textContent?.trim() ? { text: truncate(element.textContent.trim(), 80) } : {})
    };
    return { node, element };
  });
}

export function inspectSEO(documentTarget: Document = document): SEOInspectorSnapshot {
  const propertyEntries = Array.from(documentTarget.head.querySelectorAll<HTMLMetaElement>('meta[property]'))
    .map((meta) => [meta.getAttribute('property') ?? '', meta.content] as const)
    .filter(([name]) => name.startsWith('og:'));
  const twitterEntries = Array.from(documentTarget.head.querySelectorAll<HTMLMetaElement>('meta[name^="twitter:"]'))
    .map((meta) => [meta.name, meta.content] as const);
  const description = metaContent(documentTarget, 'description');
  const robots = metaContent(documentTarget, 'robots');
  const canonical = documentTarget.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href;
  const language = documentTarget.documentElement.lang || undefined;
  return Object.freeze({
    title: documentTarget.title,
    ...(description ? { description } : {}),
    ...(robots ? { robots } : {}),
    ...(canonical ? { canonical } : {}),
    ...(language ? { language } : {}),
    openGraph: Object.freeze(Object.fromEntries(propertyEntries)),
    twitter: Object.freeze(Object.fromEntries(twitterEntries))
  });
}

export function inspectHydration(manifest: DevtoolsApplicationManifest | undefined, documentTarget: Document = document): HydrationInspectorSnapshot {
  const state = hydrationState(documentTarget);
  const islands = Array.isArray(state?.['islands']) ? state!['islands'].filter(isRecord) : [];
  const externalIds = new Set((manifest?.components ?? []).filter((component) => component.external).map((component) => component.id));
  const external = islands.filter((island) => typeof island['moduleId'] === 'string' && (externalIds.has(island['moduleId']) || island['external'] === true || typeof island['framework'] === 'string'));
  const route = currentRoute(manifest, documentTarget.defaultView?.location.pathname ?? '/');
  const interactive = manifest?.components.filter((component) => component.interactive) ?? [];
  const ssrRoute = documentTarget.querySelector<HTMLElement>('#vx-app')?.dataset['vxSsr'];
  return Object.freeze({
    mode: typeof state?.['hydration'] === 'string' ? state['hydration'] : route?.hydration ?? 'unknown',
    ...(ssrRoute ? { ssrRoute } : {}),
    islands: Object.freeze(islands.map((item) => Object.freeze({ ...item }))),
    externalIslands: Object.freeze(external.map((item) => Object.freeze({ ...item }))),
    interactiveComponents: interactive.length,
    estimatedInteractiveSourceBytes: interactive.reduce((sum, component) => sum + component.sourceBytes, 0)
  });
}

export function currentRoute(manifest: DevtoolsApplicationManifest | undefined, pathname: string): DevtoolsRouteManifest | undefined {
  return manifest && matchRoute(pathname, manifest.routes)?.route;
}

export function auditAccessibility(root: ParentNode, manifest?: DevtoolsApplicationManifest): AccessibilityIssue[] {
  const index = sourceIndex(manifest);
  const issues: AccessibilityIssue[] = [];
  const report = (element: Element, severity: AccessibilityIssue['severity'], code: string, message: string): void => {
    const sourceId = (element as HTMLElement).dataset?.['vxSource'];
    const mapped = sourceId ? index.get(sourceId) : undefined;
    issues.push({ severity, code, message, ...(sourceId ? { sourceId } : {}), ...(mapped ? { source: mapped.source } : {}) });
  };

  for (const image of Array.from(root.querySelectorAll('img'))) if (!image.hasAttribute('alt')) report(image, 'error', 'VX_A11Y_IMAGE_ALT_MISSING', 'Image is missing an alt attribute.');
  for (const button of Array.from(root.querySelectorAll('button,[role="button"]'))) if (!accessibleName(button)) report(button, 'error', 'VX_A11Y_CONTROL_NAME_MISSING', 'Interactive control has no accessible name.');
  for (const link of Array.from(root.querySelectorAll('a[href]'))) if (!accessibleName(link)) report(link, 'error', 'VX_A11Y_LINK_NAME_MISSING', 'Link has no accessible name.');
  for (const input of Array.from(root.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input:not([type="hidden"]),textarea,select'))) {
    if (!hasInputLabel(input, root)) report(input, 'warning', 'VX_A11Y_INPUT_LABEL_MISSING', 'Form control has no label or accessible name.');
  }
  const ids = new Map<string, Element[]>();
  for (const element of Array.from(root.querySelectorAll('[id]'))) {
    const id = element.id;
    const list = ids.get(id) ?? [];
    list.push(element);
    ids.set(id, list);
  }
  for (const [id, elements] of ids) if (id && elements.length > 1) report(elements[1]!, 'error', 'VX_A11Y_DUPLICATE_ID', `Duplicate id '${id}' is present ${elements.length} times.`);
  return issues;
}

export function matchedCSSRules(element: Element): MatchedCSSRule[] {
  const rules: MatchedCSSRule[] = [];
  for (const sheet of Array.from(element.ownerDocument.styleSheets)) {
    let cssRules: CSSRuleList;
    try { cssRules = sheet.cssRules; } catch { continue; }
    collectRules(element, cssRules, rules, sheet.href ?? undefined);
  }
  return rules.slice(0, 100);
}

export function resolvedVisualTokens(element: Element): Readonly<Record<string, string>> {
  const style = element.ownerDocument.defaultView?.getComputedStyle(element);
  if (!style) return Object.freeze({});
  const tokens: Record<string, string> = {};
  for (let index = 0; index < style.length; index += 1) {
    const property = style.item(index);
    if (!property.startsWith('--vx-')) continue;
    const value = style.getPropertyValue(property).trim();
    if (value) tokens[property] = value;
  }
  return Object.freeze(tokens);
}

export function componentInclusionReasons(component: DevtoolsComponentManifest, manifest: DevtoolsApplicationManifest): readonly string[] {
  const reasons = new Set<string>();
  for (const route of manifest.routes) {
    if (route.page === component.file) reasons.add(`page for route ${route.path}`);
    if (route.layouts.includes(component.file)) reasons.add(`layout inherited by route ${route.path}`);
    if ([route.loading, route.error, route.notFound].includes(component.file)) reasons.add(`route boundary for ${route.path}`);
  }
  for (const parent of manifest.components) if (parent.dependencies.includes(component.id)) reasons.add(`imported by ${parent.file}`);
  if (component.interactive) reasons.add('contains client-interactive behavior');
  if (component.cache) reasons.add(`owns ${component.cache.strategy} fragment cache policy`);
  return Object.freeze([...reasons].sort());
}

export function latestMetric(snapshot: DevtoolsSnapshot, name: string): number | undefined {
  return [...snapshot.metrics].reverse().find((metric) => metric.name === name)?.value;
}

function sourceDepth(element: Element, root: ParentNode): number {
  let depth = 0;
  let current = element.parentElement;
  while (current && current !== root) {
    if (current.hasAttribute('data-vx-source') || current.hasAttribute('data-vx-widget')) depth += 1;
    current = current.parentElement;
  }
  return depth;
}
function metaContent(documentTarget: Document, name: string): string | undefined { return documentTarget.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content || undefined; }
function hydrationState(documentTarget: Document): Record<string, unknown> | undefined {
  const node = documentTarget.getElementById('__VX_STATE__');
  if (!node?.textContent) return undefined;
  try { const value = JSON.parse(node.textContent); return isRecord(value) ? value : undefined; } catch { return undefined; }
}
function collectRules(element: Element, list: CSSRuleList, output: MatchedCSSRule[], source?: string): void {
  for (const rule of Array.from(list)) {
    if (rule instanceof CSSStyleRule) {
      try {
        if (!element.matches(rule.selectorText)) continue;
      } catch { continue; }
      const declarations: Array<{ property: string; value: string }> = [];
      for (let index = 0; index < rule.style.length; index += 1) {
        const property = rule.style.item(index);
        declarations.push({ property, value: rule.style.getPropertyValue(property).trim() });
      }
      output.push({ selector: rule.selectorText, declarations: Object.freeze(declarations), ...(source ? { source } : {}) });
    } else if ('cssRules' in rule) {
      try { collectRules(element, (rule as CSSGroupingRule).cssRules, output, source); } catch { /* inaccessible rule */ }
    }
  }
}
function accessibleName(element: Element): string {
  const labelledBy = element.getAttribute('aria-labelledby');
  if (labelledBy) return labelledBy.split(/\s+/).map((id) => element.ownerDocument.getElementById(id)?.textContent?.trim() ?? '').join(' ').trim();
  return element.getAttribute('aria-label')?.trim() || element.getAttribute('title')?.trim() || element.textContent?.trim() || '';
}
function hasInputLabel(input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, root: ParentNode): boolean {
  if (accessibleName(input)) return true;
  if (input.id && root.querySelector(`label[for="${cssEscape(input.id)}"]`)) return true;
  return Boolean(input.closest('label'));
}
function cssEscape(value: string): string { return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/[^A-Za-z0-9_-]/g, '\\$&'); }
function truncate(value: string, max: number): string { return value.length > max ? `${value.slice(0, max - 1)}…` : value; }
function isRecord(value: unknown): value is Record<string, unknown> { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
