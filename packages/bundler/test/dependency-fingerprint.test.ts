import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { dependencyFingerprint, externalSourceFingerprint } from '../src/build/fingerprint.js';

const workspaces: string[] = [];

function createWorkspace(): { app: string; linked: string; installed: string; lockfile: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-dependency-fingerprint-'));
  workspaces.push(root);
  const app = path.join(root, 'app');
  const linked = path.join(root, 'linked-lib');
  const installed = path.join(app, 'node_modules', 'installed-lib');
  fs.mkdirSync(path.join(linked, 'dist'), { recursive: true });
  fs.mkdirSync(installed, { recursive: true });
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'app', dependencies: { 'linked-lib': 'workspace:*', 'installed-lib': '^1.0.0' } }));
  fs.writeFileSync(path.join(linked, 'package.json'), JSON.stringify({ name: 'linked-lib', version: '1.0.0' }));
  fs.writeFileSync(path.join(linked, 'dist', 'index.js'), 'export const value = 1;\n');
  fs.writeFileSync(path.join(installed, 'package.json'), JSON.stringify({ name: 'installed-lib', version: '1.0.0' }));
  fs.symlinkSync(linked, path.join(app, 'node_modules', 'linked-lib'), 'junction');
  const lockfile = path.join(root, 'pnpm-lock.yaml');
  fs.writeFileSync(lockfile, 'lockfileVersion: 9\n');
  return { app, linked, installed, lockfile };
}

afterEach(() => {
  for (const root of workspaces.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('incremental build dependency fingerprint', () => {
  it('is stable while nothing outside the application changes', () => {
    const { app } = createWorkspace();
    expect(dependencyFingerprint(app)).toBe(dependencyFingerprint(app));
  });

  it('changes when the lockfile changes', () => {
    const { app, lockfile } = createWorkspace();
    const before = dependencyFingerprint(app);
    fs.appendFileSync(lockfile, 'packages: {}\n');
    expect(dependencyFingerprint(app)).not.toBe(before);
  });

  it('changes when an installed dependency resolves to another version', () => {
    const { app, installed } = createWorkspace();
    const before = dependencyFingerprint(app);
    fs.writeFileSync(path.join(installed, 'package.json'), JSON.stringify({ name: 'installed-lib', version: '1.0.1' }));
    expect(dependencyFingerprint(app)).not.toBe(before);
  });

  it('changes when a workspace-linked dependency is rebuilt', () => {
    const { app, linked } = createWorkspace();
    const before = dependencyFingerprint(app);
    fs.writeFileSync(path.join(linked, 'dist', 'index.js'), 'export const value = 2; export const added = true;\n');
    expect(dependencyFingerprint(app)).not.toBe(before);
  });
});

describe('incremental build sources outside the project folder', () => {
  it('changes when a file reached through a path alias changes, and ignores targets inside the project', () => {
    const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-external-fingerprint-'));
    try {
      const app = path.join(workspace, 'app');
      const shared = path.join(workspace, 'shared', 'src');
      fs.mkdirSync(path.join(app, 'src'), { recursive: true });
      fs.mkdirSync(shared, { recursive: true });
      const file = path.join(shared, 'format.ts');
      fs.writeFileSync(file, 'export const format = (value: number) => String(value);');
      fs.utimesSync(file, new Date(1_700_000_000_000), new Date(1_700_000_000_000));

      const targets = [path.join(shared, '*'), path.join(app, 'src', '*')];
      const before = externalSourceFingerprint(app, targets);
      expect(externalSourceFingerprint(app, targets)).toBe(before);
      expect(externalSourceFingerprint(app, [path.join(app, 'src', '*')])).toBe(externalSourceFingerprint(app, []));

      fs.writeFileSync(file, 'export const format = (value: number) => value.toFixed(2);');
      expect(externalSourceFingerprint(app, targets)).not.toBe(before);
      expect(externalSourceFingerprint(app, [path.join(shared, 'format')])).toBe(externalSourceFingerprint(app, targets));
    } finally {
      fs.rmSync(workspace, { recursive: true, force: true });
    }
  });
});
