import { assert, expect, test } from 'vitest';
import type { SourceSpan } from '@vx-foundation/types';
import { parse } from '../src/index.js';

function excerpt(source: string, span: SourceSpan): string {
  for (const position of [span.start, span.end]) {
    const lines = source.slice(0, position.offset).split('\n');
    expect(position.line).toBe(lines.length);
    expect(position.column).toBe(lines.at(-1)!.length + 1);
  }
  return source.slice(span.start.offset, span.end.offset);
}

test('retains model and field ranges in the original file', () => {
  const source = '\r\nmodel Product {\r\n  id: Int\r\n}';
  const { ast, diagnostics } = parse(source, 'model.vx');
  expect(diagnostics).toEqual([]);
  const model = ast.blocks[0];
  assert(model?.kind === 'ModelDeclaration');
  expect(excerpt(source, model.span)).toBe(source.trim());
  expect(excerpt(source, model.fields[0]!.typeAnnotation.span)).toBe('Int');
});

test('keeps the entire last model field when the closing brace is missing', () => {
  const source = 'model Product {\n  id: Int';
  const { ast, diagnostics } = parse(source, 'model.vx');
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0]!.message).toContain('}');
  expect(ast.blocks[0]).toMatchObject({ fields: [{ typeAnnotation: { text: 'Int' } }] });
});

test('locates multiline schema fields and form options after their opening braces', () => {
  const source = '#script\r\n  schema Product {\r\n    id: Int\r\n  }\r\n  form editor: Product {\r\n    mode: "edit"\r\n  }\r\n#end script';
  const { ast, diagnostics } = parse(source, 'form.vx');
  expect(diagnostics).toEqual([]);
  const script = ast.blocks[0];
  assert(script?.kind === 'ScriptBlock');
  const [schema, form] = script.statements;
  assert(schema?.kind === 'SchemaDeclaration' && form?.kind === 'FormDeclaration');
  expect(excerpt(source, schema.fields[0]!.typeAnnotation.span)).toBe('Int');
  expect(excerpt(source, form.options[0]!.expression.span)).toBe('"edit"');
});

test('keeps nullish and ternary expressions separate from the next binding', () => {
  const { ast, diagnostics } = parse('#view\nView { label: a?.name ?? (b ? c : d) title: "Second" }\n#end view', 'props.vx');
  expect(diagnostics).toEqual([]);
  const view = ast.blocks[0];
  assert(view?.kind === 'ViewBlock');
  expect(view.children[0]).toMatchObject({ properties: [
    { name: 'label', expression: { text: 'a?.name ?? (b ? c : d)' } },
    { name: 'title', expression: { text: '"Second"' } }
  ] });
});

test('keeps only the trimmed call argument in its source range', () => {
  const source = '#view\nText(\r\n  greet("x") \r\n)\n#end view';
  const { ast, diagnostics } = parse(source, 'call.vx');
  expect(diagnostics).toEqual([]);
  const view = ast.blocks[0];
  assert(view?.kind === 'ViewBlock');
  const widget = view.children[0];
  assert(widget?.kind === 'Widget' && widget.callArgument);
  expect(excerpt(source, widget.callArgument.span)).toBe('greet("x")');
});

test('diagnoses an unclosed widget call at the opening parenthesis', () => {
  const source = '#view\nText("ok"\n#end view';
  const { diagnostics } = parse(source, 'call.vx');
  expect(diagnostics).toHaveLength(1);
  expect(excerpt(source, diagnostics[0]!.span)).toBe('(');
});

test('reports a missing variable name and continues to the next declaration', () => {
  const { ast, diagnostics } = parse('#script\nstate = 1\nstate kept = 2\n#end script', 'name.vx');
  expect(diagnostics).toHaveLength(1);
  expect(diagnostics[0]!.message).toMatch(/name/i);
  expect(ast.blocks[0]).toMatchObject({ statements: [{}, { name: 'kept' }] });
});

test('ignores region markers in template literals and braces in action comments', () => {
  const source = ['#script', 'const copy = `first', '#end script', 'last`',
    'action save() {', '  // } closes the preview', '  /* { */ refresh()', '}',
    '#end script', '#view', 'Text(copy)', '#end view'].join('\n');
  const { ast, diagnostics } = parse(source, 'body.vx');
  expect(diagnostics).toEqual([]);
  expect(ast.blocks).toMatchObject([{ statements: [
    { initializer: { text: '`first\n#end script\nlast`' } },
    { body: '// } closes the preview\n  /* { */ refresh()' }
  ] }, { kind: 'ViewBlock' }]);
});

test('keeps nested generic and function types inside one action parameter', () => {
  const source = '#script\naction save(data: Record<String, List<(x: Int) => Int>>, next: Bool) {}\n#end script';
  const { ast, diagnostics } = parse(source, 'action.vx');
  expect(diagnostics).toEqual([]);
  expect(ast.blocks[0]).toMatchObject({ statements: [{ parameters: [
    { name: 'data', typeAnnotation: { text: 'Record<String, List<(x: Int) => Int>>' } },
    { name: 'next', typeAnnotation: { text: 'Bool' } }
  ] }] });
});

test('keeps quote characters inside a regular expression local to its declaration', () => {
  const source = ['#script', "const quote = /['`]/", 'const half = total / 2',
    '#end script', '#view', 'Text(half)', '#end view'].join('\n');
  const { ast, diagnostics } = parse(source, 'regex.vx');
  expect(diagnostics).toEqual([]);
  expect(ast.blocks).toMatchObject([{ statements: [
    { initializer: { text: "/['`]/" } }, { initializer: { text: 'total / 2' } }
  ] }, { kind: 'ViewBlock' }]);
});
