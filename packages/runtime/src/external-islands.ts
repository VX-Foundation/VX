import { assertExternalIslandHost, assertExternalSerializable, normalizeExternalIslandStrategy, type ExternalIslandStrategy } from '@vx-foundation/interop/external';
import { emitDevtoolsEvent, measureDevtools } from './devtools.js';

export interface ExternalRuntimeDescriptor {
  id: string;
  framework: string;
  source: string;
  resolvedPath?: string;
  exportName?: 'default';
}

export interface ExternalRuntimeInstance {
  update(props: Readonly<Record<string, unknown>>): void;
  destroy(): void;
}

export interface ExternalRuntimeModule {
  readonly __vxExternal: Readonly<ExternalRuntimeDescriptor>;
  mountExternal(
    target: Element,
    props: Readonly<Record<string, unknown>>,
    options?: Readonly<{ hydrate?: boolean; onError?: (error: unknown) => void }>
  ): ExternalRuntimeInstance;
}

export type ExternalIslandEventHandlers = Readonly<Record<string, (payload: unknown) => void>>;

export interface ExternalIslandController {
  update(props: Readonly<Record<string, unknown>>): void;
  dispose(): void;
}

/**
 * Mounts an already-resolved external framework adapter into a VX-owned host.
 * Scheduling is owned by VX; rendering below the host remains owned by the
 * registered external adapter runtime. Event callbacks use a separate bridge and
 * are never accepted inside the serializable props object.
 *
 * A component that fails does not take the page with it: VX removes what is left of it, puts the
 * fallback of the island back, marks the host with `data-vx-external-status="error"` and reports the
 * error to the console and to DevTools. The failure may be thrown by the adapter while it mounts, or
 * reported by it afterwards through `onError`, for a framework that renders later.
 */
