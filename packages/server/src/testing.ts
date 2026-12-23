/* eslint-disable @typescript-eslint/no-explicit-any -- `any` is confined to generic bounds, where `unknown` would break variance and route/job inference. */
import { createServerApplication, type VXServerApplication, type VXServerApplicationOptions } from './application.js';
import type { ServerTenantContext } from './authorization.js';
import { createApiClient, type ApiClient, type ApiClientOptions } from './client.js';
import type {
  ConstructableService,
  DependencyKey,
  InferDependency,
  ServiceContainer,
  ServiceDefinition,
  ServiceOverrideOptions
} from './container.js';
import type { RenderFabricInvalidationInput } from './context.js';
import { defineGuard, type ServerGuard } from './guards.js';
import {
  defineModule,
  type ControllerRouteDefinition,
  type DefineModuleOptions,
  type ModuleController,
  type ServerController,
  type ServerModule
} from './modules.js';
import { forbiddenProblem } from './problem.js';
import type { ServerPrincipal } from './types.js';

export interface ProviderOverrideDescriptor<T = any, TDeps extends readonly DependencyKey[] = readonly DependencyKey[]> {
  readonly target: DependencyKey<T>;
  readonly useValue?: T;
  readonly useClass?: ConstructableService<T, TDeps>;
  readonly factory?: ServiceOverrideOptions<T, TDeps>['factory'];
  readonly scope?: ServiceOverrideOptions<T, TDeps>['scope'];
  readonly inject?: TDeps;
}

export interface TestServerClientOptions extends Omit<ApiClientOptions, 'fetch'> {
  readonly overrides?: readonly (ServiceDefinition<any, any> | ProviderOverrideDescriptor<any, any>)[];
  readonly appOptions?: Partial<VXServerApplicationOptions>;
  readonly persistCookies?: boolean;
}

export interface TestServerClient<TContract = never> extends ApiClient<TContract> {
  readonly container?: ServiceContainer;
  readonly cookies: Readonly<Record<string, string>>;
  setCookie(name: string, value: string): void;
  clearCookies(): void;
  withHeaders(headers: HeadersInit): ApiClient<TContract>;
  withBearerToken(token: string): ApiClient<TContract>;
  close(): Promise<void>;
}

