import type { Integration, IntegrationRef, PluginManifest } from '@vx-foundation/types';
import type { PluginHost } from './host.js';
import { validatePluginManifest } from './policy.js';
import { discoverPluginCandidates, type PluginCandidate } from './registry.js';
import { loadIsolatedIntegration } from './sandbox.js';
import { satisfiesPluginVersion } from './version-range.js';

export type PluginKernelState = 'discovered' | 'resolving' | 'resolved' | 'activating' | 'active' | 'failed' | 'disposed';

export interface PluginKernelRecord {
  source: string;
  name?: string;
  version?: string;
  framework?: string;
  state: PluginKernelState;
  dependencies: Readonly<Record<string, string>>;
  activationOrder?: number;
  error?: string;
}

export interface PluginKernelSnapshot {
  frameworkVersion: string;
  records: readonly PluginKernelRecord[];
  activationOrder: readonly string[];
}

export interface PluginKernelOptions {
  frameworkVersion: string;
}

interface ResolvedEntry {
  reference: IntegrationRef;
  integration: Integration;
  manifest: PluginManifest;
  source: string;
}

/**
 * Plugin lifecycle coordinator. It never bypasses PluginHost security: every
 * resolved integration is still installed through the Phase 0 host.
 */
export class PluginKernel {
  readonly #records = new Map<string, PluginKernelRecord>();
  #activationOrder: string[] = [];
  #disposed = false;

  constructor(readonly root: string, readonly host: PluginHost, readonly options: PluginKernelOptions) {
    assertFrameworkVersion(options.frameworkVersion);
  }

  discover(references: readonly IntegrationRef[]): readonly PluginCandidate[] {
    this.assertOpen();
    const candidates = discoverPluginCandidates(this.root, { references });
    for (const reference of references) this.#records.set(reference.name, freezeRecord({ source: reference.name, state: 'discovered', dependencies: {} }));
    return candidates;
  }

