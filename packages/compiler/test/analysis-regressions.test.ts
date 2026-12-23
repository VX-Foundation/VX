import { describe, expect, it } from 'vitest';
import { parse } from '@vx-foundation/language';
import { analyze, lower } from '../src/index.js';
import { expandInterpolatedExpression } from '../src/interpolation.js';

function compile(source: string) {
  const parsed = parse(source, 'src/pages/regression.vx');
  expect(parsed.diagnostics).toEqual([]);
  const analysis = analyze(parsed.ast);
  return { parsed, analysis, codes: analysis.diagnostics.map((diagnostic) => diagnostic.code), css: analysis.visual?.cssText ?? '' };
}

const view = (body: string, script = ''): string => `${script ? `#script\n${script}\n#end script\n` : ''}#view\n${body}\n#end view`;

describe('accessibility analysis', () => {
  it('requires a label on a form control whose call argument is its value', () => {
    expect(compile(view('  Input(email)', '  state email: String = ""')).codes).toContain('VX_A11Y_CONTROL_NAME');
    expect(compile(view('  Input(email) { ariaLabel: "Email" }', '  state email: String = ""')).codes).toEqual([]);
  });

  it('accepts a custom button role that handles the keyboard', () => {
    const script = '  action go() { }';
    expect(compile(view('  View { role: "button" tabIndex: 0 click => go() keyDown => go() Text("Go") }', script)).codes).toEqual([]);
    expect(compile(view('  View { role: "button" tabIndex: 0 click => go() Text("Go") }', script)).codes).toContain('VX_A11Y_KEYBOARD_MODEL');
  });

  it('requires an accessible name on modal surfaces', () => {
    const script = '  state open: Bool = true';
    expect(compile(view('  Modal { open: open Text("Body") }', script)).codes).toContain('VX_A11Y_DIALOG_NAME');
    expect(compile(view('  Modal { open: open title: "Settings" Text("Body") }', script)).codes).toEqual([]);
  });

  it('allows one static id on mutually exclusive branches and names a button by its text property', () => {
    const script = '  state ready: Bool = true';
    expect(compile(view('  View {\n    if ready { Text("A") { id: "status" } } else { Text("B") { id: "status" } }\n  }', script)).codes).toEqual([]);
    expect(compile(view('  View {\n    Text("A") { id: "status" }\n    Text("B") { id: "status" }\n  }')).codes).toContain('VX_A11Y_DUPLICATE_ID');
    expect(compile(view('  Button { Text { text: "Save" } }')).codes).toEqual([]);
  });
});

describe('script analysis', () => {
  it('allows repeated lifecycle blocks and a declaration named like a directive', () => {
    expect(compile('#script\n  state update: Int = 0\n  @mount\n  console.log(1)\n  @end mount\n  @mount\n  console.log(2)\n  @end mount\n  @update\n  console.log(3)\n  @end update\n#end script').codes).toEqual([]);
  });

  it('knows the standard globals', () => {
    const script = '  state value: String = "1"';
    expect(compile(view('  Text(value === undefined ? "none" : String(parseInt(value)) + encodeURIComponent(value))', script)).codes).toEqual([]);
  });
});

describe('text interpolation', () => {
  it('finds the closing braces of an expression that contains object literals', () => {
    const expanded = expandInterpolatedExpression('"v={{ JSON.stringify({x:{y:a}}) }} done"');
    expect(expanded.expressions).toEqual(['JSON.stringify({x:{y:a}})']);
    expect(expanded.source).toBe('"v=" + String(JSON.stringify({x:{y:a}})) + " done"');
    expect(expandInterpolatedExpression(`"{{ a }} and {{ b ? '}}' : c }}"`).expressions).toEqual(['a', "b ? '}}' : c"]);
    expect(expandInterpolatedExpression('"no braces"').expressions).toEqual([]);
  });
});

