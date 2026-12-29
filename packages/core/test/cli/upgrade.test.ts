import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRelease, upgradeCommand } from '../../src/cli/commands/upgrade.js';
import { applyUpgradePlan, compareVersions, describeUpgradePlan, planUpgrade, type UpgradeProject, type UpgradeTarget } from '../../src/cli/commands/upgrade-plan.js';

const target: UpgradeTarget = {
  version: '0.4.0',
  breaking: { '0.3.0': ['Route access rules also guard endpoints.'], '0.4.0': ['A project lists one framework package.', 'Icons are an optional package.'], '0.5.0': ['Not released yet.'] }
};
const project = (manifest: Record<string, unknown>, extra: Partial<UpgradeProject> = {}): UpgradeProject => ({ manifest, installed: {}, imported: new Set(), usesIcons: false, packageLibraryFiles: [], ...extra });

describe('order of versions', () => {
  it('follows Semantic Versioning, prereleases included', () => {
    expect(compareVersions('0.2.0', '0.4.0')).toBeLessThan(0);
    expect(compareVersions('0.10.0', '0.9.9')).toBeGreaterThan(0);
    expect(compareVersions('0.4.0', '0.4.0')).toBe(0);
    expect(compareVersions('0.4.0-next.2', '0.4.0')).toBeLessThan(0);
    expect(compareVersions('0.4.0-next.2', '0.4.0-next.10')).toBeLessThan(0);
    expect(compareVersions('0.4.0-canary.1', '0.4.0-next.1')).toBeLessThan(0);
    expect(() => compareVersions('latest', '0.4.0')).toThrow(/not a version/u);
  });
});

