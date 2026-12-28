import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { clearTSProgramCache } from '../src/typecheck/ts-program-cache.js';
import { loadTSConfig } from '../src/typecheck/tsconfig-loader.js';
import { compileComponentProject } from '../src/project.js';

const roots: string[] = [];
function project(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), 'vx-typecheck-'));
  roots.push(root);
  for (const [name, content] of Object.entries(files)) writeFileSync(join(root, name), content);
  return root;
}
afterEach(() => { clearTSProgramCache(); for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

const page = (body: string): string => `#script\n  state count: Number = 0\n\n  action bump() {\n${body}\n  }\n#end script\n\n#view\n  Button("Add") { click => bump() }\n#end view\n`;

describe('type check reuse between components', () => {
  it('returns the same options object until tsconfig.json changes', () => {
    const root = project({ 'tsconfig.json': '{ "compilerOptions": { "strict": true } }' });
    const first = loadTSConfig(root);
    expect(loadTSConfig(root)).toBe(first);
    writeFileSync(join(root, 'tsconfig.json'), '{ "compilerOptions": { "strict": false } }');
    const later = new Date(Date.now() + 5000);
    utimesSync(join(root, 'tsconfig.json'), later, later);
    const second = loadTSConfig(root);
    expect(second).not.toBe(first);
    expect(second.strict).toBe(false);
  });

  it('keeps reporting each component correctly when programs share parsed files and resolutions', () => {
    const root = project({
      'tsconfig.json': '{ "compilerOptions": { "strict": true } }',
      'Good.vx': page('    count = count + 1'),
      'Bad.vx': page('    const text: string = count\n    count = text.length'),
      'AlsoGood.vx': page('    count = Math.max(count, 2)')
    });
    const errors = (name: string): string[] => compileComponentProject(join(root, name).replaceAll('\\', '/'), { rootDir: root, tsCheck: true })
      .diagnostics.filter((diagnostic) => diagnostic.severity === 'error').map((diagnostic) => diagnostic.message);
    expect(errors('Good.vx')).toEqual([]);
    expect(errors('Bad.vx').join('\n')).toMatch(/not assignable to type 'string'/u);
    expect(errors('AlsoGood.vx')).toEqual([]);
    expect(errors('Bad.vx').join('\n')).toMatch(/not assignable to type 'string'/u);
  });
});
