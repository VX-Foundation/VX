import { randomBytes } from 'node:crypto';
import type { RenderFabricObserver } from '@vx-foundation/router/server';
import { json } from './responses.js';
import type { Awaitable, ServerLogRecord, ServerLogger, ServerRequestContext, ServerSpan, ServerTrace, ServerTraceAttribute } from './types.js';

export interface W3CTraceContext {
  readonly version: '00';
  readonly traceId: string;
  readonly parentSpanId?: string;
  readonly spanId: string;
  readonly traceFlags: string;
  readonly sampled: boolean;
  readonly tracestate?: string;
}

const TRACEPARENT_REGEX = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/i;

export function parseTraceParent(headerValue: string | null | undefined, tracestate?: string | null): W3CTraceContext | undefined {
  if (!headerValue) return undefined;
  const match = TRACEPARENT_REGEX.exec(headerValue.trim());
  if (!match) return undefined;
  const traceId = match[1]!.toLowerCase();
  const parentSpanId = match[2]!.toLowerCase();
  const traceFlags = match[3]!.toLowerCase();
  if (/^0+$/.test(traceId) || /^0+$/.test(parentSpanId)) return undefined;
  const sampled = (Number.parseInt(traceFlags, 16) & 0x01) === 0x01;
  return Object.freeze({
    version: '00',
    traceId,
    parentSpanId,
    spanId: generateSpanId(),
    traceFlags,
    sampled,
    ...(tracestate?.trim() ? { tracestate: tracestate.trim() } : {})
  });
}

export function formatTraceParent(traceId: string, spanId: string, sampled = true): string {
  return `00-${traceId}-${spanId}-${sampled ? '01' : '00'}`;
}

export function createTraceContext(incoming?: Request, trustIncoming = true): W3CTraceContext {
  if (incoming && trustIncoming) {
    const parsed = parseTraceParent(
      incoming.headers.get('traceparent'),
      incoming.headers.get('tracestate')
    );
    if (parsed) return parsed;
  }
  return Object.freeze({
    version: '00',
    traceId: generateTraceId(),
    spanId: generateSpanId(),
    traceFlags: '01',
    sampled: true
  });
}

function generateTraceId(): string {
  return randomBytes(16).toString('hex');
}

function generateSpanId(): string {
  return randomBytes(8).toString('hex');
}

export interface LoggerOptions {
  sink?: (record: ServerLogRecord) => void;
  baseFields?: Readonly<Record<string, unknown>>;
  requestId?: string;
  traceId?: string;
  spanId?: string;
}

export function createLogger(options: LoggerOptions = {}): ServerLogger {
  const sink = options.sink ?? defaultSink;
  const emit = (level: ServerLogRecord['level'], message: string, error?: unknown, fields?: Readonly<Record<string, unknown>>): void => {
    sink({
      level,
      message,
      timestamp: Date.now(),
      ...(options.requestId ? { requestId: options.requestId } : {}),
      fields: Object.freeze({
        ...(options.traceId ? { traceId: options.traceId } : {}),
        ...(options.spanId ? { spanId: options.spanId } : {}),
        ...(options.baseFields ?? {}),
        ...(fields ?? {})
      }),
      ...(error !== undefined ? { error } : {})
    });
  };
  return {
    debug: (message, fields) => emit('debug', message, undefined, fields),
    info: (message, fields) => emit('info', message, undefined, fields),
    warn: (message, fields) => emit('warn', message, undefined, fields),
    error: (message, error, fields) => emit('error', message, error, fields)
  };
}

export interface CompletedSpanRecord {
  readonly name: string;
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId?: string;
  readonly startedAt: number;
  readonly endedAt: number;
  readonly durationMs: number;
  readonly status: 'ok' | 'error';
  readonly attributes: Readonly<Record<string, ServerTraceAttribute>>;
  readonly exceptions: readonly unknown[];
}

