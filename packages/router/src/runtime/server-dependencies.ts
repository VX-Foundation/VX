import type { RenderDependencyManifest } from '@vx-foundation/types';
import type { RuntimeServerRouteRecord } from '../types.js';
import { resolveRouteCachePolicy } from './cache.js';
import type { RenderDependencyGraph } from './dependency-graph.js';
import type { RenderFabricDiagnostics } from './observability.js';

export interface ServerDependencyBindings {
  bindRouteDependencies(routeId: string, tags: readonly string[], fragmentIds: readonly string[]): void;
  bindPayloadDependency(routeId: string, tags: readonly string[]): void;
}

export interface ServerDependencyBindingOptions {
  graph: RenderDependencyGraph;
  routes: readonly RuntimeServerRouteRecord[];
  manifest?: RenderDependencyManifest;
  diagnostics?: RenderFabricDiagnostics;
}

/**
 * Bridges the compiler-produced structural graph to request-time route/payload
 * nodes without storing high-cardinality request cache keys in the graph.
 */
export function createServerDependencyBindings(options: ServerDependencyBindingOptions): ServerDependencyBindings {
  bindStaticRouteDependencies(options);

  return Object.freeze({ bindRouteDependencies, bindPayloadDependency });

  function bindRouteDependencies(routeId: string, tags: readonly string[], fragmentIds: readonly string[]): void {
    const nodeId = `route:${routeId}`;
    options.graph.registerNode({ id: nodeId, kind: 'route', tags, cacheKeys: [] });
    const bound: string[] = [];
    for (const fragmentId of fragmentIds) {
      if (!options.graph.getNode(fragmentId)) continue;
      if (!options.graph.hasDependency(nodeId, fragmentId)) options.graph.addDependency(nodeId, fragmentId);
      bound.push(fragmentId);
    }
    options.diagnostics?.emit({ scope: 'dependency', action: 'bind', routeId, nodeIds: [nodeId, ...bound], count: bound.length, ...(tags.length ? { tags } : {}) });
  }

  function bindPayloadDependency(routeId: string, tags: readonly string[]): void {
    const routeNodeId = `route:${routeId}`;
    if (!options.graph.getNode(routeNodeId)) {
      options.graph.registerNode({ id: routeNodeId, kind: 'route', tags: [], cacheKeys: [] });
    }
    const payloadNodeId = `payload:${routeId}`;
    options.graph.registerNode({ id: payloadNodeId, kind: 'payload', tags, cacheKeys: [] });
    if (!options.graph.hasDependency(payloadNodeId, routeNodeId)) options.graph.addDependency(payloadNodeId, routeNodeId);
    options.diagnostics?.emit({ scope: 'dependency', action: 'bind', routeId, nodeIds: [payloadNodeId, routeNodeId], count: 1, ...(tags.length ? { tags } : {}) });
  }
}

function bindStaticRouteDependencies(options: ServerDependencyBindingOptions): void {
  if (!options.manifest) return;
  for (const route of options.routes) {
    const nodeId = `route:${route.id}`;
    if (!options.graph.getNode(nodeId)) {
      options.graph.registerNode({
        id: nodeId,
        kind: 'route',
        tags: resolveRouteCachePolicy(route.policy).tags,
        cacheKeys: []
      });
    }
    for (const modulePath of [route.pagePath, ...route.layoutPaths]) {
      if (!modulePath) continue;
      const matches = options.manifest.fragments.filter((fragment) => sameModulePath(fragment.filePath, modulePath));
      if (matches.length !== 1) continue;
      const fragmentId = matches[0]!.id;
      if (!options.graph.hasDependency(nodeId, fragmentId)) options.graph.addDependency(nodeId, fragmentId);
    }
  }
}

function sameModulePath(left: string, right: string): boolean {
  const normalize = (value: string): string => value
    .replace(/\\/g, '/')
    .replace(/^file:\/\//, '')
    .replace(/\/+/g, '/');
  const a = normalize(left);
  const b = normalize(right);
  return a === b || a.endsWith(`/${b.replace(/^\/+/, '')}`) || b.endsWith(`/${a.replace(/^\/+/, '')}`);
}
