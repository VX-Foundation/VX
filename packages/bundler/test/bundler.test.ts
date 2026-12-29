import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { vitePluginVX } from '../src/plugin.js';
import { projectHasPackage, rewriteArtifactImports, rewriteArtifactImportsBy } from '../src/plugin-helpers.js';
import { browserEntryModule } from '../src/plugin-entry-modules.js';
import { build } from '../src/build.js';

type VXPlugin = ReturnType<typeof vitePluginVX> & {
  config?: (config: any) => any;
  transform: (this: any, code: string, id: string, options?: { ssr?: boolean }) => { code: string } | null | Promise<any>;
  resolveId: (source: string) => string | null;
  load: (id: string, options?: { ssr?: boolean }) => string | { code: string } | null;
  configResolved?: (config: any) => void | Promise<void>;
};

function createTestRoot(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-bundler-test-'));
  const pagesDir = path.join(root, 'src', 'pages');
  fs.mkdirSync(pagesDir, { recursive: true });
  fs.writeFileSync(path.join(pagesDir, 'index.vx'), '#view\nText("Index")\n#end view\n');
  return root;
}

describe('Vite Plugin VX', () => {
  it('has correct plugin name and enforce property', () => {
    const plugin = vitePluginVX() as VXPlugin;
    expect(plugin.name).toBe('vite-plugin-vx');
    expect(plugin.enforce).toBe('pre');
  });

  it('does not block browser startup on asynchronous DevTools loading', () => {
    const entry = browserEntryModule('src/pages', [], true);
    expect(entry).toContain("devtoolsReady = import('@vx-foundation/devtools')");
    expect(entry).not.toContain("const devtools = await import('@vx-foundation/devtools')");
    expect(entry.indexOf('await router.start()')).toBeGreaterThanOrEqual(0);
  });

  it('lets the development entry mount the application again, and leaves the production entry without it', () => {
    const development = browserEntryModule('src/pages', [], true);
    expect(development).toContain('const startApplication = async (hotState, finishPrevious) => {');
    // The page that was on screen is disposed only after the new one has taken its place.
    expect(development).toContain('const finishPrevious = router.dispose({ preserveDOM: true });');
    expect(development).toMatch(/await router\.start\(\);\n {2}\} finally \{ endHotRestore\(\); finishPrevious\?\.\(\); \}/u);
    expect(development).toContain("import.meta.hot.on('vite:afterUpdate', () => { if (takeHotRemountRequest()) remount(); });");

    const production = browserEntryModule('src/pages', [], false);
    for (const name of ['startApplication', 'takeHotRemountRequest', 'captureHotState', 'restoreHotState', 'remount']) expect(production).not.toContain(name);
    expect(production).toContain('const router = createVXApplication(root, ');
    expect(production).toContain('await router.start();');
  });

  it('shares tsconfig path aliases with Vite module and asset resolution', () => {
    const root = createTestRoot();
    fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({
      compilerOptions: { baseUrl: '.', paths: { '@/*': ['src/*'] } }
    }));
    const plugin = vitePluginVX({ root }) as VXPlugin;
    const resolved = plugin.config?.({ root }) as { resolve?: { alias?: Array<{ find: RegExp; replacement: string }> } };
    const alias = resolved.resolve?.alias?.[0];
    expect(alias?.find).toBeInstanceOf(RegExp);
    expect(path.normalize('@/assets/logo.svg'.replace(alias!.find, alias!.replacement))).toBe(path.join(root, 'src', 'assets', 'logo.svg'));
  });

  it('ignores non-.vx files', async () => {
    const plugin = vitePluginVX() as VXPlugin;
    const result = await plugin.transform('const x = 1;', 'app.ts');
    expect(result).toBeNull();
  });

  it('transforms a .vx file on the client', async () => {
    const root = createTestRoot();
    const plugin = vitePluginVX({ root }) as VXPlugin;
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    const source = `
#script
  state count: Int = 0
#end script
#view
  Button("Click me")
#end view
    `;
    fs.writeFileSync(filePath, source);

    const result = await plugin.transform.call({} as any, source, filePath, { ssr: false }) as { code: string } | null;
    expect(result).not.toBeNull();
    // Verify client code is returned
    expect(result!.code).toContain('state');
  }, 15_000);

  it('returns server code when ssr: true', async () => {
    const root = createTestRoot();
    const plugin = vitePluginVX({ root }) as VXPlugin;
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    const source = `
#script
  server action foo(): Void {}
#end script
    `;
    fs.writeFileSync(filePath, source);

    const result = await plugin.transform.call({} as any, source, filePath, { ssr: true }) as { code: string } | null;
    expect(result).not.toBeNull();
    // In our codegen, server actions generate some RPC handling code
    expect(result!.code).toContain('foo');
  });

  it('shows the compile error of a hot update instead of serving the previous code', async () => {
    const root = createTestRoot();
    const plugin = vitePluginVX({ root }) as VXPlugin & { handleHotUpdate(context: unknown): Promise<unknown> };
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    const valid = '#view\nText("Before")\n#end view\n';
    fs.writeFileSync(filePath, valid);
    await plugin.transform.call({} as any, valid, filePath, { ssr: false });

    const sent: Array<{ type: string; err?: { message: string } }> = [];
    const server = {
      ws: { send: (message: { type: string; err?: { message: string } }) => { sent.push(message); } },
      moduleGraph: { getModulesByFile: () => [], getModuleById: () => undefined, invalidateModule: () => undefined }
    };
    const broken = '#script\n  action foo( {\n#end script\n#view\nText("After")\n#end view\n';
    fs.writeFileSync(filePath, broken);
    await plugin.handleHotUpdate({ file: filePath, server, modules: [] });
    expect(sent.some((message) => message.type === 'error' && Boolean(message.err?.message))).toBe(true);
    expect(sent.some((message) => message.type === 'full-reload')).toBe(false);
    await expect(plugin.transform.call({} as any, broken, filePath, { ssr: false })).rejects.toThrow();

    const fixed = '#view\nText("After")\n#end view\n';
    fs.writeFileSync(filePath, fixed);
    const recovered = await plugin.transform.call({} as any, fixed, filePath, { ssr: false }) as { code: string };
    expect(recovered.code).toContain('After');
  }, 15_000);

  it('recognises a saved file when the project was opened through a linked folder', async () => {
    // The temporary folder on macOS and a linked workspace are reached through a symbolic link:
    // the watcher reports the linked path while components are recorded by their real path.
    const real = createTestRoot();
    const root = `${real}-link`;
    fs.symlinkSync(real, root, 'junction');
    const plugin = vitePluginVX({ root }) as VXPlugin & { handleHotUpdate(context: unknown): Promise<unknown> };
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    const valid = '#view\nText("Before")\n#end view\n';
    fs.writeFileSync(filePath, valid);
    await plugin.transform.call({} as any, valid, filePath, { ssr: false });

    const sent: Array<{ type: string; err?: { message: string } }> = [];
    const server = {
      ws: { send: (message: { type: string; err?: { message: string } }) => { sent.push(message); } },
      moduleGraph: { getModulesByFile: () => [], getModuleById: () => undefined, invalidateModule: () => undefined }
    };
    fs.writeFileSync(filePath, '#script\n  action foo( {\n#end script\n#view\nText("After")\n#end view\n');
    await plugin.handleHotUpdate({ file: filePath, server, modules: [] });
    expect(sent.some((message) => message.type === 'error' && Boolean(message.err?.message))).toBe(true);
    expect(sent.some((message) => message.type === 'full-reload')).toBe(false);
  }, 15_000);

  it('loads the devtools overlay only in a project that has it installed', () => {
    const withOverlay = browserEntryModule('src/pages', [], true, [], [], { devtools: true });
    const without = browserEntryModule('src/pages', [], true, [], [], {});
    expect(withOverlay).toContain("import('@vx-foundation/devtools')");
    // A missing optional package must not be imported: the browser entry would fail to load.
    expect(without).not.toContain('@vx-foundation/devtools');
    expect(without).toContain('let devtoolsReady = Promise.resolve();');
    expect(without).toContain('const hydrationStartedAt = performance.now();');
  });

  it('finds an optional package from the project, not from the framework', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'vx-optional-package-'));
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'app', type: 'module' }));
    expect(projectHasPackage(root, '@vx-foundation/devtools')).toBe(false);
    const installed = path.join(root, 'node_modules', '@vx-foundation', 'devtools');
    fs.mkdirSync(path.join(installed, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(installed, 'package.json'), JSON.stringify({ name: '@vx-foundation/devtools', type: 'module', exports: { '.': { import: './dist/index.js' } } }));
    fs.writeFileSync(path.join(installed, 'dist', 'index.js'), 'export {};');
    expect(projectHasPackage(root, '@vx-foundation/devtools')).toBe(true);
  });

  it('rewrites the import of a component compiled earlier by its output file name', () => {
    const known = new Map([['Shared.a1b2.js', 'src/components/Shared.vx']]);
    const code = 'import { createComponent as A } from "./Shared.a1b2.js";\nimport other from "./not-a-component.js";\n';
    const rewritten = rewriteArtifactImportsBy(code, (outputFileName) => known.get(outputFileName));
    expect(rewritten).toContain('from "virtual:vx-component/src/components/Shared.vx"');
    expect(rewritten).toContain('from "./not-a-component.js"');
    // The same result as the rewrite that is given the whole graph of one compilation.
    const graph = new Map([['src/components/Shared.vx', { id: 'src/components/Shared.vx', outputFileName: 'Shared.a1b2.js' }]]) as unknown as Parameters<typeof rewriteArtifactImports>[1];
    expect(rewritten).toBe(rewriteArtifactImports(code, graph));
  });

  it('throws on compilation error', async () => {
    const root = createTestRoot();
    const plugin = vitePluginVX({ root }) as VXPlugin;
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    // Invalid syntax (missing closing parenthesis)
    const source = `
#script
  action foo( {
#end script
    `;
    fs.writeFileSync(filePath, source);

    await expect(plugin.transform.call({} as any, source, filePath, { ssr: false })).rejects.toThrow();
  });

  it('extracts compiler visual CSS in static mode', async () => {
    const root = createTestRoot();
    const plugin = vitePluginVX({
      root,
      styles: { mode: 'static' },
      designSystem: { name: 'acme', tokens: { 'color.surface': '#fff' } }
    }) as VXPlugin;
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    const source = `#view
  View @card {}
  @card { surface: neutral }
#end view`;
    fs.writeFileSync(filePath, source);

    const transformed = await plugin.transform.call({} as any, source, filePath, { ssr: false }) as { code: string };
    expect(transformed.code).not.toContain('ctx.__vxCleanup.push(installStyles(');
    const styleId = transformed.code.match(/import\s+"(virtual:vx-style\/[^"]+\.css)"/)?.[1];
    expect(styleId).toBeTruthy();
    const resolvedStyleId = plugin.resolveId(styleId!);
    expect(resolvedStyleId).toBeTruthy();
    const css = String(await plugin.load.call({} as any, resolvedStyleId!));
    expect(css).toContain('--vx-color-surface: #fff');
    expect(css).toContain('[data-vx-design-system="acme"]');
  });

  it('emits a compiler-owned foundation stylesheet for applications', async () => {
    const root = createTestRoot();
    const plugin = vitePluginVX({ root }) as VXPlugin;
    const foundationId = plugin.resolveId('virtual:vx-foundation.css');
    expect(foundationId).toBeTruthy();
    const css = String(await plugin.load.call({} as any, foundationId!));
    expect(css).toContain('box-sizing: border-box');
    expect(css).toContain('body { margin: 0');
    expect(css).toContain('#vx-app { min-height: 100dvh; }');
  });

  it('aggregates compiler visual CSS for development server-rendered documents', async () => {
    const root = createTestRoot();
    const plugin = vitePluginVX({ root, styles: { mode: 'static' } }) as VXPlugin;
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    const source = `#view
  View @page { Text("Styled") @title }
  @page { flow: vertical gap: md inset: xl }
  @title { typography: display.md tone: strong }
#end view`;
    fs.writeFileSync(filePath, source);

    const transformed = await plugin.transform.call({} as any, source, filePath, { ssr: true }) as { code: string };
    expect(transformed.code).not.toContain('virtual:vx-style/');
    const devStyleId = plugin.resolveId('virtual:vx-dev-styles.css');
    expect(devStyleId).toBeTruthy();
    const css = String(await plugin.load.call({} as any, devStyleId!));
    expect(css).toContain('flex-direction: column');
    expect(css).toContain('gap: 1rem');
    expect(css).toContain('font-size: 2.25rem');
  });

  it('rebuilds cached VX artifacts when a design system provider changes', async () => {
    const root = createTestRoot();
    let designSystem = { name: 'acme', tokens: { 'color.surface': '#fff' } };
    const plugin = vitePluginVX({
      root,
      styles: { mode: 'static' },
      designSystem: () => designSystem
    }) as VXPlugin;
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    const source = `#view
  View @card {}
  @card { surface: neutral }
#end view`;
    fs.writeFileSync(filePath, source);

    const transformed = await plugin.transform.call({} as any, source, filePath, { ssr: false }) as { code: string };
    const styleId = transformed.code.match(/import\s+"(virtual:vx-style\/[^"]+\.css)"/)?.[1];
    expect(styleId).toBeTruthy();
    const resolvedStyleId = plugin.resolveId(styleId!);
    expect(String(await plugin.load.call({} as any, resolvedStyleId!))).toContain('--vx-color-surface: #fff');

    designSystem = { name: 'acme', tokens: { 'color.surface': '#000' } };
    const refreshedCss = String(await plugin.load.call({} as any, resolvedStyleId!));
    expect(refreshedCss).toContain('--vx-color-surface: #000');
    expect(refreshedCss).not.toContain('--vx-color-surface: #fff');
  });

  it('executes registered view-transform operation modules', async () => {
    const root = createTestRoot();
    fs.writeFileSync(path.join(root, 'view-transform.mjs'), `export function transform(context) { return context.code + "\\nexport const transformedByPlugin = " + JSON.stringify(context.target) + ";"; }`);
    const plugin = vitePluginVX({ root, viewTransformers: ['./view-transform.mjs#transform'] }) as VXPlugin;
    const filePath = path.join(root, 'src', 'pages', 'index.vx');
    const result = await plugin.transform.call({} as any, fs.readFileSync(filePath, 'utf8'), filePath, { ssr: false }) as { code: string };
    expect(result.code).toContain('export const transformedByPlugin = "client"');
  });

  it('emits extracted and configured styles through the production asset pipeline', async () => {
    const root = fs.mkdtempSync(path.join(process.cwd(), '.vx-build-test-'));
    try {
      const pages = path.join(root, 'src', 'pages');
      fs.mkdirSync(pages, { recursive: true });
      const workspacePackages = path.resolve(import.meta.dirname, '../..');
      const foundationModules = path.join(root, 'node_modules', '@vx-foundation');
      fs.mkdirSync(foundationModules, { recursive: true });
      for (const packageName of ['forms', 'router', 'runtime', 'server']) {
        try {
          fs.symlinkSync(path.join(workspacePackages, packageName), path.join(foundationModules, packageName), 'junction');
        } catch {
          // Resolved via vitePluginVX foundation aliases when OS junction creation is restricted.
        }
      }
      const page = path.join(pages, 'index.vx');
      fs.writeFileSync(page, `#view
  View @card {}
  @card { surface: neutral }
#end view`);
      fs.writeFileSync(path.join(root, 'global.css'), ':root { color-scheme: light dark; }');
      fs.mkdirSync(path.join(root, 'public'), { recursive: true });
      fs.writeFileSync(path.join(root, 'public', 'favicon.svg'), '<svg viewBox="0 0 32 32" xmlns="http://www.w3.org/2000/svg"><path d="M0 0h32v32H0z"/></svg>');

      const result = await build({
        root,
        outDir: 'dist',
        adapter: 'static',
        targets: ['browser', 'server', 'static'],
        styles: { mode: 'static', files: ['global.css'] },
        seo: { siteUrl: 'https://example.com', title: 'Example' },
        designSystem: { name: 'acme', tokens: { 'color.surface': '#fff' } },
        incremental: false,
        deterministic: false,
        reproducible: false,
        bundleAnalysis: false,
        assets: { optimize: false, integrity: false }
      });

      const assetDirectory = path.join(root, 'dist', 'client', 'assets');
      const css = fs.readdirSync(assetDirectory)
        .filter((file) => file.endsWith('.css'))
        .map((file) => fs.readFileSync(path.join(assetDirectory, file), 'utf8'))
        .join('\n');
      expect(css).toContain('color-scheme:light dark');
      expect(css).toMatch(/--vx-color-surface:\s*#fff/);
      expect(css).toContain('box-sizing:border-box');
      const staticHtml = fs.readFileSync(path.join(root, 'dist', 'client', 'index.html'), 'utf8');
      expect(staticHtml).toMatch(/<link rel="stylesheet" href="\/assets\/[^"]+\.css"/);
      expect(staticHtml).toMatch(/<link rel="icon" href="\/favicon\.[a-f0-9]+\.svg" type="image\/svg\+xml" sizes="any">/);
      const iconManifest = JSON.parse(fs.readFileSync(path.join(root, 'dist', 'client', 'vx.icons.json'), 'utf8')) as { icons: Array<{ href: string }> };
      expect(iconManifest.icons[0]?.href).toMatch(/^\/favicon\.[a-f0-9]+\.svg$/);
      expect(fs.readFileSync(path.join(root, 'dist', 'client', 'robots.txt'), 'utf8')).toContain('Sitemap: https://example.com/sitemap.xml');
      expect(fs.readFileSync(path.join(root, 'dist', 'client', 'sitemap.xml'), 'utf8')).toContain('<loc>https://example.com/</loc>');
      expect(result.timings?.totalMs).toBeGreaterThanOrEqual(0);
      expect(result.timings?.routeDiscoveryMs).toBeGreaterThanOrEqual(0);
      expect(result.timings?.bundlerMs).toBeGreaterThanOrEqual(0);
      expect(result.timings?.manifestMs).toBeGreaterThanOrEqual(0);
      expect(result.timings?.routes).toBe(1);
      const buildMetadata = JSON.parse(fs.readFileSync(result.metadata, 'utf8')) as { timings?: { totalMs?: number; routes?: number } };
      expect(buildMetadata.timings?.totalMs).toBeGreaterThanOrEqual(0);
      expect(buildMetadata.timings?.routes).toBe(1);
    } finally {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 60_000);

  it('builds a page that uses built-in composite widgets, none of which has a file on disk', async () => {
    const root = fs.mkdtempSync(path.join(process.cwd(), '.vx-build-test-'));
    try {
      const pages = path.join(root, 'src', 'pages');
      fs.mkdirSync(pages, { recursive: true });
      const workspacePackages = path.resolve(import.meta.dirname, '../..');
      const foundationModules = path.join(root, 'node_modules', '@vx-foundation');
      fs.mkdirSync(foundationModules, { recursive: true });
      for (const packageName of ['forms', 'router', 'runtime', 'server']) {
        try {
          fs.symlinkSync(path.join(workspacePackages, packageName), path.join(foundationModules, packageName), 'junction');
        } catch {
          // Resolved via vitePluginVX foundation aliases when OS junction creation is restricted.
        }
      }
      fs.writeFileSync(path.join(pages, 'index.vx'), `#script
  state expanded: Bool = true
#end script
#view
  View @page {
    Modal {
      open: true
      title: "Welcome"
      Text("Dialog body")
      content footer {
        Button("Continue")
      }
    }
    Accordion("Details") {
      expanded: expanded
      onToggle => expanded = !expanded
      Text("Accordion body")
    }
    Badge("New")
  }
  @page { flow: vertical }
#end view`);

      await build({
        root,
        outDir: 'dist',
        adapter: 'static',
        targets: ['browser', 'server', 'static'],
        seo: { siteUrl: 'https://example.com', title: 'Example' },
        incremental: false,
        deterministic: false,
        reproducible: false,
        bundleAnalysis: false,
        assets: { optimize: false, integrity: false }
      });

      const html = fs.readFileSync(path.join(root, 'dist', 'client', 'index.html'), 'utf8');
      expect(html).toMatch(/<dialog[^>]*aria-label="Welcome"/);
      expect(html).toMatch(/<h2[^>]*>Welcome<\/h2>/);
      expect(html).toContain('Dialog body');
      expect(html).toMatch(/<button[^>]*aria-expanded="true"[^>]*>Details<\/button>/);
      expect(html).toContain('Accordion body');
      expect(html).toMatch(/data-variant="default"/);
    } finally {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 60_000);

  it('bundles a module imported for a server action into the server output only', async () => {
    const root = fs.mkdtempSync(path.join(process.cwd(), '.vx-build-test-'));
    try {
      const pages = path.join(root, 'src', 'pages');
      fs.mkdirSync(pages, { recursive: true });
      fs.mkdirSync(path.join(root, 'src', 'lib'), { recursive: true });
      const workspacePackages = path.resolve(import.meta.dirname, '../..');
      const foundationModules = path.join(root, 'node_modules', '@vx-foundation');
      fs.mkdirSync(foundationModules, { recursive: true });
      for (const packageName of ['forms', 'router', 'runtime', 'server']) {
        try {
          fs.symlinkSync(path.join(workspacePackages, packageName), path.join(foundationModules, packageName), 'junction');
        } catch {
          // Resolved via vitePluginVX foundation aliases when OS junction creation is restricted.
        }
      }
      fs.writeFileSync(path.join(root, 'src', 'lib', 'notes.ts'), 'export async function saveNote(text: string): Promise<string> { return `VX_SERVER_ONLY_MARKER:${text}`; }\n');
      fs.writeFileSync(path.join(pages, 'index.vx'), `#script
  import { saveNote } from "../lib/notes.ts"
  state text: String = "hello"

  server action save(value: String): String {
    return await saveNote(value)
  }
#end script
#view
  Button("Save") { click => save(text) }
#end view`);

      await build({
        root,
        outDir: 'dist',
        adapter: 'node',
        targets: ['browser', 'server'],
        incremental: false,
        deterministic: false,
        reproducible: false,
        bundleAnalysis: false,
        assets: { optimize: false, integrity: false }
      });

      const read = (directory: string): string => fs.existsSync(directory)
        ? fs.readdirSync(directory, { recursive: true, encoding: 'utf8' })
          .filter((file) => /\.(?:m?js|html)$/.test(file))
          .map((file) => fs.readFileSync(path.join(directory, file), 'utf8')).join('\n')
        : '';
      expect(read(path.join(root, 'dist', 'server'))).toContain('VX_SERVER_ONLY_MARKER');
      expect(read(path.join(root, 'dist', 'client'))).not.toContain('VX_SERVER_ONLY_MARKER');
    } finally {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
  }, 60_000);
});