export function createTestServerClient<TModule extends ServerModule<any, any> = ServerModule>(
  target: TModule,
  options?: TestServerClientOptions
): TestServerClient<TModule>;
export function createTestServerClient<TContract = never>(
  target:
    | ServerModule<any, any>
    | {
        handle(request: Request): Promise<Response>;
        readonly container?: ServiceContainer;
        waitForBackgroundWork?(): Promise<void>;
        shutdown?(): Promise<void>;
      },
  options?: TestServerClientOptions
): TestServerClient<TContract>;
export function createTestServerClient<TContract = never>(
  target:
    | ServerModule<any, any>
    | {
        handle(request: Request): Promise<Response>;
        readonly container?: ServiceContainer;
        waitForBackgroundWork?(): Promise<void>;
        shutdown?(): Promise<void>;
      },
  options: TestServerClientOptions = {}
): TestServerClient<TContract> {
  const app = 'handle' in target
    ? target
    : createServerApplication({
        routes: [],
        module: target,
        openapi: true,
        ...(options.appOptions ?? {})
      });

  const container = app.container;
  if (container && options.overrides?.length) {
    for (const entry of options.overrides) {
      if ('kind' in entry && entry.kind === 'vx.service.definition') {
        container.override(entry);
      } else {
        const descriptor = entry as ProviderOverrideDescriptor;
        container.override(descriptor.target, {
          ...(descriptor.useValue !== undefined ? { useValue: descriptor.useValue } : {}),
          ...(descriptor.factory ? { factory: descriptor.factory } : {}),
          ...(descriptor.useClass ? { useClass: descriptor.useClass } : {}),
          ...(descriptor.inject ? { inject: descriptor.inject } : {}),
          ...(descriptor.scope ? { scope: descriptor.scope } : {})
        });
      }
    }
  }

  const cookieStore = new Map<string, string>();
  const persistCookies = options.persistCookies !== false;
  const baseUrl = options.baseUrl ?? 'http://vx.test';

  const captureResponseCookies = (headers: Headers): void => {
    if (!persistCookies) return;
    const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
    const rawCookies = getSetCookie ? getSetCookie.call(headers) : [headers.get('set-cookie')].filter((x): x is string => Boolean(x));
    for (const raw of rawCookies) {
      const firstPair = raw.split(';', 1)[0]?.trim();
      if (!firstPair) continue;
      const eqIdx = firstPair.indexOf('=');
      if (eqIdx <= 0) continue;
      const name = firstPair.slice(0, eqIdx).trim();
      const val = firstPair.slice(eqIdx + 1).trim();
      if (!val || /max-age=0/i.test(raw)) {
        cookieStore.delete(name);
      } else {
        cookieStore.set(name, val);
      }
    }
  };

  const inMemoryFetch: typeof globalThis.fetch = async (input, init) => {
    const request = new Request(input instanceof URL ? input.toString() : input, init);
    if (persistCookies && cookieStore.size > 0 && !request.headers.has('cookie')) {
      const serialized = [...cookieStore.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
      request.headers.set('cookie', serialized);
    }
    const response = await app.handle(request);
    captureResponseCookies(response.headers);
    return response;
  };

  const baseClient = createApiClient<TContract>({
    ...options,
    baseUrl,
    fetch: inMemoryFetch
  });

  return Object.freeze({
    ...baseClient,
    ...(container ? { container } : {}),
    get cookies() {
      return Object.freeze(Object.fromEntries(cookieStore.entries()));
    },
    setCookie(name: string, value: string) {
      cookieStore.set(name, value);
    },
    clearCookies() {
      cookieStore.clear();
    },
    withHeaders(extraHeaders: HeadersInit): ApiClient<TContract> {
      return createApiClient<TContract>({
        ...options,
        baseUrl,
        fetch: inMemoryFetch,
        defaultHeaders: async () => {
          const base = typeof options.defaultHeaders === 'function'
            ? await options.defaultHeaders()
            : options.defaultHeaders;
          const merged = new Headers(base);
          new Headers(extraHeaders).forEach((v, k) => merged.set(k, v));
          return merged;
        }
      });
    },
    withBearerToken(token: string): ApiClient<TContract> {
      return this.withHeaders({ authorization: `Bearer ${token}` });
    },
    async close() {
      await app.waitForBackgroundWork?.();
      await app.shutdown?.();
    }
  });
}

export interface TestingProviderOverrideSelector<TBuilder, TValue> {
  useValue(value: TValue): TBuilder;
  useFactory<const TDeps extends readonly DependencyKey[] = readonly []>(
    factory: ServiceOverrideOptions<TValue, TDeps>['factory'],
    options?: { readonly inject?: TDeps; readonly scope?: ServiceOverrideOptions<TValue, TDeps>['scope'] }
  ): TBuilder;
  useClass<const TDeps extends readonly DependencyKey[] = readonly []>(
    useClass: ConstructableService<TValue, TDeps>,
    options?: { readonly inject?: TDeps; readonly scope?: ServiceOverrideOptions<TValue, TDeps>['scope'] }
  ): TBuilder;
}

export interface TestingGuardOverrideSelector<TBuilder> {
  useValue(guard: ServerGuard<any>): TBuilder;
  useAllowAll(): TBuilder;
  useDenyAll(reason?: string): TBuilder;
}

export interface CompiledTestingModule<TModule extends ServerModule<any, any> = ServerModule> {
  readonly app: VXServerApplication<TModule>;
  readonly client: TestServerClient<TModule>;
  readonly container: ServiceContainer;
  readonly invalidations: readonly RenderFabricInvalidationInput[];
  resolve<TKey extends DependencyKey>(token: TKey): Promise<InferDependency<TKey>>;
  clearInvalidations(): void;
  close(): Promise<void>;
}

export interface TestingModuleBuilder<TModule extends ServerModule<any, any> = ServerModule> {
  overrideProvider<TKey extends DependencyKey>(
    target: TKey
  ): TestingProviderOverrideSelector<TestingModuleBuilder<TModule>, InferDependency<TKey>>;
  overrideGuard(target: ServerGuard<any> | string): TestingGuardOverrideSelector<TestingModuleBuilder<TModule>>;
  withPrincipal(principal: ServerPrincipal): TestingModuleBuilder<TModule>;
  withTenant(tenant: string | ServerTenantContext): TestingModuleBuilder<TModule>;
  compile(options?: Omit<TestServerClientOptions, 'overrides'>): Promise<CompiledTestingModule<TModule>>;
}

function replaceGuardInModule(
  mod: ServerModule<any, any>,
  replacements: ReadonlyMap<string, ServerGuard<any>>
): ServerModule<any, any> {
  if (replacements.size === 0) return mod;
  const mapGuard = (g: ServerGuard<any>): ServerGuard<any> => replacements.get(g.id) ?? g;
  const mapController = (ctrl: ServerController<any, any, any>): ServerController<any, any, any> =>
    Object.freeze({
      ...ctrl,
      guards: Object.freeze(ctrl.guards.map(mapGuard)),
      routes: Object.freeze(
        ctrl.routes.map((route: ControllerRouteDefinition<any, any, any, any, any, any, any, any, any>) =>
          Object.freeze({
            ...route,
            ...(route.guards ? { guards: Object.freeze(route.guards.map(mapGuard)) } : {})
          })
        )
      )
    });

  return Object.freeze({
    ...mod,
    guards: Object.freeze(mod.guards.map(mapGuard)),
    controllers: Object.freeze(mod.controllers.map(mapController)),
    imports: Object.freeze(mod.imports.map((child: ServerModule<any, any>) => replaceGuardInModule(child, replacements)))
  });
}

function isServerModuleInstance(value: unknown): value is ServerModule<any, any> {
  return Boolean(value && typeof value === 'object' && (value as { kind?: unknown }).kind === 'vx.server.module');
}

export function createTestingModule<TModule extends ServerModule<any, any>>(
  moduleOrOptions: TModule
): TestingModuleBuilder<TModule>;
export function createTestingModule<
  const TControllers extends readonly ModuleController[] = readonly [],
  const TImports extends readonly ServerModule<any, any>[] = readonly []
>(
  moduleOrOptions: DefineModuleOptions<TControllers, TImports>
): TestingModuleBuilder<ServerModule<TControllers, TImports>>;
export function createTestingModule(
  moduleOrOptions: ServerModule<any, any> | DefineModuleOptions<any, any>
): TestingModuleBuilder<any> {
  const baseModule: ServerModule<any, any> = isServerModuleInstance(moduleOrOptions)
    ? moduleOrOptions
    : defineModule({
        ...moduleOrOptions,
        name: moduleOrOptions.name ?? moduleOrOptions.id ?? 'TestingRootModule'
      });

  const providerOverrides: ProviderOverrideDescriptor[] = [];
  const guardReplacements = new Map<string, ServerGuard<any>>();
  let injectedPrincipal: ServerPrincipal | undefined;
  let injectedTenant: ServerTenantContext | undefined;

  const builder: TestingModuleBuilder<any> = {
    overrideProvider<TKey extends DependencyKey>(target: TKey) {
      return {
        useValue(value: InferDependency<TKey>) {
          providerOverrides.push({ target, useValue: value });
          return builder;
        },
        useFactory<const TDeps extends readonly DependencyKey[] = readonly []>(
          factory: ServiceOverrideOptions<InferDependency<TKey>, TDeps>['factory'],
          options?: { readonly inject?: TDeps; readonly scope?: ServiceOverrideOptions<InferDependency<TKey>, TDeps>['scope'] }
        ) {
          providerOverrides.push({
            target,
            ...(factory ? { factory: factory as ServiceOverrideOptions<any, any>['factory'] } : {}),
            ...(options?.inject ? { inject: options.inject } : {}),
            ...(options?.scope ? { scope: options.scope } : {})
          });
          return builder;
        },
        useClass<const TDeps extends readonly DependencyKey[] = readonly []>(
          useClass: ConstructableService<InferDependency<TKey>, TDeps>,
          options?: { readonly inject?: TDeps; readonly scope?: ServiceOverrideOptions<InferDependency<TKey>, TDeps>['scope'] }
        ) {
          providerOverrides.push({
            target,
            useClass: useClass as ConstructableService<any, any>,
            ...(options?.inject ? { inject: options.inject } : {}),
            ...(options?.scope ? { scope: options.scope } : {})
          });
          return builder;
        }
      };
    },
    overrideGuard(target) {
      const guardId = typeof target === 'string' ? target : target.id;
      return {
        useValue(guard) {
          guardReplacements.set(guardId, guard);
          return builder;
        },
        useAllowAll() {
          guardReplacements.set(
            guardId,
            defineGuard({
              id: `${guardId}.override.allow`,
              canActivate: () => true
            })
          );
          return builder;
        },
        useDenyAll(reason = `Access denied by overridden guard '${guardId}'.`) {
          guardReplacements.set(
            guardId,
            defineGuard({
              id: `${guardId}.override.deny`,
              canActivate: () => {
                throw forbiddenProblem(reason);
              }
            })
          );
          return builder;
        }
      };
    },
    withPrincipal(principal) {
      injectedPrincipal = Object.freeze({ ...principal });
      return builder;
    },
    withTenant(tenant) {
      injectedTenant =
        typeof tenant === 'string'
          ? Object.freeze({ id: tenant, source: 'custom' as const })
          : Object.freeze({ ...tenant });
      return builder;
    },
    async compile(options = {}) {
      let effectiveModule = replaceGuardInModule(baseModule, guardReplacements);
      if (injectedPrincipal || injectedTenant) {
        const contextSimulatorGuard = defineGuard({
          id: 'vx.testing.context.simulator',
          canActivate: ({ context }) => {
            const mutableLocals = context.locals as Record<string, unknown>;
            if (injectedPrincipal) mutableLocals['principal'] = injectedPrincipal;
            if (injectedTenant) mutableLocals['tenant'] = injectedTenant;
            return true;
          }
        });
        effectiveModule = Object.freeze({
          ...effectiveModule,
          guards: Object.freeze([contextSimulatorGuard, ...effectiveModule.guards])
        });
      }

      const recordedInvalidations: RenderFabricInvalidationInput[] = [];
      const app = createServerApplication({
        routes: [],
        module: effectiveModule,
        openapi: true,
        ...(options.appOptions ?? {}),
        onInvalidate: async (inv) => {
          recordedInvalidations.push(inv);
          await options.appOptions?.onInvalidate?.(inv);
        }
      });

      const client = createTestServerClient<any>(app, {
        ...options,
        overrides: providerOverrides
      });

      if (app.container) {
        await app.container.init();
      }

      return Object.freeze({
        app,
        client,
        container: app.container!,
        get invalidations() {
          return Object.freeze([...recordedInvalidations]);
        },
        resolve<TKey extends DependencyKey>(token: TKey): Promise<InferDependency<TKey>> {
          if (!app.container) {
            throw new Error('Testing module does not have an active ServiceContainer.');
          }
          return app.container.resolve(token);
        },
        clearInvalidations() {
          recordedInvalidations.length = 0;
        },
        async close() {
          await client.close();
        }
      });
    }
  };

  return builder;
}