  async activate(references: readonly IntegrationRef[]): Promise<PluginKernelSnapshot> {
    this.assertOpen();
    const configured = uniqueReferences(references);
    for (const reference of configured) this.#records.set(reference.name, freezeRecord({ source: reference.name, state: 'discovered', dependencies: {} }));
    const resolved: ResolvedEntry[] = [];
    try {
      for (const reference of configured) {
        this.transition(reference.name, { state: 'resolving' });
        const sandbox = this.host.sandboxLimits;
        const integration = await loadIsolatedIntegration(reference.name, reference.options, {
          root: this.root,
          timeoutMs: sandbox.timeoutMs,
          allowLocalPlugins: sandbox.allowLocalPlugins,
          allowWorkspacePlugins: sandbox.allowWorkspacePlugins,
          maxOperationsPerCall: sandbox.maxOperationsPerCall,
          maxIpcBytes: sandbox.maxIpcBytes,
          cacheMode: sandbox.cacheMode,
          beforeExecute: ({ manifest, source }) => {
            if (manifest) this.host.preAuthorizeDetachedManifest(manifest, source);
          }
        });
        if (!integration.manifest) throw new Error(`VX_PLUGIN_MANIFEST_REQUIRED: Plugin '${reference.name}' did not provide a manifest.`);
        const manifest = integration.manifest;
        validatePluginManifest(manifest);
        if (!satisfiesPluginVersion(this.options.frameworkVersion, manifest.framework)) {
          throw new Error(`VX_PLUGIN_FRAMEWORK_INCOMPATIBLE: Plugin '${manifest.name}@${manifest.version}' requires VX '${manifest.framework}', current VX is '${this.options.frameworkVersion}'.`);
        }
        if (resolved.some((entry) => entry.manifest.name === manifest.name)) throw new Error(`VX_PLUGIN_DUPLICATE_IDENTITY: Plugin '${manifest.name}' was resolved from more than one integration reference.`);
        resolved.push({ reference, integration, manifest, source: reference.name });
        this.transition(reference.name, {
          state: 'resolved', name: manifest.name, version: manifest.version, framework: manifest.framework,
          dependencies: Object.freeze({ ...(manifest.requires ?? {}) })
        });
      }
      const order = resolveActivationOrder(resolved);
      this.#activationOrder = order.map((entry) => entry.manifest.name);
      for (let index = 0; index < order.length; index += 1) {
        const entry = order[index]!;
        this.transition(entry.source, { state: 'activating', activationOrder: index });
        await this.host.install(entry.integration);
        this.transition(entry.source, { state: 'active', activationOrder: index });
      }
      return this.snapshot();
    } catch (cause) {
      const error = message(cause);
      for (const [source, record] of this.#records) {
        if (record.state !== 'active' && record.state !== 'disposed') this.transition(source, { state: 'failed', error });
      }
      for (const entry of resolved) {
        if (!this.host.installed.some((item) => item.name === entry.manifest.name)) await Promise.resolve(entry.integration.dispose?.()).catch(() => undefined);
      }
      await this.host.runHook('close', { root: this.root }).catch(() => undefined);
      for (const [source, record] of this.#records) if (record.state === 'active') this.transition(source, { state: 'disposed' });
      this.#disposed = true;
      throw cause;
    }
  }

  snapshot(): PluginKernelSnapshot {
    return Object.freeze({
      frameworkVersion: this.options.frameworkVersion,
      records: Object.freeze([...this.#records.values()].map((record) => freezeRecord(record)).sort((a, b) => a.source.localeCompare(b.source))),
      activationOrder: Object.freeze([...this.#activationOrder])
    });
  }

  async close(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    await this.host.runHook('close', { root: this.root });
    for (const [source, record] of this.#records) if (record.state === 'active') this.transition(source, { state: 'disposed' });
  }

  private transition(source: string, patch: Partial<PluginKernelRecord>): void {
    const current = this.#records.get(source) ?? { source, state: 'discovered' as const, dependencies: {} };
    this.#records.set(source, freezeRecord({ ...current, ...patch, source, dependencies: patch.dependencies ?? current.dependencies }));
  }
  private assertOpen(): void { if (this.#disposed) throw new Error('VX plugin kernel is closed.'); }
}

function resolveActivationOrder(entries: readonly ResolvedEntry[]): ResolvedEntry[] {
  const byName = new Map(entries.map((entry) => [entry.manifest.name, entry] as const));
  for (const entry of entries) {
    for (const [dependency, range] of Object.entries(entry.manifest.requires ?? {})) {
      const target = byName.get(dependency);
      if (!target) throw new Error(`VX_PLUGIN_DEPENDENCY_MISSING: Plugin '${entry.manifest.name}' requires explicitly configured plugin '${dependency}' (${range}).`);
      if (!satisfiesPluginVersion(target.manifest.version, range)) throw new Error(`VX_PLUGIN_DEPENDENCY_VERSION: Plugin '${entry.manifest.name}' requires '${dependency}@${range}', resolved '${target.manifest.version}'.`);
    }
  }

  const temporary = new Set<string>();
  const permanent = new Set<string>();
  const result: ResolvedEntry[] = [];
  const visit = (entry: ResolvedEntry, trail: readonly string[]): void => {
    const name = entry.manifest.name;
    if (permanent.has(name)) return;
    if (temporary.has(name)) throw new Error(`VX_PLUGIN_DEPENDENCY_CYCLE: ${[...trail, name].join(' -> ')}`);
    temporary.add(name);
    for (const dependency of Object.keys(entry.manifest.requires ?? {}).sort()) visit(byName.get(dependency)!, [...trail, name]);
    temporary.delete(name);
    permanent.add(name);
    result.push(entry);
  };
  for (const entry of [...entries].sort((a, b) => a.manifest.name.localeCompare(b.manifest.name))) visit(entry, []);
  return result;
}

function uniqueReferences(references: readonly IntegrationRef[]): readonly IntegrationRef[] {
  const seen = new Set<string>();
  return references.map((reference) => {
    if (!reference || typeof reference.name !== 'string' || !reference.name) throw new TypeError('VX integration reference requires a plugin name.');
    if (seen.has(reference.name)) throw new Error(`VX_PLUGIN_DUPLICATE_REFERENCE: Integration '${reference.name}' is configured more than once.`);
    seen.add(reference.name);
    return Object.freeze({ name: reference.name, ...(reference.options ? { options: Object.freeze({ ...reference.options }) } : {}) });
  });
}

function freezeRecord(record: PluginKernelRecord): PluginKernelRecord {
  return Object.freeze({ ...record, dependencies: Object.freeze({ ...record.dependencies }) });
}
function assertFrameworkVersion(value: string): void { if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(value)) throw new TypeError(`Invalid VX framework version '${value}'.`); }
function message(value: unknown): string { return value instanceof Error ? value.message : String(value); }
