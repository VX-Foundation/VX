import { describe, it, expect } from 'vitest';
import { loadConfig } from '../src/config.js';
import { runIntegrations } from '../src/integration.js';
import { join, resolve } from 'node:path';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const dirname = fileURLToPath(new URL('.', import.meta.url));

describe('Core Orchestrator', () => {
  it('loads missing config with defaults', async () => {
    const config = await loadConfig('/non-existent-dir');
    expect(config.adapter).toBe('node');
    expect(config.srcDir).toBe('src');
    expect(config.integrations).toEqual([]);
  });

  it('loads real config file', async () => {
    const fixtureRoot = resolve(dirname, 'fixture');
    const config = await loadConfig(fixtureRoot);
    expect(config.adapter).toBe('static');
    expect(config.integrations.length).toBe(1);
    expect(config.integrations[0]!.name).toBe('@vx-foundation/plugins/sitemap');
  }, 15_000);

  it('runs integrations from config', async () => {
    const fixtureRoot = resolve(dirname, 'fixture');
    const config = await loadConfig(fixtureRoot);
    const context = await runIntegrations(config);

    expect(context.installed.map((plugin) => plugin.name)).toContain('@vx-foundation/plugins/sitemap');
  });

  it('propagates missing dependencies imported by an existing config', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-config-error-'));
    writeFileSync(join(root, 'vx.config.mjs'), `import 'vx-package-that-does-not-exist';\nexport default {};\n`);
    await expect(loadConfig(root)).rejects.toThrow(/vx-package-that-does-not-exist|Cannot find/);
  });

  it('loads the global SEO indexing policy from vx.config', async () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-seo-config-'));
    writeFileSync(join(root, 'vx.config.mjs'), `export default { seo: { indexing: false, title: 'Internal dashboard' } };\n`);
    const config = await loadConfig(root);
    expect(config.seo).toMatchObject({ indexing: false, title: 'Internal dashboard', enabled: true, robotsTxt: true });
  });

  it('maps the shared site origin into SEO and supports the private-app shorthand', async () => {
    const publicRoot = mkdtempSync(join(tmpdir(), 'vx-site-config-'));
    writeFileSync(join(publicRoot, 'vx.config.mjs'), `export default { site: 'https://example.com' };\n`);
    const publicConfig = await loadConfig(publicRoot);
    expect(publicConfig.site).toBe('https://example.com');
    expect(publicConfig.seo).toMatchObject({ siteUrl: 'https://example.com', indexing: true });

    const privateRoot = mkdtempSync(join(tmpdir(), 'vx-private-seo-config-'));
    writeFileSync(join(privateRoot, 'vx.config.mjs'), `export default { seo: false };\n`);
    const privateConfig = await loadConfig(privateRoot);
    expect(privateConfig.seo).toMatchObject({ enabled: false, indexing: false, sitemap: { enabled: false } });

    const titledPrivateRoot = mkdtempSync(join(tmpdir(), 'vx-private-title-config-'));
    writeFileSync(join(titledPrivateRoot, 'vx.config.mjs'), `export default { seo: { enabled: false, title: 'Internal Portal', titleTemplate: '{title} · Internal Portal' } };\n`);
    const titledPrivateConfig = await loadConfig(titledPrivateRoot);
    expect(titledPrivateConfig.seo).toMatchObject({ enabled: false, indexing: false, title: 'Internal Portal', titleTemplate: '{title} · Internal Portal' });
  });
});
