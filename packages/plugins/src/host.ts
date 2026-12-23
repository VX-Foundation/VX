import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, createPublicKey, timingSafeEqual, verify } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import type {
  AdapterRegistration, DocumentLinkDescriptor, ServiceWorkerDescriptor, Integration, IntegrationContext, PluginCapability, PluginDiagnostic,
  PluginExecutionMode, PluginHook, PluginHookContext, PluginHookName, PluginManifest, PluginPermission,
  PluginPolicyConfig, PluginDesignSystemPublication, PluginDesignSystemProvenance, DesignSystemIR, DesignComponentMappingIR
} from '@vx-foundation/types';
import { canonicalizeDesignSystemValue, parseDesignSystemIR, validateDesignComponentMappings } from '@vx-foundation/design-system';
import { isolatedIntegrationMetadata, type IsolatedIntegrationMetadata } from './isolation.js';
import { resolvePluginCacheMode, type PluginCacheMode } from './cache-mode.js';
import {
  PRIVILEGED_PLUGIN_CAPABILITIES, resolvePluginGrant, scopeAllows, validatePluginManifest,
  type ResolvedPluginGrant
} from './policy.js';

export interface PluginHostPolicy extends PluginPolicyConfig { cacheDirectory?: string; }
export interface PluginHostRuntimeOptions { cacheMode?: PluginCacheMode; }
export interface PluginExecutionContext extends Omit<PluginHookContext, 'signal' | 'metadata'> { metadata?: Readonly<Record<string, unknown>>; }
export interface PluginSecurityRecord {
  name: string;
  version: string;
  execution: PluginExecutionMode;
  capabilities: readonly PluginCapability[];
  permissions: readonly PluginPermission[];
  projectRead: readonly string[];
  outputWrite: readonly string[];
  deterministic: boolean;
  source?: string;
  sourceIntegrity?: string;
  packageVersion?: string;
  signer?: string;
  detachedManifest: boolean;
  sourceKind?: 'package' | 'workspace' | 'local';
}
interface RegisteredHook { manifest: PluginManifest; grant: ResolvedPluginGrant; execution: PluginExecutionMode; source?: IsolatedIntegrationMetadata; hook: PluginHook; timeoutMs: number; }
interface EmittedFile { bytes: Uint8Array; plugin: string; path: string; }

const HOOK_NAMES: ReadonlySet<string> = new Set(['configResolved', 'devServerStart', 'buildStart', 'buildEnd', 'close']);
const SECRET_SEGMENTS = new Set(['.git', '.ssh', '.gnupg', '.vx', 'node_modules']);
const SECRET_FILES = /^(?:\.env(?:\..+)?|\.npmrc|\.yarnrc(?:\.yml)?|\.pypirc|credentials(?:\.json)?|.*\.(?:pem|key|p12|pfx))$/i;
const FRAMEWORK_OWNED_OUTPUTS: ReadonlySet<string> = new Set([
  'client/vx-service-worker.js',
  'client/vx.service-worker.json',
  'client/vx.precache.json',
  'client/vx.runtime-cache.json',
  'client/vx.offline.json',
  'client/vx.updates.json',
  'client/vx.pwa-security.json',
  'client/vx.pwa-deployment.json'
]);

interface ActivePluginCall {
  readonly manifest: PluginManifest;
  readonly grant: ResolvedPluginGrant;
  readonly execution: PluginExecutionMode;
  readonly source?: IsolatedIntegrationMetadata;
  closed: boolean;
}

export class PluginHost implements IntegrationContext {
  readonly routeMiddlewares: string[] = [];
  readonly viewTransformers: string[] = [];
  readonly diagnostics: PluginDiagnostic[] = [];
  readonly installed: PluginManifest[] = [];
  readonly designSystems: PluginDesignSystemPublication[] = [];
  readonly documentLinks: DocumentLinkDescriptor[] = [];
  readonly serviceWorkers: ServiceWorkerDescriptor[] = [];
  adapter?: AdapterRegistration;
  readonly #securityRecords: PluginSecurityRecord[] = [];
  /**
   * The plugin a call belongs to follows that call's own asynchronous chain. Two lifecycle hooks can overlap
   * (two requests, two builds): a shared field would hand one plugin the identity and grant of the other.
   */
  readonly #calls = new AsyncLocalStorage<ActivePluginCall>();
  readonly #hooks = new Map<PluginHookName, RegisteredHook[]>();
  readonly #memoryCache = new Map<string, Promise<unknown>>();
  readonly #emitted = new Map<string, EmittedFile>();
  readonly #disposers: Array<() => void | Promise<void>> = [];
  readonly #policy: Required<Pick<PluginHostPolicy, 'requireSignatures' | 'allowLocalPlugins' | 'allowWorkspacePlugins' | 'defaultTimeoutMs' | 'maxDiagnostics' | 'maxEmittedBytes' | 'maxOperationsPerCall' | 'maxIpcBytes' | 'cacheDirectory'>> & PluginHostPolicy;
  readonly #cacheMode: PluginCacheMode;
  #emittedBytes = 0;

