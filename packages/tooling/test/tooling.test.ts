import { describe, expect, it } from 'vitest';
import { compareHMRSignatures, createComponentHarness, formatVX, inspectVX, migrateVXSource, VXLanguageService } from '../src/index.js';

const component = `#script
state count:Int=0
derive doubled:Int=count*2
action increment(){
count++
}
#end script
#view
View{
Text("Count: "+count)
Button("Increment"){
click=>increment()
}
}
#end view
`;

describe('Phase 8 tooling', () => {
  it('formats idempotently without changing string content', () => {
    const first = formatVX(component, '/Counter.vx');
    expect(first.code).toContain('Text("Count: " + count)');
    expect(formatVX(first.code, '/Counter.vx').changed).toBe(false);

    const literals = formatVX(`#script
const sample:String="a:b,c=>d" // keep:x,y
const matcher:Any=/a:b,c=>d\\/[x]/gi
#end script
`, '/Literals.vx');
    expect(literals.code).toContain('const sample: String = "a:b,c=>d" // keep:x,y');
    expect(literals.code).toContain('const matcher: Any = /a:b,c=>d\\/[x]/gi');

    const metadata = formatVX(`#meta\ntitle:"Catalog"\ndescription: "Products"\n#end meta\n#view\nTitle("Catalog")\n#end view\n`, '/Catalog.vx');
    expect(metadata.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(metadata.code).toContain('  title: "Catalog"');
  });

  it('provides definitions, references, rename, and source actions', () => {
    const formatted = formatVX(component, '/Counter.vx').code;
    const service = new VXLanguageService();
    service.open('/Counter.vx', formatted, 1);
    const offset = formatted.indexOf('count++');
    expect(service.definition('/Counter.vx', offset)?.kind).toBe('state');
    expect(service.references('/Counter.vx', offset).length).toBeGreaterThan(1);
    expect(service.rename('/Counter.vx', offset, 'total')).toHaveLength(service.references('/Counter.vx', offset).length);

    const scoped = formatVX(`#script
state value:Int=1
action update(value:Int):Int{
return value
}
#end script
#view
Text("value")
Text(value)
#end view
`, '/Scoped.vx').code;
    service.open('/Scoped.vx', scoped, 1);
    const parameterUse = scoped.indexOf('return value') + 'return '.length;
    const stateUse = scoped.lastIndexOf('value)');
    expect(service.definition('/Scoped.vx', parameterUse)?.kind).toBe('parameter');
    expect(service.definition('/Scoped.vx', stateUse)?.kind).toBe('state');
    expect(service.definition('/Scoped.vx', scoped.indexOf('"value"') + 2)).toBeUndefined();
    expect(service.references('/Scoped.vx', stateUse)).toHaveLength(2);

    service.open('/Broken.vx', '#script\nstate count: Int = 0\n', 1);
    expect(service.codeActions('/Broken.vx').some((action) => action.title === "Insert '#end script'")).toBe(true);
    service.open('/BrokenMeta.vx', '#meta\ntitle: "Broken"\n', 1);
    expect(service.codeActions('/BrokenMeta.vx').some((action) => action.title === "Insert '#end meta'")).toBe(true);
  });

  it('exposes compiler inspection and harness output', () => {
    const formatted = formatVX(component, '/Counter.vx').code;
    const inspection = inspectVX(formatted, '/Counter.vx', true);
    expect(inspection.reactiveGraph.map((node) => node.name)).toContain('count');
    expect(inspection.generated?.client).toContain('mountApp');
    const harness = createComponentHarness(formatted, '/Counter.vx');
    expect(() => harness.assertValid()).not.toThrow();
  });

  it('rejects HMR state-contract changes', () => {
    const previous = { componentId: 'counter', moduleKind: 'component', generics: [], props: [], forwarding: [], outputs: [], content: [], parts: [], exports: [], state: ['count:Int'], models: [], contexts: [], stores: [], queries: [], schemas: [], forms: [] };
    const next = { ...previous, state: ['count:String'] };
    expect(compareHMRSignatures(previous, next).compatible).toBe(false);
  });

  it('understands final component-model symbols and completions', () => {
    const source = formatVX(`#script
generic T: String
model value: T = "initial" emits change
provide theme: String = "dark"
inject locale: String = "en"
forward attributes
forward events
#end script
#view
View @forward {
Dynamic(component: Self)
Portal(target: document.body) {
Text(value)
}
}
#end view
`, '/ComponentModel.vx').code;
    const service = new VXLanguageService();
    const snapshot = service.open('/ComponentModel.vx', source, 1);
    expect(snapshot.symbols.some((symbol) => symbol.name === 'T' && symbol.kind === 'generic')).toBe(true);
    expect(snapshot.symbols.some((symbol) => symbol.name === 'value' && symbol.kind === 'model')).toBe(true);
    expect(snapshot.symbols.some((symbol) => symbol.name === 'theme' && symbol.kind === 'context')).toBe(true);
    expect(snapshot.symbols.some((symbol) => symbol.name === 'locale' && symbol.kind === 'context')).toBe(true);
    const labels = service.completions('/ComponentModel.vx', source.length).map((entry) => entry.label);
    expect(labels).toEqual(expect.arrayContaining(['generic', 'model', 'provide', 'inject', 'forward', 'Dynamic', 'Portal', 'Self']));
    const atOffset = source.indexOf('@forward') + 1;
    expect(service.completions('/ComponentModel.vx', atOffset).map((entry) => entry.label))
      .toEqual(expect.arrayContaining(['forward', 'mount', 'update', 'unmount']));

    const metaSource = '#meta\n  \n#end meta\n#view\nTitle("Page")\n#end view\n';
    service.open('/Meta.vx', metaSource, 1);
    expect(service.completions('/Meta.vx', metaSource.indexOf('  ') + 2).map((entry) => entry.label))
      .toEqual(expect.arrayContaining(['title', 'description', 'structuredData', 'index']));
  });

  it('migrates deterministic regions and reports manual style work', () => {
    expect(migrateVXSource('#state\nstate count: Int = 0\n#end state\n').code).toContain('#script');
    const merged = migrateVXSource('#state\nstate count: Int = 0\n#end state\n#logic\naction increment() { count++ }\n#end logic\n');
    expect(merged.code.match(/#script/g)).toHaveLength(1);
    expect(merged.code).toContain('action increment()');
    expect(migrateVXSource('#style\n.card {}\n#end style\n').manual).not.toHaveLength(0);
  });
});

describe('formatter keeps programs intact', () => {
  const wrap = (body: string): string => `#script\naction go() {\n${body}\n}\n#end script\n#view\nText("x")\n#end view\n`;
  const line = (code: string): string => formatVX(wrap(`  ${code}`), '/A.vx').code.split('\n')[2]!.trim();

  it('never splits a multi-character operator', () => {
    expect(line('count+=1')).toBe('count += 1');
    expect(line('count ??= 3')).toBe('count ??= 3');
    expect(line('total >>= 2')).toBe('total >>= 2');
    expect(line('const p = 2**3')).toBe('const p = 2 ** 3');
    expect(line('const d = count - --count')).toBe('const d = count - --count');
    expect(line('const xs:Array<number>=[]')).toBe('const xs: Array<number> = []');
    expect(line('return "a"')).toBe('return "a"');
  });

  it('leaves the content of a multi-line template literal untouched and is stable', () => {
    const source = wrap('  const text = `first\n      keep   this  : as,is\n   last`\n  return text');
    const first = formatVX(source, '/A.vx');
    expect(first.code).toContain('`first\n      keep   this  : as,is\n   last`');
    expect(first.code).toContain('\n    return text\n');
    expect(formatVX(first.code, '/A.vx').changed).toBe(false);
  });
});

describe('migration line endings', () => {
  it('reports a Windows file that needs no migration as unchanged', () => {
    const source = '#script\r\n  state count: Int = 0\r\n#end script\r\n#view\r\nText("Hi")\r\n#end view\r\n';
    const result = migrateVXSource(source);
    expect(result.changed).toBe(false);
    expect(result.code).toBe(source);
  });
});

describe('rename scope', () => {
  it('does not rename properties or argument names that share the symbol name', () => {
    const source = [
      '#script',
      '  state count: Int = 0',
      '  state user: Any = { count: 1 }',
      '  action bump() { count = count + user.count }',
      '#end script',
      '#view',
      '  Text(count)',
      '#end view',
      ''
    ].join('\n');
    const service = new VXLanguageService();
    service.open('/Rename.vx', source);
    const edits = service.rename('/Rename.vx', source.indexOf('count'), 'total');
    let output = source;
    for (const edit of [...edits].sort((left, right) => right.span.start.offset - left.span.start.offset)) {
      output = output.slice(0, edit.span.start.offset) + edit.newText + output.slice(edit.span.end.offset);
    }
    expect(output).toContain('state total: Int = 0');
    expect(output).toContain('{ count: 1 }');
    expect(output).toContain('total = total + user.count');
    expect(output).toContain('Text(total)');
  });
});
