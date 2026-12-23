import type { DevtoolsBridge, DevtoolsEntity, DevtoolsEvent } from './index.js';

export interface DevtoolsOverlayOptions {
  bridge: DevtoolsBridge;
  manifestEndpoint?: string;
  root?: HTMLElement;
  initiallyOpen?: boolean;
}

export interface DevtoolsOverlay {
  open(tab?: DevtoolsTab): void;
  close(): void;
  toggle(): void;
  refresh(): Promise<void>;
  dispose(): void;
}

export type DevtoolsTab =
  | 'overview'
  | 'components'
  | 'reactivity'
  | 'data'
  | 'route'
  | 'seo'
  | 'hydration'
  | 'external-framework'
  | 'visual'
  | 'a11y'
  | 'bundle'
  | 'pwa'
  | 'problems';

export const SVG_ICONS = {
  overview: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/></svg>`,
  components: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  reactivity: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>`,
  data: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/></svg>`,
  route: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a4.5 4.5 0 0 0 0-9H7a4 4 0 0 1 0-8h11"/><circle cx="18" cy="5" r="3"/></svg>`,
  visual: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.563-2.512 5.563-5.563C22 6.5 17.5 2 12 2z"/></svg>`,
  a11y: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="4" r="2"/><path d="m4.93 10.93 2.83-2.83C8.5 7.35 9.5 7 10.5 7h3c1 0 2 .35 2.74 1.1l2.83 2.83"/><path d="M12 7v10"/><path d="m8 17 4 4 4-4"/></svg>`,
  seo: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`,
  hydration: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`,
  bundle: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  pwa: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"/><line x1="12" y1="18" x2="12.01" y2="18"/></svg>`,
  external: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4"/><path d="m4.93 4.93 2.83 2.83"/><path d="M2 12h4"/><path d="m4.93 19.07 2.83-2.83"/><path d="M12 22v-4"/><path d="m19.07 19.07-2.83-2.83"/><path d="M22 12h-4"/><path d="m19.07 4.93-2.83 2.83"/></svg>`,
  problems: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  target: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>`,
  refresh: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
  maximize: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
  minimize: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
  close: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  arrowRight: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  search: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  eye: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
  locate: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="2" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="22"/><line x1="2" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="22" y2="12"/><circle cx="12" cy="12" r="7"/></svg>`,
  info: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`,
  alertTriangle: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  globe: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/></svg>`
};

export interface TabGroup {
  readonly title: string;
  readonly tabs: readonly {
    readonly id: DevtoolsTab;
    readonly label: string;
    readonly icon: string;
  }[];
}

export const TAB_GROUPS: readonly TabGroup[] = [
  {
    title: 'App & State',
    tabs: [
      { id: 'overview', label: 'Overview', icon: SVG_ICONS.overview },
      { id: 'components', label: 'Components', icon: SVG_ICONS.components },
      { id: 'reactivity', label: 'Reactivity', icon: SVG_ICONS.reactivity },
      { id: 'data', label: 'Data & Cache', icon: SVG_ICONS.data },
      { id: 'route', label: 'Routes', icon: SVG_ICONS.route }
    ]
  },
  {
    title: 'Inspect & Audit',
    tabs: [
      { id: 'visual', label: 'Visual & Styles', icon: SVG_ICONS.visual },
      { id: 'a11y', label: 'Accessibility', icon: SVG_ICONS.a11y },
      { id: 'seo', label: 'SEO & Meta', icon: SVG_ICONS.seo }
    ]
  },
  {
    title: 'Engine & Build',
    tabs: [
      { id: 'hydration', label: 'Hydration', icon: SVG_ICONS.hydration },
      { id: 'bundle', label: 'Bundle Graph', icon: SVG_ICONS.bundle },
      { id: 'pwa', label: 'PWA & Cache', icon: SVG_ICONS.pwa },
      { id: 'external-framework', label: 'External Fw', icon: SVG_ICONS.external }
    ]
  },
  {
    title: 'Diagnostics',
    tabs: [
      { id: 'problems', label: 'Problems', icon: SVG_ICONS.problems }
    ]
  }
];

