import { describe, expect, it } from 'vitest';
import type { ScriptBlockNode, ViewBlockNode, WidgetNode } from '@vx-foundation/types';
import { parse } from '../src/index.js';

function script(source: string) {
  const result = parse(`#script\n${source}\n#end script\n`, 'boundaries.vx');
  const block = result.ast.blocks.find((entry): entry is ScriptBlockNode => entry.kind === 'ScriptBlock')!;
  return { diagnostics: result.diagnostics, statements: block.statements as unknown as Record<string, any>[] };
}

function view(source: string) {
  const result = parse(`#view\n${source}\n#end view\n`, 'boundaries.vx');
  const block = result.ast.blocks.find((entry): entry is ViewBlockNode => entry.kind === 'ViewBlock')!;
  return { diagnostics: result.diagnostics, children: block.children as WidgetNode[] };
}

describe('expression and type boundaries', () => {
  it('keeps the arrow of a function type inside the type', () => {
    const { diagnostics, statements } = script('  prop format: (n: Int) => String\n  state pick: (n: Int) => String = (n) => "x"');
    expect(diagnostics).toEqual([]);
    expect(statements[0]!['typeAnnotation'].text).toBe('(n: Int) => String');
    expect(statements[1]!['typeAnnotation'].text).toBe('(n: Int) => String');
    expect(statements[1]!['initialValue']?.text ?? statements[1]!['value']?.text ?? statements[1]!['initializer']?.text).toBe('(n) => "x"');
  });

  it('drops trailing line comments from declaration values', () => {
    const { diagnostics, statements } = script('  prop label: String // the label\n  state count: Int = 1 // starts at one');
    expect(diagnostics).toEqual([]);
    expect(statements[0]!['typeAnnotation'].text).toBe('String');
    expect(JSON.stringify(statements[1])).not.toContain('starts at one');
  });

  it('reads an action return type that contains braces', () => {
    const { diagnostics, statements } = script('  server action save(value: String): Promise<{ ok: Boolean }> {\n    return { ok: true }\n  }');
    expect(diagnostics).toEqual([]);
    expect(statements[0]!['returnType'].text).toBe('Promise<{ ok: Boolean }>');
    expect(statements[0]!['body']).toContain('return { ok: true }');
  });

  it('is not fooled by a quote inside a lifecycle comment', () => {
    const { diagnostics, statements } = script("  @mount\n  console.log(\"x\")\n  // don't forget\n  console.log(\"y\")\n  @end mount\n  state after: Int = 2");
    expect(diagnostics).toEqual([]);
    expect(statements.map((statement) => statement['kind'])).toEqual(['LifecycleDirective', 'StateDeclaration']);
  });

  it('reports schema rules that are not separated by a pipe', () => {
    const dropped = script('  schema Login {\n    password: String | min(8) max(64)\n  }');
    expect(dropped.diagnostics.map((diagnostic) => diagnostic.message).join(' ')).toContain("max(64)");
    const valid = script('  schema Login {\n    password: String | min(8) | max(64) // limits\n    name: String,\n  }');
    expect(valid.diagnostics).toEqual([]);
    expect(valid.statements[0]!['fields'][0].rules.map((rule: { name: string }) => rule.name)).toEqual(['min', 'max']);
  });

  it('keeps a widget property expression whole across operators and calls', () => {
    const { diagnostics, children } = view('  View {\n    Text { text: "Total " + String(n) }\n    Text { text: title + content }\n    Text { text: new Date().toISOString() }\n    Text { text: label ariaLabel: "x" }\n  }');
    expect(diagnostics).toEqual([]);
    const texts = (children[0]!.children as WidgetNode[]).map((widget) => widget.properties.map((property) => `${property.name}=${'expression' in property ? property.expression.text : ''}`));
    expect(texts).toEqual([['text="Total " + String(n)'], ['text=title + content'], ['text=new Date().toISOString()'], ['text=label', 'ariaLabel="x"']]);
    expect((children[0]!.children as WidgetNode[]).every((widget) => widget.children.length === 0)).toBe(true);
  });
});

describe('parser resource bounds', () => {
  it('reports pathological nesting as a diagnostic', () => {
    const nested = `#view\n${'View {\n'.repeat(20_000)}${'}\n'.repeat(20_000)}#end view\n`;
    const result = parse(nested, 'deep.vx');
    expect(result.diagnostics.some((diagnostic) => diagnostic.severity === 'error')).toBe(true);
  });

  it('does not rescan the rest of the file at every slash', () => {
    // Compare two sizes instead of a wall-clock limit, which depends on how busy the machine is:
    // a linear scan takes about 4x longer for a 4x larger input, a rescan at every slash about 16x.
    const measure = (repeats: number): number => {
      const source = `#script\n  const value = ${'=/['.repeat(repeats)}\n#end script\n`;
      let best = Number.POSITIVE_INFINITY;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const started = performance.now();
        parse(source, 'slashes.vx');
        best = Math.min(best, performance.now() - started);
      }
      return best;
    };
    measure(2_000);
    const small = measure(10_000);
    const large = measure(40_000);
    expect(large).toBeLessThan(Math.max(small, 1) * 10);
  }, 120_000);
});

describe('text outside blocks', () => {
  it('reports source that no block owns and accepts comments and models', () => {
    const stray = parse('state count: Int = 0\n#view\n  View {}\n#end view\n', 'stray.vx');
    expect(stray.diagnostics.map((diagnostic) => diagnostic.message)).toEqual(['Text outside a block is not compiled.']);
    expect(stray.diagnostics[0]?.span.start).toEqual({ offset: 0, line: 1, column: 1 });
    expect(parse('#view\n  View {}\n#end view\nText("late")\n', 'late.vx').diagnostics[0]?.span.start.line).toBe(4);
    const clean = parse('// header\n/* notes\n   more */\nmodel User {\n  name: String\n}\n\n#view\n  View {}\n#end view\n// footer', 'clean.vx');
    expect(clean.diagnostics).toEqual([]);
  });
});
