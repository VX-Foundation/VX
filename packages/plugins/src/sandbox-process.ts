import { Buffer as NodeBuffer } from 'node:buffer';
import processModule from 'node:process';
import { setImmediate as internalSetImmediate } from 'node:timers';
import type { DesignComponentMappingIR, DesignSystemIR, DocumentLinkDescriptor, ServiceWorkerDescriptor, Integration, IntegrationContext, PluginDiagnostic, PluginHook, PluginHookContext, PluginHookName, PluginManifest } from '@vx-foundation/types';

interface InitData {
  moduleSpecifier: string;
  root: string;
  sourceIntegrity: string;
  declaredManifest?: PluginManifest;
  options?: Record<string, unknown>;
  maxOperationsPerCall: number;
  maxIpcBytes: number;
}
type Operation =
  | { kind: 'route-middleware'; identifier: string }
  | { kind: 'view-transform'; identifier: string }
  | { kind: 'adapter'; adapter: { name: string; module: string } }
  | { kind: 'diagnostic'; diagnostic: Omit<PluginDiagnostic, 'plugin'> }
  | { kind: 'emit-file'; path: string; content: string | Uint8Array }
  | { kind: 'document-link'; link: DocumentLinkDescriptor }
  | { kind: 'service-worker'; worker: ServiceWorkerDescriptor }
  | { kind: 'design-system'; system: DesignSystemIR; mappings: readonly DesignComponentMappingIR[] };
interface ParentMessage { type: 'initialize' | 'setup' | 'hook' | 'dispose' | 'response'; id: number; data?: InitData; name?: PluginHookName; context?: Omit<PluginHookContext, 'signal'>; value?: unknown; error?: string; }

const HOOK_NAMES: ReadonlySet<string> = new Set(['configResolved', 'devServerStart', 'buildStart', 'buildEnd', 'close']);
const hooks = new Map<PluginHookName, PluginHook[]>();
const cache = new Map<string, Promise<unknown>>();
const pending = new Map<number, { resolve(value: unknown): void; reject(error: Error): void }>();
let requestSequence = 0;
let activeCallId: number | undefined;
let integration: Integration | undefined;
let manifest: PluginManifest | undefined;
let data: InitData | undefined;
let operations: Operation[] = [];
let initialized = false;
let mediatedRequestsInActiveCall = 0;

hardenGlobals();
hardenDeterministicGlobals();

processModule.on('message', (value: unknown) => { void receive(value); });
processModule.on('uncaughtException', (cause) => fatal(cause));
processModule.on('unhandledRejection', (cause) => fatal(cause));

async function receive(value: unknown): Promise<void> {
  if (!record(value) || typeof value['type'] !== 'string' || typeof value['id'] !== 'number') return;
  const messageValue = value as unknown as ParentMessage;
  if (messageValue.type === 'response') {
    const waiter = pending.get(messageValue.id);
    if (!waiter) return;
    pending.delete(messageValue.id);
    if (messageValue.error) waiter.reject(new Error(messageValue.error)); else waiter.resolve(messageValue.value);
    return;
  }
  if (messageValue.type === 'initialize') {
    if (initialized || !messageValue.data) return fatal(new Error('VX plugin sandbox received duplicate or invalid initialization.'));
    await initialize(messageValue.id, messageValue.data);
    return;
  }
  if (!initialized || !integration || !manifest || !data) return fatal(new Error('VX plugin sandbox received a request before initialization.'));

  try {
    activeCallId = messageValue.id;
    mediatedRequestsInActiveCall = 0;
    if (messageValue.type === 'dispose') {
      await integration.dispose?.();
      sendResult(messageValue.id, []);
      processModule.disconnect?.();
      return;
    }
    operations = [];
    if (messageValue.type === 'setup') await integration.setup(createContext());
    else if (messageValue.type === 'hook') {
      if (!messageValue.name || !HOOK_NAMES.has(messageValue.name) || !messageValue.context) throw new Error('Invalid plugin hook request.');
      const controller = new AbortController();
      const context: PluginHookContext = { ...messageValue.context, signal: controller.signal };
      for (const hook of hooks.get(messageValue.name) ?? []) await hook(context);
    } else throw new Error('Unsupported VX plugin sandbox request.');
    assertOperationBudget(operations, data.maxOperationsPerCall, data.maxIpcBytes);
    sendResult(messageValue.id, operations, messageValue.type === 'setup' ? [...hooks.keys()] : undefined);
  } catch (cause) {
    send({ type: 'result', id: messageValue.id, operations: [], error: message(cause) });
  } finally {
    activeCallId = undefined;
    operations = [];
  }
}