  constructor(readonly root: string, policy: PluginHostPolicy = {}, runtime: PluginHostRuntimeOptions = {}) {
    this.#policy = {
      ...policy,
      requireSignatures: policy.requireSignatures ?? false,
      allowLocalPlugins: policy.allowLocalPlugins ?? false,
      allowWorkspacePlugins: policy.allowWorkspacePlugins ?? false,
      defaultTimeoutMs: bounded(policy.defaultTimeoutMs ?? 10_000, 1, 120_000, 'defaultTimeoutMs'),
      maxDiagnostics: bounded(policy.maxDiagnostics ?? 2_000, 1, 100_000, 'maxDiagnostics'),
      maxEmittedBytes: bounded(policy.maxEmittedBytes ?? 64 * 1024 * 1024, 1, 1024 * 1024 * 1024, 'maxEmittedBytes'),
      maxOperationsPerCall: bounded(policy.maxOperationsPerCall ?? 512, 1, 4096, 'maxOperationsPerCall'),
      maxIpcBytes: bounded(policy.maxIpcBytes ?? 8 * 1024 * 1024, 1024, 32 * 1024 * 1024, 'maxIpcBytes'),
      cacheDirectory: policy.cacheDirectory ?? '.vx/cache/plugins'
    };
    this.#cacheMode = resolvePluginCacheMode(runtime.cacheMode);
  }

  get sandboxLimits(): Readonly<{ timeoutMs: number; allowLocalPlugins: boolean; allowWorkspacePlugins: boolean; maxOperationsPerCall: number; maxIpcBytes: number; cacheMode: PluginCacheMode }> {
    return Object.freeze({ timeoutMs: this.#policy.defaultTimeoutMs, allowLocalPlugins: this.#policy.allowLocalPlugins, allowWorkspacePlugins: this.#policy.allowWorkspacePlugins, maxOperationsPerCall: this.#policy.maxOperationsPerCall, maxIpcBytes: this.#policy.maxIpcBytes, cacheMode: this.#cacheMode });
  }
  securitySnapshot(): readonly PluginSecurityRecord[] { return Object.freeze(this.#securityRecords.map((record) => Object.freeze({ ...record, capabilities: Object.freeze([...record.capabilities]), permissions: Object.freeze([...record.permissions]), projectRead: Object.freeze([...record.projectRead]), outputWrite: Object.freeze([...record.outputWrite]) }))); }

  async install(plugin: Integration): Promise<void> {
    const isolated = isolatedIntegrationMetadata(plugin);
    if (!isolated || isolated.sandbox !== 'process') throw new Error(`VX plugin '${plugin.name}' must run in the process sandbox. In-process execution is reserved for explicitly trusted first-party integrations.`);
    if (isolated.sourceKind === 'local' && !this.#policy.allowLocalPlugins) throw new Error(`VX_PLUGIN_LOCAL_DISABLED: Local plugin '${plugin.name}' is blocked by project policy.`);
    if (isolated.sourceKind === 'workspace' && !this.#policy.allowWorkspacePlugins) throw new Error(`VX_PLUGIN_WORKSPACE_DISABLED: Workspace plugin '${plugin.name}' is blocked by project policy.`);
    await this.installWithFailureDisposal(plugin, isolated, 'sandboxed');
  }

  async installTrusted(plugin: Integration): Promise<void> { await this.installWithFailureDisposal(plugin, undefined, 'trusted'); }

  async runHook(name: PluginHookName, context: PluginExecutionContext): Promise<void> {
    if (!HOOK_NAMES.has(name)) throw new TypeError(`Unknown VX plugin hook '${String(name)}'.`);
    const failures: unknown[] = [];
    for (const entry of this.#hooks.get(name) ?? []) {
      const controller = new AbortController();
      const hookContext: PluginHookContext = {
        root: context.root,
        ...(context.outDir ? { outDir: context.outDir } : {}),
        ...(context.mode ? { mode: context.mode } : {}),
        ...(context.targets ? { targets: Object.freeze([...context.targets]) } : {}),
        ...(context.adapter ? { adapter: context.adapter } : {}),
        signal: controller.signal,
        metadata: freezeSerializable(context.metadata ?? {})
      };
      const call = this.openCall(entry.manifest, entry.grant, entry.execution, entry.source);
      try { await this.withTimeout(this.#calls.run(call, () => Promise.resolve(entry.hook(hookContext))), entry.timeoutMs, entry.manifest.name, name, controller); }
      catch (cause) {
        this.pushDiagnostic({ plugin: entry.manifest.name, code: 'VX_PLUGIN_HOOK_FAILED', severity: 'error', message: `Plugin hook '${name}' failed: ${message(cause)}` });
        if (name !== 'close') throw cause;
        failures.push(cause);
      } finally { call.closed = true; }
    }
    if (name === 'buildEnd' && context.outDir) this.flushEmittedFiles(context.outDir);
    if (name === 'close') {
      for (const dispose of this.#disposers.splice(0).reverse()) {
        try { await dispose(); }
        catch (cause) { failures.push(cause); this.pushDiagnostic({ plugin: 'vx:host', code: 'VX_PLUGIN_DISPOSE_FAILED', severity: 'error', message: `Plugin disposal failed: ${message(cause)}` }); }
      }
      this.#memoryCache.clear();
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, `VX plugin lifecycle '${name}' failed.`);
  }

  addRouteMiddleware(identifier: string): void {
    this.requireCapability('route-middleware'); this.requireTrustedCapability('route-middleware');
    const operation = safeOperationIdentifier(identifier, 'Route middleware');
    if (this.routeMiddlewares.includes(operation)) throw new Error(`Route middleware '${operation}' is already registered.`);
    this.routeMiddlewares.push(operation);
  }
  transformView(identifier: string): void {
    this.requireCapability('view-transform'); this.requireTrustedCapability('view-transform');
    const operation = safeOperationIdentifier(identifier, 'View transformer');
    if (this.viewTransformers.includes(operation)) throw new Error(`View transformer '${operation}' is already registered.`);
    this.viewTransformers.push(operation);
  }
  registerAdapter(adapter: AdapterRegistration): void {
    this.requireCapability('adapter'); this.requireTrustedCapability('adapter');
    if (!adapter || !safeIdentifier(adapter.name, 'Adapter name') || !safeModuleSpecifier(adapter.module)) throw new TypeError('Plugin adapter registration is invalid.');
    if (this.adapter) throw new Error(`Adapter '${this.adapter.name}' is already registered.`);
    this.adapter = Object.freeze({ ...adapter });
  }
  registerHook(name: PluginHookName, hook: PluginHook): void {
    this.requireCapability('build');
    if (!HOOK_NAMES.has(name)) throw new TypeError(`Unknown VX plugin hook '${String(name)}'.`);
    if (typeof hook !== 'function') throw new TypeError(`Plugin hook '${name}' must be callable.`);
    const plugin = this.requireActive(); const grant = this.requireGrant(); const execution = this.requireExecution();
    const hooks = this.#hooks.get(name) ?? [];
    if (hooks.length >= 256) throw new Error(`Plugin lifecycle '${name}' exceeds the hook limit.`);
    hooks.push({ manifest: plugin, grant, execution, ...(this.activeCall()?.source ? { source: this.activeCall()!.source! } : {}), hook, timeoutMs: plugin.timeoutMs ?? this.#policy.defaultTimeoutMs });
    this.#hooks.set(name, hooks);
  }
  addDiagnostic(diagnostic: Omit<PluginDiagnostic, 'plugin'>): void {
    const plugin = this.requireActive(); validateDiagnostic(diagnostic); this.pushDiagnostic({ plugin: plugin.name, ...diagnostic });
  }
  registerDocumentLink(link: DocumentLinkDescriptor): void {
    this.requireCapability('document-metadata');
    const plugin = this.requireActive();
    const normalized = validateDocumentLink(link);
    const existing = this.documentLinks.find((entry) => entry.rel === normalized.rel);
    if (existing) {
      if (existing.href !== normalized.href || existing.crossOrigin !== normalized.crossOrigin) {
        throw new Error(`VX_PLUGIN_DOCUMENT_LINK_CONFLICT: Plugin '${plugin.name}' cannot replace the existing '${normalized.rel}' document link.`);
      }
      return;
    }
    this.documentLinks.push(normalized);
  }

  registerServiceWorker(worker: ServiceWorkerDescriptor): void {
    this.requireCapability('service-worker');
    const plugin = this.requireActive();
    const normalized = validateServiceWorker(worker);
    const existing = this.serviceWorkers[0];
    if (existing) {
      if (JSON.stringify(existing) !== JSON.stringify(normalized)) {
        throw new Error(`VX_PLUGIN_SERVICE_WORKER_CONFLICT: Plugin '${plugin.name}' cannot replace the existing service-worker registration.`);
      }
      return;
    }
    this.serviceWorkers.push(normalized);
  }

  publishDesignSystem(systemInput: DesignSystemIR, mappingsInput: readonly DesignComponentMappingIR[] = []): void {
    this.requireCapability('design-system-provider');
    const plugin = this.requireActive();
    const execution = this.requireExecution();
    const system = parseDesignSystemIR(systemInput);
    const mappings = validateDesignComponentMappings(system, mappingsInput);
    const byPlugin = this.designSystems.find((entry) => entry.plugin === plugin.name);
    if (byPlugin && byPlugin.system.name !== system.name) throw new Error(`VX plugin '${plugin.name}' may publish only one design-system identity; it already published '${byPlugin.system.name}'.`);
    const existing = this.designSystems.find((entry) => entry.system.name === system.name);
    if (existing && existing.plugin !== plugin.name) throw new Error(`VX design system '${system.name}' was already published by plugin '${existing.plugin}'.`);
    const source = this.activeCall()?.source;
    const provenance: PluginDesignSystemProvenance = Object.freeze({
      name: plugin.name, version: plugin.version, execution, deterministic: plugin.deterministic,
      ...(source ? { source: source.moduleSpecifier, sourceKind: source.sourceKind, detachedManifest: source.detachedManifest } : {}),
      ...(source?.sourceIntegrity ? { sourceIntegrity: source.sourceIntegrity } : {}),
      ...(source?.packageVersion ? { packageVersion: source.packageVersion } : {}),
      ...(plugin.signer ? { signer: plugin.signer } : {}),
      ...(plugin.integrity ? { manifestIntegrity: plugin.integrity } : {})
    });
    const revision = `sha256-${createHash('sha256').update(canonicalizeDesignSystemValue({ system, mappings })).digest('base64')}`;
    const publication = Object.freeze({ plugin: plugin.name, provenance, system, mappings, revision });
    if (existing) this.designSystems[this.designSystems.indexOf(existing)] = publication;
    else this.designSystems.push(publication);
  }

  emitFile(relativePath: string, content: string | Uint8Array): void {
    this.requireCapability('emit-file'); this.requirePermission('write-output');
    const plugin = this.requireActive(); const grant = this.requireGrant();
    const normalized = safeRelativePath(relativePath);
    // Windows and macOS volumes fold case, so ownership and collisions are decided on the folded name.
    const outputKey = normalized.toLowerCase();
    if (FRAMEWORK_OWNED_OUTPUTS.has(outputKey)) throw new Error(`VX_PLUGIN_FRAMEWORK_OUTPUT_DENIED: Plugin '${plugin.name}' cannot emit framework-owned output '${normalized}'.`);
    if (!scopeAllows(normalized, grant.outputWrite)) throw new Error(`VX_PLUGIN_WRITE_SCOPE_DENIED: Plugin '${plugin.name}' cannot emit '${normalized}'.`);
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : Uint8Array.from(content);
    if (bytes.byteLength > 8 * 1024 * 1024) throw new Error(`Plugin output '${normalized}' exceeds 8 MiB.`);
    const existing = this.#emitted.get(outputKey);
    if (existing && !equal(existing.bytes, bytes)) throw new Error(`Plugins '${existing.plugin}' and '${plugin.name}' emitted different content for '${normalized}'.`);
    if (!existing) {
      if (this.#emittedBytes + bytes.byteLength > this.#policy.maxEmittedBytes) throw new Error(`Plugin outputs exceed ${this.#policy.maxEmittedBytes} bytes.`);
      this.#emittedBytes += bytes.byteLength; this.#emitted.set(outputKey, { bytes, plugin: plugin.name, path: normalized });
    }
  }
  async readProjectFile(relativePath: string): Promise<string> {
    this.requirePermission('read-project');
    const plugin = this.requireActive(); const grant = this.requireGrant();
    const normalized = safeProjectReadPath(relativePath);
    if (!scopeAllows(normalized, grant.projectRead)) throw new Error(`VX_PLUGIN_READ_SCOPE_DENIED: Plugin '${plugin.name}' cannot read '${normalized}'.`);
    const projectRoot = canonicalRoot(this.root); const target = resolve(projectRoot, normalized);
    assertWithin(target, projectRoot, `Plugin read path '${relativePath}' escapes the project root.`);
    if (!existsSync(target)) throw new Error(`Plugin read target '${relativePath}' does not exist.`);
    const stats = lstatSync(target);
    if (stats.isSymbolicLink() || !stats.isFile()) throw new Error(`Plugin read target '${relativePath}' must be a regular file.`);
    const real = realpathSync(target); assertWithin(real, projectRoot, `Plugin read target '${relativePath}' resolves outside the project root.`);
    if (statSync(real).size > 8 * 1024 * 1024) throw new Error(`Plugin read target '${relativePath}' exceeds 8 MiB.`);
    return readFileSync(real, 'utf8');
  }
  cache<T>(key: string, factory: () => T | Promise<T>): Promise<T> {
    const plugin = this.requireActive();
    if (!plugin.deterministic) return Promise.resolve(factory());
    if (!key || key.length > 2048 || /[\0\r\n]/.test(key)) throw new TypeError('Plugin cache key is invalid.');
    const scoped = cacheKey(plugin, key); const existing = this.#memoryCache.get(scoped);
    if (existing) return existing as Promise<T>;
    const value = this.loadOrCreateCache(plugin, scoped, factory); this.#memoryCache.set(scoped, value); value.catch(() => this.#memoryCache.delete(scoped)); return value;
  }

  private async installWithFailureDisposal(plugin: Integration, source: IsolatedIntegrationMetadata | undefined, execution: PluginExecutionMode): Promise<void> {
    // A repeated install is refused before the failure path below, which would dispose the instance that is already live.
    if (this.installed.some((item) => item.name === plugin.name)) throw new Error(`VX plugin '${plugin.name}' is already installed.`);
    try { await this.installInternal(plugin, source, execution); }
    catch (cause) {
      if (!plugin.dispose) throw cause;
      try { await Promise.resolve(plugin.dispose()); }
      catch (disposeCause) { throw new AggregateError([cause, disposeCause], `Plugin '${plugin.name}' installation and disposal both failed.`); }
      throw cause;
    }
  }
  preAuthorizeDetachedManifest(manifest: PluginManifest, source: IsolatedIntegrationMetadata): void {
    validatePluginManifest(manifest);
    resolvePluginGrant(this.#policy, manifest, source, 'sandboxed');
    if (manifest.integrity && source.sourceIntegrity && !constantEqual(manifest.integrity, source.sourceIntegrity)) {
      throw new Error(`Plugin '${manifest.name}' source integrity does not match its detached manifest.`);
    }
    this.verifyManifestSignature(manifest);
  }

  private async installInternal(plugin: Integration, source: IsolatedIntegrationMetadata | undefined, execution: PluginExecutionMode): Promise<void> {
    if (!plugin.manifest) throw new Error(`Plugin '${plugin.name}' must declare a PluginManifest.`);
    const manifest = plugin.manifest; validatePluginManifest(manifest);
    if (plugin.name !== manifest.name) throw new Error(`VX_PLUGIN_IDENTITY_MISMATCH: Integration name '${plugin.name}' does not match manifest '${manifest.name}'.`);
    const grant = resolvePluginGrant(this.#policy, manifest, source, execution);
    if (manifest.integrity && source?.sourceIntegrity && !constantEqual(manifest.integrity, source.sourceIntegrity)) throw new Error(`Plugin '${manifest.name}' source integrity does not match its detached manifest.`);
    if (manifest.signature && !source) throw new Error(`Signed plugin '${manifest.name}' must be loaded through the process sandbox.`);
    this.verifyManifestSignature(manifest);
    if (this.installed.some((item) => item.name === manifest.name)) throw new Error(`VX plugin '${manifest.name}' is already installed.`);
    const call = this.openCall(manifest, grant, execution, source);
    try { await this.withTimeout(this.#calls.run(call, () => Promise.resolve(plugin.setup(this))), manifest.timeoutMs ?? this.#policy.defaultTimeoutMs, manifest.name, 'setup'); }
    finally { call.closed = true; }
    if (plugin.dispose) this.#disposers.push(() => plugin.dispose!());
    this.installed.push(freezeManifest(manifest));
    this.#securityRecords.push(Object.freeze({
      name: manifest.name, version: manifest.version, execution,
      capabilities: Object.freeze([...manifest.capabilities]), permissions: Object.freeze([...manifest.permissions]),
      projectRead: Object.freeze([...grant.projectRead]), outputWrite: Object.freeze([...grant.outputWrite]), deterministic: manifest.deterministic,
      ...(source ? { source: source.moduleSpecifier, sourceKind: source.sourceKind, ...(source.packageVersion ? { packageVersion: source.packageVersion } : {}), ...(source.sourceIntegrity ? { sourceIntegrity: source.sourceIntegrity } : {}), detachedManifest: source.detachedManifest } : { detachedManifest: false }),
      ...(manifest.signer ? { signer: manifest.signer } : {})
    }));
  }

  private async loadOrCreateCache<T>(plugin: PluginManifest, scoped: string, factory: () => T | Promise<T>): Promise<T> {
    if (this.#cacheMode === 'bypass') return Promise.resolve(factory());
    const path = this.cachePath(scoped);
    const cached = readHostPluginCache(path);
    if (this.#cacheMode === 'verify') {
      const fresh = await factory();
      const freshSerialized = stableJson(fresh);
      if (freshSerialized.length > 2 * 1024 * 1024) throw new Error(`Plugin '${plugin.name}' cache value exceeds 2 MiB.`);
      if (cached.status === 'invalid') throw new Error(`VX_PLUGIN_CACHE_MISMATCH: Plugin '${plugin.name}' persistent cache is invalid and cannot be trusted during verification.`);
      if (cached.status === 'valid' && !constantTextEqual(cached.serialized, freshSerialized)) throw new Error(`VX_PLUGIN_CACHE_MISMATCH: Plugin '${plugin.name}' persistent cache diverges from fresh deterministic computation.`);
      return fresh;
    }
    if (cached.status === 'valid') return cached.value as T;
    const value = await factory(); const serialized = stableJson(value);
    if (serialized.length > 2 * 1024 * 1024) throw new Error(`Plugin '${plugin.name}' cache value exceeds 2 MiB.`);
    mkdirSync(dirname(path), { recursive: true }); assertNoSymlinkAncestors(canonicalRoot(this.root), path); writeFileSync(path, `${serialized}
`, { encoding: 'utf8', mode: 0o600 }); return value;
  }
  private cachePath(scoped: string): string {
    const root = canonicalRoot(this.root); const cacheRoot = resolve(root, this.#policy.cacheDirectory); assertWithin(cacheRoot, root, 'Plugin cache directory must stay inside the project root.'); return resolve(cacheRoot, `${scoped}.json`);
  }
  private flushEmittedFiles(outDir: string): void {
    const projectRoot = canonicalRoot(this.root); const outputRoot = resolve(projectRoot, outDir); assertWithin(outputRoot, projectRoot, 'Plugin build output must stay inside the project root.');
    for (const emitted of this.#emitted.values()) {
      const relativePath = emitted.path;
      const target = resolve(outputRoot, relativePath); assertWithin(target, outputRoot, `Plugin output '${relativePath}' escapes the build directory.`); assertNoSymlinkAncestors(projectRoot, target);
      if (existsSync(target) && lstatSync(target).isSymbolicLink()) throw new Error(`Plugin output '${relativePath}' targets a symbolic link.`);
      mkdirSync(dirname(target), { recursive: true }); writeFileSync(target, emitted.bytes, { mode: 0o644 });
    }
    this.#emitted.clear(); this.#emittedBytes = 0;
  }
  private verifyManifestSignature(manifest: PluginManifest): void {
    if (!manifest.signature && !manifest.signer && !manifest.signatureAlgorithm) return;
    if (!manifest.signature || !manifest.signer || !manifest.integrity || (manifest.signatureAlgorithm ?? 'ed25519') !== 'ed25519') throw new Error(`Plugin '${manifest.name}' has incomplete signature metadata.`);
    const publicKey = this.#policy.publicKeys && Object.prototype.hasOwnProperty.call(this.#policy.publicKeys, manifest.signer) ? this.#policy.publicKeys[manifest.signer] : undefined; if (!publicKey) throw new Error(`Plugin signer '${manifest.signer}' is not trusted.`);
    const signature = Buffer.from(manifest.signature, 'base64'); if (signature.length !== 64) throw new Error(`Plugin '${manifest.name}' signature has an invalid length.`);
    const valid = verify(null, new TextEncoder().encode(canonicalManifest(manifest)), createPublicKey(publicKey), signature); if (!valid) throw new Error(`Plugin '${manifest.name}' signature is invalid.`);
  }
  private requireCapability(capability: PluginCapability): void { const plugin = this.requireActive(); if (!plugin.capabilities.includes(capability)) throw new Error(`Plugin '${plugin.name}' did not declare capability '${capability}'.`); }
  private requireTrustedCapability(capability: PluginCapability): void { const plugin = this.requireActive(); if (PRIVILEGED_PLUGIN_CAPABILITIES.has(capability) && this.requireExecution() !== 'trusted') throw new Error(`VX_PLUGIN_PRIVILEGED_CAPABILITY: Sandboxed plugin '${plugin.name}' cannot use privileged capability '${capability}'.`); }
  private requirePermission(permission: PluginPermission): void { const plugin = this.requireActive(); if (!plugin.permissions.includes(permission)) throw new Error(`Plugin '${plugin.name}' did not declare permission '${permission}'.`); }
  /** The call this code is running in, until that call ends: a hook that outlives its timeout loses the API. */
  private activeCall(): ActivePluginCall | undefined { const call = this.#calls.getStore(); return call && !call.closed ? call : undefined; }
  private requireActive(): PluginManifest { const call = this.activeCall(); if (!call) throw new Error('Plugin API can only be used during setup or an active lifecycle hook.'); return call.manifest; }
  private requireGrant(): ResolvedPluginGrant { const call = this.activeCall(); if (!call) throw new Error('Plugin security grant is unavailable outside an active plugin call.'); return call.grant; }
  private requireExecution(): PluginExecutionMode { const call = this.activeCall(); if (!call) throw new Error('Plugin execution mode is unavailable outside an active plugin call.'); return call.execution; }
  private openCall(manifest: PluginManifest, grant: ResolvedPluginGrant, execution: PluginExecutionMode, source?: IsolatedIntegrationMetadata): ActivePluginCall {
    return { manifest, grant, execution, ...(source ? { source } : {}), closed: false };
  }
  private pushDiagnostic(diagnostic: PluginDiagnostic): void { if (this.diagnostics.length >= this.#policy.maxDiagnostics) throw new Error(`Plugin diagnostics exceed ${this.#policy.maxDiagnostics} entries.`); this.diagnostics.push(Object.freeze({ ...diagnostic })); }
  private async withTimeout<T>(promise: Promise<T>, timeoutMs: number, plugin: string, stage: string, controller?: AbortController): Promise<T> {
    const timeout = bounded(timeoutMs, 1, 120_000, `Plugin '${plugin}' timeout`); let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => { controller?.abort(new Error(`Plugin '${plugin}' ${stage} timed out.`)); reject(new Error(`Plugin '${plugin}' ${stage} timed out after ${timeout}ms.`)); }, timeout); });
    try { return await Promise.race([promise, deadline]); } finally { if (timer) clearTimeout(timer); }
  }
}

export function canonicalPluginManifest(manifest: PluginManifest): string { validatePluginManifest(manifest); return canonicalManifest(manifest); }

function safeProjectReadPath(value: string): string {
  if (!value || value.length > 4096 || value.includes('\0') || value.includes('\\') || value.startsWith('/') || value.split('/').includes('..')) throw new Error(`Unsafe plugin read path '${value}'.`);
  const normalized = value.replace(/^\.\//, ''); const segments = normalized.split('/');
  if (!hasCanonicalSegments(normalized)) throw new Error(`Unsafe plugin read path '${value}'.`);
  if (segments.some((segment) => SECRET_SEGMENTS.has(segment.toLowerCase())) || SECRET_FILES.test(segments.at(-1) ?? '')) throw new Error(`Plugin read path '${value}' targets protected project data.`);
  return normalized;
}

function validateServiceWorker(value: ServiceWorkerDescriptor): ServiceWorkerDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker descriptor must be an object.');
  if (value.src !== '/vx-service-worker.js') throw new TypeError("VX P2 service-worker src must be '/vx-service-worker.js' so executable worker code remains framework-owned.");
  if (typeof value.scope !== 'string' || !isSafeRootPath(value.scope) || !value.scope.endsWith('/')) throw new TypeError('VX service-worker scope must be a safe same-origin root-relative directory path.');
  if (value.type !== 'classic') throw new TypeError(`VX service-worker type '${String(value.type)}' is unsupported.`);
  if (!['none', 'imports', 'all'].includes(value.updateViaCache)) throw new TypeError(`VX service-worker updateViaCache '${String(value.updateViaCache)}' is unsupported.`);
  if (typeof value.revision !== 'string' || !/^sha256:[a-f0-9]{64}$/.test(value.revision)) throw new TypeError('VX service-worker revision must be a sha256 fingerprint.');
  const precache = value.precache === undefined ? undefined : validateServiceWorkerPrecache(value.precache);
  const runtimeCache = value.runtimeCache === undefined ? undefined : validateServiceWorkerRuntimeCache(value.runtimeCache);
  const offline = value.offline === undefined ? undefined : validateServiceWorkerOffline(value.offline);
  const updates = value.updates === undefined ? undefined : validateServiceWorkerUpdates(value.updates);
  const push = value.push === undefined ? undefined : validateServiceWorkerPush(value.push);
  const notifications = value.notifications === undefined ? undefined : validateServiceWorkerNotifications(value.notifications);
  const background = value.background === undefined ? undefined : validateServiceWorkerBackground(value.background);
  return Object.freeze({ src: value.src, scope: value.scope, type: 'classic', updateViaCache: value.updateViaCache, revision: value.revision, ...(precache ? { precache } : {}), ...(runtimeCache ? { runtimeCache } : {}), ...(offline ? { offline } : {}), ...(updates ? { updates } : {}), ...(push ? { push } : {}), ...(notifications ? { notifications } : {}), ...(background ? { background } : {}) });
}

function validateServiceWorkerPush(value: NonNullable<ServiceWorkerDescriptor['push']>): NonNullable<ServiceWorkerDescriptor['push']> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.mode !== 'user-visible') throw new TypeError('VX service-worker push.mode must be user-visible.');
  return Object.freeze({ mode: 'user-visible' as const });
}

function validateServiceWorkerNotifications(value: NonNullable<ServiceWorkerDescriptor['notifications']>): NonNullable<ServiceWorkerDescriptor['notifications']> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Number.isSafeInteger(value.maxPushPayloadBytes) || value.maxPushPayloadBytes < 1024 || value.maxPushPayloadBytes > 64 * 1024) throw new TypeError('VX service-worker notifications.maxPushPayloadBytes is outside the supported range.');
  return Object.freeze({ maxPushPayloadBytes: value.maxPushPayloadBytes });
}

function validateServiceWorkerBackground(value: NonNullable<ServiceWorkerDescriptor['background']>): NonNullable<ServiceWorkerDescriptor['background']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker background policy must be an object.');
  const capability = (candidate: { fallback: 'foreground' } | undefined, label: string): Readonly<{ fallback: 'foreground' }> | undefined => {
    if (candidate === undefined) return undefined;
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate) || candidate.fallback !== 'foreground') throw new TypeError(`VX service-worker ${label}.fallback must be foreground.`);
    return Object.freeze({ fallback: 'foreground' as const });
  };
  const sync = capability(value.sync, 'background.sync');
  const periodicSync = capability(value.periodicSync, 'background.periodicSync');
  if (!sync && !periodicSync) throw new TypeError('VX service-worker background policy must enable sync and/or periodicSync.');
  return Object.freeze({ ...(sync ? { sync } : {}), ...(periodicSync ? { periodicSync } : {}) });
}

function validateServiceWorkerPrecache(value: NonNullable<ServiceWorkerDescriptor['precache']>): NonNullable<ServiceWorkerDescriptor['precache']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker precache policy must be an object.');
  if (value.strategy !== 'critical') throw new TypeError(`VX service-worker precache strategy '${String(value.strategy)}' is unsupported.`);
  if (!Array.isArray(value.additionalAssets) || value.additionalAssets.length > 256) throw new TypeError('VX service-worker precache additionalAssets must be an array with at most 256 entries.');
  const additionalAssets = Object.freeze([...new Set(value.additionalAssets.map((entry) => {
    if (typeof entry !== 'string' || !isSafeRootPath(entry) || entry.includes('?') || entry.includes('#')) throw new TypeError(`VX service-worker precache asset '${String(entry)}' must be an exact same-origin root-relative path.`);
    return entry;
  }))].sort());
  for (const [field, candidate, min, max] of [
    ['maxEntries', value.maxEntries, 1, 4096],
    ['maxBytes', value.maxBytes, 1024, 512 * 1024 * 1024],
    ['maxAssetBytes', value.maxAssetBytes, 1, 128 * 1024 * 1024]
  ] as const) if (!Number.isSafeInteger(candidate) || candidate < min || candidate > max) throw new TypeError(`VX service-worker precache.${field} is outside the supported range.`);
  if (value.maxAssetBytes > value.maxBytes) throw new TypeError('VX service-worker precache.maxAssetBytes cannot exceed maxBytes.');
  return Object.freeze({ strategy: 'critical', additionalAssets, maxEntries: value.maxEntries, maxBytes: value.maxBytes, maxAssetBytes: value.maxAssetBytes });
}


function validateServiceWorkerRuntimeCache(value: NonNullable<ServiceWorkerDescriptor['runtimeCache']>): NonNullable<ServiceWorkerDescriptor['runtimeCache']> {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Array.isArray(value.rules) || value.rules.length < 1 || value.rules.length > 5) throw new TypeError('VX service-worker runtimeCache.rules must contain between 1 and 5 rules.');
  const resources = new Set(['image', 'font', 'style', 'script', 'media']);
  const strategies = new Set(['network-only', 'cache-only', 'cache-first', 'network-first', 'stale-while-revalidate']);
  const seen = new Set<string>();
  const rules = value.rules.map((rule) => {
    if (!rule || typeof rule !== 'object' || Array.isArray(rule) || !resources.has(rule.resource) || !strategies.has(rule.strategy)) throw new TypeError('VX service-worker runtimeCache contains an invalid rule.');
    if (seen.has(rule.resource)) throw new TypeError(`VX service-worker runtimeCache contains duplicate resource '${rule.resource}'.`);
    seen.add(rule.resource);
    for (const [field, candidate, min, max] of [
      ['maxEntries', rule.maxEntries, 1, 4096],
      ['maxBytes', rule.maxBytes, 1024, 512 * 1024 * 1024],
      ['maxResponseBytes', rule.maxResponseBytes, 1, 128 * 1024 * 1024],
      ['maxAgeSeconds', rule.maxAgeSeconds, 1, 365 * 24 * 60 * 60]
    ] as const) if (!Number.isSafeInteger(candidate) || candidate < min || candidate > max) throw new TypeError(`VX service-worker runtimeCache.${field} is outside the supported range.`);
    if (rule.maxResponseBytes > rule.maxBytes) throw new TypeError('VX service-worker runtimeCache.maxResponseBytes cannot exceed maxBytes.');
    if (rule.strategy === 'network-first') {
      const timeout = rule.networkTimeoutMs ?? 3000;
      if (!Number.isSafeInteger(timeout) || timeout < 50 || timeout > 60_000) throw new TypeError('VX service-worker runtimeCache.networkTimeoutMs is outside the supported range.');
      return Object.freeze({ ...rule, networkTimeoutMs: timeout });
    }
    if (rule.networkTimeoutMs !== undefined) throw new TypeError("VX service-worker runtimeCache.networkTimeoutMs is only valid with strategy 'network-first'.");
    return Object.freeze({ ...rule });
  }).sort((a, b) => a.resource.localeCompare(b.resource));
  return Object.freeze({ rules: Object.freeze(rules) });
}


function validateServiceWorkerUpdates(value: NonNullable<ServiceWorkerDescriptor['updates']>): NonNullable<ServiceWorkerDescriptor['updates']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker updates policy must be an object.');
  if (!['prompt', 'on-reload', 'automatic-safe', 'manual'].includes(value.strategy)) throw new TypeError(`VX service-worker update strategy '${String(value.strategy)}' is unsupported.`);
  if (!Number.isSafeInteger(value.coordinationTimeoutMs) || value.coordinationTimeoutMs < 250 || value.coordinationTimeoutMs > 10_000) throw new TypeError('VX service-worker updates.coordinationTimeoutMs is outside the supported range.');
  return Object.freeze({ strategy: value.strategy, coordinationTimeoutMs: value.coordinationTimeoutMs });
}

function validateServiceWorkerOffline(value: NonNullable<ServiceWorkerDescriptor['offline']>): NonNullable<ServiceWorkerDescriptor['offline']> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX service-worker offline policy must be an object.');
  if (typeof value.fallback !== 'string' || !isSafeRootPath(value.fallback) || value.fallback.includes('?') || value.fallback.includes('#')) throw new TypeError('VX service-worker offline.fallback must be an exact same-origin root-relative route.');
  if (value.strategy !== 'network-first') throw new TypeError(`VX service-worker offline strategy '${String(value.strategy)}' is unsupported.`);
  if (!Number.isSafeInteger(value.networkTimeoutMs) || value.networkTimeoutMs < 100 || value.networkTimeoutMs > 60_000) throw new TypeError('VX service-worker offline.networkTimeoutMs is outside the supported range.');
  let documents: NonNullable<ServiceWorkerDescriptor['offline']>['documents'] = false;
  if (value.documents !== false) {
    const input = value.documents;
    for (const [field, candidate, min, max] of [
      ['maxEntries', input.maxEntries, 1, 256],
      ['maxBytes', input.maxBytes, 1024, 128 * 1024 * 1024],
      ['maxDocumentBytes', input.maxDocumentBytes, 1024, 16 * 1024 * 1024],
      ['maxAgeSeconds', input.maxAgeSeconds, 1, 30 * 24 * 60 * 60]
    ] as const) if (!Number.isSafeInteger(candidate) || candidate < min || candidate > max) throw new TypeError(`VX service-worker offline.documents.${field} is outside the supported range.`);
    if (input.maxDocumentBytes > input.maxBytes) throw new TypeError('VX service-worker offline.documents.maxDocumentBytes cannot exceed maxBytes.');
    documents = Object.freeze({ ...input });
  }
  return Object.freeze({ fallback: value.fallback, strategy: 'network-first', networkTimeoutMs: value.networkTimeoutMs, documents });
}

function isSafeRootPath(value: string): boolean {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\') || value.includes('\0') || /[\r\n#]/.test(value)) return false;
  return !value.split('?', 1)[0]!.split('/').some((segment) => segment === '..');
}

function validateDocumentLink(value: DocumentLinkDescriptor): DocumentLinkDescriptor {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX document link must be an object.');
  if (value.rel !== 'manifest') throw new TypeError(`VX document link relation '${String(value.rel)}' is not supported.`);
  if (typeof value.href !== 'string' || !/^\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]+$/.test(value.href) || value.href.includes('..') || value.href.includes('//')) {
    throw new TypeError(`VX document link href '${String(value.href)}' must be a safe root-relative path without query or fragment.`);
  }
  if (value.crossOrigin !== undefined && value.crossOrigin !== 'anonymous' && value.crossOrigin !== 'use-credentials') throw new TypeError('VX document link crossOrigin is invalid.');
  return Object.freeze({ rel: value.rel, href: value.href, ...(value.crossOrigin ? { crossOrigin: value.crossOrigin } : {}) });
}

function canonicalManifest(manifest: PluginManifest): string {
  const { signature: _signature, ...unsigned } = manifest;
  return JSON.stringify(sort({ ...unsigned, capabilities: [...manifest.capabilities].sort(), permissions: [...manifest.permissions].sort(), signatureAlgorithm: manifest.signatureAlgorithm ?? (manifest.signer ? 'ed25519' : undefined) }));
}
function freezeManifest(manifest: PluginManifest): PluginManifest { return Object.freeze({ ...manifest, ...(manifest.requires ? { requires: Object.freeze({ ...manifest.requires }) } : {}), capabilities: Object.freeze([...manifest.capabilities]), permissions: Object.freeze([...manifest.permissions]) }); }
type HostPluginCacheSnapshot =
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'valid'; value: unknown; serialized: string };

