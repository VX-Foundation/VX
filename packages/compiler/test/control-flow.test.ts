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
