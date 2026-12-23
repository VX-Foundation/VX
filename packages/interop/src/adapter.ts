/**
 * Neutral ABI used by VX to host one external component framework adapter.
 *
 * Authority model: the adapter is the mandatory control-plane authority.
 * Package-local client/server/Vite modules are delegated data-plane executors
 * and may run only after registry, security, ABI, identity and ownership checks.
 *
 * This module intentionally contains no concrete framework names, toolchain
 * imports, filesystem access, process access, environment access, or compiler
 * internals. Concrete integrations are supplied by Official Optional Libraries.
 */

export const EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION = 1 as const;
export const EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION = 1 as const;

export type ExternalAdapterPrivilegedHostCapability =
  | 'filesystem'
  | 'process'
  | 'environment'
  | 'child-process'
  | 'network'
  | 'compiler-internals';

export interface ExternalAdapterSecurityPolicy {
  readonly version: typeof EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION;
  readonly privilegedHostCapabilities: readonly ExternalAdapterPrivilegedHostCapability[];
  readonly maxRequestBytes: number;
  readonly maxResultBytes: number;
  readonly timeoutMs: number;
}

export const DEFAULT_EXTERNAL_ADAPTER_SECURITY_POLICY: ExternalAdapterSecurityPolicy = Object.freeze({
  version: EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION,
  privilegedHostCapabilities: Object.freeze([]),
  maxRequestBytes: 4 * 1024 * 1024,
  maxResultBytes: 8 * 1024 * 1024,
  timeoutMs: 10_000
});

export type ExternalFrameworkAdapterCapability =
  | 'compile'
  | 'transform'
  | 'ssr'
  | 'hydration'
  | 'hmr'
  | 'source-map'
  | 'diagnostics';

export type ExternalAdapterBuildMode = 'development' | 'production' | 'test';
export type ExternalAdapterTarget = 'client' | 'server';
export type ExternalAdapterDiagnosticSeverity = 'error' | 'warning' | 'info';

export interface ExternalAdapterDiagnosticLocation {
  readonly file?: string;
  readonly line?: number;
  readonly column?: number;
  readonly length?: number;
}

export interface ExternalAdapterDiagnostic {
  readonly code: string;
  readonly severity: ExternalAdapterDiagnosticSeverity;
  readonly message: string;
  readonly suggestion?: string;
  readonly location?: ExternalAdapterDiagnosticLocation;
}

export interface ExternalAdapterRequestContext {
  readonly mode: ExternalAdapterBuildMode;
  readonly target: ExternalAdapterTarget;
  readonly rootId: string;
  readonly grantedCapabilities: readonly ExternalFrameworkAdapterCapability[];
}

export interface ExternalAdapterCompileRequest extends ExternalAdapterRequestContext {
  readonly file: string;
  readonly source: string;
}

export interface ExternalAdapterCompileResult {
  readonly code: string;
  readonly loader: 'js' | 'jsx' | 'ts' | 'tsx';
  readonly map?: string;
  readonly dependencies?: readonly string[];
  readonly diagnostics?: readonly ExternalAdapterDiagnostic[];
}

export interface ExternalAdapterTransformRequest extends ExternalAdapterRequestContext {
  readonly file: string;
  readonly code: string;
  readonly map?: string;
}

export interface ExternalAdapterTransformResult {
  readonly code: string;
  readonly map?: string;
  readonly diagnostics?: readonly ExternalAdapterDiagnostic[];
}

export interface ExternalAdapterSsrRequest extends ExternalAdapterRequestContext {
  /** Diagnostic/graph identity only. Adapters MUST NOT resolve or import this value. */
  readonly moduleId: string;
  /** Module namespace already resolved and authorized by the VX host graph. */
  readonly module: Readonly<Record<string, unknown>>;
  readonly exportName: string;
  readonly props: Readonly<Record<string, unknown>>;
}

export interface ExternalAdapterSsrResult {
  readonly html: string;
  readonly payload?: Readonly<Record<string, unknown>>;
  readonly diagnostics?: readonly ExternalAdapterDiagnostic[];
}

