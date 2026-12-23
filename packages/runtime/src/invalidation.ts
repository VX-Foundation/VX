export type RuntimePathInvalidationScope = 'page' | 'layout';

export interface RuntimePathInvalidation {
  readonly path: string;
  readonly scope: RuntimePathInvalidationScope;
}

export interface RuntimeInvalidation {
  readonly tags: readonly string[];
  readonly queries: readonly string[];
  readonly paths?: readonly RuntimePathInvalidation[];
}

export interface RuntimeInvalidationCollector {
  invalidateTags(tags: readonly string[]): void;
  invalidateQuery(name: string): void;
  invalidatePath(path: string, scope?: RuntimePathInvalidationScope): void;
  snapshot(): RuntimeInvalidation;
}

export function createRuntimeInvalidationCollector(): RuntimeInvalidationCollector {
  const tags = new Set<string>();
  const queries = new Set<string>();
  const paths = new Map<string, RuntimePathInvalidationScope>();
  return {
    invalidateTags(values) {
      for (const tag of clean(values)) tags.add(tag);
    },
    invalidateQuery(name) {
      const normalized = name.trim();
      if (!normalized) throw new TypeError('VX query invalidation requires a non-empty query name.');
      queries.add(normalized);
    },
    invalidatePath(path, scope = 'page') {
      const normalized = normalizeInvalidationPath(path);
      const current = paths.get(normalized);
      if (current === 'layout' || scope === 'layout') {
        paths.set(normalized, 'layout');
      } else {
        paths.set(normalized, 'page');
      }
    },
    snapshot() {
      const pathEntries: RuntimePathInvalidation[] = [...paths.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([path, scope]) => Object.freeze({ path, scope }));
      return Object.freeze({
        tags: Object.freeze([...tags].sort()),
        queries: Object.freeze([...queries].sort()),
        ...(pathEntries.length > 0 ? { paths: Object.freeze(pathEntries) } : {})
      });
    }
  };
}

export function mergeRuntimeInvalidations(values: readonly RuntimeInvalidation[]): RuntimeInvalidation {
  const collector = createRuntimeInvalidationCollector();
  for (const value of values) {
    collector.invalidateTags(value.tags);
    for (const query of value.queries) collector.invalidateQuery(query);
    for (const entry of value.paths ?? []) collector.invalidatePath(entry.path, entry.scope);
  }
  return collector.snapshot();
}

export function hasRuntimeInvalidation(value: RuntimeInvalidation): boolean {
  return value.tags.length > 0 || value.queries.length > 0 || (value.paths?.length ?? 0) > 0;
}

function normalizeInvalidationPath(path: string): string {
  const trimmed = path.trim();
  if (!trimmed) throw new TypeError('VX path invalidation requires a non-empty route path.');
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return withLeadingSlash.length > 1 && withLeadingSlash.endsWith('/')
    ? withLeadingSlash.slice(0, -1)
    : withLeadingSlash;
}

function clean(values: readonly string[]): string[] {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))];
}