describe('plan of an upgrade', () => {
  const old = {
    name: 'app',
    dependencies: { '@vx-foundation/core': '^0.2.0', '@vx-foundation/runtime': '^0.2.0', '@vx-foundation/router': '^0.2.0', '@vx-foundation/seo': '^0.2.0', '@vx-foundation/server': '^0.2.0', left: '^1.0.0' },
    devDependencies: { '@vx-foundation/cli': '^0.2.0', typescript: '^5.8.3' }
  };

  it('takes a 0.2 project to 0.4: one version, the command inside the core, icons only when used', () => {
    const plan = planUpgrade(project(old, { imported: new Set(['@vx-foundation/router', '@vx-foundation/seo']), usesIcons: true, packageLibraryFiles: ['scripts/pack.ts'] }), target);
    expect(plan).toMatchObject({ from: '0.2.0', to: '0.4.0', upToDate: false });
    expect(plan.removed.map((item) => item.name)).toEqual(['@vx-foundation/runtime', '@vx-foundation/seo', '@vx-foundation/cli']);
    // The router stays: the code of the project imports it.
    expect(plan.versions.map((item) => `${item.name} ${item.previous} -> ${item.next}`)).toEqual([
      '@vx-foundation/core ^0.2.0 -> ^0.4.0', '@vx-foundation/router ^0.2.0 -> ^0.4.0', '@vx-foundation/server ^0.2.0 -> ^0.4.0'
    ]);
    expect(plan.added.map((item) => item.name)).toEqual(['@vx-foundation/icons']);
    // Only the releases after the one the project has, up to the target.
    expect(plan.breaking.map((item) => item.version)).toEqual(['0.3.0', '0.4.0', '0.4.0']);
    expect(plan.manual).toEqual([
      "Change the imports of '@vx-foundation/seo' to '@vx-foundation/router/seo'.",
      "In scripts/pack.ts, import 'packageLibrary' from '@vx-foundation/core/package' instead of '@vx-foundation/core'."
    ]);

    const next = applyUpgradePlan(old, plan);
    expect(next).toEqual({
      name: 'app',
      dependencies: { '@vx-foundation/core': '^0.4.0', '@vx-foundation/icons': '^0.4.0', '@vx-foundation/router': '^0.4.0', '@vx-foundation/server': '^0.4.0', left: '^1.0.0' },
      devDependencies: { typescript: '^5.8.3' }
    });
    // The manifest given to the plan is not changed.
    expect(old.devDependencies['@vx-foundation/cli']).toBe('^0.2.0');
    const text = describeUpgradePlan(plan).join('\n');
    expect(text).toContain('VX 0.2.0 -> 0.4.0');
    expect(text).toContain('[0.4.0] Icons are an optional package.');
    expect(text).toContain('To do by hand after the upgrade');
  });

  it('applies the changes of a release when the target is a prerelease of it', () => {
    const manifest = { devDependencies: { '@vx-foundation/cli': '^0.2.0' } };
    const early = planUpgrade(project(manifest), { version: '0.4.0-next.1', breaking: { '0.4.0': ['Three packages were merged.'] } });
    expect(early.removed.map((item) => item.name)).toEqual(['@vx-foundation/cli']);
    expect(early.breaking).toEqual([{ version: '0.4.0', text: 'Three packages were merged.' }]);
    // A project already on that prerelease has crossed the release and is not asked again.
    const later = planUpgrade(project({ dependencies: { '@vx-foundation/core': '^0.4.0-next.1' } }, { installed: { '@vx-foundation/core': '0.4.0-next.1' } }), { version: '0.4.0', breaking: { '0.4.0': ['Three packages were merged.'] } });
    expect(later.breaking).toEqual([]);
  });

  it('adds the core to a project that only had the old command package', () => {
    const plan = planUpgrade(project({ devDependencies: { '@vx-foundation/cli': '^0.2.0' } }), target);
    expect(plan.added.map((item) => item.name)).toEqual(['@vx-foundation/core']);
    expect(applyUpgradePlan({ devDependencies: { '@vx-foundation/cli': '^0.2.0' } }, plan)).toEqual({ dependencies: { '@vx-foundation/core': '^0.4.0' } });
  });

  it('reads the release from what is installed, not from the range', () => {
    const manifest = { dependencies: { '@vx-foundation/core': '^0.4.0', '@vx-foundation/react': '^0.4.0' } };
    const behind = planUpgrade(project(manifest, { installed: { '@vx-foundation/core': '0.4.0', '@vx-foundation/react': '0.4.0' } }), { version: '0.4.1', breaking: {} });
    expect(behind).toMatchObject({ from: '0.4.0', to: '0.4.1', upToDate: false, removed: [], breaking: [] });
    expect(behind.versions).toHaveLength(2);
  });

  it('has nothing to do when the project is at the target, and aligns packages that are out of step', () => {
    const manifest = { dependencies: { '@vx-foundation/core': '^0.4.0', '@vx-foundation/react': '^0.4.0' } };
    const same = planUpgrade(project(manifest, { installed: { '@vx-foundation/core': '0.4.0', '@vx-foundation/react': '0.4.0' } }), target);
    expect(same.upToDate).toBe(true);
    expect(describeUpgradePlan(same)).toEqual(['The project is already at VX 0.4.0: every VX package has that version. Nothing to do.']);
    const outOfStep = planUpgrade(project(manifest, { installed: { '@vx-foundation/core': '0.4.0', '@vx-foundation/react': '0.2.0' } }), target);
    expect(outOfStep.upToDate).toBe(false);
    expect(describeUpgradePlan(outOfStep)[0]).toContain('out of step');
  });

  it('refuses to go back to an older release and leaves local ranges alone', () => {
    expect(() => planUpgrade(project({ dependencies: { '@vx-foundation/core': '^0.4.0' } }), { version: '0.1.2', breaking: {} })).toThrow(/which is older/u);
    expect(() => planUpgrade(project({ dependencies: { left: '^1.0.0' } }), target)).toThrow(/declares no @vx-foundation package/u);
    const plan = planUpgrade(project({ dependencies: { '@vx-foundation/core': '^0.3.1', '@vx-foundation/data': 'workspace:*' } }), target);
    expect(plan.untouched).toEqual(['@vx-foundation/data (workspace:*)']);
    expect(plan.versions.map((item) => item.name)).toEqual(['@vx-foundation/core']);
  });
});

