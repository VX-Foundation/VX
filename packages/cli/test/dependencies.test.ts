import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDependencyCommand, pinResolvedTags } from '../src/commands/dependencies.js';

const roots: string[] = [];
function project(): string {
  const root = mkdtempSync(join(tmpdir(), 'vx-cli-deps-'));
  roots.push(root);
  writeFileSync(join(root, 'package.json'), `${JSON.stringify({ name: 'demo-app', version: '1.0.0', dependencies: {} }, null, 2)}\n`);
  return root;
}
const manifest = (root: string): { dependencies: Record<string, string> } => JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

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
});
