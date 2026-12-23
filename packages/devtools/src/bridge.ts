import type { DevtoolsEntity, DevtoolsEvent, DevtoolsMetric, DevtoolsSnapshot, DevtoolsTransport } from './protocol.js';
import { DevtoolsStore } from './store.js';

export const VX_DEVTOOLS_SYMBOL = Symbol.for('vx.devtools.bridge');

export interface DevtoolsBridge {
  readonly applicationId: string;
  emit(category: DevtoolsEvent['category'], type: DevtoolsEvent['type'], id?: string, payload?: unknown): DevtoolsEvent;
  register(entity: Omit<DevtoolsEntity, 'createdAt' | 'updatedAt'>): () => void;
  update(id: string, category: DevtoolsEntity['category'], patch: Partial<DevtoolsEntity>): void;
  measure(metric: Omit<DevtoolsMetric, 'id' | 'timestamp'> & { id?: string }): void;
  snapshot(): DevtoolsSnapshot;
  subscribe(listener: (event: DevtoolsEvent) => void): () => void;
}

export function createDevtoolsBridge(applicationId: string, transport?: DevtoolsTransport): DevtoolsBridge {
  const store = new DevtoolsStore(applicationId);
  const listeners = new Set<(event: DevtoolsEvent) => void>();
  let sequence = 0;
  const notify = (event: DevtoolsEvent): void => {
    for (const listener of [...listeners]) {
      try { listener(event); } catch { /* An inspector must not interrupt the app or other observers. */ }
    }
  };
  const publish = (event: DevtoolsEvent): void => {
    store.apply(event);
    // Instrumentation runs inside application state setters; a transport failure must stay out of them.
    try { transport?.send(event); } catch { /* the local store and listeners still receive the event */ }
    notify(event);
  };
  const bridge: DevtoolsBridge = {
    applicationId,
    emit(category, type, id, payload) {
      const safePayload = payload === undefined ? undefined : sanitizePayload(payload);
      const event: DevtoolsEvent = { sequence: ++sequence, timestamp: Date.now(), category, type, ...(id ? { id } : {}), ...(safePayload !== undefined ? { payload: safePayload } : {}) };
      publish(event);
      return event;
    },
    register(input) {
      const now = Date.now();
      const entity: DevtoolsEntity = { ...input, createdAt: now, updatedAt: now };
      bridge.emit(entity.category, 'register', entity.id, entity);
      return () => bridge.emit(entity.category, 'remove', entity.id);
    },
    update(id, category, patch) {
      const current = store.snapshot().entities.find((entity) => entity.id === id);
      if (!current) return;
      bridge.emit(category, 'update', id, { ...current, ...patch, id, category, updatedAt: Date.now() });
    },
    measure(metric) {
      bridge.emit(metric.category, 'measure', metric.id, { ...metric, id: metric.id ?? `${metric.category}:${metric.name}:${sequence + 1}`, timestamp: Date.now() });
    },
    snapshot: () => store.snapshot(),
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); }
  };
  transport?.subscribe((event) => {
    if (!Number.isSafeInteger(event.sequence) || event.sequence <= sequence) return;
    sequence = event.sequence;
    store.apply(event);
    notify(event);
  });
  return bridge;
}

export function installGlobalDevtoolsBridge(bridge: DevtoolsBridge, target: object = globalThis): () => void {
  const record = target as Record<PropertyKey, unknown>;
  const previous = record[VX_DEVTOOLS_SYMBOL];
  Object.defineProperty(record, VX_DEVTOOLS_SYMBOL, { value: bridge, configurable: true, enumerable: false });
  return () => {
    if (previous === undefined) delete record[VX_DEVTOOLS_SYMBOL];
    else Object.defineProperty(record, VX_DEVTOOLS_SYMBOL, { value: previous, configurable: true, enumerable: false });
  };
}

export function getGlobalDevtoolsBridge(target: object = globalThis): DevtoolsBridge | undefined {
  const value = (target as Record<PropertyKey, unknown>)[VX_DEVTOOLS_SYMBOL];
  return value && typeof value === 'object' && 'emit' in value ? value as DevtoolsBridge : undefined;
}


const MAX_PAYLOAD_NODES = 2_000;
const MAX_PAYLOAD_KEYS = 100;

/**
 * Runs synchronously on every reactive update, so its cost is bounded regardless of the value:
 * cycles are cut, the whole walk has a node budget, and binary or keyed collections are summarized.
 */
function sanitizePayload(value: unknown): unknown {
  const ancestors = new WeakSet<object>();
  let budget = MAX_PAYLOAD_NODES;
  const visit = (entry: unknown, depth: number): unknown => {
    if (typeof entry === 'function') return `[function ${entry.name || 'anonymous'}]`;
    if (typeof entry === 'symbol') return `[${String(entry)}]`;
    if (typeof entry === 'bigint') return `${entry}n`;
    if (!entry || typeof entry !== 'object') return entry;
    if (depth > 6) return '[truncated]';
    if ((budget -= 1) < 0) return '[truncated]';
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
          if ((keys += 1) > MAX_PAYLOAD_KEYS) { output['[truncated]'] = true; break; }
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
