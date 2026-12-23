import { readFileSync } from 'node:fs';
import { PluginHost } from '@vx-foundation/plugins/host';
import type { PluginCacheMode } from '@vx-foundation/plugins';
import { PluginKernel, type PluginKernelSnapshot } from '@vx-foundation/plugins/kernel';
import type { PluginPolicyConfig, VXConfig } from '@vx-foundation/types';

export interface RunIntegrationsOptions { pluginCacheMode?: PluginCacheMode; }

export class Context extends PluginHost {
  #kernelSnapshot: PluginKernelSnapshot;

  constructor(root: string, policy: PluginPolicyConfig = {}, options: RunIntegrationsOptions = {}) {
    super(root, policy, options.pluginCacheMode ? { cacheMode: options.pluginCacheMode } : {});
    this.#kernelSnapshot = Object.freeze({ frameworkVersion: frameworkVersion(), records: Object.freeze([]), activationOrder: Object.freeze([]) });
  }

  pluginSnapshot(): PluginKernelSnapshot { return this.#kernelSnapshot; }
  setPluginSnapshot(snapshot: PluginKernelSnapshot): void { this.#kernelSnapshot = snapshot; }
}

export async function runIntegrations(config: VXConfig, options: RunIntegrationsOptions = {}): Promise<Context> {
  const context = new Context(config.root, config.plugins, options);
  const kernel = new PluginKernel(config.root, context, { frameworkVersion: frameworkVersion() });
  try {
    context.setPluginSnapshot(await kernel.activate(config.integrations));
    const errors = context.diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
    if (errors.length > 0) {
      throw new Error(errors.map((diagnostic) => `[${diagnostic.code}] ${diagnostic.plugin}: ${diagnostic.message}`).join('\n'));
    }
    return context;
  } catch (cause) {
    await kernel.close().catch(() => undefined);
    throw cause;
  }
}

function frameworkVersion(): string {
  const value: unknown = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof (value as Record<string, unknown>)['version'] !== 'string') throw new Error('VX core package version is invalid.');
  return (value as Record<string, string>)['version']!;
}