export interface ExternalAdapterHydrationRequest extends ExternalAdapterRequestContext {
  readonly moduleId: string;
  readonly exportName: string;
  readonly strategy: 'load' | 'lazy' | 'idle' | 'visible' | 'interaction' | 'none';
}

export interface ExternalAdapterHydrationPlan {
  readonly runtimeModule: string;
  readonly mountExport: string;
  readonly hydrateExport?: string;
  readonly updateExport?: string;
  readonly destroyExport?: string;
  readonly diagnostics?: readonly ExternalAdapterDiagnostic[];
}

export interface ExternalAdapterHmrRequest extends ExternalAdapterRequestContext {
  readonly file: string;
  readonly changedModules: readonly string[];
}

export interface ExternalAdapterHmrResult {
  readonly accepted: boolean;
  readonly invalidate?: readonly string[];
  readonly diagnostics?: readonly ExternalAdapterDiagnostic[];
}

export interface ExternalAdapterSourceMapRequest extends ExternalAdapterRequestContext {
  readonly file: string;
  readonly generatedCode: string;
  readonly previousMap?: string;
}

export interface ExternalAdapterSourceMapResult {
  readonly map: string;
  readonly diagnostics?: readonly ExternalAdapterDiagnostic[];
}

export interface ExternalAdapterDiagnosticsRequest extends ExternalAdapterRequestContext {
  readonly file?: string;
  readonly source?: string;
}

export type ExternalAdapterHook<TRequest, TResult> = (
  request: Readonly<TRequest>
) => TResult | Promise<TResult>;

export interface ExternalFrameworkAdapterHooks {
  readonly compile?: ExternalAdapterHook<ExternalAdapterCompileRequest, ExternalAdapterCompileResult>;
  readonly transform?: ExternalAdapterHook<ExternalAdapterTransformRequest, ExternalAdapterTransformResult>;
  readonly ssr?: ExternalAdapterHook<ExternalAdapterSsrRequest, ExternalAdapterSsrResult>;
  readonly hydration?: ExternalAdapterHook<ExternalAdapterHydrationRequest, ExternalAdapterHydrationPlan>;
  readonly hmr?: ExternalAdapterHook<ExternalAdapterHmrRequest, ExternalAdapterHmrResult>;
  readonly sourceMap?: ExternalAdapterHook<ExternalAdapterSourceMapRequest, ExternalAdapterSourceMapResult>;
  readonly diagnostics?: ExternalAdapterHook<ExternalAdapterDiagnosticsRequest, readonly ExternalAdapterDiagnostic[]>;
}

export interface ExternalFrameworkAdapter {
  readonly abiVersion: typeof EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION;
  readonly id: string;
  readonly version: string;
  readonly extensions: readonly string[];
  readonly capabilities: readonly ExternalFrameworkAdapterCapability[];
  readonly hooks: Readonly<ExternalFrameworkAdapterHooks>;
}

export interface ExternalAdapterCapabilityRequestMap {
  readonly compile: ExternalAdapterCompileRequest;
  readonly transform: ExternalAdapterTransformRequest;
  readonly ssr: ExternalAdapterSsrRequest;
  readonly hydration: ExternalAdapterHydrationRequest;
  readonly hmr: ExternalAdapterHmrRequest;
  readonly 'source-map': ExternalAdapterSourceMapRequest;
  readonly diagnostics: ExternalAdapterDiagnosticsRequest;
}

export interface ExternalAdapterCapabilityResultMap {
  readonly compile: ExternalAdapterCompileResult;
  readonly transform: ExternalAdapterTransformResult;
  readonly ssr: ExternalAdapterSsrResult;
  readonly hydration: ExternalAdapterHydrationPlan;
  readonly hmr: ExternalAdapterHmrResult;
  readonly 'source-map': ExternalAdapterSourceMapResult;
  readonly diagnostics: readonly ExternalAdapterDiagnostic[];
}

export class ExternalFrameworkAdapterError extends Error {
  readonly diagnostics: readonly ExternalAdapterDiagnostic[];

  constructor(diagnostics: readonly ExternalAdapterDiagnostic[]) {
    super(diagnostics.map((diagnostic) => `[${diagnostic.code}] ${diagnostic.message}`).join('\n'));
    this.name = 'ExternalFrameworkAdapterError';
    this.diagnostics = Object.freeze([...diagnostics]);
  }
}

