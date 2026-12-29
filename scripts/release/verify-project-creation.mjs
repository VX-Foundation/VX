import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { initializeProject, scaffoldProject } from '../../packages/core/dist/cli/scaffold/project.js';
import { PROJECT_TEMPLATES, resolveTemplate } from '../../packages/core/dist/cli/scaffold/templates.js';
import { compileComponentProject } from '../../packages/compiler/dist/project.js';
import { buildApplicationGraph } from '../../packages/router/dist/index.js';
import { packageLibrary } from '../../packages/core/dist/package.js';
import { normalizeLibraryEntries, normalizeLibraryFileName } from '../../packages/bundler/dist/build/library.js';
import { checkCommand, lintCommand } from '../../packages/core/dist/cli/commands/workspace.js';
import { testComponentCommand } from '../../packages/core/dist/cli/commands/tooling.js';

const workspace = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const FRAMEWORK_VERSION = JSON.parse(readFileSync(join(workspace, 'package.json'), 'utf8')).version;
const temporary = mkdtempSync(join(tmpdir(), 'vx-project-creation-'));

try {
  const summary = [];
  for (const template of PROJECT_TEMPLATES) {
    const result = scaffoldProject({
      cwd: temporary,
      name: `vx-${template}-verification`,
      template,
      frameworkVersion: FRAMEWORK_VERSION
    });
    const descriptor = resolveTemplate(template);
    assert.deepEqual(result.createdFiles.filter((file) => descriptor.requiredFiles.includes(file)).sort(), [...descriptor.requiredFiles].sort());
    validateManifest(result.root, template);
    checkCommand(join(result.root, 'src'));
    lintCommand(join(result.root, 'src'));

    if (template === 'api') {
      const appModuleSource = readFileSync(join(result.root, 'src/server/app.module.ts'), 'utf8');
      assert.match(appModuleSource, /defineModule/, 'api template must define AppModule using defineModule.');
      summary.push({ template, files: result.createdFiles.length, components: 0, modules: 2 });
      continue;
    }

    const componentCount = compileVXFiles(result.root);
    testComponentCommand(template === 'library'
      ? join(result.root, 'src/components/Card.vx')
      : join(result.root, 'src/pages/page.vx'));

    if (template === 'library') {
      const staged = packageLibrary(result.root, { outDir: '.vx-package-verification', frameworkVersion: FRAMEWORK_VERSION });
      assertNoDiagnostics(staged.diagnostics, 'library package staging');
      assert.ok(staged.manifest, 'Library package staging did not emit a manifest.');
      assert.deepEqual(Object.keys(staged.manifest.exports).sort(), ['./card', './labels']);
      const entries = normalizeLibraryEntries(result.root, ['src/components/Card.vx', 'src/modules/labels.vx']);
      assert.deepEqual(Object.keys(entries), ['Card', 'labels']);
      const fileName = normalizeLibraryFileName(entries);
      assert.equal(typeof fileName, 'function');
      assert.equal(fileName('es', 'Card'), 'Card.js');
      assert.equal(fileName('cjs', 'labels'), 'labels.cjs');
      summary.push({ template, files: result.createdFiles.length, components: componentCount, exports: Object.keys(staged.manifest.exports).length });
      continue;
    }

    const graph = buildApplicationGraph({ dir: join(result.root, 'src/pages'), rootDir: result.root });
    assertNoDiagnostics(graph.diagnostics, `${template} route graph`);
    assert.ok(graph.routes.length > 0, `${template} must generate at least one route.`);
    summary.push({ template, files: result.createdFiles.length, components: componentCount, routes: graph.routes.length });
  }

  verifyScaffoldSafety();
  verifyPackageManagerVariants();
  verifyPublishedCliContainsTemplates();
  console.log(`VX project creation verification passed (${summary.map((item) => `${item.template}:${item.files} files`).join(', ')}).`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}

function verifyScaffoldSafety() {
  assert.throws(() => scaffoldProject({ cwd: temporary, name: '../escape', template: 'basic', frameworkVersion: FRAMEWORK_VERSION }), /inside|not allowed/);
  for (const name of ['CON', 'nested/AUX.txt', 'trailing.', 'bad:name', 'C:\\absolute']) {
    assert.throws(() => scaffoldProject({ cwd: temporary, name, template: 'basic', frameworkVersion: FRAMEWORK_VERSION }), /relative|portable/);
  }

  const initializedRoot = join(temporary, 'init-existing');
  mkdirSync(initializedRoot, { recursive: true });
  writeFileSync(join(initializedRoot, 'existing.txt'), 'preserve-me');
  const initialized = initializeProject({ root: initializedRoot, template: 'starter', frameworkVersion: FRAMEWORK_VERSION });
  assert.ok(initialized.createdFiles.includes('src/pages/page.vx'));
  assert.equal(readFileSync(join(initializedRoot, 'existing.txt'), 'utf8'), 'preserve-me');

  const conflictRoot = join(temporary, 'init-conflict');
  mkdirSync(conflictRoot, { recursive: true });
  writeFileSync(join(conflictRoot, 'src'), 'not-a-directory');
  assert.throws(() => initializeProject({ root: conflictRoot, template: 'basic', frameworkVersion: FRAMEWORK_VERSION }), /cross existing files/);
  assert.equal(readFileSync(join(conflictRoot, 'src'), 'utf8'), 'not-a-directory');
}

function validateManifest(root, template) {
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.equal(manifest.type, 'module');
  assert.equal(manifest.packageManager, 'npm@10.8.0');
  assert.equal(manifest.engines?.node, '>=22.11.0 <23 || >=24.11.0 <25');
  assert.equal(manifest.engines?.npm, '>=10.0.0');
  assert.equal(manifest.engines?.pnpm, undefined);
  const mandatory = template === 'library'
    ? ['build', 'check', 'lint', 'test', 'doctor', 'package', 'verify']
    : ['dev', 'build', 'preview', 'check', 'lint', 'test', 'doctor', 'verify'];
  for (const name of mandatory) assert.equal(typeof manifest.scripts?.[name], 'string', `${template} is missing script '${name}'.`);
  for (const dependencies of [manifest.dependencies, manifest.devDependencies, manifest.peerDependencies]) {
    for (const [name, version] of Object.entries(dependencies ?? {})) {
      if (name.startsWith('@vx-foundation/')) assert.equal(version, `^${FRAMEWORK_VERSION}`, `${template} did not pin ${name} to the generated framework line.`);
    }
  }
  // A project lists the framework and nothing the framework brings by itself: the `vx` command, the
  // router and the widgets come with `@vx-foundation/core`. A backend also lists the server package
  // its own code imports, and a library asks its host application for the framework.
  const listed = (field) => Object.keys(manifest[field] ?? {}).sort();
  const backend = template === 'api' || template === 'fullstack';
  if (template === 'library') {
    assert.deepEqual(listed('peerDependencies'), ['@vx-foundation/core'], 'library must ask its host application for the framework');
    assert.deepEqual(listed('dependencies'), [], 'library must not carry a copy of the framework');
    assert.deepEqual(listed('devDependencies'), ['@vx-foundation/core', 'typescript'], 'library must install only the framework for development');
  } else {
    assert.deepEqual(listed('dependencies'), backend ? ['@vx-foundation/core', '@vx-foundation/server'] : ['@vx-foundation/core'], `${template} must list only the framework${backend ? ' and the server package' : ''}`);
    assert.deepEqual(listed('devDependencies'), ['typescript'], `${template} must not list framework tools: the vx command comes with the framework`);
    assert.deepEqual(listed('peerDependencies'), [], `${template} must not declare peers`);
  }
  if (template === 'api') {
    const tsconfig = JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8'));
    assert.deepEqual(tsconfig.compilerOptions?.paths?.['@/*'], ['src/*'], 'api must share the @ alias with TypeScript, Vite, and VX');
  } else if (template !== 'library') {
    assert.doesNotMatch(readFileSync(join(root, 'vx.config.ts'), 'utf8'), /__VX_PROJECT_/, `${template} must not leak unreplaced SEO template tokens`);
    if (template !== 'starter') {
      assert.doesNotMatch(readFileSync(join(root, 'vx.config.ts'), 'utf8'), /\bseo\s*:/, `${template} must keep public SEO zero-config`);
    }
    assert.match(readFileSync(join(root, 'src', 'pages', 'page.vx'), 'utf8'), /#meta[\s\S]*title\s*:/, `${template} must colocate page metadata in #meta`);
    const tsconfig = JSON.parse(readFileSync(join(root, 'tsconfig.json'), 'utf8'));
    assert.deepEqual(tsconfig.compilerOptions?.paths?.['@/*'], ['src/*'], `${template} must share the @ alias with TypeScript, Vite, and VX`);
  }
}

function verifyPackageManagerVariants() {
  const variants = {
    pnpm: { pin: 'pnpm@11.19.0', engine: ['pnpm', '>=11.19.0 <12'], instructions: ['pnpm install', 'pnpm verify'] },
    npm: { pin: 'npm@10.8.0', engine: ['npm', '>=10.0.0'], instructions: ['npm install', 'npm run verify'] },
    yarn: { pin: 'yarn@1.22.22', engine: ['yarn', '>=1.22.0'], instructions: ['yarn install', 'yarn verify'] },
    bun: { pin: 'bun@1.1.0', engine: ['bun', '>=1.1.0'], instructions: ['bun install', 'bun run verify'] }
  };
  for (const [manager, expected] of Object.entries(variants)) {
    const result = scaffoldProject({
      cwd: temporary,
      name: `vx-${manager}-verification`,
      template: 'basic',
      frameworkVersion: FRAMEWORK_VERSION,
      packageManager: manager
    });
    const manifest = JSON.parse(readFileSync(join(result.root, 'package.json'), 'utf8'));
    assert.equal(manifest.packageManager, expected.pin);
    assert.equal(manifest.engines?.[expected.engine[0]], expected.engine[1]);
    for (const other of Object.keys(variants).filter((candidate) => candidate !== manager)) {
      assert.equal(manifest.engines?.[other], undefined, `${manager} project leaked the ${other} engine constraint.`);
    }
    const readme = readFileSync(join(result.root, 'README.md'), 'utf8');
    for (const instruction of expected.instructions) assert.ok(readme.includes(instruction), `${manager} README omits '${instruction}'.`);
  }
}

function compileVXFiles(root) {
  const files = walk(root).filter((file) => file.endsWith('.vx'));
  assert.ok(files.length > 0, `Generated project '${root}' has no VX sources.`);
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const result = compileComponentProject(file, { rootDir: root, frameworkVersion: FRAMEWORK_VERSION, failFast: true });
    assertNoDiagnostics(result.diagnostics, relative(root, file));
    assert.ok(result.artifacts.size > 0, `Compiler emitted no artifacts for '${relative(root, file)}'.`);
    if (/^\s*@[A-Za-z][A-Za-z0-9_.-]*\s*(?:uses\s+@[A-Za-z][A-Za-z0-9_.-]*\s*)?\{/mu.test(source)) {
      const css = [...result.artifacts.values()].map((artifact) => artifact.cssText ?? '').join('\n').trim();
      assert.ok(css.length > 0, `Template visual roles in '${relative(root, file)}' did not emit CSS.`);
    }
  }
  return files.length;
}

function verifyPublishedCliContainsTemplates() {
  for (const template of PROJECT_TEMPLATES) {
    const rawManifest = JSON.parse(readFileSync(join(workspace, 'packages', 'core', 'templates', template, 'package.json'), 'utf8'));
    assert.equal(rawManifest.packageManager, undefined, `${template} raw template must not pin a package manager.`);
    for (const manager of ['npm', 'pnpm', 'yarn', 'bun']) {
      assert.equal(rawManifest.engines?.[manager], undefined, `${template} raw template leaked ${manager} engine policy.`);
    }
  }
  const packed = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['pack', '--ignore-scripts', '--dry-run', '--json'], {
    cwd: join(workspace, 'packages/core'),
    encoding: 'utf8',
    shell: true
  });
  assert.equal(packed.status, 0, packed.stderr || packed.stdout);
  const output = JSON.parse(packed.stdout);
  const files = new Set((output[0]?.files ?? []).map((item) => item.path));
  for (const template of PROJECT_TEMPLATES) {
    assert.ok(files.has(`templates/${template}/package.json`), `Published @vx-foundation/core artifact omits template '${template}'.`);
  }
  assert.ok(files.has('dist/cli/cli.js'), 'Published @vx-foundation/core artifact omits its compiled CLI implementation.');
  assert.ok(files.has('bin/vx.js'), 'Published @vx-foundation/core artifact omits its stable binary launcher.');
}

function walk(root) {
  const output = [];
  const stack = [root];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.vx', '.git'].includes(entry.name)) continue;
      const absolute = join(current, entry.name);
      if (entry.isDirectory()) stack.push(absolute);
      else if (entry.isFile() && statSync(absolute).isFile()) output.push(absolute);
    }
  }
  return output.sort();
}

function assertNoDiagnostics(diagnostics, context) {
  const errors = diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
  assert.equal(errors.length, 0, `${context} failed:\n${errors.map((item) => `[${item.code}] ${item.message}`).join('\n')}`);
}
