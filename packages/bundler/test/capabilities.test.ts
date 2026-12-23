import { describe, expect, it } from 'vitest';
import { analyzeAdapterCompatibility } from '../src/adapters/capabilities.js';
import { adapterCapabilities } from '../src/adapters/registry.js';
import type { ApplicationGraph, RouteRecord } from '@vx-foundation/router';

function graph(policy: RouteRecord['policy']): ApplicationGraph {
  return { version: 1, rootDir: '/app', pagesDir: '/app/src/pages', endpoints: [], diagnostics: [], routes: [{
    id: 'page', path: '/', segments: [], parameters: [], pagePath: '/app/src/pages/page.vx', layoutPaths: [], boundaries: {},
    policy, queries: [], actions: [], score: 0
  }] };
}

const basePolicy: RouteRecord['policy'] = {
  render: 'server', preload: 'none', hydration: 'islands', streaming: 'blocking',
  generation: { mode: 'dynamic', entries: [] }, metadata: {}, preserve: { state: false, scroll: true, focus: true }
};

describe('adapter capability engine', () => {
  it('rejects route streaming when the adapter cannot preserve it', () => {
    const report = analyzeAdapterCompatibility(adapterCapabilities('static'), graph({ ...basePolicy, streaming: 'stream' }), { name: 'static' });
    expect(report.diagnostics.some((diagnostic) => diagnostic.code === 'VX_ADAPTER_STREAMING_UNSUPPORTED')).toBe(true);
  });

  it('rejects SWR when post-response work is unavailable', () => {
    const report = analyzeAdapterCompatibility(adapterCapabilities('aws-lambda'), graph({
      ...basePolicy,
      cache: { strategy: 'swr', scope: 'public', freshSeconds: 30, staleSeconds: 300, tags: [], vary: [] }
    }), { name: 'aws-lambda' });
    expect(report.diagnostics.some((diagnostic) => diagnostic.code === 'VX_ADAPTER_BACKGROUND_TASKS_UNSUPPORTED')).toBe(true);
  });

  it('allows an external shared cache contract without pretending the adapter provisions it', () => {
    const report = analyzeAdapterCompatibility(adapterCapabilities('node'), graph({
      ...basePolicy,
      cache: { strategy: 'ttl', scope: 'public', freshSeconds: 30, tags: [], vary: [] }
    }), { name: 'node', options: { cacheTopology: 'shared', externalSharedCache: { provider: 'redis', strongConsistency: true, atomicLeases: true, tagInvalidation: true } } });
    expect(report.requirements.sharedCache).toBe(true);
    expect(report.diagnostics.some((diagnostic) => diagnostic.severity === 'error')).toBe(false);
    expect(report.adapter.cache.sharedBackend).toBe(false);
  });

  it('rejects an unproven external shared cache declaration', () => {
    const report = analyzeAdapterCompatibility(adapterCapabilities('node'), graph({
      ...basePolicy,
      cache: { strategy: 'ttl', scope: 'public', freshSeconds: 30, tags: [], vary: [] }
    }), { name: 'node', options: { cacheTopology: 'shared', externalSharedCache: true } });
    expect(report.diagnostics.some((diagnostic) => diagnostic.code === 'VX_ADAPTER_EXTERNAL_CACHE_CAPABILITIES_REQUIRED')).toBe(true);
  });

  it('rejects eventually-consistent shared cache for Render Fabric', () => {
    const report = analyzeAdapterCompatibility(adapterCapabilities('node'), graph({
      ...basePolicy,
      cache: { strategy: 'ttl', scope: 'public', freshSeconds: 30, tags: [], vary: [] }
    }), { name: 'node', options: { cacheTopology: 'shared', externalSharedCache: { provider: 'kv', strongConsistency: false, atomicLeases: false, tagInvalidation: true } } });
    expect(report.diagnostics.some((diagnostic) => diagnostic.code === 'VX_ADAPTER_SHARED_CACHE_CONSISTENCY_MISSING')).toBe(true);
    expect(report.diagnostics.some((diagnostic) => diagnostic.code === 'VX_ADAPTER_ATOMIC_LEASES_MISSING')).toBe(true);
  });

  it('does not borrow process-local tag invalidation for an external shared backend', () => {
    const report = analyzeAdapterCompatibility(adapterCapabilities('node'), graph({
      ...basePolicy,
      cache: { strategy: 'ttl', scope: 'public', freshSeconds: 30, tags: [], vary: [] }
    }), { name: 'node', options: { cacheTopology: 'shared', externalSharedCache: { provider: 'external', strongConsistency: true, atomicLeases: true, tagInvalidation: false } } });
    expect(report.diagnostics.some((diagnostic) => diagnostic.code === 'VX_ADAPTER_TAG_INVALIDATION_MISSING')).toBe(true);
  });


  it('emits machine-readable capability decisions for deployment diagnostics', () => {
    const report = analyzeAdapterCompatibility(adapterCapabilities('node'), graph({
      ...basePolicy,
      cache: { strategy: 'swr', scope: 'public', freshSeconds: 30, staleSeconds: 300, tags: [], vary: [] }
    }), { name: 'node', options: { cacheTopology: 'shared', externalSharedCache: { provider: 'redis', strongConsistency: true, atomicLeases: true, tagInvalidation: true } } });
    expect(report.decisions.find((decision) => decision.capability === 'backgroundTasks')).toMatchObject({ required: true, available: true, status: 'satisfied' });
    expect(report.decisions.find((decision) => decision.capability === 'sharedCache')).toMatchObject({ required: true, available: true, source: 'external-cache' });
    expect(report.decisions).toHaveLength(8);
  });

});