const KNOWN_CAPABILITIES: readonly ExternalFrameworkAdapterCapability[] = Object.freeze([
  'compile',
  'transform',
  'ssr',
  'hydration',
  'hmr',
  'source-map',
  'diagnostics'
]);

const HOOK_BY_CAPABILITY: Readonly<Record<ExternalFrameworkAdapterCapability, keyof ExternalFrameworkAdapterHooks>> = Object.freeze({
  compile: 'compile',
  transform: 'transform',
  ssr: 'ssr',
  hydration: 'hydration',
  hmr: 'hmr',
  'source-map': 'sourceMap',
  diagnostics: 'diagnostics'
});

export function defineExternalFrameworkAdapter(adapter: ExternalFrameworkAdapter): ExternalFrameworkAdapter {
  const diagnostics = validateExternalFrameworkAdapter(adapter);
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'error')) {
    throw new ExternalFrameworkAdapterError(diagnostics);
  }
  return freezeAdapter(adapter);
}

export function validateExternalFrameworkAdapter(adapter: ExternalFrameworkAdapter): readonly ExternalAdapterDiagnostic[] {
  const diagnostics: ExternalAdapterDiagnostic[] = [];
  if (!adapter || typeof adapter !== 'object') {
    return Object.freeze([diagnostic('VX_EXTERNAL_ADAPTER_INVALID', 'error', 'External framework adapter must be an object.')]);
  }

  if (adapter.abiVersion !== EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION) {
    diagnostics.push(diagnostic(
      'VX_EXTERNAL_ADAPTER_ABI_MISMATCH',
      'error',
      `Adapter '${String(adapter.id)}' uses ABI ${String(adapter.abiVersion)} but VX requires ABI ${EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION}.`
    ));
  }
  if (!validAdapterId(adapter.id)) {
    diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_INVALID_ID', 'error', `Adapter id '${String(adapter.id)}' is invalid.`));
  }
  if (!validVersion(adapter.version)) {
    diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_INVALID_VERSION', 'error', `Adapter '${String(adapter.id)}' has invalid version '${String(adapter.version)}'.`));
  }

  const extensions = Array.isArray(adapter.extensions) ? adapter.extensions : [];
  if (extensions.length === 0 || extensions.length > 32) {
    diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_EXTENSION_INVALID', 'error', `Adapter '${String(adapter.id)}' must declare between 1 and 32 owned source extensions.`));
  }
  const seenExtensions = new Set<string>();
  for (const extension of extensions) {
    if (!validExtension(extension)) {
      diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_EXTENSION_INVALID', 'error', `Adapter '${String(adapter.id)}' declares invalid extension '${String(extension)}'.`));
      continue;
    }
    if (seenExtensions.has(extension)) {
      diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_DUPLICATE_EXTENSION', 'error', `Adapter '${String(adapter.id)}' declares extension '${extension}' more than once.`));
    }
    seenExtensions.add(extension);
  }

  const capabilities = Array.isArray(adapter.capabilities) ? adapter.capabilities : [];
  if (capabilities.length === 0 || capabilities.length > KNOWN_CAPABILITIES.length) {
    diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_CAPABILITY_INVALID', 'error', `Adapter '${String(adapter.id)}' must declare at least one supported capability.`));
  }
  const seenCapabilities = new Set<ExternalFrameworkAdapterCapability>();
  for (const capability of capabilities) {
    if (!KNOWN_CAPABILITIES.includes(capability)) {
      diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_CAPABILITY_INVALID', 'error', `Adapter '${String(adapter.id)}' declares unknown capability '${String(capability)}'.`));
      continue;
    }
    if (seenCapabilities.has(capability)) {
      diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_CAPABILITY_INVALID', 'error', `Adapter '${String(adapter.id)}' declares capability '${capability}' more than once.`));
    }
    seenCapabilities.add(capability);
  }

  if (!adapter.hooks || typeof adapter.hooks !== 'object') {
    diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_HOOK_MISSING', 'error', `Adapter '${String(adapter.id)}' must provide a hooks object.`));
    return Object.freeze(diagnostics);
  }

  for (const capability of KNOWN_CAPABILITIES) {
    const hookName = HOOK_BY_CAPABILITY[capability];
    const hook = adapter.hooks[hookName];
    const declared = seenCapabilities.has(capability);
    if (declared && typeof hook !== 'function') {
      diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_HOOK_MISSING', 'error', `Adapter '${String(adapter.id)}' declares '${capability}' but does not provide hook '${hookName}'.`));
    }
    if (!declared && hook !== undefined) {
      diagnostics.push(diagnostic('VX_EXTERNAL_ADAPTER_CAPABILITY_UNDECLARED', 'error', `Adapter '${String(adapter.id)}' provides hook '${hookName}' without declaring capability '${capability}'.`));
    }
  }

  return Object.freeze(diagnostics);
}

