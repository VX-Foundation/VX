import type { Integration } from '@vx-foundation/types';
import type { PluginSourceIdentity } from './policy.js';

const ISOLATED_INTEGRATIONS = new WeakMap<Integration, IsolatedIntegrationMetadata>();

export interface IsolatedIntegrationMetadata extends PluginSourceIdentity {
  sandbox: 'process';
}

export function markIsolatedIntegration(integration: Integration, metadata: IsolatedIntegrationMetadata): Integration {
  ISOLATED_INTEGRATIONS.set(integration, Object.freeze({ ...metadata }));
  return integration;
}

export function isolatedIntegrationMetadata(integration: Integration): IsolatedIntegrationMetadata | undefined {
  return ISOLATED_INTEGRATIONS.get(integration);
}
