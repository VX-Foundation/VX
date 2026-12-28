import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { clearTSProgramCache, getTSProgramCacheStats } from '../src/typecheck/ts-program-cache.js';
import { compileComponentProject } from '../src/project.js';

const roots: string[] = [];
function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'vx-incremental-'));
  roots.push(root);
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, name), content);
  return root;
}
afterEach(() => { clearTSProgramCache(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

/** Rewrites a file and moves its modification time forward, as a later save would. */
let clock = Date.now();
function save(path: string, content: string): void {
  writeFileSync(path, content);
  clock += 5000;
  utimesSync(path, new Date(clock), new Date(clock));
}

const page = (script: string): string => `#script\n${script}\n#end script\n\n#view\n  Button("Add") { click => bump() }\n#end view\n`;
const plain = page('  state count: Number = 0\n\n  action bump() {\n    count = count + 1\n  }');
// A TypeScript module is server code, so its value is used inside a server action.
const withHelper = page('  import { step } from "./helper.ts"\n\n  state count: Number = 0\n\n  server action next(value: Number): Any {\n    const amount: number = step\n    return value + amount\n  }\n\n  action bump() {\n    count = count + 1\n  }');

function check(root: string, name = 'Page.vx'): { errors: string[]; checked: number; reused: number } {
  const before = getTSProgramCacheStats();
  const build = compileComponentProject(join(root, name).replaceAll('\\', '/'), { rootDir: root, tsCheck: true });
  const after = getTSProgramCacheStats();
  return {
    errors: build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').map((diagnostic) => diagnostic.message),
    checked: after.misses - before.misses,
    reused: after.hits - before.hits
  };
}

/** What a new process would see: nothing in memory, only the file on disk. */
const newProcess = (): void => clearTSProgramCache();

describe('type check results kept between runs', () => {
  it('checks an unchanged script once, also across processes', () => {
    const root = project({ 'Page.vx': plain });
    expect(check(root)).toMatchObject({ errors: [], checked: 1, reused: 0 });
    expect(check(root)).toMatchObject({ errors: [], checked: 0, reused: 1 });
    newProcess();
    expect(existsSync(join(root, '.vx', 'cache', 'typecheck.json'))).toBe(true);
    expect(check(root)).toMatchObject({ errors: [], checked: 0, reused: 1 });
  });

  it('checks again when the script changes, and reports the new error', () => {
    const root = project({ 'Page.vx': plain });
    check(root);
    newProcess();
    save(join(root, 'Page.vx'), plain.replace('count = count + 1', 'const text: string = count\n    count = text.length'));
    const result = check(root);
    expect(result.checked).toBe(1);
    expect(result.errors.join('\n')).toContain("Type 'number' is not assignable to type 'string'");
  });

  it('checks again when a TypeScript module the script imports changes on disk', () => {
    const root = project({ 'Page.vx': withHelper, 'helper.ts': 'export const step: number = 2;\n' });
    expect(check(root)).toMatchObject({ errors: [], checked: 1 });
    newProcess();
    expect(check(root)).toMatchObject({ errors: [], checked: 0, reused: 1 });

    // The page itself is untouched; only the module it imports changed type.
    save(join(root, 'helper.ts'), 'export const step: string = "two";\n');
    newProcess();
    const broken = check(root);
    expect(broken.checked).toBe(1);
    expect(broken.errors.length).toBeGreaterThan(0);

    save(join(root, 'helper.ts'), 'export const step: number = 3;\n');
    newProcess();
    expect(check(root)).toMatchObject({ errors: [], checked: 1 });
  });

  it('never keeps the result of an import that does not resolve', () => {
    const root = project({ 'Page.vx': withHelper });
    const missing = check(root);
    expect(missing.errors.length).toBeGreaterThan(0);
    newProcess();
    // The missing file appears; nothing recorded could have shown that.
    save(join(root, 'helper.ts'), 'export const step: number = 2;\n');
    expect(check(root)).toMatchObject({ errors: [], checked: 1 });
  });

  it('checks again when a component the script imports changes its contract', () => {
    const child = (type: string): string => `#script\n  prop amount: ${type}\n#end script\n\n#view\n  Text("{{ amount }}")\n#end view\n`;
    const parent = '#script\n  import Child from "./Child.vx"\n\n  state count: Number = 1\n#end script\n\n#view\n  Child { amount: count }\n#end view\n';
    const root = project({ 'Page.vx': parent, 'Child.vx': child('Number') });
    expect(check(root).errors).toEqual([]);
    newProcess();
    expect(check(root)).toMatchObject({ errors: [], checked: 0 });
    save(join(root, 'Child.vx'), child('String'));
    newProcess();
    const result = check(root);
    expect(result.checked).toBeGreaterThan(0);
  });

  it('drops every result when the lockfile changes', () => {
    const root = project({ 'Page.vx': plain, 'pnpm-lock.yaml': 'lockfileVersion: 9\n' });
    check(root);
    newProcess();
    expect(check(root)).toMatchObject({ checked: 0, reused: 1 });
    save(join(root, 'pnpm-lock.yaml'), 'lockfileVersion: 9\n# a dependency was added\n');
    newProcess();
    expect(check(root)).toMatchObject({ errors: [], checked: 1, reused: 0 });
  });

  it('ignores a damaged cache file', () => {
    const root = project({ 'Page.vx': plain });
    check(root);
    newProcess();
    writeFileSync(join(root, '.vx', 'cache', 'typecheck.json'), '{ not json');
    expect(check(root)).toMatchObject({ errors: [], checked: 1 });
    newProcess();
    expect(JSON.parse(readFileSync(join(root, '.vx', 'cache', 'typecheck.json'), 'utf8'))).toHaveProperty('results');
  });

  it('can be turned off', () => {
    const root = project({ 'Page.vx': plain });
    process.env['VX_TYPECHECK_CACHE'] = '0';
    try {
      expect(check(root)).toMatchObject({ checked: 1 });
      expect(check(root)).toMatchObject({ checked: 1, reused: 0 });
      expect(existsSync(join(root, '.vx', 'cache', 'typecheck.json'))).toBe(false);
    } finally { delete process.env['VX_TYPECHECK_CACHE']; }
  });

  it('validates and checks without generating code when emit is false', () => {
    const root = project({ 'Page.vx': plain.replace('count = count + 1', 'const text: string = count\n    count = text.length') });
    const build = compileComponentProject(join(root, 'Page.vx').replaceAll('\\', '/'), { rootDir: root, tsCheck: true, emit: false });
    expect(build.artifacts.size).toBe(0);
    expect(build.diagnostics.some((diagnostic) => diagnostic.severity === 'error')).toBe(true);
  });
});
