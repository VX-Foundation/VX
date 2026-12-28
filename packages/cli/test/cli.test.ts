import { describe, expect, it } from 'vitest';
import { PROJECT_TEMPLATES } from '../src/scaffold/templates.js';
import { promptScaffoldOptions } from '../src/scaffold/prompt.js';
import { checkCommand, collectVXFiles, detectPackageManager, lintCommand, testCommand } from '../src/commands/workspace.js';
import { formatDoctorReport, hideFolders, installedVXPackages } from '../src/commands/doctor-report.js';
import { officialExternalFrameworkDiagnosticHints } from '../src/scaffold/external-framework.js';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

describe('VX CLI surface', () => {
  it('publishes every advertised project template', () => {
    expect(PROJECT_TEMPLATES).toEqual(['basic', 'starter', 'fullstack', 'api', 'library']);
  });

  it('writes a doctor report that fills the bug report form and names no folder', () => {
    const report = formatDoctorReport(
      { vx: '0.4.0', node: '22.14.0', system: 'Linux 6.8.0 x64', packageManager: 'npm 10.9.2', adapter: 'static', packages: [{ name: '@vx-foundation/core', version: '0.4.0' }] },
      [{ name: 'Node.js', ok: true, detail: '22.14.0' }, { name: 'VX configuration', ok: false, detail: 'Unknown adapter' }]
    );
    expect(report.split('\n').slice(0, 5)).toEqual([
      'VX version',
      '0.4.0',
      '',
      'Environment',
      'Node 22.14.0, Linux 6.8.0 x64, npm 10.9.2, adapter static, browser: <name and version, when the problem is in the browser>'
    ]);
    expect(report).toContain('- FAIL VX configuration: Unknown adapter');
    expect(report).toContain('- @vx-foundation/core 0.4.0');
  });

  it('keeps the project and home folders out of the doctor report', () => {
    expect(hideFolders("Cannot read 'C:\\Users\\ana\\site\\vx.config.ts' (C:/Users/ana/site/src)", 'C:\\Users\\ana\\site', 'C:\\Users\\ana'))
      .toBe("Cannot read '<project>\\vx.config.ts' (<project>/src)");
    expect(hideFolders('/home/ana/.npmrc is not readable', '/home/ana/site', '/home/ana')).toBe('<home>/.npmrc is not readable');
  });

  it('lists the VX packages of a project with the version that is installed', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-doctor-report-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ dependencies: { '@vx-foundation/core': '^0.4.0', left: '1.0.0' }, devDependencies: { '@vx-foundation/cli': '^0.4.0' } }));
    mkdirSync(join(root, 'node_modules/@vx-foundation/core'), { recursive: true });
    writeFileSync(join(root, 'node_modules/@vx-foundation/core/package.json'), JSON.stringify({ version: '0.4.0' }));
    expect(installedVXPackages(root)).toEqual([
      { name: '@vx-foundation/cli', version: 'not installed' },
      { name: '@vx-foundation/core', version: '0.4.0' }
    ]);
  });

  it('prefers the declared package manager over stale lockfiles', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-package-manager-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ packageManager: 'bun@1.1.0' }));
    writeFileSync(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9');
    expect(detectPackageManager(root)).toBe('bun');
  });

  it('resolves non-interactive scaffold defaults and validation', async () => {
    const previous = process.env['npm_config_user_agent'];
    try {
      process.env['npm_config_user_agent'] = 'pnpm/11.19.0 node/v22.14.0';
      const selected = await promptScaffoldOptions(' My App ', {
        template: 'starter',
        packageManager: 'pnpm',
        externalFramework: 'react',
        overwrite: true,
        yes: true
      });
      expect(selected).toEqual({ name: 'my-app', template: 'starter', packageManager: 'pnpm', externalFramework: 'react', overwrite: true });
      const defaults = await promptScaffoldOptions('', { yes: true });
      expect(defaults).toEqual({ name: 'vx-project', template: 'basic', packageManager: 'pnpm', externalFramework: 'pure-vx', overwrite: false });
      await expect(promptScaffoldOptions('bad', { packageManager: 'unsupported', yes: true })).rejects.toThrow(/Unsupported package manager/);
    } finally {
      if (previous === undefined) delete process.env['npm_config_user_agent'];
      else process.env['npm_config_user_agent'] = previous;
    }
  });

  it('checks and lints a canonical VX file and resolves workspace files', () => {
    const templateFile = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'basic', 'src', 'pages', 'page.vx');
    expect(collectVXFiles(templateFile)).toEqual([templateFile]);
    expect(collectVXFiles(dirname(templateFile))).toContain(templateFile);
    expect(() => collectVXFiles(join(dirname(templateFile), 'missing.vx'))).toThrow(/does not exist/);
    checkCommand(templateFile);
    lintCommand(templateFile);
  });

  it('runs configured unit commands and skips unknown layers without executing the suite', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-workspace-'));
    writeFileSync(join(root, 'package.json'), JSON.stringify({ packageManager: 'npm@10.8.0', scripts: { test: 'node --version' } }));
    testCommand(root, { kind: 'unit' });
    testCommand(root, { kind: 'component' });
    expect(() => testCommand(root, { kind: 'unknown' })).toThrow(/Unknown VX test kind/);
  }, 20_000);

  it('uses the project package manager in external-framework diagnostics', () => {
    const commandByManager = {
      npm: 'npm install @vx-foundation/react',
      pnpm: 'pnpm add @vx-foundation/react',
      yarn: 'yarn add @vx-foundation/react',
      bun: 'bun add @vx-foundation/react'
    } as const;
    for (const [manager, command] of Object.entries(commandByManager)) {
      const react = officialExternalFrameworkDiagnosticHints(
        manager as keyof typeof commandByManager
      ).find((hint) => hint.adapterId === '@vx-foundation/react');
      expect(react?.installCommand).toBe(command);
    }
  });
});