async function initialize(id: number, init: InitData): Promise<void> {
  try {
    validateInitData(init);
    data = init;
    const loaded = await import(init.moduleSpecifier);
    const candidate = unwrapDefault(loaded);
    const resolved = typeof candidate === 'function' ? await candidate(init.options ?? {}) : candidate;
    if (!resolved || typeof resolved !== 'object' || typeof (resolved as Partial<Integration>).name !== 'string' || typeof (resolved as Partial<Integration>).setup !== 'function') throw new TypeError('Plugin module must export an Integration or integration factory.');
    integration = resolved as Integration;
    if (!integration.manifest) throw new Error(`Plugin '${integration.name}' must declare a PluginManifest; legacy manifest-less integrations are not allowed.`);
    const runtimeManifest = integration.manifest;
    const rawManifest = runtimeManifest as unknown as Record<string, unknown>;
    if (rawManifest['integrity'] !== undefined || rawManifest['signature'] !== undefined || rawManifest['signer'] !== undefined || rawManifest['signatureAlgorithm'] !== undefined) {
      throw new Error(`Plugin '${runtimeManifest.name}' must keep integrity and signatures in vx.plugin.json, not executable code.`);
    }
    if (init.declaredManifest) {
      if (init.declaredManifest.integrity !== init.sourceIntegrity) throw new Error(`Plugin '${init.declaredManifest.name}' source integrity mismatch.`);
      assertRuntimeContract(runtimeManifest, init.declaredManifest, integration.name);
      manifest = init.declaredManifest;
    } else manifest = runtimeManifest;
    initialized = true;
    send({ type: 'ready', id, name: integration.name, manifest });
  } catch (cause) { fatal(cause, id); }
}

function createContext(): IntegrationContext {
  if (!data || !manifest) throw new Error('Plugin sandbox is not initialized.');
  return {
    root: data.root,
    addRouteMiddleware(identifier) { pushOperation({ kind: 'route-middleware', identifier }); },
    transformView(identifier) { pushOperation({ kind: 'view-transform', identifier }); },
    registerAdapter(adapter) { pushOperation({ kind: 'adapter', adapter }); },
    registerHook(name, hook) {
      if (!HOOK_NAMES.has(name)) throw new TypeError(`Unknown VX plugin hook '${String(name)}'.`);
      if (typeof hook !== 'function') throw new TypeError(`Plugin hook '${name}' must be callable.`);
      const registered = hooks.get(name) ?? [];
      if (registered.length >= 64) throw new Error(`Plugin hook '${name}' exceeds 64 registrations.`);
      registered.push(hook); hooks.set(name, registered);
    },
    addDiagnostic(diagnostic) { pushOperation({ kind: 'diagnostic', diagnostic }); },
    emitFile(path, content) { pushOperation({ kind: 'emit-file', path, content }); },
    registerDocumentLink(link) { pushOperation({ kind: 'document-link', link }); },
    registerServiceWorker(worker) { pushOperation({ kind: 'service-worker', worker }); },
    publishDesignSystem(system, mappings = []) { pushOperation({ kind: 'design-system', system, mappings }); },
    readProjectFile(relativePath) { return requestParent<string>('read-project-file', { relativePath }); },
    cache<T>(key: string, factory: () => T | Promise<T>): Promise<T> {
      if (!manifest!.deterministic) return Promise.resolve(factory());
      const existing = cache.get(key);
      if (existing) return existing as Promise<T>;
      const value = (async () => {
        const stored = await requestParent<{ hit: boolean; value?: T }>('cache-get', { key });
        if (stored.hit) return stored.value as T;
        const created = await factory();
        await requestParent<boolean>('cache-set', { key, value: created });
        return created;
      })();
      cache.set(key, value);
      value.catch(() => cache.delete(key));
      return value;
    }
  };
}