export function createTrace(
  onSpan?: (span: CompletedSpanRecord) => void,
  traceContext?: W3CTraceContext
): ServerTrace & { readonly traceContext: W3CTraceContext } {
  const resolvedContext = traceContext ?? createTraceContext();
  const activeSpanStack: string[] = resolvedContext.parentSpanId ? [resolvedContext.parentSpanId] : [];
  let isFirstSpan = true;

  return {
    traceId: resolvedContext.traceId,
    spanId: resolvedContext.spanId,
    traceContext: resolvedContext,
    startSpan(name, initial = {}) {
      const startedAt = performance.now();
      const spanId = isFirstSpan ? resolvedContext.spanId : generateSpanId();
      isFirstSpan = false;
      const parentSpanId = activeSpanStack.at(-1);
      activeSpanStack.push(spanId);
      const attributes: Record<string, ServerTraceAttribute> = {
        'trace.id': resolvedContext.traceId,
        'span.id': spanId,
        ...(parentSpanId ? { 'parent.span.id': parentSpanId } : {}),
        ...initial
      };
      const exceptions: unknown[] = [];
      let ended = false;
      const span: ServerSpan = {
        name,
        startedAt,
        setAttribute(key, value) { if (!ended) attributes[key] = value; },
        recordException(error) { if (!ended) exceptions.push(error); },
        end(status = exceptions.length ? 'error' : 'ok') {
          if (ended) return;
          ended = true;
          const idx = activeSpanStack.lastIndexOf(spanId);
          if (idx >= 0) activeSpanStack.splice(idx, 1);
          const endedAt = performance.now();
          onSpan?.(Object.freeze({
            name,
            traceId: resolvedContext.traceId,
            spanId,
            ...(parentSpanId ? { parentSpanId } : {}),
            startedAt,
            endedAt,
            durationMs: Math.max(0, endedAt - startedAt),
            status,
            attributes: Object.freeze({ ...attributes }),
            exceptions: Object.freeze([...exceptions])
          }));
        }
      };
      return span;
    }
  };
}

function defaultSink(record: ServerLogRecord): void {
  const payload = JSON.stringify({ ...record, error: normalizeError(record.error) });
  if (record.level === 'error') console.error(payload);
  else if (record.level === 'warn') console.warn(payload);
  else if (record.level === 'debug') console.debug(payload);
  else console.info(payload);
}

function normalizeError(error: unknown): unknown {
  if (error instanceof Error) return { name: error.name, message: error.message, stack: error.stack };
  return error;
}

export interface RenderFabricLogObserverOptions {
  /** Minimum-noise mode logs cache events as debug and invalidation/errors as info/error. */
  includeTags?: boolean;
}

/** Bridges Render Fabric structured events into the existing VX server logger without vendor coupling. */
export function createRenderFabricLogObserver(logger: ServerLogger, options: RenderFabricLogObserverOptions = {}): RenderFabricObserver {
  return (event) => {
    const fields = Object.freeze({
      scope: event.scope,
      action: event.action,
      sequence: event.sequence,
      ...(event.requestId ? { requestId: event.requestId } : {}),
      ...(event.routeId ? { routeId: event.routeId } : {}),
      ...(event.fragmentId ? { fragmentId: event.fragmentId } : {}),
      ...(event.pathname ? { pathname: event.pathname } : {}),
      ...(event.cacheKeyFingerprint ? { cacheKeyFingerprint: event.cacheKeyFingerprint } : {}),
      ...(event.cacheVersion !== undefined ? { cacheVersion: event.cacheVersion } : {}),
      ...(event.durationMs !== undefined ? { durationMs: event.durationMs } : {}),
      ...(event.count !== undefined ? { count: event.count } : {}),
      ...(event.reason ? { reason: event.reason } : {}),
      ...(options.includeTags && event.tags?.length ? { tags: event.tags } : {})
    });
    if (event.action === 'error') logger.error('VX Render Fabric error.', event.message ?? 'Render Fabric error', fields);
    else if (event.scope === 'invalidation' || event.scope === 'platform-cache') logger.info('VX Render Fabric lifecycle.', fields);
    else logger.debug('VX Render Fabric cache event.', fields);
  };
}

export interface HealthIndicatorResult {
  readonly status: 'up' | 'down' | 'degraded';
  readonly latencyMs?: number;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly error?: string;
}

export interface HealthIndicator {
  readonly name: string;
  readonly critical?: boolean;
  readonly timeoutMs?: number;
  check(): Awaitable<HealthIndicatorResult | boolean>;
}

export function defineHealthIndicator(indicator: HealthIndicator): HealthIndicator {
  if (!indicator.name.trim()) throw new TypeError('Health indicator requires a non-empty name.');
  return Object.freeze({ ...indicator, name: indicator.name.trim() });
}

export interface HealthCheckReport {
  readonly status: 'ok' | 'degraded' | 'unavailable';
  readonly timestamp: string;
  readonly uptimeSeconds: number;
  readonly checks: Readonly<Record<string, HealthIndicatorResult>>;
}

