import { describe, expect, it } from 'vitest';
import pwaIntegration from '../src/index.js';
import { normalizePWAOptions, pwa, pwaGrant } from '../src/config.js';
import { createPWAFoundationArtifact } from '../src/foundation.js';
import { createPWAManifest, snapshotPWAConfig } from '../src/manifest.js';
import { sha256Hex } from '../src/sha256.js';

describe('PWA foundation and P3 contracts', () => {
  it('normalizes P3 options fail-closed', () => {
    expect(normalizePWAOptions()).toMatchObject({ enabled: true, display: 'standalone', icons: 'auto', precache: { strategy: 'critical' } });
    expect(normalizePWAOptions({ enabled: false })).toMatchObject({ enabled: false });
    expect(() => normalizePWAOptions({ future: true })).toThrow('VX_PWA_UNKNOWN_OPTION');
    expect(() => normalizePWAOptions({ scope: 'https://example.com/' })).toThrow('root-relative');
  });

  it('creates typed activation and the exact P3 grant', () => {
    expect(pwa().name).toBe('@vx-foundation/pwa');
    expect(pwaGrant()).toEqual({
      capabilities: ['build', 'emit-file', 'document-metadata', 'service-worker'],
      permissions: ['write-output'],
      outputWrite: ['vx.pwa.json', 'client/manifest.webmanifest']
    });
  });

  it('hashes deterministically', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('creates a deterministic manifest from the VX Asset Manifest', () => {
    const options = normalizePWAOptions({
      themeColor: '#091640',
      shortcuts: [{ name: 'Dashboard', url: '/app/dashboard' }]
    });
    const config = snapshotPWAConfig({ site: 'https://example.com/app/', seo: { title: 'VX App' } });
    const buildResult = mockBuildResult();
    const first = createPWAManifest(options, config, buildResult);
    const second = createPWAManifest(options, config, buildResult);
    expect(first.serialized).toBe(second.serialized);
    expect(first.artifact.fingerprint).toBe(second.artifact.fingerprint);
    expect(first.manifest.start_url).toBe('/app/');
    expect(first.manifest.scope).toBe('/app/');
    expect(first.manifest.icons.map((icon) => icon.purpose)).toEqual(['any', 'any', 'maskable']);
  });

  it('creates a P1 foundation descriptor without activating later capabilities', () => {
    const manifest = createPWAManifest(
      normalizePWAOptions({ name: 'VX App' }),
      snapshotPWAConfig({}),
      mockBuildResult()
    );
    const artifact = createPWAFoundationArtifact({ mode: 'production', adapter: 'node', targets: ['browser', 'server'] }, manifest.artifact);
    expect(artifact.phase).toBe('installation-ux');
    expect(artifact.capabilities.manifest).toBe('active');
    expect(artifact.capabilities['service-worker']).toBe('planned');
    expect(artifact.fingerprint).toMatch(/^sha256:[a-f0-9]{64}$/);
  });

  it('declares the bounded P3 security surface', () => {
    const integration = pwaIntegration();
    expect(integration.manifest?.capabilities).toEqual(['build', 'emit-file', 'document-metadata', 'service-worker']);
    expect(integration.manifest?.permissions).toEqual(['write-output']);
    expect(integration.manifest?.deterministic).toBe(true);
  });
});

function mockBuildResult() {
  const assets = [
    { sourcePath: 'public/pwa-192x192.png', publicPath: '/assets/pwa-192.hash.png', metadata: { width: 192, height: 192, format: 'png', mediaType: 'image/png' } },
    { sourcePath: 'public/pwa-512x512.png', publicPath: '/assets/pwa-512.hash.png', metadata: { width: 512, height: 512, format: 'png', mediaType: 'image/png' } },
    { sourcePath: 'public/pwa-maskable-512x512.png', publicPath: '/assets/pwa-maskable.hash.png', metadata: { width: 512, height: 512, format: 'png', mediaType: 'image/png' } }
  ];
  return { assets: { assets, bySource: Object.fromEntries(assets.map((asset) => [asset.sourcePath, asset.publicPath])) } };
}
