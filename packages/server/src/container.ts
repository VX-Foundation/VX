import { optionalServerRequest } from '@vx-foundation/runtime/server';
import { optionalServerContext } from './context.js';
import type { Awaitable, ServerRequestContext } from './types.js';

export type ServiceScope = 'singleton' | 'request' | 'transient';

export interface ServiceToken<T> {
  readonly kind: 'vx.service.token';
  readonly id: string;
  readonly description?: string;
  readonly __type?: T;
}

export interface ConstructableService<T = unknown, TDeps extends readonly DependencyKey[] = readonly DependencyKey[]> {
  new (...args: ResolveDependencies<TDeps>): T;
  readonly inject?: TDeps;
  readonly scope?: ServiceScope;
}

export type DependencyKey<T = unknown> =
  | ServiceToken<T>
  | ServiceDefinition<T, readonly DependencyKey[]>
  | ConstructableService<T, readonly DependencyKey[]>;

export type InferDependency<TKey> =
  TKey extends ServiceToken<infer TValue> ? TValue :
  TKey extends ServiceDefinition<infer TValue, readonly DependencyKey[]> ? TValue :
  TKey extends ConstructableService<infer TValue, readonly DependencyKey[]> ? TValue :
  never;

export type ResolveDependencies<TDeps extends readonly DependencyKey[]> = {
  readonly [K in keyof TDeps]: InferDependency<TDeps[K]>;
};

export interface ServiceLifecycleContext<TDeps extends readonly DependencyKey[] = readonly DependencyKey[]> {
  readonly deps: ResolveDependencies<TDeps>;
  readonly requestContext?: ServerRequestContext;
}

export interface ServiceDefinitionOptions<T, TDeps extends readonly DependencyKey[] = readonly []> {
  readonly id?: string;
  readonly token?: ServiceToken<T>;
  readonly scope?: ServiceScope;
  readonly inject?: TDeps;
  readonly factory?: (context: ServiceLifecycleContext<TDeps>) => Awaitable<T>;
  readonly useClass?: ConstructableService<T, TDeps>;
  readonly useValue?: T;
  readonly onInit?: (instance: T) => Awaitable<void>;
  readonly onShutdown?: (instance: T) => Awaitable<void>;
}

export interface ServiceDefinition<T = unknown, TDeps extends readonly DependencyKey[] = readonly DependencyKey[]> {
  readonly kind: 'vx.service.definition';
  readonly id: string;
  readonly token: ServiceToken<T>;
  readonly scope: ServiceScope;
  readonly inject: TDeps;
  create(context: ServiceLifecycleContext<TDeps>): Awaitable<T>;
  onInit?(instance: T): Awaitable<void>;
  onShutdown?(instance: T): Awaitable<void>;
}

export interface ServiceOverrideOptions<T = unknown, TDeps extends readonly DependencyKey[] = readonly []> {
  readonly scope?: ServiceScope;
  readonly inject?: TDeps;
  readonly factory?: (context: ServiceLifecycleContext<TDeps>) => Awaitable<T>;
  readonly useClass?: ConstructableService<T, TDeps>;
  readonly useValue?: T;
  readonly onInit?: (instance: T) => Awaitable<void>;
  readonly onShutdown?: (instance: T) => Awaitable<void>;
}

export interface ServiceContainer {
  register<T, TDeps extends readonly DependencyKey[]>(provider: ServiceDefinition<T, TDeps> | ConstructableService<T, TDeps>): this;
  override<T, TDeps extends readonly DependencyKey[] = readonly []>(
    target: DependencyKey<T> | ServiceDefinition<T, TDeps>,
    replacement?: ServiceDefinition<T, TDeps> | ConstructableService<T, TDeps> | ServiceOverrideOptions<T, TDeps>
  ): this;
  has(key: DependencyKey): boolean;
  resolve<TKey extends DependencyKey>(key: TKey, requestContext?: ServerRequestContext): Promise<InferDependency<TKey>>;
  init(): Promise<void>;
  shutdown(): Promise<void>;
}

const requestInstances = new WeakMap<object, Map<string, Promise<unknown>>>();

export function createServiceToken<T>(id: string, description?: string): ServiceToken<T> {
  const normalized = normalizeServiceId(id);
  return Object.freeze({
    kind: 'vx.service.token',
    id: normalized,
    ...(description ? { description } : {})
  });
}

export const createToken = createServiceToken;

