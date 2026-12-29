import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createComponentSourceCache, resolveComponentProject } from '../src/components/resolver.js';
import { compileComponentProject } from '../src/project.js';

function project(): { root: string; shared: string; pageOne: string; pageTwo: string } {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vx-source-cache-')));
  mkdirSync(join(root, 'src', 'pages', 'two'), { recursive: true });
  mkdirSync(join(root, 'src', 'components'), { recursive: true });
  writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
  const shared = join(root, 'src', 'components', 'Shared.vx');
  writeFileSync(shared, '#script\n  prop label: String = "x"\n#end script\n#view\nText(label)\n#end view\n');
  const pageOne = join(root, 'src', 'pages', 'page.vx');
  const pageTwo = join(root, 'src', 'pages', 'two', 'page.vx');
  writeFileSync(pageOne, '#script\n  import Shared from "../components/Shared.vx"\n#end script\n#view\nShared { label: "one" }\n#end view\n');
  writeFileSync(pageTwo, '#script\n  import Shared from "../../components/Shared.vx"\n#end script\n#view\nShared { label: "two" }\n#end view\n');
  return { root, shared, pageOne, pageTwo };
}

const errors = (result: { diagnostics: readonly { severity: string }[] }): number => result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').length;

describe('reading each source file once per run', () => {
  it('gives the next entries the source that an earlier entry read', () => {
    const { root, shared, pageOne, pageTwo } = project();
    const sourceCache = createComponentSourceCache();
    expect(errors(resolveComponentProject(pageOne, { rootDir: root, sourceCache }))).toBe(0);
    expect([...sourceCache.sources.keys()].sort()).toEqual([shared, pageOne].sort());

    // The file is not read again: what is on disk now would not parse.
    writeFileSync(shared, '#view\nText(\n');
    expect(errors(resolveComponentProject(pageTwo, { rootDir: root, sourceCache }))).toBe(0);
    // Without the cache the file is read, as the dev server needs.
    expect(errors(resolveComponentProject(pageTwo, { rootDir: root }))).toBeGreaterThan(0);
  });

  it('keeps parsed files only when asked, and reuses them', () => {
    const { root, shared, pageOne, pageTwo } = project();
    expect(createComponentSourceCache().parsed).toBeUndefined();
    const sourceCache = createComponentSourceCache({ parsed: true });
    const first = resolveComponentProject(pageOne, { rootDir: root, sourceCache });
    const second = resolveComponentProject(pageTwo, { rootDir: root, sourceCache });
    const tree = (result: typeof first) => [...result.project!.modules.values()].find((module) => module.filePath === shared)!.ast;
    expect(tree(second)).toBe(tree(first));
  });

  it('compiles a second page to the same code with and without the cache', () => {
    const { root, pageOne, pageTwo } = project();
    const plain = compileComponentProject(pageTwo, { rootDir: root, tsCheck: false });
    const sourceCache = createComponentSourceCache();
    compileComponentProject(pageOne, { rootDir: root, tsCheck: false, sourceCache });
    const cached = compileComponentProject(pageTwo, { rootDir: root, tsCheck: false, sourceCache });
    expect(errors(cached)).toBe(0);
    expect(cached.artifacts.get(cached.entryId!)?.clientCode).toBe(plain.artifacts.get(plain.entryId!)?.clientCode);
  });
});

describe('optional packages a view needs', () => {
  const compile = (view: string): readonly string[] | undefined => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'vx-optional-packages-')));
    mkdirSync(join(root, 'src', 'pages'), { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    const page = join(root, 'src', 'pages', 'page.vx');
    writeFileSync(page, `#view\n${view}\n#end view\n`);
    const result = compileComponentProject(page, { rootDir: root, tsCheck: false });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').map((diagnostic) => diagnostic.message)).toEqual([]);
    return result.artifacts.get(result.entryId!)?.optionalPackages;
  };

  it('names the icon package for a widget that is given an icon by name', () => {
    expect(compile('Button { label: "Save" iconLeft: "check" }')).toEqual(['@vx-foundation/icons']);
    expect(compile('Button("Save") { iconRight: "check" }')).toEqual(['@vx-foundation/icons']);
    expect(compile('if true {\n  View { dataIcon: "bars" }\n}')).toEqual(['@vx-foundation/icons']);
  });

  it('names nothing for a view without icons', () => {
    expect(compile('Text("plain")')).toBeUndefined();
    expect(compile('Button { label: "Save" }')).toBeUndefined();
  });
});

describe('icon names a view writes as text', () => {
  const compile = (source: string): readonly string[] | undefined => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'vx-icon-names-')));
    mkdirSync(join(root, 'src', 'pages'), { recursive: true });
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    const page = join(root, 'src', 'pages', 'page.vx');
    writeFileSync(page, source);
    const result = compileComponentProject(page, { rootDir: root, tsCheck: false });
    expect(result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').map((diagnostic) => diagnostic.message)).toEqual([]);
    return result.artifacts.get(result.entryId!)?.iconNames;
  };

  it('lists every name written in an icon property, once and in order', () => {
    expect(compile('#view\nView {\n  Button { label: "Save" iconLeft: "check" }\n  Button { label: "Menu" iconRight: "fa:bars" }\n  View { dataIcon: "check" }\n}\n#end view\n')).toEqual(['check', 'fa:bars']);
  });

  it('lists each branch of a choice between two names', () => {
    expect(compile('#script\n  state open: Boolean = false\n#end script\n\n#view\nButton { label: "Menu" iconLeft: open ? "xmark" : "bars" }\n#end view\n')).toEqual(['bars', 'xmark']);
  });

  it('lists nothing for a name that only exists at run time, or for other text', () => {
    expect(compile('#script\n  state icon: String = "house"\n#end script\n\n#view\nButton { label: "Home" iconLeft: icon }\n#end view\n')).toBeUndefined();
    expect(compile('#view\nButton { label: "check" }\n#end view\n')).toBeUndefined();
  });
});