function pushOperation(operation: Operation): void {
  if (!data) throw new Error('Plugin sandbox is not initialized.');
  if (operations.length >= data.maxOperationsPerCall) throw new Error(`Plugin operation budget exceeds ${data.maxOperationsPerCall} operations.`);
  operations.push(operation);
}
function requestParent<T>(method: string, value: unknown): Promise<T> {
  if (activeCallId === undefined) return Promise.reject(new Error('Plugin mediated APIs may only be used during setup or an active lifecycle hook.'));
  if (!data) return Promise.reject(new Error('Plugin sandbox is not initialized.'));
  if (serializedByteLength(value) > data.maxIpcBytes) return Promise.reject(new Error(`Plugin mediated request exceeds ${data.maxIpcBytes} bytes.`));
  mediatedRequestsInActiveCall += 1;
  if (mediatedRequestsInActiveCall > data.maxOperationsPerCall * 4) return Promise.reject(new Error(`VX_PLUGIN_MEDIATED_REQUEST_BUDGET: plugin exceeded ${data.maxOperationsPerCall * 4} mediated requests in one host call.`));
  const id = ++requestSequence;
  send({ type: 'request', id, callId: activeCallId, method, value });
  return new Promise<T>((resolve, reject) => pending.set(id, { resolve: (result) => resolve(result as T), reject }));
}
function sendResult(id: number, resultOperations: readonly Operation[], registeredHooks?: readonly PluginHookName[]): void {
  send({ type: 'result', id, operations: resultOperations, ...(registeredHooks ? { hooks: registeredHooks } : {}) });
}
function send(value: unknown): void {
  if (!processModule.send) throw new Error('VX plugin sandbox IPC channel is unavailable.');
  processModule.send(value);
}
function fatal(cause: unknown, id = 0): void {
  try { send({ type: 'fatal', id, error: message(cause) }); } catch { /* parent will observe exit */ }
  processModule.exitCode = 1;
  internalSetImmediate(() => processModule.exit(1));
}

function hardenGlobals(): void {
  const safeProcess = Object.freeze({
    env: Object.freeze({ NODE_ENV: processModule.env['NODE_ENV'] ?? 'production' }),
    platform: processModule.platform,
    arch: processModule.arch,
    versions: Object.freeze({ node: processModule.versions.node }),
    cwd: () => '/'
  });
  Object.defineProperty(globalThis, 'process', { value: safeProcess, configurable: false, enumerable: false, writable: false });
  for (const name of ['fetch', 'WebSocket', 'EventSource', 'setTimeout', 'setInterval', 'setImmediate', 'MessageChannel', 'MessagePort', 'BroadcastChannel', 'Buffer'] as const) denyGlobal(name);
}
function denyGlobal(name: string): void {
  if (!(name in globalThis)) return;
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, name);
  if (descriptor?.configurable === false) return;
  Object.defineProperty(globalThis, name, { value: undefined, configurable: false, enumerable: false, writable: false });
}
function hardenDeterministicGlobals(): void {
  Object.defineProperty(Math, 'random', { value: () => { throw new Error('VX sandbox plugins cannot use Math.random().'); }, configurable: false, writable: false });
  const OriginalDate = Date;
  class DeterministicDate extends OriginalDate {
    constructor(value?: string | number | Date) {
      if (value === undefined) throw new Error('VX sandbox plugins must not read the current time.');
      super(value instanceof Date ? value.getTime() : value);
    }
    static override now(): number { throw new Error('VX sandbox plugins cannot use Date.now().'); }
  }
  Object.defineProperty(globalThis, 'Date', { value: DeterministicDate, configurable: false, enumerable: false, writable: false });
  if (typeof globalThis.crypto !== 'undefined') {
    const safeCrypto = Object.freeze({
      randomUUID: () => { throw new Error('VX sandbox plugins cannot generate random UUIDs.'); },
      getRandomValues: () => { throw new Error('VX sandbox plugins cannot use random values.'); }
    });
    Object.defineProperty(globalThis, 'crypto', { value: safeCrypto, configurable: false, enumerable: false, writable: false });
  }
  if ('performance' in globalThis) Object.defineProperty(globalThis, 'performance', { value: undefined, configurable: false, enumerable: false, writable: false });
}

