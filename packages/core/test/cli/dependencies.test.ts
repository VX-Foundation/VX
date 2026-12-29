import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDependencyCommand, pinResolvedTags, removeDependencyCommand, synchronizeLockfile, updateDependencyCommand } from '../../src/cli/commands/dependencies.js';

const roots: string[] = [];
function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'vx-cli-deps-'));
  roots.push(root);
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'demo-app', version: '1.0.0', dependencies: {} }, null, 2)}\n`);
  return root;
}
const manifest = (root: string): { dependencies: Record<string, string>; devDependencies: Record<string, string> } => JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('dependency commands', () => {
  it('declares a package without installing it when asked to', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(() => addDependencyCommand('left-pad@^1.3.0', { noInstall: true }, root)).not.toThrow();
    expect(manifest(root).dependencies['left-pad']).toBe('^1.3.0');
  });

  it('adds an official extra by its short name at the version of the installed framework', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    mkdirSync(join(root, 'node_modules', '@vx-foundation', 'core'), { recursive: true });
    writeFileSync(join(root, 'node_modules', '@vx-foundation', 'core', 'package.json'), JSON.stringify({ name: '@vx-foundation/core', version: '0.4.3' }));
    addDependencyCommand('icons', { noInstall: true, frameworkVersion: '0.9.0' }, root);
    expect(manifest(root).dependencies['@vx-foundation/icons']).toBe('^0.4.3');
    // A tool of the developer's machine goes to devDependencies without being asked.
    addDependencyCommand('devtools', { noInstall: true, frameworkVersion: '0.9.0' }, root);
    expect(manifest(root).devDependencies['@vx-foundation/devtools']).toBe('^0.4.3');
  });

  it('removes an official extra by the same short name', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    addDependencyCommand('icons', { noInstall: true, frameworkVersion: '0.9.0' }, root);
    expect(manifest(root).dependencies['@vx-foundation/icons']).toBe('^0.9.0');
    removeDependencyCommand('icons', { noInstall: true }, root);
    expect(manifest(root).dependencies?.['@vx-foundation/icons']).toBeUndefined();
  });

  it('uses the version of the command for an extra when the project has no framework installed', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    addDependencyCommand('icons', { noInstall: true, frameworkVersion: '0.9.0' }, root);
    expect(manifest(root).dependencies['@vx-foundation/icons']).toBe('^0.9.0');
  });

  it('replaces a distribution tag with the version that was installed', () => {
    const root = project();
    writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'demo-app', dependencies: { 'left-pad': 'latest', kept: 'next' } }, null, 2)}\n`);
    mkdirSync(join(root, 'node_modules', 'left-pad'), { recursive: true });
    writeFileSync(join(root, 'node_modules', 'left-pad', 'package.json'), JSON.stringify({ name: 'left-pad', version: '1.4.2' }));
    pinResolvedTags(root, [
      { action: 'update', name: 'left-pad', kind: 'dependencies', next: 'latest' },
      { action: 'update', name: 'kept', kind: 'dependencies', next: 'next' }
    ]);
    expect(manifest(root).dependencies).toEqual({ 'left-pad': '^1.4.2', kept: 'next' });
  });

  it('puts a package in the group that was asked for, and refuses two groups at once', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    addDependencyCommand('left-pad@^1.3.0', { noInstall: true, peer: true }, root);
    addDependencyCommand('right-pad@^1.0.0', { noInstall: true, optional: true }, root);
    addDependencyCommand('vitest@^3.0.0', { noInstall: true, dev: true }, root);
    const written = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, Record<string, string>>;
    expect(written['peerDependencies']).toEqual({ 'left-pad': '^1.3.0' });
    expect(written['optionalDependencies']).toEqual({ 'right-pad': '^1.0.0' });
    expect(written['devDependencies']).toEqual({ vitest: '^3.0.0' });
    expect(() => addDependencyCommand('other@^1.0.0', { noInstall: true, dev: true, peer: true }, root)).toThrow('Choose only one of --dev, --peer, or --optional.');
  });

  it('says so when nothing had to change, and leaves package.json as it was', () => {
    const root = project();
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const before = readFileSync(join(root, 'package.json'), 'utf8');
    removeDependencyCommand('never-declared', { noInstall: true }, root);
    expect(log.mock.calls.flat().join('\n')).toContain('No dependency changes were required.');
    expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe(before);
  });

  it('updates one package, or every VX package when none is named', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(() => updateDependencyCommand(undefined, { noInstall: true }, root)).toThrow('No VX packages are declared in this project.');
    addDependencyCommand('left-pad@^1.3.0', { noInstall: true }, root);
    addDependencyCommand('@vx-foundation/core@^0.3.0', { noInstall: true }, root);
    addDependencyCommand('@vx-foundation/server@^0.3.0', { noInstall: true, dev: true }, root);
    updateDependencyCommand('left-pad@^1.4.0', { noInstall: true }, root);
    expect(manifest(root).dependencies['left-pad']).toBe('^1.4.0');
    updateDependencyCommand(undefined, { noInstall: true }, root);
    expect(manifest(root).dependencies['@vx-foundation/core']).toBe('latest');
    expect(manifest(root).devDependencies['@vx-foundation/server']).toBe('latest');
    // A package that is not part of VX is left where it was.
    expect(manifest(root).dependencies['left-pad']).toBe('^1.4.0');
  });

  it('writes the lockfile from what is installed', () => {
    const root = project();
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    addDependencyCommand('left-pad@^1.3.0', { noInstall: true }, root);
    expect(() => synchronizeLockfile(root)).toThrow("Installed package 'left-pad' was not found after dependency mutation.");

    const installed = join(root, 'node_modules', 'left-pad');
    mkdirSync(join(installed, 'lib'), { recursive: true });
    mkdirSync(join(installed, 'node_modules', 'nested'), { recursive: true });
    writeFileSync(join(installed, 'package.json'), JSON.stringify({ name: 'left-pad', version: '1.3.0', dependencies: { tiny: '^1.0.0', broken: 7 } }));
    writeFileSync(join(installed, 'lib', 'index.js'), 'module.exports = 1;');
    writeFileSync(join(installed, 'node_modules', 'nested', 'index.js'), 'ignored');
    synchronizeLockfile(root);
    const lock = JSON.parse(readFileSync(join(root, 'vx.lock'), 'utf8')) as { packages: Record<string, { version: string; integrity: string; resolved: string; dependencies: Record<string, string> }> };
    const entry = lock.packages['left-pad@1.3.0']!;
    expect(entry.version).toBe('1.3.0');
    expect(entry.resolved).toBe('node_modules/left-pad');
    expect(entry.dependencies).toEqual({ tiny: '^1.0.0' });
    expect(entry.integrity).toMatch(/^sha512-/u);

    // The fingerprint follows the files of the package, and not what is installed inside it.
    writeFileSync(join(installed, 'node_modules', 'nested', 'index.js'), 'still ignored');
    synchronizeLockfile(root);
    const same = (JSON.parse(readFileSync(join(root, 'vx.lock'), 'utf8')) as typeof lock).packages['left-pad@1.3.0']!.integrity;
    expect(same).toBe(entry.integrity);
    writeFileSync(join(installed, 'lib', 'index.js'), 'module.exports = 2;');
    synchronizeLockfile(root);
    const changed = (JSON.parse(readFileSync(join(root, 'vx.lock'), 'utf8')) as typeof lock).packages['left-pad@1.3.0']!.integrity;
    expect(changed).not.toBe(entry.integrity);
  });
});
