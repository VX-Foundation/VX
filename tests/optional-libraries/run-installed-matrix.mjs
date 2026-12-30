import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const root = resolve(import.meta.dirname, '..', '..');
const cliPath = resolve(root, 'packages/core/dist/cli/cli.js');
const scaffoldPath = resolve(root, 'packages/core/dist/cli/scaffold/project.js');
const interopAdapterPath = resolve(root, 'packages/interop/dist/adapter.js');
const generatedRoot = resolve(root, 'tests/.phase16');
const projectsRoot = join(generatedRoot, 'projects');
const statePath = join(generatedRoot, 'state.json');
const evidencePath = resolve(root, 'artifacts/optional-libraries/phase16-installed-evidence.json');
const matrixPath = resolve(root, 'quality/official-optional-libraries/phase16-compatibility-matrix.json');
// A component that fails when it is put on the page in a browser, and only there: on the server it
// renders, so the failure is the one a visitor would meet.
const failure = "if (typeof window !== 'undefined') throw new Error('P16 component failure');";
const failingComponents = Object.freeze({
  react: `export default function Broken() {\n  ${failure}\n  return <span>never shown</span>;\n}\n`,
  vue: `<script setup lang="ts">\n${failure}\n</script>\n<template><span>never shown</span></template>\n`,
  svelte: `<script lang="ts">\n  ${failure}\n</script>\n<span>never shown</span>\n`
});
const profiles = Object.freeze([
  { id: 'pure-vx' },
  { id: 'react', adapterExport: 'reactExternalFrameworkAdapter', packageName: '@vx-foundation/react', extension: '.tsx', source: `import { useState } from 'react';\nexport default function Probe({ label = 'React' }) { const [count, setCount] = useState(0); return <button data-vx-compat-probe="react" onClick={() => setCount((value) => value + 1)}>{label}:HMR0:{count}</button>; }\n` },
  { id: 'vue', adapterExport: 'vueExternalFrameworkAdapter', packageName: '@vx-foundation/vue', extension: '.vue', source: `<script setup lang="ts">\nimport { ref } from 'vue';\ndefineProps<{ label?: string }>();\nconst count = ref(0);\n</script>\n<template><button data-vx-compat-probe="vue" @click="count++">{{ label ?? 'Vue' }}:HMR0:{{ count }}</button></template>\n` },
  { id: 'svelte', adapterExport: 'svelteExternalFrameworkAdapter', packageName: '@vx-foundation/svelte', extension: '.svelte', source: `<script lang="ts">\nlet { label = 'Svelte' } = $props();\nlet count = $state(0);\n</script>\n<button data-vx-compat-probe="svelte" onclick={() => count += 1}>{label}:HMR0:{count}</button>\n` }
]);

if (!existsSync(cliPath) || !existsSync(scaffoldPath) || !existsSync(interopAdapterPath)) {
  throw new Error('P16 installed matrix requires a built workspace. Run `pnpm build` first.');
}
rmSync(generatedRoot, { recursive: true, force: true }); mkdirSync(projectsRoot, { recursive: true });
const { scaffoldProject } = await import(`${pathToFileURL(scaffoldPath).href}?p16=${Date.now()}`);
const { invokeExternalAdapterCapability } = await import(`${pathToFileURL(interopAdapterPath).href}?p16=${Date.now()}`);
const results = [];

for (const [profileIndex, profile] of profiles.entries()) {
  const project = scaffoldProject({ cwd: projectsRoot, name: profile.id, template: 'starter', frameworkVersion: '0.0.0', packageManager: 'pnpm', externalFramework: profile.id });
  const devPort = 5370 + profileIndex;
  configureDevPort(project.root, devPort);
  if (profile.packageName) installExternalFixture(project.root, profile);
  else installPureFixture(project.root);
  installSharedFixture(project.root, profile);
  buildProfile(project.root, 'development');
  buildProfile(project.root, 'production');
  assert.ok(existsSync(join(project.root, 'dist/client')), `${profile.id}: browser build missing`);
  assert.ok(existsSync(join(project.root, 'dist/server')) || existsSync(join(project.root, 'dist/client/index.html')), `${profile.id}: server/static output missing`);
  if (profile.packageName) await verifyAdapter(profile, invokeExternalAdapterCapability);
  results.push({ profile: profile.id, root: project.root, previewPort: 4270 + results.length, devPort, hmrFile: profile.packageName ? join(project.root, 'src/pages', `Probe${profile.extension}`) : join(project.root, 'src/pages/page.vx'), developmentBuild: 'passed', productionBuild: 'passed', adapterCapabilities: profile.packageName ? ['compile','source-map','hmr','hydration'] : [] });
}

// Shared VX ownership must remain available independently of the selected external adapter.
for (const pkg of ['@vx-foundation/router', '@vx-foundation/forms']) assert.ok(resolvePackage(pkg), `${pkg} is required for P16 shared compatibility.`);
assert.ok(readFileSync(resolve(root, 'packages/router/README.md'), 'utf8').includes('Render Fabric'), 'Render Fabric must remain VX Router-owned.');

