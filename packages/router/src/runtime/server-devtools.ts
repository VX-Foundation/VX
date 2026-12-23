import type { RenderDependencyGraph, RenderDependencyNodeKind } from './dependency-graph.js';
import type { RenderFabricDiagnostics, RenderFabricDiagnosticsSummary, RenderFabricEvent } from './observability.js';
import { renderFabricCacheKeyFingerprint } from './observability.js';

export interface RenderFabricInspectorCapabilities {
  readonly adapter?: string;
  readonly decisions?: readonly Readonly<{
    capability: string;
    required: boolean;
    available: boolean;
    status: string;
    source?: string;
    routes?: readonly string[];
    detail?: string;
  }>[];
  readonly diagnostics?: readonly Readonly<{ code: string; severity: string; message: string }>[];
}

export interface RenderFabricInspectorDependency {
  readonly id: string;
  readonly kind: RenderDependencyNodeKind;
  readonly tags: readonly string[];
  readonly cacheKeyFingerprints: readonly string[];
}

export interface RenderFabricInspectorSnapshot {
  readonly version: 1;
  readonly applicationId: string;
  readonly generatedAt: number;
  readonly sequence: number;
  readonly summary: RenderFabricDiagnosticsSummary;
  readonly events: readonly RenderFabricEvent[];
  readonly dependencies: readonly RenderFabricInspectorDependency[];
  readonly capabilities?: RenderFabricInspectorCapabilities;
}

export interface RenderFabricDevtoolsOptions {
  /** Enables the private same-origin development inspector endpoint. Disabled by default. */
  readonly enabled?: boolean;
  /** Optional deployment capability explanation supplied by tooling/build integrations. */
  readonly capabilities?: RenderFabricInspectorCapabilities;
}

export function createRenderFabricInspectorSnapshot(input: Readonly<{
  applicationId: string;
  diagnostics: RenderFabricDiagnostics;
  graph: RenderDependencyGraph;
  sinceSequence?: number;
  capabilities?: RenderFabricInspectorCapabilities;
}>): RenderFabricInspectorSnapshot {
  const since = Number.isSafeInteger(input.sinceSequence) && (input.sinceSequence ?? 0) > 0 ? input.sinceSequence! : 0;
  const allEvents = input.diagnostics.snapshot();
  const events = since > 0 ? allEvents.filter((event) => event.sequence > since) : allEvents;
  const dependencies = input.graph.snapshot().map((node) => Object.freeze({
    id: node.id,
    kind: node.kind,
    tags: Object.freeze([...node.tags]),
    cacheKeyFingerprints: Object.freeze(node.cacheKeys.map(renderFabricCacheKeyFingerprint))
  }));
  return Object.freeze({
    version: 1,
    applicationId: input.applicationId,
    generatedAt: Date.now(),
    sequence: allEvents.at(-1)?.sequence ?? 0,
    summary: input.diagnostics.summary(),
    events: Object.freeze([...events]),
    dependencies: Object.freeze(dependencies),
    ...(input.capabilities ? { capabilities: freezeCapabilities(input.capabilities) } : {})
  });
}

export function renderFabricInspectorResponse(snapshot: RenderFabricInspectorSnapshot, method: string): Response {
  const body = method === 'HEAD' ? null : JSON.stringify(snapshot);
  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store, max-age=0',
      'x-content-type-options': 'nosniff'
    }
  });
}

function freezeCapabilities(value: RenderFabricInspectorCapabilities): RenderFabricInspectorCapabilities {
  return Object.freeze({
    ...(value.adapter ? { adapter: value.adapter.slice(0, 128) } : {}),
    ...(value.decisions ? { decisions: Object.freeze(value.decisions.slice(0, 64).map((entry) => Object.freeze({
      capability: String(entry.capability).slice(0, 128),
      required: entry.required === true,
      available: entry.available === true,
      status: String(entry.status).slice(0, 64),
      ...(entry.source ? { source: String(entry.source).slice(0, 64) } : {}),
      ...(entry.routes?.length ? { routes: Object.freeze(entry.routes.slice(0, 64).map((route) => String(route).slice(0, 256))) } : {}),
      ...(entry.detail ? { detail: String(entry.detail).slice(0, 1024) } : {})
    }))) } : {}),
    ...(value.diagnostics ? { diagnostics: Object.freeze(value.diagnostics.slice(0, 64).map((entry) => Object.freeze({
      code: String(entry.code).slice(0, 128),
      severity: String(entry.severity).slice(0, 32),
      message: String(entry.message).slice(0, 1024)
    }))) } : {})
  });
}
