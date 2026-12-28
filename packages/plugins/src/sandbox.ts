import { AsyncLocalStorage } from 'node:async_hooks';
import { fork, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, existsSync, fstatSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { DesignComponentMappingIR, DesignSystemIR, DocumentLinkDescriptor, ServiceWorkerDescriptor, Integration, IntegrationContext, PluginDiagnostic, PluginHookContext, PluginHookName, PluginManifest } from '@vx-foundation/types';
import { markIsolatedIntegration, type IsolatedIntegrationMetadata } from './isolation.js';
import { snapshotPluginSource } from './source-integrity.js';
import { resolvePluginCacheMode, type PluginCacheMode } from './cache-mode.js';

export interface IsolatedPluginOptions {
  root: string;
  timeoutMs?: number;
  allowLocalPlugins?: boolean;
  allowWorkspacePlugins?: boolean;
  maxOperationsPerCall?: number;
  maxIpcBytes?: number;
  cacheMode?: PluginCacheMode;
  beforeExecute?: (info: { manifest?: PluginManifest; source: IsolatedIntegrationMetadata }) => void;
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
interface SandboxResult { operations: Operation[]; hooks?: PluginHookName[]; }
interface PendingRequest { resolve(value: SandboxResult): void; reject(error: Error): void; }

const HOOK_NAMES: ReadonlySet<string> = new Set(['configResolved', 'devServerStart', 'buildStart', 'buildEnd', 'close']);
const DEFAULT_MAX_OPERATIONS = 512;
const DEFAULT_MAX_IPC_BYTES = 8 * 1024 * 1024;
const MAX_EMIT_OPERATION_BYTES = 8 * 1024 * 1024;

export async function loadIsolatedIntegration(
  moduleSpecifier: string,
  pluginOptions: Record<string, unknown> | undefined,
  options: IsolatedPluginOptions
): Promise<Integration> {
  validatePluginOptions(pluginOptions);
  const sandbox = await PluginSandbox.create(moduleSpecifier, pluginOptions, options);
  const integration: Integration = {
    name: sandbox.name,
    manifest: sandbox.manifest,
    async setup(context) {
      const setup = await sandbox.request('setup', undefined, undefined, context);
      applyOperations(context, setup.operations);
      for (const name of setup.hooks ?? []) {
        context.registerHook(name, async (hookContext) => {
          const result = await sandbox.request('hook', name, serializableHookContext(hookContext), context);
          applyOperations(context, result.operations);
          if (name === 'close') await sandbox.dispose();
        });
      }
    },
    dispose: () => sandbox.dispose()
  };
  return markIsolatedIntegration(integration, {
    sandbox: 'process',
    sourceIntegrity: sandbox.sourceIntegrity,
    moduleSpecifier: sandbox.sourceSpecifier,
    ...(sandbox.packageName ? { packageName: sandbox.packageName } : {}),
    ...(sandbox.packageVersion ? { packageVersion: sandbox.packageVersion } : {}),
    local: sandbox.local,
    sourceKind: sandbox.sourceKind,
    detachedManifest: sandbox.detachedManifest
  });
}

class PluginSandbox {
  readonly #child: ChildProcess;
  readonly #timeoutMs: number;
  readonly #maxOperations: number;
  readonly #maxIpcBytes: number;
  readonly #pending = new Map<number, PendingRequest>();
  readonly #activeContexts = new Map<number, { readonly context: IntegrationContext; readonly run: <T>(callback: () => T) => T }>();
  readonly #cacheVerificationSnapshots = new Map<string, PluginCacheSnapshot>();
  readonly #mediatedRequestCounts = new Map<number, number>();
  #sequence = 0;
  #disposed = false;

  private constructor(
    child: ChildProcess,
    timeoutMs: number,
    maxOperations: number,
    maxIpcBytes: number,
    readonly name: string,
    readonly manifest: PluginManifest,
    readonly sourceIntegrity: string,
    readonly sourceSpecifier: string,
    readonly packageName: string | undefined,
    readonly packageVersion: string | undefined,
    readonly local: boolean,
    readonly sourceKind: 'package' | 'workspace' | 'local',
    readonly detachedManifest: boolean,
    readonly root: string,
    readonly cacheMode: PluginCacheMode,
    readonly integrityControlDirectory: string
  ) {
    this.#child = child;
    this.#timeoutMs = timeoutMs;
    this.#maxOperations = maxOperations;
    this.#maxIpcBytes = maxIpcBytes;
    child.on('message', (message) => this.receive(message));
    child.on('error', (error) => this.rejectAll(error instanceof Error ? error : new Error(String(error))));
    child.on('exit', (code, signal) => {
      if (this.#disposed) return;
      const suffix = signal ? ` signal ${signal}` : ` code ${String(code)}`;
      this.rejectAll(new Error(`VX plugin process sandbox '${this.name}' exited with${suffix}.`));
    });
  }

  static async create(moduleSpecifier: string, pluginOptions: Record<string, unknown> | undefined, options: IsolatedPluginOptions): Promise<PluginSandbox> {
    const projectRoot = realpathSync(resolve(options.root));
    const timeoutMs = validTimeout(options.timeoutMs ?? 10_000, 'Plugin sandbox');
    const maxOperations = boundedInteger(options.maxOperationsPerCall ?? DEFAULT_MAX_OPERATIONS, 1, 4096, 'Plugin sandbox maxOperationsPerCall');
    const maxIpcBytes = boundedInteger(options.maxIpcBytes ?? DEFAULT_MAX_IPC_BYTES, 1024, 32 * 1024 * 1024, 'Plugin sandbox maxIpcBytes');
    const cacheMode = resolvePluginCacheMode(options.cacheMode);
    const sourceSpecifier = validateSourceSpecifier(moduleSpecifier);
    const resolvedModule = resolveModuleSpecifier(sourceSpecifier, projectRoot);
    const source = snapshotPluginSource(resolvedModule, projectRoot);
    const sourceKind = source.local ? (isProjectRelativeSpecifier(sourceSpecifier) ? 'local' : 'workspace') : 'package';
    if (sourceKind === 'local' && !options.allowLocalPlugins) throw new Error(`VX_PLUGIN_LOCAL_DISABLED: Local plugin source '${sourceSpecifier}' is blocked by project policy.`);
    if (sourceKind === 'workspace' && !options.allowWorkspacePlugins) throw new Error(`VX_PLUGIN_WORKSPACE_DISABLED: Workspace plugin source '${sourceSpecifier}' is blocked by project policy.`);

    const preflightSource: IsolatedIntegrationMetadata = {
      sandbox: 'process',
      sourceIntegrity: source.integrity,
      moduleSpecifier: sourceSpecifier,
      ...(source.packageName ? { packageName: source.packageName } : {}),
      ...(source.packageVersion ? { packageVersion: source.packageVersion } : {}),
      local: source.local,
      sourceKind,
      detachedManifest: Boolean(source.manifest)
    };
    options.beforeExecute?.({ ...(source.manifest ? { manifest: source.manifest } : {}), source: preflightSource });

    const childEntry = fileURLToPath(new URL('./sandbox-process.js', import.meta.url));
    const bootstrap = fileURLToPath(new URL('./sandbox-bootstrap.js', import.meta.url));
    const internalRoot = `${realpathSync(resolve(dirname(childEntry), '..'))}${sep}`;
    // The real path: the temporary folder is behind a symbolic link on macOS (/var -> /private/var), and the
    // read permission is granted for the real path, so the sandbox must be told that same path.
    const integrityControlDirectory = realpathSync(mkdtempSync(join(tmpdir(), 'vx-plugin-integrity-')));
    const integrityManifestPath = resolve(integrityControlDirectory, 'modules.json');
    writeFileSync(integrityManifestPath, JSON.stringify(source.moduleDigests), { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    const readable = uniqueRealPaths([internalRoot, integrityManifestPath, ...source.allowedRoots, ...source.allowedFiles]);
    const execArgv = [
      '--permission',
      '--allow-worker',
      '--disable-proto=throw',
      '--max-old-space-size=128',
      '--stack-size=4096',
      ...readable.map((path) => `--allow-fs-read=${path.replace(/[/\\]+$/, '')}`),
      '--import', pathToFileURL(bootstrap).href
    ];
    const child = fork(childEntry, [], {
      cwd: projectRoot,
      env: {
        NODE_ENV: process.env['NODE_ENV'] ?? 'production',
        VX_PLUGIN_INTERNAL_ROOT: internalRoot,
        VX_PLUGIN_ALLOWED_ROOTS: JSON.stringify(source.allowedRoots),
        VX_PLUGIN_ALLOWED_FILES: JSON.stringify(source.allowedFiles),
        VX_PLUGIN_INTEGRITY_MANIFEST: integrityManifestPath
      },
      execArgv,
      serialization: 'advanced',
      stdio: ['ignore', 'inherit', 'inherit', 'ipc']
    });

    const initId = 1;
    let ready: { name: string; manifest: PluginManifest };
    try {
      const readyPromise = waitForReady(child, initId, timeoutMs);
      child.send?.({
        type: 'initialize', id: initId,
        data: {
          moduleSpecifier: resolvedModule,
          root: projectRoot,
          sourceIntegrity: source.integrity,
          ...(source.manifest ? { declaredManifest: source.manifest } : {}),
          ...(pluginOptions ? { options: pluginOptions } : {}),
          maxOperationsPerCall: maxOperations,
          maxIpcBytes
        }
      });
      ready = await readyPromise;
    } catch (cause) {
      killChild(child);
      rmSync(integrityControlDirectory, { recursive: true, force: true });
      throw cause;
    }
    if (ready.manifest.integrity !== undefined && ready.manifest.integrity !== source.integrity) {
      killChild(child);
      rmSync(integrityControlDirectory, { recursive: true, force: true });
      throw new Error(`Plugin '${ready.name}' source integrity does not match its manifest.`);
    }
    if (ready.manifest.signature && !ready.manifest.integrity) {
      killChild(child);
      rmSync(integrityControlDirectory, { recursive: true, force: true });
      throw new Error(`Signed plugin '${ready.name}' must declare source integrity.`);
    }
    const effectiveTimeout = validTimeout(Math.min(timeoutMs, ready.manifest.timeoutMs ?? timeoutMs), `Plugin '${ready.name}'`);
    return new PluginSandbox(child, effectiveTimeout, maxOperations, maxIpcBytes, ready.name, ready.manifest, source.integrity, sourceSpecifier, source.packageName, source.packageVersion, source.local, sourceKind, Boolean(source.manifest), projectRoot, cacheMode, integrityControlDirectory);
  }

  request(
    type: 'setup' | 'hook',
    name?: PluginHookName,
    context?: Omit<PluginHookContext, 'signal'>,
    hostContext?: IntegrationContext
  ): Promise<SandboxResult> {
    if (this.#disposed) throw new Error(`VX plugin sandbox '${this.name}' is closed.`);
    const id = ++this.#sequence + 1;
    // The plugin's mediated requests arrive later as messages: they run in the context of the host call that started them.
    if (hostContext) this.#activeContexts.set(id, { context: hostContext, run: AsyncLocalStorage.snapshot() });
    this.#mediatedRequestCounts.set(id, 0);
    const result = new Promise<SandboxResult>((resolveRequest, reject) => this.#pending.set(id, { resolve: resolveRequest, reject }));
    this.#child.send?.({ type, id, ...(name ? { name } : {}), ...(context ? { context } : {}) });
    return withTimeout(result, this.#timeoutMs, () => killChild(this.#child), `Plugin '${this.name}' ${type}`)
      .finally(() => { this.#activeContexts.delete(id); this.#mediatedRequestCounts.delete(id); });
  }

  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    const id = ++this.#sequence + 1;
    const result = new Promise<SandboxResult>((resolveRequest, reject) => this.#pending.set(id, { resolve: resolveRequest, reject }));
    this.#child.send?.({ type: 'dispose', id });
    try { await withTimeout(result, this.#timeoutMs, () => killChild(this.#child), `Plugin '${this.name}' dispose`); }
    finally {
      killChild(this.#child);
      this.rejectAll(new Error(`VX plugin sandbox '${this.name}' was disposed.`));
      this.#activeContexts.clear();
    }
  }

  private receive(message: unknown): void {
    if (!record(message)) return;
    if (message['type'] === 'request' && typeof message['id'] === 'number' && typeof message['callId'] === 'number') {
      if (ipcByteLength(message) > this.#maxIpcBytes) { this.respond(message['id'], undefined, `Plugin mediated request exceeds ${this.#maxIpcBytes} bytes.`); return; }
      void this.handleRequest(message);
      return;
    }
    if (message['type'] === 'fatal') {
      this.rejectAll(new Error(typeof message['error'] === 'string' ? message['error'] : `Plugin '${this.name}' sandbox failed.`));
      return;
    }
    if (message['type'] !== 'result' || typeof message['id'] !== 'number') return;
    const waiter = this.#pending.get(message['id']);
    if (!waiter) return;
    this.#pending.delete(message['id']);
    if (typeof message['error'] === 'string') { waiter.reject(new Error(message['error'])); return; }
    try { waiter.resolve(validateSandboxResult(message, this.#maxOperations, this.#maxIpcBytes)); }
    catch (cause) { waiter.reject(cause instanceof Error ? cause : new Error(String(cause))); }
  }

  private handleRequest(message: Record<string, unknown>): Promise<void> {
    const active = this.#activeContexts.get(message['callId'] as number);
    return active ? active.run(() => this.handleMediatedRequest(message)) : this.handleMediatedRequest(message);
  }

  private async handleMediatedRequest(message: Record<string, unknown>): Promise<void> {
    const id = message['id'] as number;
    try {
      if (!record(message['value'])) throw new Error('Unsupported plugin sandbox request payload.');
      const callId = message['callId'] as number;
      const hostContext = this.#activeContexts.get(callId)?.context;
      if (!hostContext) throw new Error('VX_PLUGIN_IPC_CALL_ID_INVALID: mediated request is not associated with an active host call.');
      const count = (this.#mediatedRequestCounts.get(callId) ?? 0) + 1;
      if (count > this.#maxOperations * 4) throw new Error(`VX_PLUGIN_MEDIATED_REQUEST_BUDGET: plugin exceeded ${this.#maxOperations * 4} mediated requests in one host call.`);
      this.#mediatedRequestCounts.set(callId, count);
      if (message['method'] === 'read-project-file' && typeof message['value']['relativePath'] === 'string') {
        const value = await hostContext.readProjectFile(message['value']['relativePath']);
        this.respond(id, value);
        return;
      }
      if (message['method'] === 'cache-get' && typeof message['value']['key'] === 'string') {
        if (!this.manifest.deterministic) throw new Error(`VX_PLUGIN_CACHE_NONDETERMINISTIC: Plugin '${this.manifest.name}' is not deterministic and cannot access persistent cache.`);
        const key = message['value']['key'];
        if (this.cacheMode === 'normal') {
          const snapshot = readPluginCache(this.root, this.manifest, this.sourceIntegrity, key);
          if (snapshot.status === 'invalid') throw new Error(`VX_PLUGIN_CACHE_INVALID: Plugin '${this.manifest.name}' persistent cache is invalid.`);
          this.respond(id, publicPluginCacheResult(snapshot));
        }
        else {
          if (this.cacheMode === 'verify') this.#cacheVerificationSnapshots.set(key, readPluginCache(this.root, this.manifest, this.sourceIntegrity, key));
          this.respond(id, { hit: false });
        }
        return;
      }
      if (message['method'] === 'cache-set' && typeof message['value']['key'] === 'string') {
        if (!this.manifest.deterministic) throw new Error(`VX_PLUGIN_CACHE_NONDETERMINISTIC: Plugin '${this.manifest.name}' is not deterministic and cannot write persistent cache.`);
        const key = message['value']['key'];
        if (this.cacheMode === 'normal') writePluginCache(this.root, this.manifest, this.sourceIntegrity, key, message['value']['value']);
        else if (this.cacheMode === 'verify') this.verifyFreshCacheValue(key, message['value']['value']);
        this.respond(id, true);
        return;
      }
      throw new Error('Unsupported plugin sandbox request.');
    } catch (cause) { this.respond(id, undefined, cause instanceof Error ? cause.message : String(cause)); }
  }


  private verifyFreshCacheValue(key: string, value: unknown): void {
    const cached = this.#cacheVerificationSnapshots.get(key) ?? readPluginCache(this.root, this.manifest, this.sourceIntegrity, key);
    this.#cacheVerificationSnapshots.delete(key);
    const freshSerialized = serializePluginCacheValue(this.manifest, value);
    if (cached.status === 'invalid') throw new Error(`VX_PLUGIN_CACHE_MISMATCH: Plugin '${this.manifest.name}' persistent cache is invalid and cannot be trusted during verification.`);
    if (cached.status === 'valid' && cached.serialized !== freshSerialized) throw new Error(`VX_PLUGIN_CACHE_MISMATCH: Plugin '${this.manifest.name}' persistent cache diverges from fresh deterministic computation.`);
  }

  private respond(id: number, value?: unknown, error?: string): void {
    this.#child.send?.({ type: 'response', id, ...(error ? { error } : { value }) });
  }
  private rejectAll(error: Error): void {
    rmSync(this.integrityControlDirectory, { recursive: true, force: true });
    for (const waiter of this.#pending.values()) waiter.reject(error);
    this.#pending.clear();
  }
}

function validateSandboxResult(message: Record<string, unknown>, maxOperations: number, maxIpcBytes: number): SandboxResult {
  if (!Array.isArray(message['operations'])) throw new TypeError('VX plugin sandbox returned invalid operations.');
  if (message['operations'].length > maxOperations) throw new Error(`VX plugin sandbox returned more than ${maxOperations} operations.`);
  const operations = message['operations'].map(validateOperation);
  let hooks: PluginHookName[] | undefined;
  if (message['hooks'] !== undefined) {
    if (!Array.isArray(message['hooks']) || message['hooks'].length > HOOK_NAMES.size) throw new TypeError('VX plugin sandbox returned invalid lifecycle hooks.');
    hooks = message['hooks'].map((value) => {
      if (typeof value !== 'string' || !HOOK_NAMES.has(value)) throw new TypeError(`VX plugin sandbox returned unknown hook '${String(value)}'.`);
      return value as PluginHookName;
    });
    if (new Set(hooks).size !== hooks.length) throw new Error('VX plugin sandbox returned duplicate lifecycle hooks.');
  }
  const result: SandboxResult = { operations, ...(hooks ? { hooks } : {}) };
  if (ipcByteLength(result) > maxIpcBytes) throw new Error(`VX plugin sandbox response exceeds ${maxIpcBytes} bytes.`);
  return result;
}

function validateOperation(value: unknown): Operation {
  if (!record(value) || typeof value['kind'] !== 'string') throw new TypeError('VX plugin sandbox returned malformed operation.');
  const kind = value['kind'];
  if (kind === 'route-middleware' || kind === 'view-transform') {
    if (typeof value['identifier'] !== 'string' || value['identifier'].length > 4096) throw new TypeError(`VX plugin sandbox returned invalid ${kind} operation.`);
    return { kind, identifier: value['identifier'] };
  }
  if (kind === 'adapter') {
    if (!record(value['adapter']) || typeof value['adapter']['name'] !== 'string' || typeof value['adapter']['module'] !== 'string' || value['adapter']['name'].length > 256 || value['adapter']['module'].length > 4096) throw new TypeError('VX plugin sandbox returned invalid adapter operation.');
    return { kind, adapter: { name: value['adapter']['name'], module: value['adapter']['module'] } };
  }
  if (kind === 'diagnostic') {
    const diagnostic = value['diagnostic'];
    if (!record(diagnostic) || typeof diagnostic['code'] !== 'string' || diagnostic['code'].length > 256 || !['error', 'warning', 'info'].includes(String(diagnostic['severity'])) || typeof diagnostic['message'] !== 'string' || diagnostic['message'].length > 65_536 || (diagnostic['suggestion'] !== undefined && (typeof diagnostic['suggestion'] !== 'string' || diagnostic['suggestion'].length > 65_536))) throw new TypeError('VX plugin sandbox returned invalid diagnostic operation.');
    return { kind, diagnostic: { code: diagnostic['code'], severity: diagnostic['severity'] as 'error' | 'warning' | 'info', message: diagnostic['message'], ...(typeof diagnostic['suggestion'] === 'string' ? { suggestion: diagnostic['suggestion'] } : {}) } };
  }
  if (kind === 'emit-file') {
    const content = value['content'];
    if (typeof value['path'] !== 'string' || value['path'].length > 4096 || (typeof content !== 'string' && !(content instanceof Uint8Array))) throw new TypeError('VX plugin sandbox returned invalid emit-file operation.');
    const bytes = typeof content === 'string' ? Buffer.byteLength(content) : content.byteLength;
    if (bytes > MAX_EMIT_OPERATION_BYTES) throw new Error(`VX plugin emitted file exceeds ${MAX_EMIT_OPERATION_BYTES} bytes.`);
    return { kind, path: value['path'], content };
  }
  if (kind === 'document-link') {
    const link = value['link'];
    if (!record(link) || link['rel'] !== 'manifest' || typeof link['href'] !== 'string' || link['href'].length > 2048 || (link['crossOrigin'] !== undefined && link['crossOrigin'] !== 'anonymous' && link['crossOrigin'] !== 'use-credentials')) throw new TypeError('VX plugin sandbox returned invalid document-link operation.');
    return { kind, link: { rel: 'manifest', href: link['href'], ...(typeof link['crossOrigin'] === 'string' ? { crossOrigin: link['crossOrigin'] as 'anonymous' | 'use-credentials' } : {}) } };
  }
  if (kind === 'service-worker') {
    const worker = value['worker'];
    if (!record(worker) || typeof worker['src'] !== 'string' || typeof worker['scope'] !== 'string' || worker['type'] !== 'classic' || !['none','imports','all'].includes(String(worker['updateViaCache'])) || typeof worker['revision'] !== 'string' || (worker['precache'] !== undefined && !record(worker['precache'])) || (worker['runtimeCache'] !== undefined && !record(worker['runtimeCache'])) || (worker['offline'] !== undefined && !record(worker['offline']))) throw new TypeError('VX plugin sandbox returned invalid service-worker operation.');
    return { kind, worker: worker as unknown as ServiceWorkerDescriptor };
  }
  if (kind === 'design-system') {
    if (!record(value['system']) || !Array.isArray(value['mappings'])) throw new TypeError('VX plugin sandbox returned invalid design-system operation.');
    if (ipcByteLength({ system: value['system'], mappings: value['mappings'] }) > 4 * 1024 * 1024) throw new Error('VX plugin design-system publication exceeds 4 MiB.');
    return { kind, system: value['system'] as unknown as DesignSystemIR, mappings: value['mappings'] as unknown as readonly DesignComponentMappingIR[] };
  }
  throw new Error(`VX plugin sandbox returned unsupported operation '${kind}'.`);
}

function applyOperations(context: IntegrationContext, operations: readonly Operation[]): void {
  for (const operation of operations) {
    if (operation.kind === 'route-middleware') context.addRouteMiddleware(operation.identifier);
    else if (operation.kind === 'view-transform') context.transformView(operation.identifier);
    else if (operation.kind === 'adapter') context.registerAdapter(operation.adapter);
    else if (operation.kind === 'diagnostic') context.addDiagnostic(operation.diagnostic);
    else if (operation.kind === 'design-system') context.publishDesignSystem(operation.system, operation.mappings);
    else if (operation.kind === 'document-link') context.registerDocumentLink(operation.link);
    else if (operation.kind === 'service-worker') context.registerServiceWorker(operation.worker);
    else context.emitFile(operation.path, operation.content);
  }
}
function serializableHookContext(context: PluginHookContext): Omit<PluginHookContext, 'signal'> { const { signal: _signal, ...rest } = context; return rest; }

function isProjectRelativeSpecifier(value: string): boolean { return value.startsWith('./') || value.startsWith('../'); }

function validateSourceSpecifier(specifier: string): string {
  if (typeof specifier !== 'string' || !specifier || specifier.length > 2048 || /[\0\r\n\\]/.test(specifier) || specifier.startsWith('file:') || specifier.startsWith('/')) throw new Error(`Invalid plugin module specifier '${String(specifier)}'.`);
  if (specifier.startsWith('.')) {
    if (!specifier.startsWith('./') || specifier.split('/').includes('..')) throw new Error(`Local plugin source '${specifier}' must be a normalized project-relative path.`);
    return specifier;
  }
  if (!/^(?:@[a-z0-9._-]+\/[a-z0-9._-]+|[a-z0-9][a-z0-9._-]*)(?:\/[A-Za-z0-9._/-]+)?$/i.test(specifier) || specifier.split('/').includes('..')) throw new Error(`Invalid plugin package specifier '${specifier}'.`);
  return specifier;
}

function resolveModuleSpecifier(specifier: string, root: string): string {
  const projectRoot = realpathSync(root);
  if (specifier.startsWith('.')) {
    const target = resolve(projectRoot, specifier);
    if (target !== projectRoot && !target.startsWith(`${projectRoot}${sep}`)) throw new Error(`Plugin module '${specifier}' escapes the project root.`);
    if (!existsSync(target)) throw new Error(`Plugin module '${specifier}' does not exist.`);
    const stats = lstatSync(target);
    if (stats.isSymbolicLink() || !stats.isFile()) throw new Error(`Plugin module '${specifier}' must be a regular file.`);
    if (!/\.(?:mjs|js)$/.test(target)) throw new Error(`Plugin module '${specifier}' must be ESM JavaScript (.js or .mjs).`);
    return pathToFileURL(realpathSync(target)).href;
  }
  if (specifier === '@vx-foundation/plugins/sitemap') return new URL('./sitemap/index.js', import.meta.url).href;
  return pathToFileURL(resolveInstalledPlugin(specifier, projectRoot)).href;
}

function resolveInstalledPlugin(specifier: string, projectRoot: string): string {
  const packageName = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!;
  const subpath = specifier.slice(packageName.length).replace(/^\//, '');
  let directory = projectRoot;
  for (;;) {
    const candidate = resolve(directory, 'node_modules', ...packageName.split('/'));
    const manifestPath = resolve(candidate, 'package.json');
    if (existsSync(manifestPath)) {
      const packageRoot = realpathSync(candidate);
      const manifest = readJson(manifestPath);
      if (manifest['name'] !== packageName) throw new Error(`Plugin package '${packageName}' has mismatched metadata.`);
      const exported = pluginExportTarget(manifest['exports'], subpath ? `./${subpath}` : '.');
      if (exported === null) throw new Error(`Plugin package '${specifier}' explicitly blocks this export.`);
      const target = exported ?? (subpath ? `./${subpath}` : stringValue(manifest['module']) ?? stringValue(manifest['main']) ?? './index.js');
      if (!target.startsWith('./') || target.includes('\\') || target.split('/').includes('..')) throw new Error(`Plugin '${specifier}' exports an unsafe entrypoint.`);
      const entry = resolve(packageRoot, target);
      if (entry !== packageRoot && !entry.startsWith(`${packageRoot}${sep}`)) throw new Error(`Plugin '${specifier}' exports an unsafe entrypoint.`);
      for (const path of [entry, `${entry}.js`, `${entry}.mjs`, resolve(entry, 'index.js'), resolve(entry, 'index.mjs')]) {
        if (existsSync(path) && lstatSync(path).isFile() && !lstatSync(path).isSymbolicLink()) return realpathSync(path);
      }
      throw new Error(`Plugin '${specifier}' has no ESM JavaScript entrypoint.`);
    }
    const parent = resolve(directory, '..');
    if (parent === directory) break;
    directory = parent;
  }
  throw new Error(`Unable to resolve plugin package '${specifier}' from '${projectRoot}'.`);
}

function pluginExportTarget(exportsValue: unknown, subpath: string): string | null | undefined {
  if (exportsValue === null) return subpath === '.' ? null : undefined;
  if (typeof exportsValue === 'string') return subpath === '.' ? exportsValue : undefined;
  if (Array.isArray(exportsValue)) { for (const item of exportsValue) { const target = pluginExportTarget(item, subpath); if (target !== undefined) return target; } return undefined; }
  if (!record(exportsValue)) return undefined;
  const keys = Object.keys(exportsValue);
  const hasSubpaths = keys.some((key) => key.startsWith('.'));
  if (!hasSubpaths) return subpath === '.' ? pluginConditionTarget(exportsValue) : undefined;
  if (Object.prototype.hasOwnProperty.call(exportsValue, subpath)) return pluginConditionTarget(exportsValue[subpath]);
  for (const pattern of keys.filter((key) => key.includes('*')).sort((a, b) => b.length - a.length)) {
    const [prefix, suffix] = pattern.split('*');
    if (prefix === undefined || suffix === undefined || !subpath.startsWith(prefix) || !subpath.endsWith(suffix)) continue;
    const capture = subpath.slice(prefix.length, subpath.length - suffix.length);
    return pluginConditionTarget(exportsValue[pattern])?.replaceAll('*', capture);
  }
  return undefined;
}
function pluginConditionTarget(value: unknown): string | null | undefined {
  if (value === null) return null;
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) { for (const item of value) { const target = pluginConditionTarget(item); if (target !== undefined) return target; } return undefined; }
  if (!record(value)) return undefined;
  for (const condition of ['import', 'node', 'default']) { const target = pluginConditionTarget(value[condition]); if (target !== undefined) return target; }
  return undefined;
}
function readJson(path: string): Record<string, unknown> {
  const stats = statSync(path);
  if (!stats.isFile() || stats.size > 1024 * 1024) throw new Error(`Plugin manifest '${path}' is invalid.`);
  const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
  if (!record(value)) throw new Error(`Plugin manifest '${path}' must be an object.`);
  return value;
}
function stringValue(value: unknown): string | undefined { return typeof value === 'string' ? value : undefined; }

type PluginCacheSnapshot =
  | { status: 'missing' }
  | { status: 'invalid' }
  | { status: 'valid'; value: unknown; serialized: string };

function readPluginCache(root: string, manifest: PluginManifest, sourceIntegrity: string, key: string): PluginCacheSnapshot {
  const path = pluginCachePath(root, manifest, sourceIntegrity, key);
  assertNoSymlinkAncestors(realpathSync(root), path);
  if (!existsSync(path)) return { status: 'missing' };
  try {
    const stats = lstatSync(path);
    if (stats.isSymbolicLink() || !stats.isFile() || stats.size > 2 * 1024 * 1024) return { status: 'invalid' };
    const noFollow = typeof constants.O_NOFOLLOW === 'number' ? constants.O_NOFOLLOW : 0;
    const fd = openSync(path, constants.O_RDONLY | noFollow);
    try {
      const opened = fstatSync(fd);
      if (!opened.isFile() || opened.size > 2 * 1024 * 1024) return { status: 'invalid' };
      const value: unknown = JSON.parse(readFileSync(fd, 'utf8'));
      return { status: 'valid', value, serialized: serializePluginCacheValue(manifest, value) };
    } finally { closeSync(fd); }
  } catch { return { status: 'invalid' }; }
}
function publicPluginCacheResult(snapshot: PluginCacheSnapshot): { hit: boolean; value?: unknown } {
  return snapshot.status === 'valid' ? { hit: true, value: snapshot.value } : { hit: false };
}
function writePluginCache(root: string, manifest: PluginManifest, sourceIntegrity: string, key: string, value: unknown): void {
  const path = pluginCachePath(root, manifest, sourceIntegrity, key);
  const serialized = serializePluginCacheValue(manifest, value);
  mkdirSync(dirname(path), { recursive: true });
  assertNoSymlinkAncestors(realpathSync(root), path);
  if (existsSync(path)) {
    const existing = readPluginCache(root, manifest, sourceIntegrity, key);
    if (existing.status !== 'valid') throw new Error(`VX_PLUGIN_CACHE_INVALID: Plugin '${manifest.name}' persistent cache is invalid and will not be overwritten.`);
    if (existing.serialized !== serialized) throw new Error(`VX_PLUGIN_CACHE_MISMATCH: Plugin '${manifest.name}' attempted to replace deterministic cache content without a source/cache-version change.`);
    return;
  }
  const temporary = `${path}.${process.pid}.${createHash('sha256').update(`${Date.now()}-${Math.random()}`).digest('hex').slice(0, 16)}.tmp`;
  try {
    writeFileSync(temporary, `${serialized}
`, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    if (lstatSync(temporary).isSymbolicLink()) throw new Error('Plugin cache temporary file became a symlink.');
    renameSync(temporary, path);
  } finally { if (existsSync(temporary)) rmSync(temporary, { force: true }); }
}
function serializePluginCacheValue(manifest: PluginManifest, value: unknown): string {
  const serialized = JSON.stringify(sortSerializable(value));
  if (serialized.length > 2 * 1024 * 1024) throw new Error(`Plugin '${manifest.name}' cache value exceeds 2 MiB.`);
  return serialized;
}
function pluginCachePath(root: string, manifest: PluginManifest, sourceIntegrity: string, key: string): string {
  if (!key || key.length > 2048 || /[\0\r\n]/.test(key)) throw new Error('Plugin cache key is invalid.');
  const projectRoot = realpathSync(root);
  const digest = createHash('sha256').update(`${manifest.name}\0${manifest.version}\0${manifest.cacheVersion ?? '1'}\0${sourceIntegrity}\0${key}`).digest('hex');
  const cacheRoot = resolve(projectRoot, '.vx', 'cache', 'plugins');
  const path = resolve(cacheRoot, `${digest}.json`);
  if (path !== cacheRoot && !path.startsWith(`${cacheRoot}${sep}`)) throw new Error('Plugin cache path escaped its boundary.');
  return path;
}
function assertNoSymlinkAncestors(root: string, target: string): void {
  let current = target;
  const paths: string[] = [];
  while (current !== root) {
    paths.push(current);
    const parent = dirname(current);
    if (parent === current || !parent.startsWith(root)) break;
    current = parent;
  }
  for (const path of paths.reverse()) if (existsSync(path) && lstatSync(path).isSymbolicLink()) throw new Error(`Plugin cache path contains symbolic link '${path}'.`);
}

function sortSerializable(value: unknown, seen = new WeakSet<object>()): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') { if (!Number.isFinite(value)) throw new TypeError('Plugin cache cannot store non-finite numbers.'); return value; }
  if (Array.isArray(value)) return value.map((item) => sortSerializable(item, seen));
  if (!value || typeof value !== 'object') throw new TypeError('Plugin cache values must be JSON-serializable.');
  if (seen.has(value)) throw new TypeError('Plugin cache values cannot contain cycles.');
  seen.add(value);
  const recordValue = value as Record<string, unknown>;
  const output = Object.fromEntries(Object.keys(recordValue).sort().map((key) => [key, sortSerializable(recordValue[key], seen)]));
  seen.delete(value);
  return output;
}
function validatePluginOptions(value: Record<string, unknown> | undefined): void {
  if (value === undefined) return;
  const serialized = JSON.stringify(sortSerializable(value));
  if (serialized.length > 1024 * 1024) throw new Error('Plugin options exceed 1 MiB.');
}
function validTimeout(value: number, label: string): number { return boundedInteger(value, 1, 120_000, `${label} timeout`); }
function boundedInteger(value: number, minimum: number, maximum: number, label: string): number {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) throw new TypeError(`${label} must be an integer between ${minimum} and ${maximum}.`);
  return value;
}

function waitForReady(child: ChildProcess, id: number, timeoutMs: number): Promise<{ name: string; manifest: PluginManifest }> {
  const ready = new Promise<{ name: string; manifest: PluginManifest }>((resolveReady, reject) => {
    const onMessage = (message: unknown): void => {
      if (!record(message)) return;
      if (message['type'] === 'fatal') { cleanup(); reject(new Error(String(message['error'] ?? 'Plugin sandbox failed.'))); }
      else if (message['type'] === 'ready' && message['id'] === id && typeof message['name'] === 'string' && record(message['manifest'])) { cleanup(); resolveReady({ name: message['name'], manifest: message['manifest'] as unknown as PluginManifest }); }
    };
    const onError = (error: Error): void => { cleanup(); reject(error); };
    const onExit = (code: number | null, signal: NodeJS.Signals | null): void => { cleanup(); reject(new Error(`VX plugin sandbox exited before initialization (${signal ?? code ?? 'unknown'}).`)); };
    const cleanup = (): void => { child.off('message', onMessage); child.off('error', onError); child.off('exit', onExit); };
    child.on('message', onMessage); child.on('error', onError); child.on('exit', onExit);
  });
  return withTimeout(ready, timeoutMs, () => killChild(child), 'Plugin sandbox initialization');
}
async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, onTimeout: () => void, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => { timer = setTimeout(() => { onTimeout(); reject(new Error(`${label} timed out after ${timeoutMs}ms.`)); }, timeoutMs); });
  try { return await Promise.race([promise, timeout]); } finally { if (timer) clearTimeout(timer); }
}
function killChild(child: ChildProcess): void { if (!child.killed) child.kill('SIGKILL'); }
function uniqueRealPaths(paths: readonly string[]): string[] {
  const result = new Set<string>();
  for (const path of paths) {
    try { result.add(realpathSync(resolve(path))); } catch { /* snapshot validation owns missing source paths */ }
  }
  return [...result];
}
function ipcByteLength(value: unknown): number {
  try { return Buffer.byteLength(JSON.stringify(sortSerializable(value))); }
  catch { return Number.POSITIVE_INFINITY; }
}
function record(value: unknown): value is Record<string, unknown> { return Boolean(value) && typeof value === 'object' && !Array.isArray(value); }