function assertRuntimeContract(runtime: PluginManifest, declared: PluginManifest, integrationName: string): void {
  const comparable = (value: PluginManifest): string => JSON.stringify({
    manifestVersion: value.manifestVersion,
    name: value.name,
    version: value.version,
    apiVersion: value.apiVersion,
    framework: value.framework,
    requires: value.requires ? Object.fromEntries(Object.entries(value.requires).sort(([a], [b]) => a.localeCompare(b))) : null,
    capabilities: [...value.capabilities].sort(),
    permissions: [...value.permissions].sort(),
    deterministic: value.deterministic,
    cacheVersion: value.cacheVersion ?? null,
    timeoutMs: value.timeoutMs ?? null
  });
  if (integrationName !== declared.name || comparable(runtime) !== comparable(declared)) throw new Error(`Plugin '${integrationName}' runtime contract does not match vx.plugin.json.`);
}
function validateInitData(value: InitData): void {
  if (!value || typeof value !== 'object') throw new TypeError('Invalid plugin sandbox initialization.');
  if (typeof value.moduleSpecifier !== 'string' || !value.moduleSpecifier.startsWith('file:')) throw new TypeError('Plugin sandbox module must be an absolute file URL.');
  if (typeof value.root !== 'string' || !value.root || typeof value.sourceIntegrity !== 'string') throw new TypeError('Invalid plugin sandbox source metadata.');
  if (!Number.isSafeInteger(value.maxOperationsPerCall) || value.maxOperationsPerCall < 1 || value.maxOperationsPerCall > 4096) throw new TypeError('Invalid plugin operation budget.');
  if (!Number.isSafeInteger(value.maxIpcBytes) || value.maxIpcBytes < 1024 || value.maxIpcBytes > 32 * 1024 * 1024) throw new TypeError('Invalid plugin IPC budget.');
}
function assertOperationBudget(value: readonly Operation[], maxOperations: number, maxBytes: number): void {
  if (value.length > maxOperations) throw new Error(`Plugin operation budget exceeds ${maxOperations} operations.`);
  let bytes = 0;
  for (const operation of value) {
    bytes += operationBytes(operation);
    if (bytes > maxBytes) throw new Error(`Plugin IPC operation payload exceeds ${maxBytes} bytes.`);
  }
}
function operationBytes(operation: Operation): number {
  if (operation.kind === 'emit-file') return 64 + byteLength(operation.path) + (typeof operation.content === 'string' ? byteLength(operation.content) : operation.content.byteLength);
  return byteLength(JSON.stringify(operation));
}
function byteLength(value: string): number { return NodeBuffer.byteLength(value, 'utf8'); }
function serializedByteLength(value: unknown): number {
  try { return byteLength(JSON.stringify(value)); } catch { return Number.POSITIVE_INFINITY; }
}
function unwrapDefault(value: unknown): unknown { return value && typeof value === 'object' && 'default' in value ? (value as { default: unknown }).default : value; }
function record(value: unknown): value is Record<string, unknown> { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
function message(cause: unknown): string { return cause instanceof Error ? cause.message : String(cause); }
