export type RuntimeDevtoolsCategory =
  | 'component' | 'state' | 'derive' | 'effect' | 'query' | 'action' | 'cache'
  | 'route' | 'navigation' | 'hydration' | 'island' | 'boundary' | 'seo' | 'visual' | 'accessibility'
  | 'source' | 'bundle' | 'diagnostic' | 'build' | 'performance' | 'memory'
  | 'hmr' | 'server-payload' | 'render-fabric' | 'external-framework';

interface RuntimeDevtoolsBridge {
  emit(category: RuntimeDevtoolsCategory, type: 'register' | 'update' | 'remove' | 'measure' | 'error' | 'snapshot', id?: string, payload?: unknown): unknown;
}

const SYMBOL = Symbol.for('vx.devtools.bridge');

export function emitDevtoolsEvent(
  category: RuntimeDevtoolsCategory,
  type: 'register' | 'update' | 'remove' | 'measure' | 'error' | 'snapshot',
  id?: string,
  payload?: unknown
): void {
  const bridge = (globalThis as Record<PropertyKey, unknown>)[SYMBOL] as RuntimeDevtoolsBridge | undefined;
  if (!bridge || typeof bridge.emit !== 'function') return;
  bridge.emit(category, type, id, sanitize(payload));
}

export function devtoolsRegistration(category: Exclude<RuntimeDevtoolsCategory, 'performance' | 'memory' | 'hmr' | 'server-payload' | 'render-fabric' | 'external-framework' | 'diagnostic' | 'build'>, id: string, payload: unknown): () => void {
  emitDevtoolsEvent(category, 'register', id, payload);
  return () => emitDevtoolsEvent(category, 'remove', id);
}

export function measureDevtools(name: string, value: number, unit: 'ms' | 'bytes' | 'count' | 'percent' = 'ms', metadata?: Readonly<Record<string, unknown>>): void {
  emitDevtoolsEvent(unit === 'bytes' ? 'memory' : 'performance', 'measure', undefined, { name, value, unit, ...(metadata ? { metadata } : {}) });
}

/**
 * Runs inside every state write while a devtools bridge is attached, so it must never throw into
 * application code and its cost must not depend on the shape of the value.
 */
function sanitize(value: unknown): unknown {
  const ancestors = new WeakSet<object>();
  let budget = 2_000;
  const visit = (entry: unknown, depth: number): unknown => {
    if (typeof entry === 'function') return `[function ${entry.name || 'anonymous'}]`;
    if (typeof entry === 'symbol') return `[${String(entry)}]`;
    if (typeof entry === 'bigint') return `${entry}n`;
    if (!entry || typeof entry !== 'object') return entry;
    if (depth > 5 || (budget -= 1) < 0) return '[truncated]';
    if (ancestors.has(entry)) return '[circular]';
    try {
      if (typeof Node !== 'undefined' && entry instanceof Node) return `[${entry.nodeName.toLowerCase()}]`;
      if (entry instanceof Date) return Number.isNaN(entry.getTime()) ? '[invalid date]' : entry.toISOString();
      if (entry instanceof Error) return { name: entry.name, message: entry.message };
      if (ArrayBuffer.isView(entry)) return `[${entry.constructor.name} ${entry.byteLength} bytes]`;
      if (entry instanceof ArrayBuffer) return `[ArrayBuffer ${entry.byteLength} bytes]`;
      ancestors.add(entry);
      try {
        if (Array.isArray(entry)) return entry.slice(0, 100).map((item) => visit(item, depth + 1));
        if (entry instanceof Set) return { '[Set]': [...entry].slice(0, 100).map((item) => visit(item, depth + 1)) };
        if (entry instanceof Map) return { '[Map]': [...entry].slice(0, 100).map(([key, item]) => [visit(key, depth + 1), visit(item, depth + 1)]) };
        const output: Record<string, unknown> = {};
        let keys = 0;
        for (const key of Object.keys(entry)) {
          if ((keys += 1) > 100) { output['[truncated]'] = true; break; }
          output[key] = /password|secret|token|cookie|authorization/i.test(key) ? '[redacted]' : visit((entry as Record<string, unknown>)[key], depth + 1);
        }
        return output;
      } finally {
        ancestors.delete(entry);
      }
    } catch {
      return '[uninspectable object]';
    }
  };
  return visit(value, 0);
}
