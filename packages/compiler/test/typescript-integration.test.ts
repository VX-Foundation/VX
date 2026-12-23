/**
 * Tests for TypeScript integration:
 * - generateContractDTS generates correct .d.ts for different module kinds
 * - generateVirtualTS includes .d.ts dependencies for VX imports
 * - loadTSConfig respects project tsconfig.json
 * - analyzeScriptWithTSProgram uses generated .d.ts files
 */
import { describe, it, expect } from 'vitest';
import { parse } from '@vx-foundation/language';
import type { MetaBlockNode, ScriptBlockNode } from '@vx-foundation/types';
import { generateContractDTS } from '../src/typecheck/contract-dts.js';
import { generateVirtualTS } from '../src/typecheck/virtual-ts.js';
import { loadTSConfig } from '../src/typecheck/tsconfig-loader.js';
import { analyzeScriptWithTSProgram, clearTSProgramCache, getTSProgramCacheStats } from '../src/typecheck/ts-program-cache.js';
import { extractComponentContract, findScriptBlock } from '../src/components/contract.js';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compileComponentProject } from '../src/project.js';
import { analyze } from '../src/core.js';
import { loadTSConfigPathAliases, resolveTypeScriptPathAlias } from '../src/typecheck/tsconfig-loader.js';

// ---------------------------------------------------------------------------
// generateContractDTS
// ---------------------------------------------------------------------------
describe('generateContractDTS', () => {
  it('generates .d.ts for visual modules', () => {
    const { ast } = parse(
      `#view\nexport @screen { flow: vertical }\nexport @button { surface: raised }\n#end view`,
      'main.visual.vx'
    );
    const contract = extractComponentContract(ast);
    const dts = generateContractDTS(contract);

    expect(dts).toContain('interface VisualRole');
    expect(dts).toContain('export declare const screen: VisualRole');
    expect(dts).toContain('export declare const button: VisualRole');
  });

  it('generates .d.ts for headless modules', () => {
    const { ast } = parse(
      `#script\n  export const version: String = "1.0"\n  export const apiUrl: String = "https://api.example.com"\n#end script`,
      'utils.vx'
    );
    const contract = extractComponentContract(ast);
    const dts = generateContractDTS(contract);

    expect(dts).toContain('export declare const version: String');
    expect(dts).toContain('export declare const apiUrl: String');
  });

  it('generates .d.ts for component modules', () => {
    const { ast } = parse(
      `#script\n  prop title: String\n  prop count: Int = 0\n  output onClick: Void\n#end script\n#view\n  View {}\n#end view`,
      'Button.vx'
    );
    const contract = extractComponentContract(ast);
    const dts = generateContractDTS(contract);

    expect(dts).toContain('interface VXComponentProps');
    expect(dts).toContain('title: String');
    expect(dts).toContain('count?: Int');
    expect(dts).toContain('interface VXComponentOutputs');
    expect(dts).toContain('onClick: Void');
    expect(dts).toContain('declare const _default: VXComponent');
    expect(dts).toContain('export default _default');
  });
});

