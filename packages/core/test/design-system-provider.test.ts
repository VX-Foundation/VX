import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { RemoteHttpTransport } from '@vx-foundation/design-system-acquisition';
import { createDesignSystemAttestation, createDesignSystemLockfile, signDesignSystemAttestation, writeDesignSystemLockfile } from '@vx-foundation/design-system-security';
import { importVxDesignSystemIR } from '@vx-foundation/design-system-providers';
import { loadDesignSystemProvider, loadDesignSystemProviderWithSource, resolveActiveDesignSystem } from '../src/design-system-provider.js';

const document = JSON.stringify({
  schema: 'https://vx.veellv.tech/schemas/design-system/v1', schemaVersion: 1, name: '@acme/design', version: '1.0.0',
  tokens: { 'color.brand': { kind: 'color', value: '#3366ff' } }
});

describe('core design-system provider integration', () => {
  it('loads a bounded project-relative provider and projects it to the active visual system', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-core-design-'));
    writeFileSync(join(root, 'design.json'), document);
    const result = loadDesignSystemProvider(root, { format: 'vx-ir', path: 'design.json', name: '@acme/design', version: '1.0.0' });
    const active = resolveActiveDesignSystem(undefined, result, []);
    expect(active?.name).toBe('@acme/design');
    expect(active?.tokens?.['color.brand']).toBe('#3366ff');
  });

  it('fails closed when more than one design-system source is configured', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-core-design-conflict-'));
    writeFileSync(join(root, 'design.json'), document);
    const result = loadDesignSystemProvider(root, { format: 'vx-ir', path: 'design.json', name: '@acme/design', version: '1.0.0' });
    expect(() => resolveActiveDesignSystem({ name: 'manual' }, result, [])).toThrow(/VX_DESIGN_SYSTEM_SOURCE_CONFLICT/);
  });

  it('rejects unknown formats, irrelevant options, source ambiguity, and unknown fields', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-core-design-config-'));
    writeFileSync(join(root, 'design.json'), document);
    expect(() => loadDesignSystemProvider(root, { format: 'figmaa', path: 'design.json', name: '@acme/design', version: '1.0.0' } as never)).toThrow(/format/);
    expect(() => loadDesignSystemProvider(root, { format: 'vx-ir', path: 'design.json', name: '@acme/design', version: '1.0.0', collection: 'x' } as never)).toThrow(/only for figma/);
    expect(() => loadDesignSystemProvider(root, { format: 'vx-ir', path: 'design.json', remote: { kind: 'https', url: 'https://design.example.com/tokens.json' }, name: '@acme/design', version: '1.0.0' } as never)).toThrow(/exactly one source/);
    expect(() => loadDesignSystemProvider(root, { format: 'vx-ir', path: 'design.json', name: '@acme/design', version: '1.0.0', surprise: true } as never)).toThrow(/Unknown/);
  });

  it('rejects traversal and symlink provider sources', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-core-design-path-'));
    const external = join(tmpdir(), `vx-external-${Date.now()}.json`);
    writeFileSync(external, document);
    expect(() => loadDesignSystemProvider(root, { format: 'vx-ir', path: '../escape.json', name: '@acme/design', version: '1.0.0' })).toThrow(/safe project-relative/);
    symlinkSync(external, join(root, 'linked.json'));
    expect(() => loadDesignSystemProvider(root, { format: 'vx-ir', path: 'linked.json', name: '@acme/design', version: '1.0.0' })).toThrow(/non-symlink/);
  });

  it('enforces frozen signed supply-chain policy before accepting a local provider', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-core-design-security-'));
    writeFileSync(join(root, 'design.json'), document);
    const result = importVxDesignSystemIR(document, { name: '@acme/design', version: '1.0.0', source: 'design.json' });
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const attestation = signDesignSystemAttestation(
      createDesignSystemAttestation({ sourcePath: 'design.json', source: document, result }),
      { signer: 'org:design', privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }) }
    );
    writeDesignSystemLockfile(root, createDesignSystemLockfile([{ path: 'design.json', configuredFormat: 'vx-ir', attestation }]));
    const policy = { requireLockfile: true, frozenLockfile: true, requireSignatures: true, allowedSigners: ['org:design'], allowedFormats: ['vx-ir'] as const, allowedDesignSystems: ['@acme/design'], publicKeys: { 'org:design': publicKey.export({ type: 'spki', format: 'pem' }).toString() } };
    expect(loadDesignSystemProvider(root, { format: 'vx-ir', path: 'design.json', name: '@acme/design', version: '1.0.0' }, policy).revision).toBe(result.revision);
    writeFileSync(join(root, 'design.json'), document.replace('#3366ff', '#000000'));
    expect(() => loadDesignSystemProvider(root, { format: 'vx-ir', path: 'design.json', name: '@acme/design', version: '1.0.0' }, policy)).toThrow(/VX_DESIGN_LOCK_MISMATCH/);
  });

  it('applies organization provider allowlists before parsing denied formats', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-core-design-preflight-'));
    writeFileSync(join(root, 'design.json'), document);
    expect(() => loadDesignSystemProvider(root, { format: 'dtcg', path: 'design.json', name: '@acme/design', version: '1.0.0' }, { allowedFormats: ['vx-ir'] })).toThrow(/VX_DESIGN_SUPPLY_CHAIN_FORMAT_DENIED/);
  });

  it('acquires a remote provider only through explicit policy and exact lockfile provenance', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-core-design-remote-'));
    const config = { format: 'vx-ir' as const, remote: { kind: 'https' as const, url: 'https://design.example.com/tokens.json' }, name: '@acme/design', version: '1.0.0' };
    const policy = { remote: { enabled: true, allowedHosts: ['design.example.com'] }, requireLockfile: true, frozenLockfile: true };
    const transport: RemoteHttpTransport = { async request() { return { status: 200, body: document, headers: { 'content-type': 'application/json' } }; } };
    await expect(loadDesignSystemProviderWithSource(root, config, policy, { transport })).rejects.toThrow(/VX_DESIGN_LOCK_REQUIRED/);
    const bootstrap = await loadDesignSystemProviderWithSource(root, config, policy, { verifySupplyChain: false, transport });
    const attestation = createDesignSystemAttestation({ sourcePath: bootstrap.sourceId, source: bootstrap.source, result: bootstrap.result });
    writeDesignSystemLockfile(root, createDesignSystemLockfile([{ path: bootstrap.sourceId, configuredFormat: 'vx-ir', attestation }]));
    const loaded = await loadDesignSystemProviderWithSource(root, config, policy, { transport });
    expect(loaded.result.system.name).toBe('@acme/design');
    expect(loaded.remote?.host).toBe('design.example.com');
    expect(loaded.sourceId).toMatch(/^remote\/[a-f0-9]{64}$/);
  });

  it('requires a frozen lock before an offline remote build can trust cached bytes', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-core-design-offline-'));
    const config = { format: 'vx-ir' as const, remote: { kind: 'https' as const, url: 'https://design.example.com/tokens.json' }, name: '@acme/design', version: '1.0.0' };
    const onlinePolicy = { remote: { enabled: true, allowedHosts: ['design.example.com'] } };
    const transport: RemoteHttpTransport = { async request() { return { status: 200, body: document, headers: { 'content-type': 'application/json' } }; } };
    const bootstrap = await loadDesignSystemProviderWithSource(root, config, onlinePolicy, { verifySupplyChain: false, transport });
    const attestation = createDesignSystemAttestation({ sourcePath: bootstrap.sourceId, source: bootstrap.source, result: bootstrap.result });
    writeDesignSystemLockfile(root, createDesignSystemLockfile([{ path: bootstrap.sourceId, configuredFormat: 'vx-ir', attestation }]));
    await expect(loadDesignSystemProviderWithSource(root, config, { ...onlinePolicy, requireLockfile: true, remote: { ...onlinePolicy.remote, offline: true } })).rejects.toThrow(/OFFLINE_REQUIRES_FROZEN_LOCK/);
    const loaded = await loadDesignSystemProviderWithSource(root, config, { ...onlinePolicy, requireLockfile: true, frozenLockfile: true, remote: { ...onlinePolicy.remote, offline: true } });
    expect(loaded.remote?.offline).toBe(true);
    expect(loaded.remote?.fromCache).toBe(true);
  });
});