export function assertExternalAdapterCapability(
  adapter: ExternalFrameworkAdapter,
  grantedCapabilities: readonly ExternalFrameworkAdapterCapability[],
  capability: ExternalFrameworkAdapterCapability
): void {
  if (!adapter.capabilities.includes(capability)) {
    throw new ExternalFrameworkAdapterError([
      diagnostic('VX_EXTERNAL_ADAPTER_CAPABILITY_UNDECLARED', 'error', `Adapter '${adapter.id}' does not declare capability '${capability}'.`)
    ]);
  }
  if (!grantedCapabilities.includes(capability)) {
    throw new ExternalFrameworkAdapterError([
      diagnostic('VX_EXTERNAL_ADAPTER_CAPABILITY_DENIED', 'error', `VX did not grant adapter '${adapter.id}' capability '${capability}'.`)
    ]);
  }
  const hookName = HOOK_BY_CAPABILITY[capability];
  if (typeof adapter.hooks[hookName] !== 'function') {
    throw new ExternalFrameworkAdapterError([
      diagnostic('VX_EXTERNAL_ADAPTER_HOOK_MISSING', 'error', `Adapter '${adapter.id}' cannot execute '${capability}' because hook '${hookName}' is missing.`)
    ]);
  }
}

export function createExternalAdapterRequestContext(
  adapter: ExternalFrameworkAdapter,
  input: Omit<ExternalAdapterRequestContext, 'grantedCapabilities'> & {
    readonly grantedCapabilities: readonly ExternalFrameworkAdapterCapability[];
  }
): ExternalAdapterRequestContext {
  const granted = Object.freeze([...new Set(input.grantedCapabilities)]);
  for (const capability of granted) assertExternalAdapterCapability(adapter, granted, capability);
  return Object.freeze({ mode: input.mode, target: input.target, rootId: input.rootId, grantedCapabilities: granted });
}

export async function invokeExternalAdapterCapability<C extends ExternalFrameworkAdapterCapability>(
  adapter: ExternalFrameworkAdapter,
  capability: C,
  request: Readonly<ExternalAdapterCapabilityRequestMap[C]>,
  securityPolicy: ExternalAdapterSecurityPolicy = DEFAULT_EXTERNAL_ADAPTER_SECURITY_POLICY
): Promise<ExternalAdapterCapabilityResultMap[C]> {
  assertExternalAdapterCapability(adapter, request.grantedCapabilities, capability);
  validateExternalAdapterSecurityPolicy(securityPolicy);
  const hookName = HOOK_BY_CAPABILITY[capability];
  const hook = adapter.hooks[hookName] as unknown as ExternalAdapterHook<
    ExternalAdapterCapabilityRequestMap[C],
    ExternalAdapterCapabilityResultMap[C]
  >;
  let hardenedRequest: Readonly<ExternalAdapterCapabilityRequestMap[C]>;
  if (capability === 'ssr') {
    const ssrRequest = request as unknown as ExternalAdapterSsrRequest;
    if (!ssrRequest.module || typeof ssrRequest.module !== 'object') {
      throw payloadError('request', 'missing SSR component module namespace');
    }
    const { module: componentModule, ...serializable } = ssrRequest;
    const hardenedSerializable = hardenAdapterValue(
      { ...serializable, grantedCapabilities: Object.freeze([capability]) },
      securityPolicy.maxRequestBytes,
      'request'
    ) as Record<string, unknown>;
    hardenedRequest = Object.freeze({ ...hardenedSerializable, module: componentModule }) as unknown as Readonly<ExternalAdapterCapabilityRequestMap[C]>;
  } else {
    hardenedRequest = hardenAdapterValue({ ...request, grantedCapabilities: Object.freeze([capability]) }, securityPolicy.maxRequestBytes, 'request') as Readonly<ExternalAdapterCapabilityRequestMap[C]>;
  }
  try {
    const result = await withAdapterTimeout(Promise.resolve(hook(hardenedRequest)), securityPolicy.timeoutMs, adapter.id, hookName);
    if (!validCapabilityResult(capability, result)) {
      throw new ExternalFrameworkAdapterError([
        diagnostic('VX_EXTERNAL_ADAPTER_RESULT_INVALID', 'error', `Adapter '${adapter.id}' returned an invalid result for capability '${capability}'.`)
      ]);
    }
    return hardenAdapterValue(result, securityPolicy.maxResultBytes, 'result') as ExternalAdapterCapabilityResultMap[C];
  } catch (cause) {
    if (cause instanceof ExternalFrameworkAdapterError) throw cause;
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new ExternalFrameworkAdapterError([
      diagnostic('VX_EXTERNAL_ADAPTER_HOOK_FAILED', 'error', `Adapter '${adapter.id}' hook '${hookName}' failed: ${message}`)
    ]);
  }
}

