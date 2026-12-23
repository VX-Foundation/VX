import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parse } from '@vx-foundation/language';
import { analyze, lower } from '../src/index.js';
import { compileComponentProject } from '../src/project.js';

describe('render fragment cache compiler', () => {
  it('lowers cache fragment into a server render boundary', () => {
    const parsed = parse(`#script
  prop slug: String
  cache fragment {
    strategy: swr
    scope: public
    delivery: stream
    fresh: 30s
    stale: 5m
    staleIfError: 1h
    tags: ["catalog", "products"]
  }
#end script
#view
  Text(slug)
#end view`, 'src/components/ProductInfo.vx');
    expect(parsed.diagnostics).toEqual([]);
    const analysis = analyze(parsed.ast);
    expect(analysis.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(analysis.data.fragmentCache).toMatchObject({
      strategy: 'swr',
      scope: 'public',
      delivery: 'stream',
      freshTimeMs: 30_000,
      staleTimeMs: 300_000,
      staleIfErrorTimeMs: 3_600_000,
      tags: ['catalog', 'products']
    });

    const output = lower(parsed.ast, analysis.graph, analysis.visual, analysis.data);
    expect(output.serverCode).toContain('export const __vxRenderFragment = Object.freeze');
    expect(output.serverCode).toContain('context.renderFragment(__vxRenderFragment');
    expect(output.serverCode).toContain('const __vxFragmentProps = Object.create(null)');
    expect(output.serverCode).toContain('"strategy":"swr"');
    expect(output.serverCode).toContain('"delivery":"stream"');
  });

  it('rejects hidden store state inside a cached fragment', () => {
    const parsed = parse(`#script
  cache fragment {
    strategy: ttl
    fresh: 30s
  }
  store cart from "CartStore"
#end script
#view
  View {}
#end view`, 'src/components/Cart.vx');
    const analysis = analyze(parsed.ast);
    expect(analysis.diagnostics.some((diagnostic) => diagnostic.code === 'VX_RENDER_FRAGMENT_STORE_KEY_UNSAFE')).toBe(true);
  });

  it('emits a project render dependency manifest alongside artifacts', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-render-manifest-'));
    mkdirSync(join(root, 'src', 'components'), { recursive: true });
    writeFileSync(join(root, 'src', 'components', 'ProductInfo.vx'), `#script
  prop slug: String
  cache fragment {
    strategy: ttl
    scope: public
    fresh: 5m
    tags: ["products"]
  }
#end script
#view
  Text(slug)
#end view
`);

    const build = compileComponentProject(join(root, 'src', 'components', 'ProductInfo.vx'), { rootDir: root });
    expect(build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(build.renderManifest?.version).toBe(1);
    expect(build.renderManifest?.entryId).toBeTruthy();
    expect(build.renderManifest?.fragments).toHaveLength(1);
    expect(build.renderManifest?.fragments[0]).toMatchObject({
      revision: expect.any(String),
      cache: {
        strategy: 'ttl',
        scope: 'public',
        freshTimeMs: 300_000,
        tags: ['products']
      },
      interactive: false
    });
    const firstRevision = build.renderManifest?.fragments[0]?.revision;
    expect(firstRevision).toMatch(/^[a-f0-9]{24}$/);
    const serverCode = build.artifacts.values().next().value?.serverCode ?? '';
    expect(serverCode).toContain('__vxRenderFragment');
    expect(serverCode).toContain(`"id":"fragment:${build.entryId}"`);
    expect(serverCode).toContain('const __vxFragmentProps = Object.create(null)');
    expect(serverCode).toContain('__vxFragmentProps["slug"]');

    writeFileSync(join(root, 'src', 'components', 'ProductInfo.vx'), `#script
  prop slug: String
  cache fragment {
    strategy: ttl
    scope: public
    fresh: 5m
    tags: ["products"]
  }
#end script
#view
  Title(slug)
#end view
`);
    const rebuilt = compileComponentProject(join(root, 'src', 'components', 'ProductInfo.vx'), { rootDir: root });
    expect(rebuilt.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    expect(rebuilt.renderManifest?.fragments[0]?.revision).not.toBe(firstRevision);
  }, 60_000);

  it('supports nested cached components and emits exact fragment dependencies', () => {
    const root = mkdtempSync(join(tmpdir(), 'vx-render-nested-'));
    mkdirSync(join(root, 'src', 'components'), { recursive: true });
    writeFileSync(join(root, 'src', 'components', 'Child.vx'), `#script
  prop name: String
  cache fragment {
    strategy: ttl
    scope: public
    fresh: 30s
    tags: ["child"]
  }
#end script
#view
  Text(name)
#end view
`);
    writeFileSync(join(root, 'src', 'components', 'Parent.vx'), `#script
  import Child from './Child.vx'
  prop name: String
  cache fragment {
    strategy: ttl
    scope: public
    fresh: 5m
    tags: ["parent"]
  }
#end script
#view
  View {
    Child { name: name }
  }
#end view
`);

    const build = compileComponentProject(join(root, 'src', 'components', 'Parent.vx'), { rootDir: root });
    expect(build.diagnostics.filter((diagnostic) => diagnostic.severity === 'error')).toEqual([]);
    const parent = [...(build.renderManifest?.fragments ?? [])].find((fragment) => fragment.filePath.endsWith('Parent.vx'));
    const child = [...(build.renderManifest?.fragments ?? [])].find((fragment) => fragment.filePath.endsWith('Child.vx'));
    expect(parent?.componentDependencies).toEqual(child ? [child.id] : []);
    expect(parent?.cache?.delivery).toBe('blocking');
  }, 60_000);

});