describe('visual resolution', () => {
  it('keeps catalog token values static when a declaration shares their name', () => {
    const disabled = compile(view('  Button("Save") @primary', '  prop disabled: Bool = false'));
    expect(disabled.codes).toEqual([]);
    const body = compile(view('  Text("x") @body', '  state body: String = "hello"'));
    expect(body.codes).toEqual([]);
    expect(body.css).not.toBe('');
    const output = lower(body.parsed.ast, body.analysis.graph, body.analysis.visual, body.analysis.data);
    expect(output.clientCode).not.toContain('ctx.body.value.md');
  });

  it('stacks the children of @stack', () => {
    expect(compile(view('  View @stack { Text("a") Text("b") }')).css).toMatch(/> \* \{ grid-area: 1 \/ 1; \}/);
  });

  it('shares one keyframes animation between several uses of a role', () => {
    const result = compile(view('  View {\n    Text("a") @pulse\n    Text("b") @pulse\n  }\n  @pulse {\n    opacity: 1\n    keyframes {\n      from { opacity: 0 }\n      to { opacity: 1 }\n    }\n  }'));
    expect(result.codes).toEqual([]);
    expect(result.css.match(/@keyframes /g)).toHaveLength(1);
  });

  it('keeps pseudo-elements of a composed role', () => {
    const result = compile(view('  View @panel { Text("a") }\n  @base {\n    inset: md\n    before { opacity: 0.5 }\n  }\n  @panel uses @base {\n    elevation: md\n  }'));
    expect(result.codes).toEqual([]);
    expect(result.css).toContain('::before { opacity: 0.5; }');
  });

  it('combines visual properties that share one CSS declaration', () => {
    const result = compile(view('  View @glass { Text("a") }\n  @glass {\n    blur: 4\n    brightness: 0.8\n  }'));
    expect(result.codes).toEqual([]);
    expect(result.css.match(/filter:/g)).toHaveLength(1);
    expect(result.css).toMatch(/filter: blur\(4px\) brightness\(0\.8\);/);
  });

  it('refuses values that would end the declaration or the rule', () => {
    for (const property of ['display: "block; } body { display: none"', 'rotate: "1; x"', 'padding: "1rem; 2rem"']) {
      const result = compile(view(`  View @bad { Text("a") }\n  @bad {\n    ${property}\n  }`));
      expect(result.codes, property).toContain('VX_VISUAL_UNSAFE_VALUE');
      expect(result.css, property).not.toContain('body {');
      expect(result.css, property).not.toContain('__vx_unsafe__');
    }
  });

  it('resolves media conditions the way they read', () => {
    const role = (condition: string): string => view(`  View @shell { Text("a") }\n  @shell {\n    inset: md\n    when ${condition} { inset: lg }\n  }`);
    expect(compile(role('viewport(md)')).css).toContain('@media (min-width: 48rem)');
    expect(compile(role('motion(reduce)')).css).toContain('(prefers-reduced-motion: reduce)');
    expect(compile(role('motion(reduced)')).css).toContain('(prefers-reduced-motion: reduce)');
    expect(compile(role('viewport(min: medium)')).codes).toContain('VX_VISUAL_INVALID_CONDITION_ARGUMENT');
    expect(compile(role('orientation(sideways)')).codes).toContain('VX_VISUAL_INVALID_CONDITION_ARGUMENT');
  });

  it('reports prototype member names as unknown roles and arguments instead of crashing', () => {
    expect(() => compile(view('  View @constructor { }'))).not.toThrow();
    expect(compile(view('  View @row(toString: 1) { }')).codes).toContain('VX_VISUAL_UNKNOWN_ARGUMENT');
  });
});

describe('mutation ownership', () => {
  it('sees state written through destructuring and loop targets', () => {
    const state = '  state left: Int = 1\n  state right: Int = 2\n';
    expect(compile(`#script\n${state}  effect {\n    [left, right] = [right, left]\n  }\n#end script`).codes).toContain('VX_STATE_MUTATION_OUTSIDE_ACTION');
    expect(compile(`#script\n${state}  effect {\n    ({ left, total: right = 0 } = { left: 3, total: 4 })\n  }\n#end script`).codes).toContain('VX_STATE_MUTATION_OUTSIDE_ACTION');
    expect(compile(`#script\n${state}  effect {\n    for (left of [1, 2]) { }\n  }\n#end script`).codes).toContain('VX_STATE_MUTATION_OUTSIDE_ACTION');
    expect(compile(`#script\n${state}  action swap() {\n    [left, right] = [right, left]\n  }\n#end script`).codes).toEqual([]);
    expect(compile(`#script\n${state}  effect {\n    const [a, b] = [left, right]\n    console.log(a, b)\n  }\n#end script`).codes).toEqual([]);
  });
});

describe('type checking of declared contracts', () => {
  it('accepts the documented event and map types', () => {
    const parsed = parse('#script\n  prop change: Optional<Event<String>>\n  prop press: Event<Void>\n  const totals: Map<String, Int> = new Map()\n#end script\n#view\n  View {}\n#end view', 'src/pages/typed.vx');
    expect(parsed.diagnostics).toEqual([]);
    expect(analyze(parsed.ast, { tsCheck: true }).diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
  }, 20_000);
});

describe('role containment', () => {
  const role = (body: string): string => view(`  View @panel { Text("a") }\n  @panel {\n    opacity: 1\n${body}\n  }`);

  it('keeps raw css inside the rule of its role', () => {
    const contained = compile(role('    css { "clip-path: inset(0); mask: none" }'));
    expect(contained.codes).toEqual([]);
    expect(contained.css).toContain('clip-path: inset(0); mask: none');
    const escaping = compile(role('    css { "color: red } body { display: none" }'));
    expect(escaping.codes).toContain('VX_VISUAL_INVALID_RAW_CSS');
    expect(escaping.css).not.toContain('display: none');
  });

  it('keeps a selector argument inside the scope of its role', () => {
    const contained = compile(role('    child(":is(h2, h3)") { opacity: 0.5 }'));
    expect(contained.codes).toEqual([]);
    expect(contained.css).toContain(':is(h2, h3)');
    for (const selector of ['h2, body', 'h2 { } body']) {
      const escaping = compile(role(`    child("${selector}") { opacity: 0.5 }`));
      expect(escaping.codes).toContain('VX_VISUAL_INVALID_SELECTOR');
      expect(escaping.css).not.toContain('body');
    }
  });
});
