import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type * as Environment from '../../src/cli/commands/environment.js';

// The package manager is the one thing replaced: what it would download is written by the test.
const run = vi.hoisted(() => vi.fn<(command: string, args: string[], cwd: string) => void>());
vi.mock('../../src/cli/commands/environment.js', async (original) => ({ ...(await original<typeof Environment>()), run }));

const { addDependencyCommand } = await import('../../src/cli/commands/dependencies.js');

const roots: string[] = [];
function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'vx-cli-install-'));
  roots.push(root);
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'demo-app', version: '1.0.0', dependencies: {} }, null, 2)}\n`);
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
  run.mockReset();
});

describe('a dependency change that installs', () => {
  it('installs, writes the version a tag resolved to and records the package in vx.lock', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    run.mockImplementation((_command, args, cwd) => {
      expect(args).toEqual(['install']);
      mkdirSync(join(cwd, 'node_modules', 'left-pad'), { recursive: true });
      writeFileSync(join(cwd, 'node_modules', 'left-pad', 'package.json'), JSON.stringify({ name: 'left-pad', version: '1.3.0' }));
    });
    addDependencyCommand('left-pad@latest', {}, root);
    expect(run).toHaveBeenCalledTimes(1);
    expect((JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }).dependencies['left-pad']).toBe('^1.3.0');
    const lock = JSON.parse(readFileSync(join(root, 'vx.lock'), 'utf8')) as { packages: Record<string, { version: string }> };
    expect(lock.packages['left-pad@1.3.0']?.version).toBe('1.3.0');
  });

  it('puts package.json back as it was when the installation fails', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const before = readFileSync(join(root, 'package.json'), 'utf8');
    run.mockImplementation(() => { throw new Error('npm install exited with code 1.'); });
    expect(() => addDependencyCommand('left-pad@^1.3.0', {}, root)).toThrow('npm install exited with code 1.');
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe(before);
    expect(existsSync(join(root, 'vx.lock'))).toBe(false);
  });
});
