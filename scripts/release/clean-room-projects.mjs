import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { verifyUpgrade } from './clean-room-upgrade.mjs';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
// A server is started through a shell and the package manager, so the process that serves is a
// grandchild. Outside Windows each server gets a process group of its own, and the whole group is
// ended: a signal to the shell alone left the servers running, and their open output kept this
// script from ever finishing.
const ownsProcessGroup = process.platform !== 'win32';

assert.equal(spawnSync(pnpm, ['--version'], { encoding: 'utf8', shell: true }).status, 0, 'VX clean-room project verification requires pnpm.');

const ALL_TEMPLATES = ['basic', 'starter', 'fullstack', 'api', 'library'];
// `--templates api,library` limits the run to some templates.
const requested = process.argv.find((argument) => argument.startsWith('--templates='))?.slice('--templates='.length).split(',').filter(Boolean);
const templates = requested ?? ALL_TEMPLATES;
for (const template of templates) if (!ALL_TEMPLATES.includes(template)) throw new Error(`Unknown template '${template}'. Expected one of: ${ALL_TEMPLATES.join(', ')}.`);
const keep = process.argv.includes('--keep');
// The upgrade proof runs with the full set of templates, or alone with `--templates= --upgrade`.
const upgrade = !requested || process.argv.includes('--upgrade');
const temporary = mkdtempSync(join(tmpdir(), 'vx-clean-room-projects-'));
const archives = join(temporary, 'archives');
const factory = join(temporary, 'factory');
const projects = join(temporary, 'projects');
mkdirSync(archives, { recursive: true });
mkdirSync(factory, { recursive: true });
mkdirSync(projects, { recursive: true });

try {
  const packages = packWorkspacePackages();
  const dependencies = Object.fromEntries([...packages].map(([name, archive]) => [name, `file:${archive}`]));
  const pnpmfile = `const deps = ${JSON.stringify(dependencies, null, 2)};
module.exports = {
  hooks: {
    readPackage(pkg) {
      for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
        if (!pkg[field]) continue;
        for (const name of Object.keys(pkg[field])) {
          if (deps[name]) pkg[field][name] = deps[name];
        }
      }
      return pkg;
    }
  }
};
`;
  writeFileSync(join(factory, 'package.json'), `${JSON.stringify({ name: 'vx-project-factory', private: true, type: 'module', dependencies }, null, 2)}\n`);
  writeFileSync(join(factory, '.pnpmfile.cjs'), pnpmfile);
  run(pnpm, ['install', '--ignore-scripts', '--no-frozen-lockfile'], factory);

  for (const template of templates) {
    const projectName = `generated-${template}`;
    run(pnpm, ['exec', 'create-vx', projectName, '--template', template], factory);
    // The project is moved out of the factory folder: inside it, a package the project did not
    // ask for would still be found in the factory's own installation, one folder up.
    const project = join(projects, projectName);
    renameSync(join(factory, projectName), project);
    writeFileSync(join(project, '.pnpmfile.cjs'), pnpmfile);
    rewriteFrameworkDependencies(project, packages);
    // A plain installation, as the owner of the project runs it: pnpm 11 stops it when the project
    // does not say whether a dependency may run its install script, and a new project must say so.
    run(pnpm, ['install', '--no-frozen-lockfile'], project);
    for (const script of ['doctor', 'check', 'lint', 'test', 'build']) run(pnpm, ['run', script], project);
    if (template === 'library') run(pnpm, ['run', 'package'], project);
    // An API project has no pages: its preview answers its status endpoint with JSON.
    else if (template === 'api') { await verifyPreview(project, '/api/status', /application\/json/); await verifyDevelopment(project, '/api/status'); }
    else { await verifyPreview(project); await verifyDevelopment(project); }
    if (template === 'basic') await verifyExtras(project, packages);
    if (template === 'fullstack') await verifyEverythingTogether(project, packages);
  }
  // An old project taken to this release with `vx upgrade`, the packages coming from a registry.
  if (upgrade) await verifyUpgrade({ factory, projects, archives, port: await freePort() });
  console.log(`VX clean-room project creation passed for ${[...(templates.length > 0 ? [`the ${templates.join(', ')} templates`] : []), ...(upgrade ? ['vx upgrade'] : [])].join(' and ')}.`);
} finally {
  // `--keep` leaves the generated projects in place, to look at what was installed.
  if (keep) console.log(`Generated projects kept in ${projects}`);
  else rmSync(temporary, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

function packWorkspacePackages() {
  const packages = new Map();
  packPackage(root, packages);
  for (const parent of ['packages', 'apps']) {
    const directory = join(root, parent);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const packageRoot = join(directory, entry.name);
      let manifest;
      try { manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8')); } catch { continue; }
      if (manifest.private) continue;
      packPackage(packageRoot, packages);
    }
  }
  assert.ok(packages.has('@vx-foundation/vx') && packages.has('@vx-foundation/core') && packages.has('@vx-foundation/create-vx'), 'Clean-room artifacts must include the VX facade, CLI, and project initializer.');
  return packages;
}

function packPackage(packageRoot, packages) {
  const manifest = JSON.parse(readFileSync(join(packageRoot, 'package.json'), 'utf8'));
  if (manifest.private) return;
  const before = new Set(readdirSync(archives));
  run(pnpm, ['pack', '--pack-destination', archives], packageRoot);
  const archiveName = readdirSync(archives).find((name) => name.endsWith('.tgz') && !before.has(name));
  assert.ok(archiveName, `No archive was emitted for ${manifest.name}.`);
  const unique = `${manifest.name.replace(/[@/]/g, '-')}-${archiveName}`;
  const target = join(archives, unique);
  renameSync(join(archives, archiveName), target);
  packages.set(manifest.name, target);
}

function rewriteFrameworkDependencies(project, packages) {
  const path = join(project, 'package.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8'));
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(manifest[field] ?? {})) {
      const archive = packages.get(name);
      if (archive) manifest[field][name] = `file:${archive}`;
    }
  }
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
}