export function shouldRenderForCategory(category: DevtoolsEvent['category'], tab: DevtoolsTab): boolean {
  switch (tab) {
    case 'overview':
      return true;
    case 'components':
      return ['component', 'visual', 'state', 'derive', 'effect', 'build', 'hmr'].includes(category);
    case 'reactivity':
      return ['state', 'derive', 'effect', 'query', 'action', 'render-fabric', 'build', 'hmr'].includes(category);
    case 'data':
      return ['query', 'action', 'cache', 'render-fabric', 'build', 'hmr'].includes(category);
    case 'route':
      return ['route', 'navigation', 'build', 'hmr'].includes(category);
    case 'seo':
      return ['seo', 'build', 'hmr'].includes(category);
    case 'visual':
      return ['visual', 'component', 'build', 'hmr'].includes(category);
    case 'a11y':
      return ['accessibility', 'component', 'build', 'hmr'].includes(category);
    case 'hydration':
      return ['hydration', 'island', 'boundary', 'external-framework', 'build', 'hmr'].includes(category);
    case 'bundle':
      return ['bundle', 'build', 'hmr'].includes(category);
    case 'pwa':
      return ['pwa', 'build', 'hmr'].includes(category);
    case 'external-framework':
      return ['external-framework', 'island', 'build', 'hmr'].includes(category);
    case 'problems':
      return ['diagnostic', 'build', 'hmr'].includes(category);
    default:
      return true;
  }
}

export function createActionCard(iconSvg: string, title: string, description: string, onClick: () => void): HTMLElement {
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'action-card';
  card.innerHTML = `
    <div class="action-card-icon">${iconSvg}</div>
    <div class="action-card-body">
      <strong>${title}</strong>
      <span>${description}</span>
    </div>
  `;
  card.addEventListener('click', onClick);
  return card;
}

export function statCard(
  title: string,
  value: string,
  hint: string,
  onClick?: () => void,
  status?: 'normal' | 'warn' | 'error' | 'ok'
): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `stat-card ${status ? `status-${status}` : ''}`;
  if (onClick) el.addEventListener('click', onClick);

  el.innerHTML = `
    <div class="card-header">
      <span class="card-title">${escapeHtml(title)}</span>
      <span class="card-arrow">${SVG_ICONS.arrowRight}</span>
    </div>
    <div class="card-value">${escapeHtml(value)}</div>
    <div class="card-hint" title="${escapeHtml(hint)}">${escapeHtml(hint)}</div>
  `;
  return el;
}

export const openAccordions = new Set<string>();

export function entities(items: readonly DevtoolsEntity[], emptyMessage: string): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'entity-list';
  if (!items.length) {
    wrap.append(empty(emptyMessage));
    return wrap;
  }
  for (const entity of items) {
    const details = document.createElement('details');
    details.className = 'entry';
    const key = `entity-entry:${entity.category}:${entity.id}`;
    details.dataset['accordionKey'] = key;
    if (openAccordions.has(key)) {
      details.open = true;
    }
    details.addEventListener('toggle', () => {
      if (details.open) openAccordions.add(key);
      else openAccordions.delete(key);
    });
    const summary = document.createElement('summary');
    summary.append(text(entity.name, 'primary'), badge(entity.category), entity.status ? badge(entity.status) : document.createTextNode(''));
    details.append(summary);
    if (entity.metadata) details.append(jsonBlock('Metadata', entity.metadata, `${key}:metadata`));
    if (entity.value !== undefined) details.append(jsonBlock('Snapshot', entity.value, `${key}:snapshot`));
    wrap.append(details);
  }
  return wrap;
}