function readHostPluginCache(path: string): HostPluginCacheSnapshot {
  if (!existsSync(path)) return { status: 'missing' };
  try {
    const stats = lstatSync(path);
    if (stats.isSymbolicLink() || !stats.isFile() || stats.size > 2 * 1024 * 1024) return { status: 'invalid' };
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return { status: 'valid', value, serialized: stableJson(value) };
  } catch { return { status: 'invalid' }; }
}

function constantTextEqual(left: string, right: string): boolean {
  const a = Buffer.from(left, 'utf8'); const b = Buffer.from(right, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

function cacheKey(plugin: PluginManifest, key: string): string { return createHash('sha256').update(`${plugin.name}\0${plugin.version}\0${plugin.cacheVersion ?? '1'}\0${plugin.integrity ?? 'unsigned'}\0${key}`).digest('hex'); }
function stableJson(value: unknown): string { return JSON.stringify(sortSerializable(value)); }
function sortSerializable(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new TypeError('Plugin cache values cannot contain non-finite numbers.'); return value; }
  if (Array.isArray(value)) return value.map((item) => sortSerializable(item, seen));
  if (!value || typeof value !== 'object' || value instanceof Uint8Array) throw new TypeError('Plugin cache values must be JSON-serializable.');
  if (seen.has(value)) throw new TypeError('Plugin cache values cannot contain cycles.'); seen.add(value);
  const output = Object.fromEntries(Object.keys(value as Record<string, unknown>).sort().map((key) => [key, sortSerializable((value as Record<string, unknown>)[key], seen)])); seen.delete(value); return output;
}
function freezeSerializable<T extends Readonly<Record<string, unknown>>>(value: T): T { return Object.freeze(sortSerializable(value) as T); }
function sort(value: unknown): unknown { if (Array.isArray(value)) return value.map(sort); if (!value || typeof value !== 'object') return value; const record = value as Record<string, unknown>; return Object.fromEntries(Object.keys(record).sort().filter((key) => record[key] !== undefined).map((key) => [key, sort(record[key])])); }
function safeRelativePath(value: string): string { const normalized = value.replaceAll('\\', '/').replace(/^\.\//, ''); if (!normalized || normalized.length > 4096 || normalized.startsWith('/') || /[\0\r\n]/.test(normalized) || !hasCanonicalSegments(normalized)) throw new Error(`Unsafe plugin output path '${value}'.`); return normalized; }
/**
 * A path is accepted only in the one spelling the file system will use for it: no empty, `.` or `..` segment, no
 * Windows stream or device syntax (`name::$DATA`) and no trailing dot or space, which Windows strips. Otherwise a
 * checked name and the file actually opened could differ.
 */
function hasCanonicalSegments(path: string): boolean { return path.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..' && !/[:*?"<>|]/.test(segment) && !/[. ]$/.test(segment)); }
function safeIdentifier(value: string, label: string): string { const normalized = value.trim(); if (!normalized || normalized.length > 512 || /[\0\r\n]/.test(normalized)) throw new TypeError(`${label} identifier is invalid.`); return normalized; }
function safeOperationIdentifier(value: string, label: string): string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 2048 || /[\0\r\n\\]/.test(value)) throw new TypeError(`${label} identifier is invalid.`);
  const hash = value.indexOf('#'); const module = hash < 0 ? value : value.slice(0, hash); const exportName = hash < 0 ? 'default' : value.slice(hash + 1);
  if (!module || /^(?:https?|data|node|file):/i.test(module) || module.startsWith('/') || module.split('/').includes('..')) throw new TypeError(`${label} module '${module}' is unsafe.`);
  if (!(module.startsWith('./') || /^(?:@[a-z0-9._-]+\/[a-z0-9._-]+|[a-z0-9][a-z0-9._-]*)(?:\/[A-Za-z0-9._/-]+)?$/i.test(module))) throw new TypeError(`${label} module '${module}' must be project-relative or an installed package.`);
  if (exportName !== 'default' && !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(exportName)) throw new TypeError(`${label} export '${exportName}' is invalid.`);
  return `${module}#${exportName}`;
}
function safeModuleSpecifier(value: string): boolean { return Boolean(value) && value.length <= 2048 && !/[\0\r\n\\]/.test(value) && !/^(?:https?|data|file):/.test(value); }
function validateDiagnostic(value: Omit<PluginDiagnostic, 'plugin'>): void { if (!/^[A-Z][A-Z0-9_]{2,127}$/.test(value.code) || !value.message.trim() || value.message.length > 4096 || /[\0]/.test(value.message) || (value.suggestion !== undefined && (!value.suggestion.trim() || value.suggestion.length > 4096))) throw new TypeError('Plugin diagnostic is invalid.'); }
function canonicalRoot(root: string): string { const resolved = resolve(root); return existsSync(resolved) ? realpathSync(resolved) : resolved; }
function assertWithin(path: string, root: string, error: string): void { if (path !== root && !path.startsWith(`${root}${sep}`)) throw new Error(error); }
function assertNoSymlinkAncestors(root: string, target: string): void { let current = target; const paths: string[] = []; while (current !== root) { paths.push(current); const parent = dirname(current); if (parent === current || !parent.startsWith(root)) break; current = parent; } for (const path of paths.reverse()) if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw new Error(`Plugin path contains symbolic link '${path}'.`); }
function bounded(value: number, min: number, max: number, label: string): number { if (!Number.isSafeInteger(value) || value < min || value > max) throw new TypeError(`${label} must be between ${min} and ${max}.`); return value; }
function equal(left: Uint8Array, right: Uint8Array): boolean { return left.length === right.length && timingSafeEqual(Buffer.from(left), Buffer.from(right)); }
function constantEqual(left: string, right: string): boolean { const a = Buffer.from(left); const b = Buffer.from(right); return a.length === b.length && timingSafeEqual(a, b); }
function message(value: unknown): string { return value instanceof Error ? value.message : String(value); }