async function verifyPreview(project, address = '/', contentType = /text\/html/) {
  const port = await freePort();
  const child = spawn(pnpm, ['run', 'preview', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: project,
    shell: true,
    detached: ownsProcessGroup,
    env: { ...process.env, CI: 'true' },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += String(chunk); });
  child.stderr.on('data', (chunk) => { output += String(chunk); });
  try {
    try {
      await waitFor(async () => {
        try { const response = await fetch(`http://127.0.0.1:${port}/`); return response.status < 500; }
        catch { return false; }
      }, 15_000);
    } catch (err) {
      throw new Error(`Preview server startup timed out after 15s. Process output:\n${output}`);
    }
    const response = await fetch(`http://127.0.0.1:${port}${address}`);
    assert.equal(response.ok, true, `Preview returned ${response.status} for ${address}.\n${output}`);
    assert.match(response.headers.get('content-type') ?? '', contentType);
    return await response.text();
  } finally {
    await stop(child);
  }
}

function run(executable, args, cwd) {
  const result = spawnSync(executable, args, { cwd, encoding: 'utf8', shell: true, env: { ...process.env, CI: 'true' } });
  assert.equal(result.status, 0, `${executable} ${args.join(' ')} failed in ${basename(cwd)}:\n${result.stdout}\n${result.stderr}`);
}

/**
 * Starts the development server of a generated project and loads what a browser would load: the
 * page and every module script it names. A build and a preview do not cover this path: the
 * development entry is a different module, and it once imported a package the project did not have.
 */