export function defineService<T, const TDeps extends readonly DependencyKey[] = readonly []>(
  options: ServiceDefinitionOptions<T, TDeps>
): ServiceDefinition<T, TDeps> {
  const rawId = options.id ?? options.token?.id;
  if (!rawId) {
    throw new TypeError('VX service definition requires an id or token.');
  }
  const id = normalizeServiceId(rawId);
  const scope: ServiceScope = options.scope ?? options.useClass?.scope ?? 'singleton';
  if (scope !== 'singleton' && scope !== 'request' && scope !== 'transient') {
    throw new TypeError(`Invalid service scope '${String(scope)}' for '${id}'.`);
  }
  const inject = Object.freeze([...(options.inject ?? options.useClass?.inject ?? [])]) as unknown as TDeps;
  const hasValue = Object.prototype.hasOwnProperty.call(options, 'useValue');
  if (!hasValue && !options.factory && !options.useClass) {
    throw new TypeError(`Service '${id}' must specify 'factory', 'useClass', or 'useValue'.`);
  }
  const token = options.token ?? createServiceToken<T>(id);
  return Object.freeze({
    kind: 'vx.service.definition',
    id,
    token,
    scope,
    inject,
    create(context: ServiceLifecycleContext<TDeps>): Awaitable<T> {
      if (hasValue) return options.useValue as T;
      if (options.factory) return options.factory(context);
      const Ctor = options.useClass!;
      return new Ctor(...context.deps);
    },
    ...(options.onInit ? { onInit: options.onInit } : {}),
    ...(options.onShutdown ? { onShutdown: options.onShutdown } : {})
  });
}

export function toServiceDefinition<T, TDeps extends readonly DependencyKey[]>(
  provider: ServiceDefinition<T, TDeps> | ConstructableService<T, TDeps>
): ServiceDefinition<T, TDeps> {
  if (isServiceDefinition(provider)) return provider;
  if (typeof provider === 'function' && provider.name) {
    return defineService<T, TDeps>({
      id: provider.name,
      scope: provider.scope ?? 'singleton',
      ...(provider.inject ? { inject: provider.inject } : {}),
      useClass: provider
    });
  }
  throw new TypeError('Invalid VX service provider; expected defineService() or a named class constructor.');
}

export function dependencyId(key: DependencyKey): string {
  if (isServiceToken(key)) return key.id;
  if (isServiceDefinition(key)) return key.id;
  if (typeof key === 'function' && key.name) return normalizeServiceId(key.name);
  throw new TypeError('Unable to resolve VX dependency identifier.');
}