// ---------------------------------------------------------------------------
// generateVirtualTS with VX imports
// ---------------------------------------------------------------------------
describe('generateVirtualTS with VX imports', () => {
  it('generates .d.ts dependencies for VX module imports', () => {
    const { ast: importedAst } = parse(
      `#view\nexport @card { surface: raised }\n#end view`,
      'cards.visual.vx'
    );
    const importedContract = extractComponentContract(importedAst);

    const { ast: consumerAst } = parse(
      `#script\n  import { card } from './cards.visual.vx'\n#end script\n#view\n  View @card {}\n#end view`,
      'page.vx'
    );
    const script = findScriptBlock(consumerAst);
    
    const importedContracts = new Map([['./cards.visual.vx', importedContract]]);

    const result = generateVirtualTS(script!, 'page.vx', importedContracts);

    expect(result.dependencies.get('./cards.visual.vx.d.ts')).toContain('const card: VisualRole');
    expect(result.code).toContain('from "./cards.visual.vx"');
  });

  it('does not generate .d.ts for non-VX imports', () => {
    const { ast } = parse(
      `#script\n  import { z } from 'zod'\n#end script\n#view\n  View {}\n#end view`,
      'page.vx'
    );
    const script = findScriptBlock(ast);

    const result = generateVirtualTS(script!, 'page.vx');

    expect(result.dependencies.size).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// loadTSConfig
// ---------------------------------------------------------------------------
describe('loadTSConfig', () => {
  it('returns default options when no tsconfig exists', () => {
    const options = loadTSConfig('/nonexistent/path');
    expect(options).toBeDefined();
    expect(options.target).toBeDefined();
    expect(options.module).toBeDefined();
  });

  it('respects existing tsconfig when present', () => {
    // This test assumes the project has a tsconfig.json
    const options = loadTSConfig(process.cwd());
    expect(options).toBeDefined();
    // If tsconfig exists, it should have merged options
    // If not, it should have defaults
    expect(options.target).toBeDefined();
  });

  it('resolves inherited paths against the config that declares them', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-ts-extends-'));
    try {
      mkdirSync(join(root, 'config'), { recursive: true });
      mkdirSync(join(root, 'app'), { recursive: true });
      writeFileSync(join(root, 'config', 'tsconfig.base.json'), JSON.stringify({ compilerOptions: { paths: { '@shared/*': ['./shared/*'] } } }));
      writeFileSync(join(root, 'app', 'tsconfig.json'), JSON.stringify({ extends: '../config/tsconfig.base.json' }));
      const aliases = loadTSConfigPathAliases(join(root, 'app'));
      expect(resolveTypeScriptPathAlias('@shared/Card.vx', aliases)?.[0]).toBe(join(root, 'config', 'shared', 'Card.vx'));
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('shares tsconfig paths with VX component resolution', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-ts-alias-'));
    mkdirSync(join(root, 'src', 'components'), { recursive: true });
    mkdirSync(join(root, 'src', 'pages'), { recursive: true });
    writeFileSync(join(root, 'tsconfig.json'), JSON.stringify({
      compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } },
      include: ['src/**/*.ts']
    }));
    writeFileSync(join(root, 'src', 'environment.ts'), 'export {};\n');
    writeFileSync(join(root, 'src', 'components', 'Card.vx'), '#view\n  View {}\n#end view\n');
    writeFileSync(join(root, 'src', 'pages', 'page.vx'), `#script
  import Card from '@/components/Card.vx'
#end script
#view
  Card()
#end view
`);

    const aliases = loadTSConfigPathAliases(root);
    expect(resolveTypeScriptPathAlias('@/components/Card.vx', aliases)?.[0]).toBe(join(root, 'src', 'components', 'Card.vx'));
    const build = compileComponentProject(join(root, 'src', 'pages', 'page.vx'), { rootDir: root });
    expect(build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(build.artifacts.size).toBe(2);
    expect(build.metrics?.moduleCount).toBe(2);
    expect(build.metrics?.compiledModules).toBe(2);
    expect(Object.keys(build.metrics?.revisions ?? {})).toHaveLength(2);
  }, 15_000);
});

// ---------------------------------------------------------------------------
// analyzeScriptWithTSProgram integration
// ---------------------------------------------------------------------------
describe('analyzeScriptWithTSProgram with VX imports', () => {
  it('checks primitive and nested container types and properties in action bodies', () => {
    const { ast } = parse(`#script
  state count: Int = "bad"
  const names: List<Optional<String>> = [true]
  action greet(name: String) { name.missingFunction() }
#end script`, 'primitives.vx');
    const diagnostics = analyze(ast, { tsCheck: true }).diagnostics;
    expect(diagnostics.filter((d) => d.code === 'TS2322')).toHaveLength(2);
    expect(diagnostics.find((d) => d.code === 'TS2339')?.message).toContain('missingFunction');
  });

  it('uses changed declarations for a relative named VX import in the same process', () => {
    const source = "#script\n  import { version } from './utils.vx'\n  const enabled: Bool = version\n#end script";
    const { ast } = parse(source, 'nested/page.vx');
    function check(declaration: string) {
      const dependency = parse(`#script\n  export const version: ${declaration}\n#end script`, 'nested/utils.vx');
      const importedContracts = new Map([['./utils.vx', extractComponentContract(dependency.ast)]]);
      return analyze(ast, { tsCheck: true, importedContracts }).diagnostics.filter((d) => d.code.startsWith('TS'));
    }
    expect(check('String = "vx"').map((d) => d.code)).toEqual(['TS2322']);
    expect(check('Bool = true')).toEqual([]);
  });

  it('maps cached diagnostics to the corresponding source file and line', () => {
    function typeError(filePath: string, prefix = '') {
      const { ast } = parse(`${prefix}#script\n  const count: Int = "vx"\n#end script`, filePath);
      return analyze(ast, { tsCheck: true }).diagnostics.find((d) => d.code === 'TS2322')?.span;
    }
    expect(typeError('one.vx')?.filePath).toBe('one.vx');
    expect(typeError('two.vx')?.filePath).toBe('two.vx');
    expect(typeError('two.vx', '\n\n')?.start.line).toBe(4);
  });

  it('checks standalone #meta through the public analyzer', () => {
    const { ast } = parse('#meta\n  title: 123\n#end meta\n#view\n  View {}\n#end view', 'meta.vx');
    expect(analyze(ast, { tsCheck: true }).diagnostics.map((d) => d.code)).toContain('TS2322');
  });

  it('rejects @auth in an imported component and accepts it on the entry page', ({ onTestFinished }) => {
    const root = mkdtempSync(join(tmpdir(), 'vx-auth-scope-'));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    const guard = '#script\n@auth\nauthenticated\n@end auth\n#end script\n#view\n  View {}\n#end view';
    writeFileSync(join(root, 'Card.vx'), guard);
    writeFileSync(join(root, 'Plain.vx'), '#view\n  View {}\n#end view');
    const entry = join(root, 'page.vx');
    writeFileSync(entry, "#script\n  import Card from './Card.vx'\n#end script\n#view\n  Card()\n#end view");
    expect(compileComponentProject(entry, { rootDir: root, tsCheck: false }).diagnostics.map((d) => d.code)).toContain('VX_AUTH_OUTSIDE_ROUTE');
    writeFileSync(entry, "#script\n  import Plain from './Plain.vx'\n@auth\nauthenticated\n@end auth\n#end script\n#view\n  Plain()\n#end view");
    expect(compileComponentProject(entry, { rootDir: root, tsCheck: false }).diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  });

  it('checks the shorthand binding against the sole required prop even with defaulted props', ({ onTestFinished }) => {
    const root = mkdtempSync(join(tmpdir(), 'vx-shorthand-'));
    onTestFinished(() => rmSync(root, { recursive: true, force: true }));
    writeFileSync(join(root, 'Card.vx'), '#script\n  prop title: String\n  prop count: Int = 0\n#end script\n#view\n  View {}\n#end view');
    const entry = join(root, 'page.vx');
    writeFileSync(entry, "#script\n  import Card from './Card.vx'\n#end script\n#view\n  Card(42)\n#end view");
    const diagnostics = compileComponentProject(entry, { rootDir: root }).diagnostics;
    expect(diagnostics.find((d) => d.code === 'VX_COMPONENT_PROP_TYPE')?.message).toContain("'title'");
  });

  it('uses generated .d.ts for type checking VX imports', () => {
    const { ast: importedAst } = parse(
      `#view\nexport @theme { surface: neutral }\n#end view`,
      'theme.visual.vx'
    );
    const importedContract = extractComponentContract(importedAst);

    const { ast: consumerAst } = parse(
      `#script\n  import { theme } from './theme.visual.vx'\n  const local = theme\n#end script\n#view\n  View {}\n#end view`,
      'page.vx'
    );
    const script = findScriptBlock(consumerAst);
    const importedContracts = new Map([['./theme.visual.vx', importedContract]]);

    const result = analyzeScriptWithTSProgram(
      script as ScriptBlockNode,
      'page.vx',
      consumerAst.span,
      undefined,
      importedContracts
    );

    // Should not have type errors for the VX import
    const typeErrors = result.diagnostics.filter((d) => d.code.startsWith('TS') && d.severity === 'error');
    expect(typeErrors.length).toBe(0);
  }, 20_000);

  it('type-checks #meta expressions against the public SEOMetadata field contract', () => {
    const { ast } = parse(
      `#meta\n  title: 123\n  index: "yes"\n  twitterCard: "huge"\n  openGraph: { title: 42 }\n#end meta\n#view\n  View {}\n#end view`,
      'page.vx'
    );
    const meta = ast.blocks.find((block): block is MetaBlockNode => block.kind === 'MetaBlock');

    const result = analyzeScriptWithTSProgram(undefined, 'page.vx', ast.span, undefined, undefined, undefined, meta);
    const typeErrors = result.diagnostics.filter((d) => d.code === 'TS2322');
    expect(typeErrors.length).toBeGreaterThanOrEqual(4);
  }, 20_000);

  it('accepts valid typed #meta expressions', () => {
    const { ast } = parse(
      `#meta\n  title: "Settings"\n  index: false\n  twitterCard: "summary_large_image"\n  openGraph: { title: "Settings", images: ["/social.png"] }\n#end meta\n#view\n  View {}\n#end view`,
      'page.vx'
    );
    const meta = ast.blocks.find((block): block is MetaBlockNode => block.kind === 'MetaBlock');

    const result = analyzeScriptWithTSProgram(undefined, 'page.vx', ast.span, undefined, undefined, undefined, meta);
    expect(result.diagnostics.filter((d) => d.severity === 'error')).toEqual([]);
  }, 20_000);

  it('reports cache hits and misses without growing beyond the configured bound', () => {
    clearTSProgramCache();
    const { ast } = parse(`#script\n  const value: String = "ok"\n#end script\n#view\n  View {}\n#end view`, 'cache-page.vx');
    const script = findScriptBlock(ast);
    analyzeScriptWithTSProgram(script!, 'cache-page.vx', ast.span);
    analyzeScriptWithTSProgram(script!, 'cache-page.vx', ast.span);
    const stats = getTSProgramCacheStats();
    expect(stats.misses).toBe(1);
    expect(stats.hits).toBe(1);
    expect(stats.size).toBe(1);
    expect(stats.maxSize).toBe(64);
    clearTSProgramCache();
  });

  it('detects type errors in VX expressions', () => {
    const { ast } = parse(
      `#script\n  const x: String = 123\n#end script\n#view\n  View {}\n#end view`,
      'page.vx'
    );
    const script = findScriptBlock(ast);

    const result = analyzeScriptWithTSProgram(script!, 'page.vx', ast.span);

    // Should detect type mismatch (String vs number)
    const typeErrors = result.diagnostics.filter((d) => d.code === 'TS2322');
    expect(typeErrors.length).toBeGreaterThan(0);
  }, 20_000);
});
