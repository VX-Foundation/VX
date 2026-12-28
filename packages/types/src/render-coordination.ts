import { normalizeMutationId } from './mutation.js';

export const VX_RENDER_INVALIDATION_EVENT = 'vx:render-fabric:invalidate' as const;
export const VX_RENDER_INVALIDATION_SCHEMA = 'vx.render-invalidation' as const;
export const VX_RENDER_INVALIDATION_VERSION = 1 as const;
export const VX_PWA_RENDER_INVALIDATION_MESSAGE = 'render-invalidation' as const;

export type RenderInvalidationSource = 'action' | 'form' | 'manual' | 'replay';

export interface RenderInvalidationEnvelope {
  schema: typeof VX_RENDER_INVALIDATION_SCHEMA;
  version: typeof VX_RENDER_INVALIDATION_VERSION;
  tags: readonly string[];
  queries: readonly string[];
  mutationId?: string;
  source: RenderInvalidationSource;
}

export interface RenderInvalidationInput {
  tags?: readonly string[];
  queries?: readonly string[];
  mutationId?: string;
  source?: RenderInvalidationSource;
}

export function createRenderInvalidationEnvelope(input: RenderInvalidationInput): RenderInvalidationEnvelope {
  const tags = normalizeRenderTokens(input.tags ?? [], 'tag');
  const queries = normalizeRenderTokens(input.queries ?? [], 'query');
  if (tags.length === 0 && queries.length === 0) throw new TypeError('Render invalidation requires at least one tag or query.');
  return Object.freeze({
    schema: VX_RENDER_INVALIDATION_SCHEMA,
    version: VX_RENDER_INVALIDATION_VERSION,
    tags,
    queries,
    ...(input.mutationId ? { mutationId: normalizeMutationId(input.mutationId) } : {}),
    source: input.source ?? 'manual'
  });
}

export function parseRenderInvalidationEnvelope(value: unknown): RenderInvalidationEnvelope | undefined {
  if (!isRecord(value) || value['schema'] !== VX_RENDER_INVALIDATION_SCHEMA || value['version'] !== VX_RENDER_INVALIDATION_VERSION) return undefined;
  try {
    return createRenderInvalidationEnvelope({
      tags: Array.isArray(value['tags']) ? value['tags'].filter((entry): entry is string => typeof entry === 'string') : [],
      queries: Array.isArray(value['queries']) ? value['queries'].filter((entry): entry is string => typeof entry === 'string') : [],
      ...(typeof value['mutationId'] === 'string' ? { mutationId: value['mutationId'] } : {}),
      ...(isSource(value['source']) ? { source: value['source'] } : {})
    });
  } catch { return undefined; }
}

function normalizeRenderTokens(values: readonly string[], label: string): readonly string[] {
  if (values.length > 64) throw new RangeError(`Render invalidation supports at most 64 ${label}s.`);
  const output = [...new Set(values.map((value) => value.trim()).filter(Boolean))].sort();
  for (const value of output) {
    if (value.length > 128 || /[\r\n\0]/.test(value) || value === '__proto__' || value === 'prototype' || value === 'constructor') {
      throw new TypeError(`Invalid render invalidation ${label}.`);
    }
  }
  if (output.reduce((sum, value) => sum + value.length, 0) > 4096) throw new RangeError(`Render invalidation ${label} budget exceeded.`);
  return Object.freeze(output);
}
function isSource(value: unknown): value is RenderInvalidationSource {
  return value === 'action' || value === 'form' || value === 'manual' || value === 'replay';
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