export function jsonBlock(title: string, value: unknown, customKey?: string): HTMLElement {
  const details = document.createElement('details');
  details.className = 'json';
  const key = customKey ?? `json:${title}`;
  details.dataset['accordionKey'] = key;
  if (openAccordions.has(key)) {
    details.open = true;
  }
  details.addEventListener('toggle', () => {
    if (details.open) openAccordions.add(key);
    else openAccordions.delete(key);
  });
  const summary = document.createElement('summary');
  summary.textContent = title;
  const pre = document.createElement('pre');
  pre.textContent = safeJSON(value);
  details.append(summary, pre);
  return details;
}

export function section(title: string): HTMLElement {
  const el = document.createElement('section');
  el.className = 'section';
  const h = document.createElement('h2');
  h.textContent = title;
  el.append(h);
  return el;
}

export function kv(label: string, value: string): HTMLElement {
  const row = document.createElement('div');
  row.className = 'kv';
  row.append(text(label, 'muted'), text(value, 'primary'));
  return row;
}

export function actionRow(...children: Node[]): HTMLElement {
  const row = document.createElement('div');
  row.className = 'actions';
  row.append(...children);
  return row;
}

export function button(label: string, action: () => void): HTMLButtonElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.addEventListener('click', action);
  return el;
}

export function badge(value: string): HTMLElement {
  const el = document.createElement('span');
  el.className = `badge ${value.toLowerCase()}`;
  el.textContent = value;
  return el;
}

export function text(value: string, className?: string): HTMLElement {
  const el = document.createElement('span');
  if (className) el.className = className;
  el.textContent = value;
  return el;
}

export function empty(value: string): HTMLElement {
  const el = document.createElement('div');
  el.className = 'empty';
  el.textContent = value;
  return el;
}

export function required<T extends Element>(root: ParentNode, selector: string): T {
  const value = root.querySelector<T>(selector);
  if (!value) throw new Error(`VX DevTools internal element '${selector}' is missing.`);
  return value;
}

export function safeJSON(value: unknown): string {
  try {
    return JSON.stringify(value, replacer, 2);
  } catch {
    return String(value);
  }
}

export function replacer(key: string, value: unknown): unknown {
  return /token|secret|password|authorization|cookie/i.test(key) ? '[redacted]' : value;
}

export function formatTimestamp(value: number): string {
  try {
    return new Date(value).toLocaleString();
  } catch {
    return String(value);
  }
}

export function formatBytes(value: number): string {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}

export function buildLabel(event: DevtoolsEvent | undefined): string {
  if (!event) return 'Development only';
  const payload = isRecord(event.payload) ? event.payload : {};
  return event.type === 'error'
    ? 'Build failed'
    : event.type === 'update'
      ? String(payload['message'] ?? 'Building…')
      : String(payload['message'] ?? 'Development only');
}

export function diagnosticPayload(source: string, message: string, file?: string, line?: number, column?: number, error?: unknown): Record<string, unknown> {
  return {
    severity: 'error',
    code: 'VX_RUNTIME_ERROR',
    source,
    message,
    ...(file ? { file } : {}),
    ...(line ? { line } : {}),
    ...(column ? { column } : {}),
    ...(error instanceof Error && error.stack ? { stack: error.stack } : {})
  };
}

export function errorMessage(value: unknown): string {
  return value instanceof Error ? value.message : typeof value === 'string' ? value : safeJSON(value);
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export function cssEscape(value: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/[^A-Za-z0-9_-]/g, '\\$&');
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function composedVXElement(event: Event): HTMLElement | undefined {
  return event.composedPath().find(
    (item): item is HTMLElement => item instanceof HTMLElement && Boolean(item.dataset['vxSource'] || item.dataset['vxWidget'])
  );
}

export function inertOverlay(): DevtoolsOverlay {
  return {
    open() {},
    close() {},
    toggle() {},
    async refresh() {},
    dispose() {}
  };
}
