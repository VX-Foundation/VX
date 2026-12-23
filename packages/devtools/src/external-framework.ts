import type { DevtoolsApplicationManifest, DevtoolsEvent, DevtoolsSnapshot } from './protocol.js';
import { domInstanceId, inspectHydration } from './inspector.js';

export type ExternalFrameworkIslandStatus = 'server-only' | 'lazy' | 'scheduled' | 'hydrated' | 'mounted' | 'error' | 'disposed';

export interface ExternalFrameworkInspectorIsland {
  readonly id: string;
  readonly moduleId: string;
  readonly adapterId: string;
  readonly source?: string;
  readonly strategy: string;
  readonly status: ExternalFrameworkIslandStatus;
  readonly durationMs?: number;
  readonly updatedAt?: number;
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

export interface ExternalFrameworkInspectorDiagnostic {
  readonly code: string;
  readonly severity: 'info' | 'warning' | 'error';
  readonly message: string;
  readonly timestamp: number;
  readonly adapterId?: string;
  readonly file?: string;
  readonly source?: string;
}

export interface ExternalFrameworkInspectorSnapshot {
  readonly version: 1;
  readonly generatedAt: number;
  readonly integration: Readonly<{
    mode: 'none' | 'active';
    adapterId?: string;
    integrationVersion?: string;
    adapterAbiVersion?: number;
    extensions: readonly string[];
  }>;
  readonly islands: readonly ExternalFrameworkInspectorIsland[];
  readonly counts: Readonly<{
    total: number;
    hydrated: number;
    lazy: number;
    serverOnly: number;
    mounted: number;
    errors: number;
  }>;
  readonly hydration: Readonly<{
    samples: number;
    totalMs: number;
    averageMs: number;
    maxMs: number;
  }>;
  readonly diagnostics: readonly ExternalFrameworkInspectorDiagnostic[];
}

/**
 * Aggregates the common VX manifest, hydration state, runtime lifecycle events,
 * and diagnostics. It treats adapter ids as opaque identities and never imports
 * or inspects framework-specific runtime internals.
 */
export function inspectExternalFramework(
  manifest: DevtoolsApplicationManifest | undefined,
  snapshot: DevtoolsSnapshot,
  documentTarget: Document = document
): ExternalFrameworkInspectorSnapshot {
  const integration = Object.freeze({
    mode: manifest?.externalFramework?.mode ?? 'none',
    ...(manifest?.externalFramework?.adapterId ? { adapterId: manifest.externalFramework.adapterId } : {}),
    ...(manifest?.externalFramework?.integrationVersion ? { integrationVersion: manifest.externalFramework.integrationVersion } : {}),
    ...(manifest?.externalFramework?.adapterAbiVersion !== undefined ? { adapterAbiVersion: manifest.externalFramework.adapterAbiVersion } : {}),
    extensions: Object.freeze([...(manifest?.externalFramework?.extensions ?? [])])
  }) as ExternalFrameworkInspectorSnapshot['integration'];

  const hydration = inspectHydration(manifest, documentTarget);
  const components = new Map((manifest?.components ?? []).filter((component) => component.external).map((component) => [component.id, component] as const));
  const islands = new Map<string, MutableIsland>();

  for (const raw of hydration.externalIslands) {
    const id = stringValue(raw['id']);
    const moduleId = stringValue(raw['moduleId']);
    if (!id || !moduleId) continue;
    const component = components.get(moduleId);
    const adapterId = component?.external?.framework ?? integration.adapterId;
    if (!adapterId) continue;
    const strategy = stringValue(raw['strategy']) ?? 'unknown';
    islands.set(id, {
      id,
      moduleId,
      adapterId,
      ...(component?.file ? { source: component.file } : {}),
      strategy,
      status: deferredStrategy(strategy) ? 'lazy' : 'scheduled'
    });
  }

  for (const host of Array.from(documentTarget.querySelectorAll<HTMLElement>('[data-vx-external-framework][data-vx-external-module]'))) {
    const adapterId = host.dataset['vxExternalFramework'];
    const moduleId = host.dataset['vxExternalModule'];
    if (!adapterId || !moduleId) continue;
    // SSR wraps the hydratable host in an island range. A sibling rendered from
    // the same module can have a different hydration strategy.
    let previous = host.previousSibling;
    while (previous?.nodeType === 3 && !previous.textContent?.trim()) previous = previous.previousSibling;
    const rangeId = previous?.nodeType === 8 && /^vx:island:(.+):start$/.exec(previous.nodeValue ?? '')?.[1];
    if (rangeId && islands.get(rangeId)?.moduleId === moduleId) continue;
    const instance = host.dataset['vxExternalInstance'];
    const id = instance ? `${moduleId}:${instance}` : `server:${adapterId}:${moduleId}:${domInstanceId(host)}`;
    const component = components.get(moduleId);
    islands.set(id, {
      id,
      moduleId,
      adapterId,
      ...(component?.file ? { source: component.file } : {}),
      strategy: 'none',
      status: 'server-only'
    });
  }

  for (const event of snapshot.externalFramework) applyLifecycleEvent(islands, event, integration.adapterId);

  const values = Object.freeze([...islands.values()]
    .map((item) => Object.freeze({ ...item }))
    .sort((left, right) => left.id.localeCompare(right.id))) as readonly ExternalFrameworkInspectorIsland[];
  const durations = values.map((item) => item.durationMs).filter((value): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0);
  const totalMs = durations.reduce((sum, value) => sum + value, 0);
  const diagnostics = collectExternalDiagnostics(snapshot, integration.adapterId);

  return Object.freeze({
    version: 1,
    generatedAt: Date.now(),
    integration,
    islands: values,
    counts: Object.freeze({
      total: values.filter((item) => item.status !== 'disposed').length,
      hydrated: values.filter((item) => item.status === 'hydrated').length,
      lazy: values.filter((item) => item.status === 'lazy' || item.status === 'scheduled').length,
      serverOnly: values.filter((item) => item.status === 'server-only').length,
      mounted: values.filter((item) => item.status === 'mounted').length,
      errors: values.filter((item) => item.status === 'error').length
    }),
    hydration: Object.freeze({
      samples: durations.length,
      totalMs,
      averageMs: durations.length ? totalMs / durations.length : 0,
      maxMs: durations.length ? Math.max(...durations) : 0
    }),
    diagnostics
  });
}

interface MutableIsland {
  id: string;
  moduleId: string;
  adapterId: string;
  source?: string;
  strategy: string;
  status: ExternalFrameworkIslandStatus;
  durationMs?: number;
  updatedAt?: number;
  errorCode?: string;
  errorMessage?: string;
}

function applyLifecycleEvent(islands: Map<string, MutableIsland>, event: DevtoolsEvent, fallbackAdapterId: string | undefined): void {
  if (!event.id || !record(event.payload)) return;
  const payload = event.payload;
  const adapterId = stringValue(payload['adapterId']) ?? fallbackAdapterId;
  const moduleId = stringValue(payload['moduleId']);
  if (!adapterId || !moduleId) return;
  const current = islands.get(event.id) ?? {
    id: event.id,
    moduleId,
    adapterId,
    strategy: stringValue(payload['strategy']) ?? 'unknown',
    status: 'scheduled' as const
  };
  current.moduleId = moduleId;
  current.adapterId = adapterId;
  const source = stringValue(payload['source']);
  if (source) current.source = source;
  if (stringValue(payload['strategy'])) current.strategy = stringValue(payload['strategy'])!;
  const status = stringValue(payload['status']);
  if (isStatus(status)) current.status = status;
  if (event.type === 'remove') current.status = 'disposed';
  if (event.type === 'error') current.status = 'error';
  const durationMs = numberValue(payload['durationMs']);
  if (durationMs !== undefined) current.durationMs = durationMs;
  current.updatedAt = event.timestamp;
  const code = stringValue(payload['code']);
  if (code) current.errorCode = code;
  const messageStr = stringValue(payload['message']);
  if (messageStr) current.errorMessage = messageStr;
  islands.set(event.id, current);
}

function collectExternalDiagnostics(snapshot: DevtoolsSnapshot, activeAdapterId: string | undefined): readonly ExternalFrameworkInspectorDiagnostic[] {
  const output: ExternalFrameworkInspectorDiagnostic[] = [];
  for (const event of [...snapshot.diagnostics, ...snapshot.externalFramework.filter((candidate) => candidate.type === 'error')]) {
    if (!record(event.payload)) continue;
    const payload = event.payload;
    const code = stringValue(payload['code']) ?? (event.type === 'error' ? 'VX_EXTERNAL_RUNTIME_ERROR' : undefined);
    const adapterId = stringValue(payload['adapterId']);
    const scope = stringValue(payload['scope']);
    if (scope !== 'external-framework' && !adapterId && !(code?.startsWith('VX_EXTERNAL_'))) continue;
    if (activeAdapterId && adapterId && adapterId !== activeAdapterId) continue;
    const file = stringValue(payload['file']);
    const source = stringValue(payload['source']);
    output.push(Object.freeze({
      code: code ?? 'VX_EXTERNAL_DIAGNOSTIC',
      severity: severityValue(payload['severity'], event.type),
      message: stringValue(payload['message']) ?? 'External framework diagnostic',
      timestamp: event.timestamp,
      ...(adapterId ? { adapterId } : {}),
      ...(file ? { file } : {}),
      ...(source ? { source } : {})
    }));
  }
  return Object.freeze(output.sort((left, right) => right.timestamp - left.timestamp));
}

function deferredStrategy(strategy: string): boolean { return ['lazy', 'idle', 'visible', 'interaction'].includes(strategy); }
function isStatus(value: string | undefined): value is ExternalFrameworkIslandStatus { return Boolean(value) && ['server-only','lazy','scheduled','hydrated','mounted','error','disposed'].includes(value!); }
function severityValue(value: unknown, eventType: DevtoolsEvent['type']): 'info' | 'warning' | 'error' { return value === 'warning' || value === 'info' || value === 'error' ? value : eventType === 'error' ? 'error' : 'info'; }
function stringValue(value: unknown): string | undefined { return typeof value === 'string' && value.trim() ? value : undefined; }
function numberValue(value: unknown): number | undefined { return typeof value === 'number' && Number.isFinite(value) ? value : undefined; }
function record(value: unknown): value is Record<string, unknown> { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
