import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { typeCheckProject } from '../../src/cli/commands/typecheck-project.js';
import { checkCommand } from '../../src/cli/commands/workspace.js';

const roots: string[] = [];
function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'vx-typecheck-'));
  roots.push(root);
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(join(root, file, '..'), { recursive: true });
    writeFileSync(join(root, file), content);
  }
  return root;
}
const manifest = JSON.stringify({ name: 'demo-api', version: '1.0.0' });
const tsconfig = JSON.stringify({ compilerOptions: { target: 'ES2022', module: 'ESNext', moduleResolution: 'Bundler', strict: true, noEmit: true, skipLibCheck: true, types: [] }, include: ['src/**/*.ts'] });

afterEach(() => { vi.restoreAllMocks(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

describe('project type check', () => {
  it('reports a type error in a TypeScript file of the project', () => {
    const root = project({ 'package.json': manifest, 'tsconfig.json': tsconfig, 'src/server/status.service.ts': 'export const uptime: number = "soon";\n' });
    const result = typeCheckProject(root);
    expect(result?.files).toBe(1);
    expect(result?.diagnostics).toHaveLength(1);
    expect(result?.diagnostics[0]).toMatchObject({ code: 'TS2322', line: 1 });
    expect(result?.diagnostics[0]?.file.replaceAll('\\', '/')).toMatch(/src\/server\/status\.service\.ts$/u);
  });

  it('accepts a correct project and one that lists no TypeScript file', () => {
    expect(typeCheckProject(project({ 'package.json': manifest, 'tsconfig.json': tsconfig, 'src/ok.ts': 'export const answer: number = 42;\n' }))).toEqual({ files: 1, diagnostics: [] });
    expect(typeCheckProject(project({ 'package.json': manifest, 'tsconfig.json': tsconfig }))).toEqual({ files: 0, diagnostics: [] });
  });

  it('does nothing before the dependencies are installed', () => {
    const listed = JSON.stringify({ name: 'demo-api', version: '1.0.0', dependencies: { 'vx-package-that-is-not-installed': '1.0.0' } });
    expect(typeCheckProject(project({ 'package.json': listed, 'tsconfig.json': tsconfig, 'src/any.ts': 'export const broken: number = "x";\n' }))).toBeUndefined();
  });

  it('does nothing in a project without tsconfig.json', () => {
    expect(typeCheckProject(project({ 'package.json': manifest, 'src/any.ts': 'export const broken: number = "x";\n' }))).toBeUndefined();
  });

  it('makes vx check fail for an API that has no .vx file', () => {
    const root = project({ 'package.json': manifest, 'tsconfig.json': tsconfig, 'src/server/status.service.ts': 'export const uptime: number = "soon";\n' });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const logs = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    expect(() => checkCommand(join(root, 'src'))).toThrow('VX check failed.');
    expect(errors.mock.calls.flat().join('\n')).toContain('[TS2322]');
    expect(logs.mock.calls.flat().join('\n')).toContain('0 files, 1 TypeScript files, 1 errors');
  });
});