async function verifyDevelopment(project, address = '/', shows) {
  const child = spawn(pnpm, ['run', 'dev'], { cwd: project, shell: true, detached: ownsProcessGroup, env: { ...process.env, CI: 'true' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.on('data', (chunk) => { output += String(chunk); });
  child.stderr.on('data', (chunk) => { output += String(chunk); });
  const origin = () => /Local\s+(http:\/\/[^\s/]+)/.exec(output.replace(/\u001b\[[0-9;]*m/g, ''))?.[1];
  try {
    try { await waitFor(() => origin() !== undefined, 60_000); }
    catch { throw new Error(`Development server did not start within 60s. Process output:\n${output}`); }
    const response = await fetch(`${origin()}${address}`);
    assert.equal(response.ok, true, `Development server returned ${response.status} for ${address}.\n${output}`);
    if (shows) await verifyInBrowser(`${origin()}${address}`, shows, () => output);
    if (address !== '/') return;
    const html = await response.text();
    const scripts = [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((match) => match[1]);
    assert.ok(scripts.length > 0, 'The development page names no script: the application would not start in the browser.');
    for (const script of scripts) {
      const module = await fetch(new URL(script, origin()));
      assert.equal(module.ok, true, `Development server returned ${module.status} for the script ${script}.\n${output}`);
    }
  } finally {
    await stop(child);
  }
}

/**
 * Opens a development page in a real browser and presses the component of an external framework.
 * The answer of the server is not enough: it already holds the component as text, and the code that
 * makes it work is loaded by the browser afterwards. A page whose code fails to load answers 200 and
 * shows the component, which then does nothing. Only a press that counts proves it works.
 */
async function verifyInBrowser(url, selector, output) {
  const { chromium } = createRequire(join(root, 'tests', 'package.json'))('@playwright/test');
  const browser = await chromium.launch();
  const errors = [];
  try {
    const page = await browser.newPage();
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
    await page.goto(url);
    const component = page.locator(selector);
    try {
      await component.waitFor({ timeout: 30_000 });
      // Pressed until it answers: the code may still be loading when the component is first seen.
      const deadline = Date.now() + 30_000;
      for (;;) {
        await component.click();
        await page.waitForTimeout(250);
        if (/ [1-9]\d*$/u.test(((await component.textContent()) ?? '').trim())) break;
        if (Date.now() > deadline) throw new Error('The component never counted a press.');
      }
    } catch (cause) {
      throw new Error(`The component ${selector} of the development page ${url} does not work in the browser: ${cause instanceof Error ? cause.message : String(cause)}\n${errors.join('\n')}\n${output()}`);
    }
  } finally {
    await browser.close();
  }
}

/**
 * The extras a project adds for itself. A page that shows an icon by name must stop the build
 * with the name of the package while the project does not have it, and must show the icon once
 * `vx add icons` installed it. Then the other extras are installed together with it, and the
 * project must still check, build, preview and start in development.
 */
async function verifyExtras(project, packages) {
  mkdirSync(join(project, 'src', 'pages', 'extras'), { recursive: true });
  writeFileSync(join(project, 'src', 'pages', 'extras', 'page.vx'), '#view\n  View {\n    Button { label: "Menu" iconLeft: "bars" }\n  }\n#end view\n');
  // Rendered on the server, so the answer of the preview carries the icon itself.
  writeFileSync(join(project, 'src', 'pages', 'extras', 'route.json'), '{ "render": "server" }\n');
  const missing = spawnSync(pnpm, ['run', 'build'], { cwd: project, encoding: 'utf8', shell: true, env: { ...process.env, CI: 'true' } });
  const report = `${missing.stdout}\n${missing.stderr}`;
  assert.notEqual(missing.status, 0, 'A page that shows an icon was built in a project without the icon package.');
  assert.match(report, /VX_OPTIONAL_PACKAGE_REQUIRED/, `The build did not name the missing package:\n${report}`);
  assert.match(report, /vx add icons/, `The build did not say how to install the missing package:\n${report}`);

  // The command is started directly: between two of these the package manager would refuse to run
  // anything, because the list of packages has changed and nothing was installed yet.
  const vx = join(project, 'node_modules', '@vx-foundation', 'core', 'bin', 'vx.js');
  for (const extra of ['icons', 'devtools', 'data', 'cache', 'pwa', 'testing']) run('node', [JSON.stringify(vx), 'add', extra, '--no-install'], project);
  const manifest = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'));
  assert.equal(typeof manifest.dependencies?.['@vx-foundation/icons'], 'string', 'vx add icons did not list the icon package.');
  assert.equal(typeof manifest.devDependencies?.['@vx-foundation/devtools'], 'string', 'vx add devtools did not list the devtools as a development package.');
  rewriteFrameworkDependencies(project, packages);
  run(pnpm, ['install', '--no-frozen-lockfile'], project);
  for (const script of ['doctor', 'check', 'build']) run(pnpm, ['run', script], project);
  const html = await verifyPreview(project, '/extras');
  assert.match(html, /<button[^>]*>[\s\S]*<svg[\s\S]*<\/button>/, 'The installed icon package did not put the icon into the server-rendered button.');
  // The icon the page names as text travels with the code of the page: the browser is not sent a whole icon set for it.
  const assets = join(project, 'dist', 'client', 'assets');
  const pageCode = readdirSync(assets).filter((file) => file.endsWith('.js') && !file.includes('-definitions-')).map((file) => readFileSync(join(assets, file), 'utf8')).join('\n');
  assert.match(pageCode, /viewBox:\s*["']0 0 448 512["']|"viewBox":\s*"0 0 448 512"/, 'The build did not put the data of the icon into the code of the page that shows it.');
  assert.doesNotMatch(html, /-definitions-[^"']*\.js/, 'The page that shows one icon names a whole icon set among the files the browser loads first.');
  await verifyDevelopment(project);
}

/**
 * Every optional package in one project: pages, an API, icons, an external framework, data, cache,
 * the installable application, the test helpers and the devtools. An application enables one
 * external framework, so the same project is proved with React, then Vue, then Svelte. Installed
 * without hoisting, where a package reaches only what it declares, so an import that works by
 * accident of the installation fails here.
 */
async function verifyEverythingTogether(project, packages) {
  const page = join(project, 'src', 'pages', 'everything');
  mkdirSync(page, { recursive: true });
  const frameworks = [
    { name: 'react', file: 'Widget.tsx', source: 'import { useState } from "react";\n\nexport default function Widget(props: { label: string }) {\n  const [count, setCount] = useState(0);\n  return <button data-framework="react" onClick={() => setCount(count + 1)}>React {props.label} {count}</button>;\n}\n' },
    { name: 'vue', file: 'Widget.vue', source: '<script setup lang="ts">\nimport { ref } from "vue";\ndefineProps<{ label: string }>();\nconst count = ref(0);\n</script>\n\n<template>\n  <button data-framework="vue" @click="count++">Vue {{ label }} {{ count }}</button>\n</template>\n' },
    { name: 'svelte', file: 'Widget.svelte', source: '<script lang="ts">\n  let { label }: { label: string } = $props();\n  let count = $state(0);\n</script>\n\n<button data-framework="svelte" onclick={() => count += 1}>Svelte {label} {count}</button>\n' }
  ];
  const vx = join(project, 'node_modules', '@vx-foundation', 'core', 'bin', 'vx.js');
  const command = (...args) => run('node', [JSON.stringify(vx), ...args, '--no-install'], project);
  // Written to the project, not given to one command: every later command must see the same installation.
  const settings = join(project, 'pnpm-workspace.yaml');
  writeFileSync(settings, `${existsSync(settings) ? `${readFileSync(settings, 'utf8').trimEnd()}\n` : ''}hoist: false\n`);
  for (const extra of ['icons', 'devtools', 'data', 'cache', 'pwa', 'testing']) command('add', extra);
  let previous;
  for (const framework of frameworks) {
    if (previous) { command('remove', previous.name); rmSync(join(page, previous.file)); }
    command('add', framework.name);
    writeFileSync(join(page, framework.file), framework.source);
    writeFileSync(join(page, 'page.vx'), [
      '#script',
      `  import Widget from "./${framework.file}"`,
      '#end script',
      '',
      '#view',
      '  View {',
      '    Button { label: "Menu" iconLeft: "bars" }',
      '    External { component: Widget props: { label: "together" } client: "load" Text("The component is loading") }',
      '  }',
      '#end view',
      ''
    ].join('\n'));
    rewriteFrameworkDependencies(project, packages);
    run(pnpm, ['install', '--no-frozen-lockfile'], project);
    for (const script of ['doctor', 'check', 'lint', 'build']) run(pnpm, ['run', script], project);
    const html = await verifyPreview(project, '/everything');
    assert.match(html, /<button[^>]*>[\s\S]*<svg[\s\S]*<\/button>/, `With ${framework.name}, the page with every package did not render the icon on the server.`);
    await verifyPreview(project, '/api/status', /application\/json/);
    await verifyDevelopment(project, '/everything', `[data-framework="${framework.name}"]`);
    previous = framework;
  }
}

async function stop(child) {
  const running = child.exitCode === null && child.signalCode === null;
  if (process.platform === 'win32') {
    if (running && child.pid) spawnSync('taskkill', ['/pid', String(child.pid), '/f', '/t'], { stdio: 'ignore' });
  } else if (child.pid) {
    try { process.kill(-child.pid, 'SIGTERM'); }
    catch { if (running) child.kill('SIGTERM'); }
  }
  if (child.exitCode === null && child.signalCode === null) await new Promise((resolveExit) => child.once('exit', resolveExit));
  child.stdout?.destroy();
  child.stderr?.destroy();
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close((error) => error ? reject(error) : resolvePort(port));
    });
  });
}

async function waitFor(predicate, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
  }
  throw new Error(`Timed out after ${timeoutMs} ms.`);
}
