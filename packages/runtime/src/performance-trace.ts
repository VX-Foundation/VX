import { emitDevtoolsEvent } from './devtools.js';

export type PerformanceTracePhase =
  | 'startup'
  | 'route-resolution'
  | 'module-resolution'
  | 'compile'
  | 'transform'
  | 'bundler'
  | 'ssr'
  | 'data'
  | 'navigation'
  | 'hydration'
  | 'hmr'
  | 'cache'
  | 'custom';

export interface PerformanceTraceMetadata {
  readonly [key: string]: string | number | boolean | null | undefined;
}

export interface PerformanceTraceEntry {
  readonly id: string;
  readonly phase: PerformanceTracePhase;
  readonly name: string;
  readonly startedAt: number;
  readonly durationMs: number;
  readonly metadata?: PerformanceTraceMetadata;
}

export interface PerformanceTraceSnapshot {
  readonly schema: 'https://vx.veellv.tech/schemas/performance-trace/v1';
  readonly traceId: string;
  readonly startedAt: number;
  readonly completedAt: number;
  readonly durationMs: number;
  readonly entries: readonly PerformanceTraceEntry[];
  readonly counters: Readonly<Record<string, number>>;
}

export interface PerformanceTraceSpan {
  readonly id: string;
  readonly end: (metadata?: PerformanceTraceMetadata) => PerformanceTraceEntry | undefined;
}

export interface PerformanceTrace {
  readonly traceId: string;
  readonly start: (phase: PerformanceTracePhase, name: string, metadata?: PerformanceTraceMetadata) => PerformanceTraceSpan;
  readonly measure: (phase: PerformanceTracePhase, name: string, durationMs: number, metadata?: PerformanceTraceMetadata) => PerformanceTraceEntry;
  readonly increment: (name: string, amount?: number) => number;
  readonly snapshot: () => PerformanceTraceSnapshot;
  readonly reset: () => void;
}

export interface PerformanceTraceOptions {
  readonly traceId?: string;
  readonly clock?: () => number;
  readonly maxEntries?: number;
  readonly emitDevtools?: boolean;
}

const TRACE_SCHEMA = 'https://vx.veellv.tech/schemas/performance-trace/v1' as const;
const DEFAULT_MAX_ENTRIES = 512;

export function createPerformanceTrace(options: PerformanceTraceOptions = {}): PerformanceTrace {
  const clock = options.clock ?? defaultClock;
  const maxEntries = normalizeLimit(options.maxEntries);
  const traceId = options.traceId ?? createTraceId();
  const emit = options.emitDevtools !== false;
  let startedAt = clock();
  let sequence = 0;
  let entries: PerformanceTraceEntry[] = [];
  let counters: Record<string, number> = Object.create(null) as Record<string, number>;

  const record = (phase: PerformanceTracePhase, name: string, started: number, durationMs: number, metadata?: PerformanceTraceMetadata): PerformanceTraceEntry => {
    const entry: PerformanceTraceEntry = Object.freeze({
      id: `${traceId}:${++sequence}`,
      phase,
      name,
      startedAt: started,
      durationMs: normalizeDuration(durationMs),
      ...(metadata && Object.keys(metadata).length > 0 ? { metadata: Object.freeze({ ...metadata }) } : {})
    });
    entries = [...entries.slice(Math.max(0, entries.length - maxEntries + 1)), entry];
    if (emit) emitDevtoolsEvent('performance', 'measure', entry.id, { traceId, phase, name, value: entry.durationMs, unit: 'ms', ...(entry.metadata ? { metadata: entry.metadata } : {}) });
    return entry;
  };

  const trace: PerformanceTrace = {
    traceId,
    start(phase, name, metadata) {
      const id = `${traceId}:span:${++sequence}`;
      const started = clock();
      let completed = false;
      return Object.freeze({
        id,
        end(endMetadata?: PerformanceTraceMetadata): PerformanceTraceEntry | undefined {
          if (completed) return undefined;
          completed = true;
          const mergedMetadata = metadata || endMetadata ? { ...(metadata ?? {}), ...(endMetadata ?? {}) } : undefined;
          const entry = record(phase, name, started, clock() - started, mergedMetadata);
          return Object.freeze({ ...entry, id });
        }
      });
    },
    measure(phase, name, durationMs, metadata) {
      return record(phase, name, clock() - normalizeDuration(durationMs), durationMs, metadata);
    },
    increment(name, amount = 1) {
      const next = (counters[name] ?? 0) + amount;
      counters = { ...counters, [name]: next };
      return next;
    },
    snapshot() {
      const completedAt = clock();
      return Object.freeze({
        schema: TRACE_SCHEMA,
        traceId,
        startedAt,
        completedAt,
        durationMs: normalizeDuration(completedAt - startedAt),
        entries: Object.freeze([...entries]),
        counters: Object.freeze({ ...counters })
      });
    },
    reset() {
      startedAt = clock();
      sequence = 0;
      entries = [];
      counters = Object.create(null) as Record<string, number>;
    }
  };

  return Object.freeze(trace);
}

function defaultClock(): number {
  return typeof globalThis.performance?.now === 'function' ? globalThis.performance.now() : Date.now();
}

function normalizeLimit(value: number | undefined): number {
  if (!Number.isFinite(value)) return DEFAULT_MAX_ENTRIES;
  return Math.max(1, Math.floor(value as number));
}

function normalizeDuration(value: number): number {
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

function createTraceId(): string {
  return `trace-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
