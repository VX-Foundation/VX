import { describe, expect, it } from 'vitest';
import { reviewLockfileText, reviewPackageManifest, runFuzzCampaign, scanSecrets } from '../src/index.js';

describe('@vx-foundation/security-testing', () => {
  it('runs deterministic fuzz campaigns', async () => expect((await runFuzzCampaign({ seed: 9, iterations: 20, corpus: ['vx'], target() {} })).crashes).toHaveLength(0));
  it('reports the number of main-loop executions before stopping', async () => {
    const report = await runFuzzCampaign({ seed: 3, iterations: 10, corpus: ['vx'], target() { throw new Error('crash'); }, stopAfterFirstCrash: true });
    expect(report.executions).toBe(1);
    expect(report.crashes).toHaveLength(1);
  });
  it('finds private key material', () => expect(scanSecrets(['-----BEGIN ', 'PRIVATE KEY-----'].join('')).some((item) => item.rule === 'private-key')).toBe(true));
  it('rejects lifecycle scripts', () => expect(reviewPackageManifest({ scripts: { postinstall: 'node setup.js' } }).some((item) => item.severity === 'error')).toBe(true));
  it('rejects remote lockfile resolutions without matching package-name false positives', () => {
    expect(reviewLockfileText('packages:\n  dependency-file:\n    resolution: {integrity: sha512-YQ==}').some((item) => item.code === 'VX_SUPPLY_LOCK_REMOTE')).toBe(false);
    expect(reviewLockfileText('packages:\n  pkg:\n    specifier: https://example.invalid/pkg.tgz\n    integrity: sha512-YQ==').some((item) => item.code === 'VX_SUPPLY_LOCK_REMOTE')).toBe(true);
  });
  it('requires integrity by default', () => expect(reviewLockfileText('lockfileVersion: 9').some((item) => item.code === 'VX_SUPPLY_INTEGRITY' && item.severity === 'error')).toBe(true));
});

describe('supply-chain review of remote sources', () => {
  const remoteIssues = (specification: string) => reviewPackageManifest({ dependencies: { tool: specification } }).filter((issue) => issue.code === 'VX_SUPPLY_REMOTE_SPEC');

  it('recognises the Git forms that carry no protocol', () => {
    for (const specification of ['owner/repo', 'owner/repo#v1.2.3', 'git@github.com:owner/repo.git', 'github:owner/repo', 'file:../tool']) {
      expect(remoteIssues(specification), specification).toHaveLength(1);
    }
    for (const specification of ['^1.2.3', '1.x', 'latest', 'npm:other@^2.0.0', 'workspace:*']) {
      expect(remoteIssues(specification), specification).toHaveLength(0);
    }
  });

  it('flags a lockfile entry resolved from a tarball address or a Git repository', () => {
    const integrity = 'integrity: sha512-AAAA\n';
    const codes = (source: string) => reviewLockfileText(source).map((issue) => issue.code);
    expect(codes(`${integrity}resolution: {tarball: https://example.test/tool.tgz}\n`)).toContain('VX_SUPPLY_LOCK_REMOTE');
    expect(codes(`${integrity}resolution: {type: git, repo: example}\n`)).toContain('VX_SUPPLY_LOCK_REMOTE');
    expect(codes(`${integrity}  version: 1.2.3\n`)).not.toContain('VX_SUPPLY_LOCK_REMOTE');
  });
});