describe('answer of the registry', () => {
  it('reads the version and the notes, with and without notes', () => {
    expect(parseRelease('"0.2.0"', 'next')).toEqual({ version: '0.2.0', breaking: {} });
    expect(parseRelease(JSON.stringify({ version: '0.4.0', vxUpgrade: { breaking: { '0.4.0': ['One.', 7, 'Two.'] } } }), 'latest')).toEqual({ version: '0.4.0', breaking: { '0.4.0': ['One.', 'Two.'] } });
    expect(() => parseRelease('not json', 'latest')).toThrow(/could not be read/u);
    expect(() => parseRelease('{}', 'latest')).toThrow(/names no version/u);
  });

  it('drops control characters from notes before they reach the terminal', () => {
    const release = parseRelease(JSON.stringify({ version: '0.4.0', vxUpgrade: { breaking: { '0.4.0': ['Clear\u001b[2J the screen'] } } }), 'latest');
    expect(release.breaking['0.4.0']).toEqual(['Clear [2J the screen']);
  });
});

describe('vx upgrade in a project folder', () => {
  const roots: string[] = [];
  afterEach(() => { vi.restoreAllMocks(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
  const create = (): string => {
    const root = mkdtempSync(join(tmpdir(), 'vx-upgrade-'));
    roots.push(root);
    mkdirSync(join(root, 'src', 'pages'), { recursive: true });
    mkdirSync(join(root, 'node_modules', 'ignored'), { recursive: true });
    writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'app', dependencies: { '@vx-foundation/core': '^0.2.0', '@vx-foundation/runtime': '^0.2.0' }, devDependencies: { '@vx-foundation/cli': '^0.2.0' } }, null, 4)}\n`);
    writeFileSync(join(root, 'src', 'pages', 'page.vx'), '#view\nButton { label: "Menu" iconLeft: "bars" }\n#end view\n');
    writeFileSync(join(root, 'src', 'pack.ts'), "import { defineConfig, packageLibrary } from '@vx-foundation/core';\nexport { defineConfig, packageLibrary };\n");
    // Code inside node_modules is not the code of the project.
    writeFileSync(join(root, 'node_modules', 'ignored', 'index.js'), "import '@vx-foundation/runtime';\n");
    return root;
  };

  it('prints the plan and changes nothing without --write', () => {
    const root = create();
    const before = readFileSync(join(root, 'package.json'), 'utf8');
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    upgradeCommand(root, { lookup: (_root, tag) => { expect(tag).toBe('latest'); return target; } });
    const printed = log.mock.calls.map((call) => String(call[0])).join('\n');
    expect(printed).toContain('VX 0.2.0 -> 0.4.0');
    expect(printed).toContain('@vx-foundation/icons: icons are an optional package');
    expect(printed).toContain("In src/pack.ts, import 'packageLibrary'");
    expect(printed).toContain("Run 'vx upgrade --write' to apply this plan.");
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe(before);
  });

  it('writes package.json with --write, keeping its indentation', () => {
    const root = create();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    upgradeCommand(root, { write: true, noInstall: true, tag: 'next', lookup: () => target });
    const written = readFileSync(join(root, 'package.json'), 'utf8');
    expect(JSON.parse(written)).toEqual({ name: 'app', dependencies: { '@vx-foundation/core': '^0.4.0', '@vx-foundation/icons': '^0.4.0' } });
    expect(written).toContain('\n    "name": "app"');
  });

  it('refuses a tag that is not a tag before anything runs', () => {
    expect(() => upgradeCommand(create(), { tag: 'latest & echo x' })).toThrow(/not a distribution tag/u);
  });
});
