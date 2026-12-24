import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { compileComponentProject } from '../src/project.js';
import { COMPOSITE_WIDGET_SOURCES } from '../src/visual/primitives.js';

const roots: string[] = [];

function project(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'vx-composite-'));
  roots.push(root);
  mkdirSync(join(root, 'src'), { recursive: true });
  for (const [name, source] of Object.entries(files)) writeFileSync(join(root, 'src', name), source, 'utf8');
  const result = compileComponentProject(join(root, 'src', 'App.vx'), { rootDir: root, tsCheck: false });
  return {
    result,
    errors: result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').map((diagnostic) => diagnostic.code),
    artifact: (suffix: string) => [...result.artifacts.values()].find((artifact) => artifact.filePath.replace(/\\/g, '/').endsWith(suffix))
  };
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe('built-in composite widgets', () => {
  it('compiles every composite widget source on its own', () => {
    for (const name of Object.keys(COMPOSITE_WIDGET_SOURCES)) {
      const label = ['Modal', 'Drawer'].includes(name)
        ? 'title: "Name"'
        : ['Combobox', 'DatePicker', 'FileUpload', 'Slider', 'Select'].includes(name)
          ? 'ariaLabel: "Name"'
          : ['Checkbox', 'Switch'].includes(name)
            ? 'label: "Name"'
            : name === 'Radio'
              ? 'name: "group" label: "Name"'
              : name === 'ProgressBar'
                ? 'value: 50'
                : '';
      const { errors, artifact } = project({ 'App.vx': `#view\n  ${name} { ${label} }\n#end view\n` });
      expect(errors, name).toEqual([]);
      expect(artifact(`primitives/${name}.vx`)?.contract.kind, name).toBe('component');
    }
  });

  it('uses the widget as a component without an import, with its internal structure', () => {
    const { errors, artifact, result } = project({
      'App.vx': `#script
  state open: Bool = true
#end script
#view
  Modal @sheet {
    open: open
    title: "Settings"
    onClose => open = false
    Text("Body")
    content footer {
      Button("Done")
    }
  }
  Accordion("Section") { Text("Inside") }
  Badge("New")
  @sheet { gap: lg }
#end view
`
    });
    expect(errors).toEqual([]);
    expect(result.artifacts.size).toBe(4);
    const modal = artifact('primitives/Modal.vx')!;
    expect(modal.source).toBe(COMPOSITE_WIDGET_SOURCES['Modal']);
    expect(modal.clientCode).toContain('"dialog"');
    expect(modal.clientCode).toContain('"h2"');
    expect(modal.contract.parts.map((part) => part.name)).toEqual(['root']);
    expect(artifact('primitives/Accordion.vx')!.contract.callProperty).toBe('title');
    const app = artifact('App.vx')!;
    expect(app.clientCode).toMatch(/\["title"\]|"title"/);
    expect(app.clientCode).not.toContain('"dialog"');
  });

  it('lets an explicit import of the same name replace the built-in widget', () => {
    const { errors, artifact, result } = project({
      'Badge.vx': '#script\n  prop label: String\n#end script\n#view\n  Text(label)\n#end view\n',
      'App.vx': '#script\n  import Badge from "./Badge.vx"\n#end script\n#view\n  Badge("Mine")\n#end view\n'
    });
    expect(errors).toEqual([]);
    expect(result.artifacts.size).toBe(2);
    expect(artifact('primitives/Badge.vx')).toBeUndefined();
  });

  it('allows controls inside overlays and grouping widgets but not inside another control', () => {
    expect(project({ 'App.vx': '#view\n  Popover { ariaLabel: "More"  Button("Inside") }\n#end view\n' }).errors).toEqual([]);
    expect(project({ 'App.vx': '#view\n  Button("Outer") { Button("Inner") }\n#end view\n' }).errors).toContain('VX_A11Y_NESTED_INTERACTIVE');
  });

  it('rejects a prop named with a JavaScript reserved word', () => {
    const { errors } = project({
      'Card.vx': '#script\n  prop class: String = ""\n#end script\n#view\n  Text("Card")\n#end view\n',
      'App.vx': '#script\n  import Card from "./Card.vx"\n#end script\n#view\n  Card {}\n#end view\n'
    });
    expect(errors).toContain('VX_COMPONENT_RESERVED_PROP_NAME');
  });

  it('accepts an integer where a component prop expects a number, and any ARIA or data attribute', () => {
    const { errors, artifact } = project({
      'App.vx': `#view
  DataTable { pageSize: 5  page: 1 }
  View { ariaBusy: true  dataState: "idle" }
  Title("Chapter") { level: 3 }
#end view
`
    });
    expect(errors).toEqual([]);
    expect(artifact('App.vx')!.clientCode).toContain('"h3"');
    expect(artifact('App.vx')!.serverCode).toContain('"h3"');
  });
});

describe('server-only module imports', () => {
  const library = 'export async function saveNote(text: string): Promise<{ id: number; text: string }> { return { id: 1, text }; }\nexport const LIMIT = 10;\nexport default function audit(message: string): void { void message; }\n';

  function withLibrary(app: string, tsCheck = false) {
    const root = mkdtempSync(join(tmpdir(), 'vx-server-module-'));
    roots.push(root);
    mkdirSync(join(root, 'src', 'lib'), { recursive: true });
    writeFileSync(join(root, 'src', 'lib', 'db.ts'), library, 'utf8');
    writeFileSync(join(root, 'src', 'App.vx'), app, 'utf8');
    const result = compileComponentProject(join(root, 'src', 'App.vx'), { rootDir: root, tsCheck });
    return { result, errors: result.diagnostics.filter((diagnostic) => diagnostic.severity === 'error').map((diagnostic) => diagnostic.code) };
  }

  it('imports a TypeScript module for a server action and keeps it out of the browser code', () => {
    const { result, errors } = withLibrary(`#script
  import audit from "./lib/db.ts"
  import { saveNote, LIMIT as MAX } from "./lib/db.ts"
  state text: String = ""

  server action save(value: String): Any {
    audit("save")
    return await saveNote(value.slice(0, MAX))
  }
#end script
#view
  Button("Save") { click => save(text) }
#end view
`, true);
    expect(errors).toEqual([]);
    const artifact = [...result.artifacts.values()][0]!;
    expect(artifact.serverCode).toMatch(/import audit from "[^"]*\/src\/lib\/db\.ts";/);
    expect(artifact.serverCode).toMatch(/import \{ saveNote, LIMIT as MAX \} from "[^"]*\/src\/lib\/db\.ts";/);
    expect(artifact.serverCode).toContain('saveNote(');
    expect(artifact.clientCode).not.toContain('db.ts');
    expect(artifact.clientCode).not.toContain('saveNote');
  });

  it('rejects a server module binding used by client state or by the view', () => {
    const { errors } = withLibrary(`#script
  import { LIMIT } from "./lib/db.ts"
  state count: Int = LIMIT
#end script
#view
  Text("Limit " + String(LIMIT))
#end view
`);
    expect(errors).toEqual(['VX_SERVER_MODULE_CLIENT_USE', 'VX_SERVER_MODULE_CLIENT_USE']);
  });

  it('reports a server module that does not exist or lies outside the project', () => {
    expect(withLibrary('#script\n  import { x } from "./lib/missing.ts"\n#end script\n#view\n  Text("A")\n#end view\n').errors).toContain('VX_SERVER_MODULE_RESOLUTION');
    expect(withLibrary('#script\n  import { x } from "../../outside.ts"\n#end script\n#view\n  Text("A")\n#end view\n').errors.length).toBeGreaterThan(0);
  });
});