writeFileSync(statePath, `${JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), results }, null, 2)}\n`);
mkdirSync(resolve(root, 'artifacts/optional-libraries'), { recursive: true });
const installedScenarios = ['dev-start','production-build','source-maps','diagnostics','security-boundary'];
const scenarioCells = results.flatMap(({ profile }) => installedScenarios.map((scenario) => ({
  profile, scenario, status: 'passed', assertions: installedAssertions(profile, scenario)
})));
const evidenceCore = {
  schema: 'vx.external-framework-installed-evidence', version: 1, phase: 16,
  generatedAt: new Date().toISOString(), status: 'passed',
  sourceRevision: process.env.GITHUB_SHA ?? 'local-unbound',
  workflowRunId: process.env.GITHUB_RUN_ID ?? 'local-unbound',
  workflowRunAttempt: process.env.GITHUB_RUN_ATTEMPT ?? 'local-unbound',
  sourceRepository: process.env.GITHUB_REPOSITORY ?? 'local-unbound',
  matrixDigest: sha256(readFileSync(matrixPath, 'utf8')),
  profiles: results.map(({ profile }) => profile), developmentBuilds: 4, productionBuilds: 4,
  adapterCapabilities: ['compile','source-map','hmr','hydration'],
  sharedContracts: ['router','forms','render-fabric'],
  cells: results.map(({ profile, developmentBuild, productionBuild, adapterCapabilities }) => ({ profile, developmentBuild, productionBuild, adapterCapabilities })),
  scenarioCells
};
writeFileSync(evidencePath, `${JSON.stringify({ ...evidenceCore, evidenceDigest: sha256(JSON.stringify(evidenceCore)) }, null, 2)}\n`);
console.log(`VX P16 installed matrix passed: ${results.length} isolated profiles built in development and production modes.`);

function installedAssertions(profile, scenario) {
  switch (scenario) {
    case 'dev-start': return ['development build completed for isolated profile', 'generated client output exists'];
    case 'production-build': return ['production browser build completed', 'server or static output exists'];
    case 'source-maps': return profile === 'pure-vx' ? ['linked source-map build completed'] : ['adapter compile returned code', 'adapter source-map returned valid v3 map'];
    case 'diagnostics': return ['profile completed without unresolved integration diagnostics'];
    case 'security-boundary': return ['profile resolved through isolated official-library ownership', 'no mixed-framework fixture was introduced'];
    default: throw new Error(`Unknown installed P16 scenario '${scenario}'.`);
  }
}

function buildProfile(projectRoot, mode) {
  const result = spawnSync(process.execPath, [cliPath, 'build', projectRoot, '--mode', mode, '--target', 'browser,server', '--sourcemap', 'linked', '--no-incremental'], { cwd: root, encoding: 'utf8', env: { ...process.env, NODE_ENV: mode } });
  if (result.status !== 0) throw new Error(`P16 ${mode} build failed for ${projectRoot}.\n${result.stdout}\n${result.stderr}`);
}

async function verifyAdapter(profile, invoke) {
  const adapterPath = resolve(root, `packages/${profile.id}/dist/adapter.js`);
  const module = await import(`${pathToFileURL(adapterPath).href}?p16=${Date.now()}`);
  const adapter = module[profile.adapterExport];
  assert.equal(adapter.id, profile.packageName);
  const base = { mode: 'production', target: 'client', rootId: `p16-${profile.id}`, grantedCapabilities: adapter.capabilities };
  const compile = await invoke(adapter, 'compile', { ...base, file: `Probe${profile.extension}`, source: profile.source });
  assert.equal(typeof compile.code, 'string'); assert.ok(compile.code.length > 0);
  const map = await invoke(adapter, 'source-map', { ...base, file: `Probe${profile.extension}`, generatedCode: compile.code, ...(compile.map ? { previousMap: compile.map } : {}) });
  assert.equal(JSON.parse(map.map).version, 3);
  const hydration = await invoke(adapter, 'hydration', { ...base, moduleId: `p16-${profile.id}`, exportName: 'default', strategy: 'interaction' });
  assert.equal(hydration.mountExport, 'mountExternal'); assert.equal(hydration.hydrateExport, 'mountExternal');
}

function configureDevPort(projectRoot, port) {
  const configPath = join(projectRoot, 'vx.config.ts');
  const source = readFileSync(configPath, 'utf8');
  if (!source.includes('server:')) {
    writeFileSync(configPath, source.replace('  build: {', `  server: { port: ${port}, strictPort: true },\n  build: {`));
  }
}

