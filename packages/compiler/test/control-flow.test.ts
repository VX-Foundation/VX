import { describe, expect, it } from 'vitest';
import { normalizeControlFlow } from '../src/javascript-control.js';
import { lowerBody } from '../src/codegen/javascript.js';

describe('conditions without parentheses in script bodies', () => {
  it('wraps a bare condition and keeps the line structure', () => {
    const body = ['if count > 0 {', '  total = count', '} else if ready {', '  total = 1', '}'].join('\n');
    expect(normalizeControlFlow(body)).toBe(['if (count > 0) {', '  total = count', '} else if (ready) {', '  total = 1', '}'].join('\n'));
  });

  it('leaves JavaScript conditions untouched', () => {
    const body = 'if (count > 0) {\n  run()\n}';
    expect(normalizeControlFlow(body)).toBe(body);
  });

  it('wraps a condition that only starts with a parenthesized group', () => {
    expect(normalizeControlFlow('if (a || b) && !open {\n}')).toBe('if ((a || b) && !open) {\n}');
    expect(normalizeControlFlow('if (label == ")") {\n}')).toBe('if (label == ")") {\n}');
  });

  it('lowers such a body to valid JavaScript', () => {
    const output = lowerBody('if (key == "a" || key == "b") && !busy {\n  run()\n}', { bindings: new Map() });
    expect(() => new Function('key', 'busy', 'run', output)).not.toThrow();
    expect(output).toContain('(key == "a" || key == "b") && !busy');
  });
});

describe('event handlers written as a block', () => {
  const compile = async (handler: string): Promise<string> => {
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { compileComponentProject } = await import('../src/project.js');
    const root = mkdtempSync(join(tmpdir(), 'vx-handler-'));
    try {
      const file = join(root, 'Page.vx');
      writeFileSync(file, `#script\n  state first: Bool = false\n  state second: Bool = true\n#end script\n\n#view\n  Button("Run") { click => ${handler} }\n#end view\n`);
      const build = compileComponentProject(file.replaceAll('\\', '/'), { rootDir: root, tsCheck: true });
      expect(build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
      return [...build.artifacts.values()].map((artifact) => artifact.clientCode).join('\n');
    } finally { rmSync(root, { recursive: true, force: true }); }
  };

  it('runs every statement of a block, on one line or on several', async () => {
    for (const handler of ['{ first = true; second = false }', '{ first = true second = false }', '{\n      first = true\n      second = false\n    }']) {
      const code = await compile(handler);
      expect(code).toMatch(/first\.value = true/u);
      expect(code).toMatch(/second\.value = false/u);
    }
    }, 30_000);

  it('keeps a single expression working', async () => {
    expect(await compile('first = !first')).toMatch(/first\.value = !/u);
  });
});

describe('local state reported for hot updates', () => {
  const compile = async (hot: boolean): Promise<string> => {
    const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { compileComponentProject } = await import('../src/project.js');
    const root = mkdtempSync(join(tmpdir(), 'vx-hot-'));
    try {
      const file = join(root, 'Page.vx');
      writeFileSync(file, `#script\n  state count: Int = 0\n#end script\n\n#view\n  Button("Run") { click => count = count + 1 }\n#end view\n`);
      const build = compileComponentProject(file.replaceAll('\\', '/'), { rootDir: root, ...(hot ? { hot: true } : {}) });
      return [...build.artifacts.values()].map((artifact) => artifact.clientCode).join('\n');
    } finally { rmSync(root, { recursive: true, force: true }); }
  };

  it('is emitted only when compiling for the dev server', async () => {
    const hot = await compile(true);
    expect(hot).toMatch(/trackHotState\("[^"]+", __vxComponentScope, parentScope, \{ "count": \[count, "Int=0"\] \}\)/u);
    // The component is created through the registry that replaces its instances after a save.
    expect(hot).toMatch(/export function createComponent\(\.\.\.args\) \{ return createHotComponent\("[^"]+", __vxCreateComponent, \.\.\.args\); \}/u);
    expect(hot).toContain('export const __vxHot = ');
    const plain = await compile(false);
    for (const name of ['trackHotState', 'createHotComponent', 'replaceHotComponent', '__vxHot']) expect(plain).not.toContain(name);
    expect(plain).toContain('export function createComponent(props = {}');
  });
});

describe('conditions written without parentheses, read by hand', () => {
  it.each([
    ['if count > 0 {', 'if (count > 0) {'],
    ['  while ready {  ', '  while (ready) {'],
    ['} else if a && b {', '} else if (a && b) {'],
    ['}   else   if\tdone\t{', '}   else   if (done) {'],
    ['if (a) && b {', 'if ((a) && b) {'],
    ['if items[0] { {', 'if (items[0] {) {'],
    ['if count > 0 {\r', 'if (count > 0) {\r']
  ])('wraps the condition of %j', (line, expected) => {
    expect(normalizeControlFlow(line)).toBe(expected);
  });

  it.each(['if (count > 0) {', 'if {', 'ifcount {', 'if count > 0', '} else {', '}else if a {x', 'iffy = 1', 'const whiled = {'])('leaves %j as it is', (line) => {
    expect(normalizeControlFlow(line)).toBe(line);
  });

  it('takes a time that grows with the length of the line, whatever it holds', () => {
    const line = `if\t${'\t\t'.repeat(300_000)}x`;
    const started = performance.now();
    expect(normalizeControlFlow(line)).toBe(line);
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