export function validateExternalAdapterSecurityPolicy(policy: ExternalAdapterSecurityPolicy): void {
  if (!policy || typeof policy !== 'object' || policy.version !== EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION) {
    throw new ExternalFrameworkAdapterError([diagnostic('VX_EXTERNAL_ADAPTER_SECURITY_POLICY_INVALID', 'error', 'External adapter security policy is missing or uses an unsupported version.')]);
  }
  if (!Array.isArray(policy.privilegedHostCapabilities) || policy.privilegedHostCapabilities.length !== 0) {
    throw new ExternalFrameworkAdapterError([diagnostic(
      'VX_EXTERNAL_ADAPTER_PRIVILEGED_HOST_ACCESS_DENIED',
      'error',
      'External framework adapters may not receive filesystem, process, environment, child-process, network, or compiler-internal host privileges under restricted-v1.'
    )]);
  }
  for (const [name, value, min, max] of [
    ['maxRequestBytes', policy.maxRequestBytes, 1024, 16 * 1024 * 1024],
    ['maxResultBytes', policy.maxResultBytes, 1024, 32 * 1024 * 1024],
    ['timeoutMs', policy.timeoutMs, 1, 60_000]
  ] as const) {
    if (!Number.isInteger(value) || value < min || value > max) {
      throw new ExternalFrameworkAdapterError([diagnostic('VX_EXTERNAL_ADAPTER_SECURITY_POLICY_INVALID', 'error', `External adapter security policy '${name}' must be an integer between ${min} and ${max}.`)]);
    }
  }
}

async function withAdapterTimeout<T>(promise: Promise<T>, timeoutMs: number, adapterId: string, hookName: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new ExternalFrameworkAdapterError([diagnostic(
          'VX_EXTERNAL_ADAPTER_TIMEOUT',
          'error',
          `Adapter '${adapterId}' hook '${hookName}' exceeded the ${timeoutMs}ms execution budget.`
        )])), timeoutMs);
      })
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function hardenAdapterValue(value: unknown, maxBytes: number, label: 'request' | 'result'): unknown {
  let bytes = 0;
  const seen = new Set<object>();
  const walk = (current: unknown, depth: number): unknown => {
    if (depth > 64) throw payloadError(label, 'nesting exceeds 64 levels');
    if (current === null || typeof current === 'boolean' || typeof current === 'number') { bytes += 8; return current; }
    if (typeof current === 'string') { bytes += new TextEncoder().encode(current).byteLength; return current; }
    if (current === undefined) return undefined;
    if (typeof current !== 'object') throw payloadError(label, `contains unsupported '${typeof current}' value`);
    if (seen.has(current)) throw payloadError(label, 'contains a cyclic object graph');
    seen.add(current);
    try {
      if (Array.isArray(current)) return Object.freeze(current.map((entry) => walk(entry, depth + 1)));
      const prototype = Object.getPrototypeOf(current);
      if (prototype !== Object.prototype && prototype !== null) throw payloadError(label, 'contains a non-plain object');
      const output: Record<string, unknown> = {};
      for (const [key, entry] of Object.entries(current as Record<string, unknown>)) {
        if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw payloadError(label, `contains forbidden property '${key}'`);
        bytes += new TextEncoder().encode(key).byteLength;
        if (bytes > maxBytes) throw budgetError(label, maxBytes);
        const hardened = walk(entry, depth + 1);
        if (hardened !== undefined) output[key] = hardened;
      }
      return Object.freeze(output);
    } finally { seen.delete(current); }
  };
  const hardened = walk(value, 0);
  if (bytes > maxBytes) throw budgetError(label, maxBytes);
  return hardened;
}

