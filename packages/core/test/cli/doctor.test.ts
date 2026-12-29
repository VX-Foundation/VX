import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { doctorCommand } from '../../src/cli/commands/doctor.js';

const roots: string[] = [];
function project(files: Record<string, string>, dependencies: Record<string, string> = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'vx-cli-doctor-'));
  roots.push(root);
  for (const [path, content] of Object.entries({ 'package.json': JSON.stringify({ name: 'demo-app', version: '1.0.0', dependencies }), ...files })) {
    mkdirSync(join(root, path, '..'), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}
function installed(root: string, name: string, version: string): void {
  mkdirSync(join(root, 'node_modules', '@vx-foundation', name), { recursive: true });
  writeFileSync(join(root, 'node_modules', '@vx-foundation', name, 'package.json'), JSON.stringify({ name: `@vx-foundation/${name}`, version }));
}
function output(): () => string {
  const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  return () => stripVTControlCharacters(log.mock.calls.flat().join('\n'));
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe('vx doctor', () => {
  it('passes a project that has pages and tells what it found', async () => {
    const root = project({ 'src/pages/page.vx': '#view\n  Text("Home")\n#end view\n' });
    const text = output();
    await doctorCommand(root);
    expect(text()).toMatch(/PASS Node\.js: \d+\./u);
    expect(text()).toContain('PASS VX sources: 1 file');
    expect(text()).toContain('PASS VX lockfile: not required until package mutation');
  });

  it('accepts a server project by its entry module, without pages', async () => {
    const root = project({ 'src/server/app.module.ts': 'export class AppModule {}\n' });
    const text = output();
    await doctorCommand(root);
    expect(text()).toContain('PASS VX sources: server module entrypoint');
  });

  it('fails a folder with nothing to build and a lockfile that cannot be read', async () => {
    const root = project({ 'vx.lock': '{ not json' });
    const text = output();
    await expect(doctorCommand(root)).rejects.toThrow('VX doctor found blocking problems.');
    expect(text()).toContain('FAIL VX sources: 0 files');
    expect(text()).toContain('FAIL VX lockfile:');
  });

  it('fails when the VX packages of the project are at different versions', async () => {
    const root = project({ 'src/pages/page.vx': '#view\n  Text("Home")\n#end view\n' }, { '@vx-foundation/core': '^0.4.0', '@vx-foundation/icons': '^0.3.1' });
    installed(root, 'core', '0.4.0');
    installed(root, 'icons', '0.3.1');
    const text = output();
    await expect(doctorCommand(root)).rejects.toThrow('VX doctor found blocking problems.');
    expect(text()).toMatch(/FAIL VX packages:.*0\.3\.1/su);
  });

  it('writes a report without colours and without the folders of the machine', async () => {
    const root = project({ 'src/pages/page.vx': '#view\n  Text("Home")\n#end view\n', 'src/pages/about/page.vx': '#view\n  Text("About")\n#end view\n' }, { '@vx-foundation/core': '^0.4.0' });
    installed(root, 'core', '0.4.0');
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    await doctorCommand(root, { report: true, version: '0.4.0' });
    const report = log.mock.calls.flat().join('\n');
    expect(stripVTControlCharacters(report)).toBe(report);
    expect(report).not.toContain(root);
    expect(report).toContain('0.4.0');
    expect(report).toContain('@vx-foundation/core');
    expect(report).toContain('2 files');
  });
});
