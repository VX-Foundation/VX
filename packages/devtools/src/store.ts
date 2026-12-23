import type { DevtoolsEntity, DevtoolsEvent, DevtoolsMetric, DevtoolsSnapshot } from './protocol.js';

export class DevtoolsStore {
  readonly #entities = new Map<string, DevtoolsEntity>();
  readonly #metrics: DevtoolsMetric[] = [];
  readonly #hmr: DevtoolsEvent[] = [];
  readonly #diagnostics: DevtoolsEvent[] = [];
  readonly #build: DevtoolsEvent[] = [];
  readonly #serverPayloads: DevtoolsEvent[] = [];
  readonly #renderFabric: DevtoolsEvent[] = [];
  readonly #pwa: DevtoolsEvent[] = [];
  readonly #externalFramework: DevtoolsEvent[] = [];
  #sequence = 0;

  constructor(readonly applicationId: string, readonly maxTimelineEntries = 2000) {
    if (!applicationId.trim()) throw new TypeError('VX DevTools requires an application id.');
  }

  apply(event: DevtoolsEvent): void {
    if (event.sequence <= this.#sequence) return;
    this.#sequence = event.sequence;
    if (event.category === 'performance' || event.category === 'memory') {
      const metric = asMetric(event, event.category);
      if (metric) pushLimited(this.#metrics, metric, this.maxTimelineEntries);
      return;
    }
    if (event.category === 'hmr') { pushLimited(this.#hmr, redactEvent(event), this.maxTimelineEntries); return; }
    if (event.category === 'diagnostic') {
      if (event.type === 'snapshot' && isClearPayload(event.payload)) this.#diagnostics.length = 0;
      else pushLimited(this.#diagnostics, redactEvent(event), this.maxTimelineEntries);
      return;
    }
    if (event.category === 'build') { pushLimited(this.#build, redactEvent(event), this.maxTimelineEntries); return; }
    if (event.category === 'server-payload') { pushLimited(this.#serverPayloads, redactEvent(event), this.maxTimelineEntries); return; }
    if (event.category === 'render-fabric') { pushLimited(this.#renderFabric, redactEvent(event), this.maxTimelineEntries); return; }
    if (event.category === 'pwa') { pushLimited(this.#pwa, redactEvent(event), this.maxTimelineEntries); return; }
    if (event.category === 'external-framework') { pushLimited(this.#externalFramework, redactEvent(event), this.maxTimelineEntries); return; }
    if (!event.id) return;
    if (event.type === 'remove') { this.#entities.delete(event.id); return; }
    const entity = asEntity(event.payload);
    if (entity) this.#entities.set(event.id, freezeEntity(entity));
  }

  snapshot(): DevtoolsSnapshot {
    return Object.freeze({
      protocolVersion: 1,
      applicationId: this.applicationId,
      sequence: this.#sequence,
      entities: Object.freeze([...this.#entities.values()].sort((left, right) => left.createdAt - right.createdAt)),
      metrics: Object.freeze([...this.#metrics]),
      hmr: Object.freeze([...this.#hmr]),
      diagnostics: Object.freeze([...this.#diagnostics]),
      build: Object.freeze([...this.#build]),
      serverPayloads: Object.freeze([...this.#serverPayloads]),
      renderFabric: Object.freeze([...this.#renderFabric]),
      pwa: Object.freeze([...this.#pwa]),
      externalFramework: Object.freeze([...this.#externalFramework])
    });
  }

  clear(): void {
    this.#entities.clear();
    this.#metrics.length = 0;
    this.#hmr.length = 0;
    this.#diagnostics.length = 0;
    this.#build.length = 0;
    this.#serverPayloads.length = 0;
    this.#renderFabric.length = 0;
    this.#pwa.length = 0;
    this.#externalFramework.length = 0;
  }
}

function asEntity(value: unknown): DevtoolsEntity | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const entity = value as Partial<DevtoolsEntity>;
  if (typeof entity.id !== 'string' || typeof entity.name !== 'string' || typeof entity.category !== 'string' || typeof entity.createdAt !== 'number' || typeof entity.updatedAt !== 'number') return undefined;
  return entity as DevtoolsEntity;
}
function asMetric(event: DevtoolsEvent, category: DevtoolsMetric['category']): DevtoolsMetric | undefined {
  const value = event.payload;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const metric = value as Partial<DevtoolsMetric>;
  if (typeof metric.name !== 'string' || typeof metric.value !== 'number' ||
      !metric.unit || !['ms', 'bytes', 'count', 'percent'].includes(metric.unit)) return undefined;
  return Object.freeze({
    name: metric.name, value: metric.value, unit: metric.unit, category,
    id: typeof metric.id === 'string' ? metric.id : event.id ?? `${category}:${metric.name}:${event.sequence}`,
    timestamp: typeof metric.timestamp === 'number' ? metric.timestamp : event.timestamp,
    ...(metric.metadata ? { metadata: redactRecord(metric.metadata, 0) } : {})
  });
}
function freezeEntity(entity: DevtoolsEntity): DevtoolsEntity {
  return Object.freeze({
    ...entity,
    ...('value' in entity ? { value: redact(entity.value) } : {}),
    ...(entity.metadata ? { metadata: redactRecord(entity.metadata, 0) } : {})
  });
}
function pushLimited<T>(items: T[], value: T, limit: number): void { items.push(value); if (items.length > limit) items.splice(0, items.length - limit); }
function redactEvent(event: DevtoolsEvent): DevtoolsEvent { return Object.freeze({ ...event, payload: redact(event.payload) }); }
function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return '[truncated]';
  if (Array.isArray(value)) return Object.freeze(value.slice(0, 100).map((item) => redact(item, depth + 1)));
  if (!value || typeof value !== 'object') return value;
  return redactRecord(value, depth);
}
function redactRecord(value: object, depth: number): Readonly<Record<string, unknown>> {
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key, /token|secret|password|authorization|cookie/i.test(key) ? '[redacted]' : redact(item, depth + 1)
  ])));
}

function isClearPayload(value: unknown): boolean { return Boolean(value) && typeof value === 'object' && !Array.isArray(value) && (value as Record<string, unknown>)['clear'] === true; }