export interface HealthProbeOptions {
  readonly livenessPath?: string;
  readonly readinessPath?: string;
  readonly indicators?: readonly HealthIndicator[];
  readonly defaultTimeoutMs?: number;
}

export async function evaluateHealthIndicators(
  indicators: readonly HealthIndicator[],
  defaultTimeoutMs = 3_000
): Promise<HealthCheckReport> {
  const checks: Record<string, HealthIndicatorResult> = {};
  let hasDownCritical = false;
  let hasDegraded = false;

  await Promise.all(
    indicators.map(async (indicator) => {
      const start = performance.now();
      const timeoutMs = indicator.timeoutMs ?? defaultTimeoutMs;
      const critical = indicator.critical !== false;
      try {
        const raw = await withIndicatorTimeout(Promise.resolve(indicator.check()), timeoutMs);
        const latencyMs = Number((performance.now() - start).toFixed(2));
        const normalized: HealthIndicatorResult = typeof raw === 'boolean'
          ? { status: raw ? 'up' : 'down', latencyMs }
          : { ...raw, latencyMs: raw.latencyMs ?? latencyMs };
        checks[indicator.name] = Object.freeze(normalized);
        if (normalized.status === 'down') {
          if (critical) hasDownCritical = true;
          else hasDegraded = true;
        } else if (normalized.status === 'degraded') {
          hasDegraded = true;
        }
      } catch (error) {
        const latencyMs = Number((performance.now() - start).toFixed(2));
        checks[indicator.name] = Object.freeze({
          status: 'down',
          latencyMs,
          error: error instanceof Error ? error.message : String(error)
        });
        if (critical) hasDownCritical = true;
        else hasDegraded = true;
      }
    })
  );

  const status: HealthCheckReport['status'] = hasDownCritical
    ? 'unavailable'
    : hasDegraded
      ? 'degraded'
      : 'ok';

  return Object.freeze({
    status,
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime?.() ?? 0),
    checks: Object.freeze(checks)
  });
}

export function createHealthProbeDispatcher(options: HealthProbeOptions = {}): {
  readonly livenessPath: string;
  readonly readinessPath: string;
  dispatch(context: Pick<ServerRequestContext, 'request' | 'url'>): Promise<Response | null>;
} {
  const livenessPath = options.livenessPath ?? '/livez';
  const readinessPath = options.readinessPath ?? '/readyz';
  const indicators = options.indicators ?? [];
  const defaultTimeoutMs = options.defaultTimeoutMs ?? 3_000;

  return Object.freeze({
    livenessPath,
    readinessPath,
    async dispatch(context: Pick<ServerRequestContext, 'request' | 'url'>) {
      if (context.request.method !== 'GET' && context.request.method !== 'HEAD') return null;
      const pathname = context.url.pathname;
      if (pathname === livenessPath) {
        return json({
          status: 'ok',
          timestamp: new Date().toISOString(),
          uptimeSeconds: Math.floor(process.uptime?.() ?? 0)
        }, { status: 200 });
      }
      if (pathname === readinessPath) {
        const report = await evaluateHealthIndicators(indicators, defaultTimeoutMs);
        return json(report, { status: report.status === 'unavailable' ? 503 : 200 });
      }
      return null;
    }
  });
}

function withIndicatorTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Health check timed out after ${timeoutMs}ms.`)), timeoutMs);
    promise.then(
      (val) => { clearTimeout(timer); resolve(val); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

export interface MetricsRegistry {
  incrementCounter(name: string, labels?: Readonly<Record<string, string | number>>, delta?: number): void;
  setGauge(name: string, value: number, labels?: Readonly<Record<string, string | number>>): void;
  observeHistogram(name: string, value: number, labels?: Readonly<Record<string, string | number>>, buckets?: readonly number[]): void;
  toPrometheusText(): string;
  toJSON(): Readonly<Record<string, unknown>>;
}

const DEFAULT_HISTOGRAM_BUCKETS = Object.freeze([5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000]);

export function createMetricsRegistry(): MetricsRegistry {
  const counters = new Map<string, Map<string, { labels: Readonly<Record<string, string>>; value: number }>>();
  const gauges = new Map<string, Map<string, { labels: Readonly<Record<string, string>>; value: number }>>();
  const histograms = new Map<
    string,
    Map<string, { labels: Readonly<Record<string, string>>; buckets: readonly number[]; counts: number[]; sum: number; count: number }>
  >();

  const registry: MetricsRegistry = {
    incrementCounter(name, rawLabels = {}, delta = 1) {
      const metric = sanitizeMetricName(name);
      const { key, labels } = normalizeMetricLabels(rawLabels);
      let series = counters.get(metric);
      if (!series) { series = new Map(); counters.set(metric, series); }
      const entry = series.get(key) ?? { labels, value: 0 };
      entry.value += delta;
      series.set(key, entry);
    },
    setGauge(name, value, rawLabels = {}) {
      const metric = sanitizeMetricName(name);
      const { key, labels } = normalizeMetricLabels(rawLabels);
      let series = gauges.get(metric);
      if (!series) { series = new Map(); gauges.set(metric, series); }
      series.set(key, { labels, value });
    },
    observeHistogram(name, value, rawLabels = {}, buckets = DEFAULT_HISTOGRAM_BUCKETS) {
      const metric = sanitizeMetricName(name);
      const { key, labels } = normalizeMetricLabels(rawLabels);
      let series = histograms.get(metric);
      if (!series) { series = new Map(); histograms.set(metric, series); }
      let entry = series.get(key);
      if (!entry) {
        entry = { labels, buckets: [...buckets].sort((a, b) => a - b), counts: buckets.map(() => 0), sum: 0, count: 0 };
        series.set(key, entry);
      }
      entry.sum += value;
      entry.count += 1;
      for (let i = 0; i < entry.buckets.length; i += 1) {
        if (value <= entry.buckets[i]!) entry.counts[i]! += 1;
      }
    },
    toPrometheusText(): string {
      const lines: string[] = [];
      for (const [metric, series] of counters) {
        lines.push(`# TYPE ${metric} counter`);
        for (const item of series.values()) {
          lines.push(`${metric}${formatPrometheusLabels(item.labels)} ${item.value}`);
        }
      }
      for (const [metric, series] of gauges) {
        lines.push(`# TYPE ${metric} gauge`);
        for (const item of series.values()) {
          lines.push(`${metric}${formatPrometheusLabels(item.labels)} ${item.value}`);
        }
      }
      for (const [metric, series] of histograms) {
        lines.push(`# TYPE ${metric} histogram`);
        for (const item of series.values()) {
          for (let i = 0; i < item.buckets.length; i += 1) {
            lines.push(`${metric}_bucket${formatPrometheusLabels({ ...item.labels, le: String(item.buckets[i]!) })} ${item.counts[i]!}`);
          }
          lines.push(`${metric}_bucket${formatPrometheusLabels({ ...item.labels, le: '+Inf' })} ${item.count}`);
          lines.push(`${metric}_sum${formatPrometheusLabels(item.labels)} ${item.sum}`);
          lines.push(`${metric}_count${formatPrometheusLabels(item.labels)} ${item.count}`);
        }
      }
      return `${lines.join('\n')}\n`;
    },
    toJSON() {
      const countersOut: Record<string, unknown> = {};
      const gaugesOut: Record<string, unknown> = {};
      const histogramsOut: Record<string, unknown> = {};
      for (const [metric, series] of counters) {
        countersOut[metric] = [...series.values()];
      }
      for (const [metric, series] of gauges) {
        gaugesOut[metric] = [...series.values()];
      }
      for (const [metric, series] of histograms) {
        histogramsOut[metric] = [...series.values()];
      }
      return Object.freeze({ counters: countersOut, gauges: gaugesOut, histograms: histogramsOut });
    }
  };

  return Object.freeze(registry);
}

function sanitizeMetricName(name: string): string {
  return name.trim().replace(/[^A-Za-z0-9_:]/g, '_');
}

function normalizeMetricLabels(raw: Readonly<Record<string, string | number>>): {
  key: string;
  labels: Readonly<Record<string, string>>;
} {
  const entries = Object.entries(raw)
    .map(([k, v]) => [k.replace(/[^A-Za-z0-9_]/g, '_'), String(v)] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  const labels: Record<string, string> = {};
  for (const [k, v] of entries) labels[k] = v;
  return {
    key: entries.map(([k, v]) => `${k}=${v}`).join(','),
    labels: Object.freeze(labels)
  };
}

function formatPrometheusLabels(labels: Readonly<Record<string, string>>): string {
  const entries = Object.entries(labels);
  if (entries.length === 0) return '';
  return `{${entries.map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(',')}}`;
}