export function mountExternalIsland(
  target: Element,
  module: ExternalRuntimeModule,
  initialProps: Readonly<Record<string, unknown>> = {},
  strategyInput: ExternalIslandStrategy | string = 'visible',
  events: ExternalIslandEventHandlers = Object.freeze({})
): ExternalIslandController {
  assertExternalModule(module);
  assertExternalSerializable(initialProps);
  assertExternalEvents(events);
  const strategy = normalizeExternalIslandStrategy(strategyInput);
  if (strategy === 'none' && Object.keys(events).length > 0) {
    throw new TypeError('VX_EXTERNAL_EVENT_DISABLED: External event bindings require an active client hydration strategy.');
  }
  const eventProps = createExternalEventProps(events, initialProps);
  let props: Readonly<Record<string, unknown>> = { ...initialProps };
  let instance: ExternalRuntimeInstance | undefined;
  let disposed = false;
  let failed = false;
  let cancel: () => void = () => undefined;
  const id = `${module.__vxExternal.id}:${externalHostId(target)}`;

  emitDevtoolsEvent('island', 'register', id, {
    external: true,
    framework: module.__vxExternal.framework,
    source: module.__vxExternal.source,
    moduleId: module.__vxExternal.id,
    strategy,
    events: Object.keys(events).sort(),
    status: strategy === 'none' ? 'disabled' : 'scheduled'
  });
  emitDevtoolsEvent('external-framework', 'register', id, {
    kind: 'island',
    adapterId: module.__vxExternal.framework,
    source: module.__vxExternal.source,
    moduleId: module.__vxExternal.id,
    strategy,
    status: strategy === 'none' ? 'server-only' : strategy === 'load' ? 'scheduled' : 'lazy'
  });

  // The fallback is kept as the very nodes VX rendered, so what is bound to them stays bound.
  let fallback: readonly Node[] = [];
  const fail = (error: unknown): void => {
    if (failed || disposed) return;
    failed = true;
    const mounted = instance;
    instance = undefined;
    try { mounted?.destroy(); } catch { /* What is left of a failed component is removed below either way. */ }
    target.replaceChildren(...fallback);
    target.setAttribute('data-vx-external-status', 'error');
    emitDevtoolsEvent('island', 'update', id, { status: 'error', framework: module.__vxExternal.framework });
    emitDevtoolsEvent('external-framework', 'error', id, {
      kind: 'island', adapterId: module.__vxExternal.framework, source: module.__vxExternal.source, moduleId: module.__vxExternal.id, strategy,
      status: 'error', code: 'VX_EXTERNAL_ISLAND_ACTIVATION_FAILED', message: error instanceof Error ? error.message : String(error)
    });
    console.error(`[VX] VX_EXTERNAL_ISLAND_ACTIVATION_FAILED: the component '${module.__vxExternal.source}' of ${module.__vxExternal.framework} failed. Its fallback is shown and the rest of the page goes on.`, error);
  };

  const activate = (): void => {
    if (disposed || failed || instance || strategy === 'none') return;
    const startedAt = now();
    try {
      fallback = Array.from(target.childNodes);
      target.replaceChildren();
      assertExternalIslandHost(target, { ...module.__vxExternal, resolvedPath: module.__vxExternal.resolvedPath ?? module.__vxExternal.source, exportName: module.__vxExternal.exportName ?? 'default' }, 'mount');
      const mounted = module.mountExternal(target, mergeExternalProps(props, eventProps), { hydrate: false, onError: fail });
      // An adapter may report the failure before its mount call returns.
      if (failed) { try { mounted.destroy(); } catch { /* Already removed. */ } return; }
      instance = mounted;
      const durationMs = now() - startedAt;
      emitDevtoolsEvent('island', 'update', id, { status: 'mounted', framework: module.__vxExternal.framework });
      emitDevtoolsEvent('external-framework', 'update', id, {
        kind: 'island', adapterId: module.__vxExternal.framework, source: module.__vxExternal.source, moduleId: module.__vxExternal.id, strategy, status: 'mounted', durationMs
      });
      measureDevtools('hydration.external-island', durationMs, 'ms', {
        framework: module.__vxExternal.framework,
        moduleId: module.__vxExternal.id,
        source: module.__vxExternal.source,
        activation: 'mount'
      });
    } catch (error) {
      fail(error);
    }
  };

  cancel = scheduleExternalActivation(strategy, target, activate);

  return Object.freeze({
    update(next: Readonly<Record<string, unknown>>) {
      if (disposed) throw new Error('External island was updated after disposal.');
      assertExternalSerializable(next);
      assertNoEventPropConflicts(next, eventProps);
      props = { ...next };
      instance?.update(mergeExternalProps(props, eventProps));
      emitDevtoolsEvent('island', 'update', id, { status: instance ? 'updated' : 'scheduled' });
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancel();
      instance?.destroy();
      instance = undefined;
      emitDevtoolsEvent('island', 'remove', id);
      emitDevtoolsEvent('external-framework', 'remove', id, { kind: 'island', adapterId: module.__vxExternal.framework, source: module.__vxExternal.source, moduleId: module.__vxExternal.id, strategy, status: 'disposed' });
    }
  });
}

/** Used by hydrateIslands() for SSR-emitted external island ranges. */
export function activateExternalHydrationIsland(
  target: Element,
  module: ExternalRuntimeModule,
  props: Readonly<Record<string, unknown>>
): { dispose(): void } {
  assertExternalModule(module);
  assertExternalSerializable(props);
  const startedAt = now();
  assertExternalIslandHost(target, { ...module.__vxExternal, resolvedPath: module.__vxExternal.resolvedPath ?? module.__vxExternal.source, exportName: module.__vxExternal.exportName ?? 'default' }, 'hydrate');
  const instance = module.mountExternal(target, { ...props }, { hydrate: true });
  measureDevtools('hydration.external-island', now() - startedAt, 'ms', {
    framework: module.__vxExternal.framework,
    moduleId: module.__vxExternal.id,
    source: module.__vxExternal.source,
    ssrBoundary: true,
    activation: 'hydrate'
  });
  return { dispose: () => instance.destroy() };
}

