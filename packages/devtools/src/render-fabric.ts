import type { DevtoolsBridge } from './bridge.js';

export interface RenderFabricInspectorSnapshotPayload {
  readonly version: 1;
  readonly applicationId: string;
  readonly generatedAt: number;
  readonly sequence: number;
  readonly summary: Readonly<Record<string, unknown>>;
  readonly events: readonly Readonly<Record<string, unknown>>[];
  readonly dependencies: readonly Readonly<Record<string, unknown>>[];
  readonly capabilities?: Readonly<Record<string, unknown>>;
}

export interface RenderFabricInspectorConnectionOptions {
  /** Same-origin inspector endpoint. Defaults to /_vx/devtools/render-fabric. */
  readonly endpoint?: string;
  /** Poll interval in milliseconds. Defaults to 1000. Set 0 for manual refresh only. */
  readonly intervalMs?: number;
  /** Injection point for testing or non-browser runtimes. */
  readonly fetch?: typeof globalThis.fetch;
}

export interface RenderFabricInspectorConnection {
  refresh(): Promise<RenderFabricInspectorSnapshotPayload | undefined>;
  dispose(): void;
}

/**
 * Streams privacy-safe Render Fabric diagnostics from the VX development server
 * into the browser DevTools bridge. A missing endpoint disables polling quietly.
 */
export function connectRenderFabricInspector(
  bridge: DevtoolsBridge,
  options: RenderFabricInspectorConnectionOptions = {}
): RenderFabricInspectorConnection {
  const endpoint = options.endpoint ?? '/_vx/devtools/render-fabric';
  const intervalMs = clampInterval(options.intervalMs ?? 1000);
  const fetcher = options.fetch ?? globalThis.fetch;
  let active = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sequence = 0;
  let unavailable = false;
  const controller = new AbortController();

  const schedule = (): void => {
    if (!active || unavailable || intervalMs === 0) return;
    // Nobody reads the inspector of a background tab; the next tick after it returns catches up.
    timer = setTimeout(() => { if (pageHidden()) schedule(); else void refresh().finally(schedule); }, intervalMs);
  };
  const pageHidden = (): boolean => typeof document !== 'undefined' && document.visibilityState === 'hidden';

  const refresh = async (): Promise<RenderFabricInspectorSnapshotPayload | undefined> => {
    if (!active || unavailable || typeof fetcher !== 'function') return undefined;
    try {
      const separator = endpoint.includes('?') ? '&' : '?';
      const response = await fetcher(`${endpoint}${separator}since=${sequence}`, {
        method: 'GET', headers: { accept: 'application/json' }, cache: 'no-store', credentials: 'same-origin', signal: controller.signal
      });
      if (response.status === 404 || response.status === 403) { unavailable = true; return undefined; }
      if (!response.ok) return undefined;
      const payload = validateSnapshot(await response.json());
      if (!active || !payload) return undefined;
      sequence = Math.max(sequence, payload.sequence);
      bridge.emit('render-fabric', 'snapshot', 'render-fabric:server', payload);
      return payload;
    } catch {
      return undefined;
    }
  };

  if (intervalMs > 0) void refresh().finally(schedule);
  return {
    refresh,
    dispose() {
      active = false;
      controller.abort();
      if (timer !== undefined) clearTimeout(timer);
    }
  };
}

function validateSnapshot(value: unknown): RenderFabricInspectorSnapshotPayload | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (record['version'] !== 1 || typeof record['applicationId'] !== 'string' || typeof record['sequence'] !== 'number') return undefined;
  if (!Array.isArray(record['events']) || !Array.isArray(record['dependencies']) || !record['summary'] || typeof record['summary'] !== 'object') return undefined;
  return value as RenderFabricInspectorSnapshotPayload;
}

function clampInterval(value: number): number {
  if (!Number.isFinite(value)) return 1000;
  if (value <= 0) return 0;
  return Math.max(250, Math.min(30_000, Math.floor(value)));
}