export function createServiceContainer(
  initialProviders: readonly (ServiceDefinition<unknown, readonly DependencyKey[]> | ConstructableService<unknown, readonly DependencyKey[]>)[] = []
): ServiceContainer {
  const definitions = new Map<string, ServiceDefinition<unknown, readonly DependencyKey[]>>();
  const singletons = new Map<string, Promise<unknown>>();
  const initializedOrder: Array<{ definition: ServiceDefinition<unknown, readonly DependencyKey[]>; instance: unknown }> = [];
  let shuttingDown = false;

  const container: ServiceContainer = {
    register(provider) {
      const definition = toServiceDefinition(provider);
      const existing = definitions.get(definition.id);
      if (existing && existing !== definition) {
        throw new Error(`Service '${definition.id}' is already registered in this container.`);
      }
      definitions.set(definition.id, definition as ServiceDefinition<unknown, readonly DependencyKey[]>);
      assertAcyclicGraph(definitions);
      return this;
    },
    override(target, replacement) {
      const targetId = dependencyId(target);
      let nextDef: ServiceDefinition<unknown, readonly DependencyKey[]>;
      if (!replacement) {
        nextDef = toServiceDefinition(target as ServiceDefinition<unknown, readonly DependencyKey[]>);
      } else if (isServiceDefinition(replacement) || typeof replacement === 'function') {
        const converted = toServiceDefinition(replacement as ServiceDefinition<unknown, readonly DependencyKey[]>);
        nextDef = converted.id === targetId
          ? converted
          : Object.freeze({ ...converted, id: targetId, token: createServiceToken(targetId) });
      } else {
        nextDef = defineService({
          ...replacement,
          id: targetId
        }) as ServiceDefinition<unknown, readonly DependencyKey[]>;
      }
      definitions.set(targetId, nextDef);
      singletons.delete(targetId);
      assertAcyclicGraph(definitions);
      return this;
    },
    has(key) {
      return definitions.has(dependencyId(key));
    },
    async resolve<TKey extends DependencyKey>(key: TKey, explicitRequestContext?: ServerRequestContext): Promise<InferDependency<TKey>> {
      if (shuttingDown) throw new Error('Cannot resolve services while the VX container is shutting down.');
      const requestContext = explicitRequestContext ?? optionalServerContext();
      return resolveInternal(key, [], requestContext, false) as Promise<InferDependency<TKey>>;
    },
    async init() {
      assertAcyclicGraph(definitions);
      for (const definition of definitions.values()) {
        if (definition.scope === 'singleton') {
          await resolveInternal(definition, [], undefined, false);
        }
      }
    },
    async shutdown() {
      if (shuttingDown) return;
      shuttingDown = true;
      const errors: unknown[] = [];
      for (let index = initializedOrder.length - 1; index >= 0; index -= 1) {
        const entry = initializedOrder[index]!;
        const shutdownHook = entry.definition.onShutdown ?? getMethodHook(entry.instance, 'onShutdown');
        if (!shutdownHook) continue;
        try {
          await shutdownHook(entry.instance);
        } catch (error) {
          errors.push(error);
        }
      }
      initializedOrder.length = 0;
      singletons.clear();
      if (errors.length > 0) {
        throw new AggregateError(errors, 'One or more VX services failed during shutdown.');
      }
    }
  };

  for (const provider of initialProviders) container.register(provider);
  return container;

  async function resolveInternal(
    key: DependencyKey,
    stack: readonly string[],
    requestContext: ServerRequestContext | undefined,
    parentIsSingleton: boolean
  ): Promise<unknown> {
    const id = dependencyId(key);
    if (stack.includes(id)) {
      throw new Error(`Circular service dependency detected: ${[...stack, id].join(' -> ')}`);
    }
    let definition = definitions.get(id);
    if (!definition && (isServiceDefinition(key) || typeof key === 'function')) {
      container.register(key as ServiceDefinition<unknown, readonly DependencyKey[]>);
      definition = definitions.get(id);
    }
    if (!definition) {
      throw new Error(`Unregistered VX service '${id}'. Register it in the container or module providers.`);
    }
    if (parentIsSingleton && definition.scope === 'request') {
      throw new Error(`Singleton service '${stack[stack.length - 1]}' cannot depend on request-scoped service '${id}'.`);
    }

    if (definition.scope === 'singleton') {
      let existing = singletons.get(id);
      if (!existing) {
        existing = instantiate(definition, [...stack, id], undefined, true);
        singletons.set(id, existing);
      }
      return existing;
    }

    if (definition.scope === 'request') {
      const requestScopeOwner: object | undefined =
        requestContext ?? optionalServerRequest()?.runtime ?? optionalServerRequest();
      if (!requestScopeOwner) {
        throw new Error(`Request-scoped service '${id}' cannot be resolved outside an active VX server request.`);
      }
      let store = requestInstances.get(requestScopeOwner);
      if (!store) {
        store = new Map();
        requestInstances.set(requestScopeOwner, store);
      }
      let existing = store.get(id);
      if (!existing) {
        existing = instantiate(definition, [...stack, id], requestContext, false);
        store.set(id, existing);
      }
      return existing;
    }

    return instantiate(definition, [...stack, id], requestContext, false);
  }

  async function instantiate(
    definition: ServiceDefinition<unknown, readonly DependencyKey[]>,
    stack: readonly string[],
    requestContext: ServerRequestContext | undefined,
    isSingleton: boolean
  ): Promise<unknown> {
    const deps = await Promise.all(
      definition.inject.map((dep) => resolveInternal(dep, stack, requestContext, isSingleton))
    );
    const instance = await definition.create({
      deps: Object.freeze(deps) as ResolveDependencies<readonly DependencyKey[]>,
      ...(requestContext ? { requestContext } : {})
    });
    const initHook = definition.onInit ?? getMethodHook(instance, 'onInit');
    if (initHook) await initHook(instance);
    if (isSingleton) {
      initializedOrder.push({ definition, instance });
    }
    return instance;
  }
}

function assertAcyclicGraph(definitions: ReadonlyMap<string, ServiceDefinition<unknown, readonly DependencyKey[]>>): void {
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const visit = (id: string, trail: readonly string[]): void => {
    if (visiting.has(id)) {
      throw new Error(`Circular service dependency detected: ${[...trail, id].join(' -> ')}`);
    }
    if (visited.has(id)) return;
    visiting.add(id);
    const definition = definitions.get(id);
    if (definition) {
      for (const dep of definition.inject) {
        const depId = dependencyId(dep);
        visit(depId, [...trail, id]);
      }
    }
    visiting.delete(id);
    visited.add(id);
  };

  for (const id of definitions.keys()) visit(id, []);
}

function getMethodHook(instance: unknown, method: 'onInit' | 'onShutdown'): ((target: unknown) => Awaitable<void>) | undefined {
  if (!instance || typeof instance !== 'object') return undefined;
  const candidate = (instance as Record<string, unknown>)[method];
  if (typeof candidate !== 'function') return undefined;
  return (target) => (candidate as () => Awaitable<void>).call(target);
}

function isServiceToken(value: unknown): value is ServiceToken<unknown> {
  return typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'vx.service.token';
}

export function isServiceDefinition(value: unknown): value is ServiceDefinition<unknown, readonly DependencyKey[]> {
  return typeof value === 'object' && value !== null && (value as { kind?: unknown }).kind === 'vx.service.definition';
}

function normalizeServiceId(id: string): string {
  const trimmed = id.trim();
  if (!/^[A-Za-z0-9._:-]{1,256}$/.test(trimmed)) {
    throw new TypeError(`Invalid VX service identifier '${id}'.`);
  }
  return trimmed;
}