function assertExternalModule(value: unknown): asserts value is ExternalRuntimeModule {
  if (!value || typeof value !== 'object') throw new TypeError('External component handle is not a VX external module.');
  const module = value as Partial<ExternalRuntimeModule>;
  if (!module.__vxExternal || typeof module.mountExternal !== 'function') throw new TypeError('External component handle is missing the VX adapter contract.');
  if (!validExternalAdapterIdentity(module.__vxExternal.framework)) throw new TypeError(`Invalid external adapter identity '${String(module.__vxExternal.framework)}'.`);
}


function validExternalAdapterIdentity(value: unknown): value is string {
  return typeof value === 'string'
    && value.length >= 1
    && value.length <= 214
    && /^[A-Za-z0-9@][A-Za-z0-9@/._-]*$/.test(value)
    && !value.includes('..');
}

function assertExternalEvents(value: ExternalIslandEventHandlers): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('External island events must be an object of callback functions.');
  for (const [name, handler] of Object.entries(value)) {
    if (!/^[A-Za-z][A-Za-z0-9_]*$/.test(name)) throw new TypeError(`External island event '${name}' is not a valid VX event name.`);
    if (typeof handler !== 'function') throw new TypeError(`External island event '${name}' must be a callback.`);
  }
}

function createExternalEventProps(
  events: ExternalIslandEventHandlers,
  props: Readonly<Record<string, unknown>>
): Readonly<Record<string, (payload: unknown) => void>> {
  const output: Record<string, (payload: unknown) => void> = Object.create(null);
  for (const [name, handler] of Object.entries(events)) output[externalCallbackProp(name)] = handler;
  assertNoEventPropConflicts(props, output);
  return Object.freeze(output);
}

function assertNoEventPropConflicts(props: Readonly<Record<string, unknown>>, eventProps: Readonly<Record<string, unknown>>): void {
  for (const name of Object.keys(eventProps)) {
    if (Object.prototype.hasOwnProperty.call(props, name)) {
      throw new TypeError(`VX_EXTERNAL_EVENT_PROP_CONFLICT: serialized props cannot define '${name}' because it is reserved by an External event binding.`);
    }
  }
}

function externalCallbackProp(eventName: string): string {
  return `on${eventName.charAt(0).toUpperCase()}${eventName.slice(1)}`;
}

function mergeExternalProps(
  props: Readonly<Record<string, unknown>>,
  eventProps: Readonly<Record<string, (payload: unknown) => void>>
): Readonly<Record<string, unknown>> {
  return Object.freeze({ ...props, ...eventProps });
}

function scheduleExternalActivation(strategy: ExternalIslandStrategy, target: Element, activate: () => void): () => void {
  if (strategy === 'none') return () => undefined;
  if (strategy === 'load') { activate(); return () => undefined; }
  if (strategy === 'idle' || strategy === 'lazy') {
    const global = window as Window & { requestIdleCallback?: (callback: () => void) => number; cancelIdleCallback?: (id: number) => void };
    if (global.requestIdleCallback) {
      const id = global.requestIdleCallback(activate);
      return () => global.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(activate, strategy === 'lazy' ? 32 : 1);
    return () => window.clearTimeout(id);
  }
  if (strategy === 'visible') {
    if (typeof IntersectionObserver === 'undefined') { activate(); return () => undefined; }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); activate(); }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }
  const listener = (): void => { cleanup(); activate(); };
  const events = ['pointerdown', 'click', 'keydown', 'input', 'change', 'focusin'] as const;
  const cleanup = (): void => { for (const event of events) target.removeEventListener(event, listener, true); };
  for (const event of events) target.addEventListener(event, listener, true);
  return cleanup;
}

let hostSequence = 0;
function externalHostId(target: Element): string {
  const current = target.getAttribute('data-vx-external-instance');
  if (current) return current;
  const id = `external-${++hostSequence}`;
  target.setAttribute('data-vx-external-instance', id);
  return id;
}

function now(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}