function payloadError(label: string, reason: string): ExternalFrameworkAdapterError {
  return new ExternalFrameworkAdapterError([diagnostic('VX_EXTERNAL_ADAPTER_PAYLOAD_INVALID', 'error', `External adapter ${label} ${reason}.`)]);
}
function budgetError(label: string, maxBytes: number): ExternalFrameworkAdapterError {
  return new ExternalFrameworkAdapterError([diagnostic('VX_EXTERNAL_ADAPTER_BUDGET_EXCEEDED', 'error', `External adapter ${label} exceeds the ${maxBytes}-byte security budget.`)]);
}

function validCapabilityResult(
  capability: ExternalFrameworkAdapterCapability,
  value: unknown
): boolean {
  if (capability === 'diagnostics') return validDiagnostics(value);
  if (!record(value)) return false;
  if ('diagnostics' in value && value['diagnostics'] !== undefined && !validDiagnostics(value['diagnostics'])) return false;
  switch (capability) {
    case 'compile':
      return typeof value['code'] === 'string' && typeof value['loader'] === 'string' && ['js', 'jsx', 'ts', 'tsx'].includes(String(value['loader']));
    case 'transform':
      return typeof value['code'] === 'string';
    case 'ssr':
      return typeof value['html'] === 'string';
    case 'hydration':
      return typeof value['runtimeModule'] === 'string' && String(value['runtimeModule']).length > 0 && typeof value['mountExport'] === 'string' && String(value['mountExport']).length > 0;
    case 'hmr':
      return typeof value['accepted'] === 'boolean';
    case 'source-map':
      return typeof value['map'] === 'string';
  }
}

function validDiagnostics(value: unknown): value is readonly ExternalAdapterDiagnostic[] {
  return Array.isArray(value) && value.every((entry) => {
    if (!record(entry)) return false;
    if (typeof entry['code'] !== 'string' || !/^[A-Z][A-Z0-9_]{2,127}$/.test(String(entry['code']))) return false;
    if (!['error', 'warning', 'info'].includes(String(entry['severity']))) return false;
    return typeof entry['message'] === 'string' && String(entry['message']).length > 0;
  });
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function freezeAdapter(adapter: ExternalFrameworkAdapter): ExternalFrameworkAdapter {
  return Object.freeze({
    ...adapter,
    extensions: Object.freeze([...adapter.extensions]),
    capabilities: Object.freeze([...adapter.capabilities]),
    hooks: Object.freeze({ ...adapter.hooks })
  });
}

function diagnostic(
  code: string,
  severity: ExternalAdapterDiagnosticSeverity,
  message: string,
  suggestion?: string
): ExternalAdapterDiagnostic {
  return Object.freeze({ code, severity, message, ...(suggestion ? { suggestion } : {}) });
}

function validAdapterId(value: string): boolean {
  return typeof value === 'string' && value.length > 0 && value.length <= 160 && /^(?:@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*|[a-z0-9][a-z0-9._/-]*)$/.test(value);
}

function validVersion(value: string): boolean {
  return typeof value === 'string' && value.length <= 64 && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(value);
}

function validExtension(value: string): boolean {
  return typeof value === 'string' && /^\.[a-z0-9][a-z0-9._-]{0,15}$/.test(value);
}
