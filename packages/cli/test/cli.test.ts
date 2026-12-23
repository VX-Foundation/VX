import { describe, expect, it } from 'vitest';
import { PROJECT_TEMPLATES } from '../src/scaffold/templates.js';
import { promptScaffoldOptions } from '../src/scaffold/prompt.js';
import { checkCommand, collectVXFiles, detectPackageManager, lintCommand, testCommand } from '../src/commands/workspace.js';
import { officialExternalFrameworkDiagnosticHints } from '../src/scaffold/external-framework.js';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

describe('VX CLI surface', () => {
  it('publishes every advertised project template', () => {
    expect(PROJECT_TEMPLATES).toEqual(['basic', 'starter', 'fullstack', 'api', 'library']);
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