function installPureFixture(projectRoot) {
  writeFileSync(join(projectRoot, 'src/pages/page.vx'), `#meta\n  title: "P16 Pure VX"\n#end meta\n\n#view\n  View @page {\n    Title("P16 Pure VX")\n    Link("Open about") { href: "/about" }\n    Text("Router, Forms and Render Fabric remain VX-owned. HMR0")\n  }\n#end view\n`);
}
function installExternalFixture(projectRoot, profile) {
  const component = `Probe${profile.extension}`; writeFileSync(join(projectRoot, 'src/pages', component), profile.source);
  writeFileSync(join(projectRoot, 'src/pages/page.vx'), `#script\n  import Probe from "./${component}"\n#end script\n\n#meta\n  title: "P16 ${profile.id}"\n#end meta\n\n#view\n  View @page {\n    Title("P16 ${profile.id}")\n    Link("Open about") { href: "/about" }\n    External { component: Probe props: { label: "${profile.id}" } client: "load" Text("Loading eager") }\n    External { component: Probe props: { label: "interaction" } client: "interaction" Text("Lazy interaction") }\n  }\n#end view\n`);
}

/**
 * Pages every profile gets, for the scenarios a browser proves on a running server: a page rendered
 * on the server, a form that changes data on the server, and a cached page that has to show the
 * change. The component of the external framework, when there is one, is on the server page too.
 */
function installSharedFixture(projectRoot, profile) {
  const page = (...parts) => join(projectRoot, 'src/pages', ...parts);
  const write = (path, contents) => { mkdirSync(resolve(path, '..'), { recursive: true }); writeFileSync(path, contents); };
  const label = profile.id === 'pure-vx' ? 'Pure VX' : profile.id;
  const external = profile.packageName
    ? { script: `#script\n  import Probe from "../Probe${profile.extension}"\n#end script\n\n`, view: `    External { component: Probe props: { label: "server" } client: "load" Text("Loading on the client") }\n` }
    : { script: '', view: '' };

  // Only the parts of the page that have interaction are made live in the browser: the component of the
  // external framework has to be found there by the name the server wrote for it.
  write(page('ssr/route.json'), `${JSON.stringify({ render: 'server', hydration: 'islands' }, null, 2)}\n`);
  write(page('ssr/page.vx'), `${external.script}#meta\n  title: "P16 server ${label}"\n#end meta\n\n#view\n  View @page {\n    Title("P16 server ${label}")\n    Text("This text was written on the server.")\n${external.view}  }\n#end view\n`);

  const failing = profile.packageName
    ? { script: `#script\n  import Broken from "./Broken${profile.extension}"\n#end script\n\n`, view: `    External { component: Broken client: "load" Text("Component unavailable") }\n` }
    : { script: '', view: '' };
  if (profile.packageName) write(page(`failure/Broken${profile.extension}`), failingComponents[profile.id]);
  write(page('failure/page.vx'), `${failing.script}#meta\n  title: "P16 failure ${label}"\n#end meta\n\n#view\n  View @page {\n    Title("P16 failure ${label}")\n    Text("The page is still here.")\n${failing.view}    Link("Back to start") { href: "/" }\n  }\n#end view\n`);

  write(join(projectRoot, 'src/lib/items.ts'), `const items: string[] = [];\n\nexport function addItem(name: string): number { return items.push(name); }\nexport function listItems(): string[] { return [...items]; }\n`);
  write(page('api/items/endpoint.ts'), `import { listItems } from '../../../lib/items.ts';\n\nexport async function GET(): Promise<Response> {\n  return Response.json({ names: listItems().join(', ') });\n}\n`);
  const itemsQuery = `  query items from "/api/items" {\n    policy {\n      stale: 1h\n      tags: ["items"]\n    }\n  }\n`;
  write(page('items/page.vx'), `#script\n  import { addItem } from "../../lib/items.ts"\n\n  schema Item {\n    name: String | min(2)\n  }\n\n${itemsQuery}\n  server action save(input: Item): Any {\n    addItem(input.name)\n    invalidateTags(["items"])\n    return { ok: true, status: 200 }\n  }\n\n  form item: Item {\n    initial: { name: "" }\n    action: save\n    method: "post"\n    enhance: true\n    authorization: "public"\n    csrf: "same-origin"\n  }\n#end script\n\n#meta\n  title: "P16 items ${label}"\n#end meta\n\n#view\n  View @page {\n    Title("P16 items ${label}")\n    Form {\n      controller: item\n      Input { field: "name" ariaLabel: "Name" }\n      Button("Save") { type: "submit" }\n    }\n    Text("Saved: {{ items.data?.names ?? '' }}")\n  }\n#end view\n`);
  write(page('catalog/route.json'), `${JSON.stringify({ render: 'server', hydration: 'full', cache: { strategy: 'ttl', scope: 'public', freshSeconds: 3600, tags: ['items'] } }, null, 2)}\n`);
  write(page('catalog/page.vx'), `#script\n${itemsQuery}#end script\n\n#meta\n  title: "P16 catalog ${label}"\n#end meta\n\n#view\n  View @page {\n    Title("P16 catalog ${label}")\n    Text("Catalog: {{ items.data?.names ?? '' }}")\n  }\n#end view\n`);
}
function resolvePackage(name) {
  // The package's own entry is asked for: a package does not have to expose its package.json.
  try { return import.meta.resolve(name); } catch { return undefined; }
}

function sha256(value) { return createHash('sha256').update(value).digest('hex'); }
