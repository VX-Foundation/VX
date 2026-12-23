import type { RoutePolicy, RoutePolicyV2 } from './types.js';
import { resolveRouteCachePolicy } from './runtime/cache.js';

/**
 * Converts the 0.x route contract into the orthogonal Render Policy V2 model.
 * This bridge lets the runtime and adapters migrate without breaking route.json.
 */
export function normalizeRoutePolicyV2(policy: RoutePolicy): RoutePolicyV2 {
  return Object.freeze({
    version: 2,
    execution: policy.render === 'client' ? 'client' : 'server',
    materialization: materialization(policy),
    delivery: policy.streaming,
    hydration: policy.hydration,
    preload: policy.preload,
    cache: resolveRouteCachePolicy(policy),
    entries: Object.freeze(policy.generation.entries.map((entry) => Object.freeze({ ...entry }))),
    metadata: policy.metadata,
    preserve: policy.preserve,
    ...(policy.navigation ? { navigation: policy.navigation } : {}),
    ...(policy.search ? { search: policy.search } : {}),
    ...(policy.redirect ? { redirect: policy.redirect } : {})
  });
}

function materialization(policy: RoutePolicy): RoutePolicyV2['materialization'] {
  switch (policy.generation.mode) {
    case 'dynamic': return 'request';
    case 'static': return 'build';
    case 'incremental': return 'build';
  }
}
