import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import type { ProjectTemplate, TemplateDescriptor } from './templates.js';
import { resolveTemplate } from './templates.js';
import { resolveExternalFrameworkChoice, type ExternalFrameworkChoice } from './external-framework.js';

const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const WINDOWS_DEVICE_NAME = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\..*)?$/i;
// eslint-disable-next-line no-control-regex
const INVALID_PATH_CHARACTER = /[<>:"|?*\u0000-\u001f]/;
const IGNORED_TEMPLATE_ENTRIES = new Set(['node_modules', 'dist', '.vx', '.turbo', '.git']);

export interface ScaffoldProjectOptions {
  cwd: string;
  name: string;
  template: string;
  library?: boolean;
  frameworkVersion: string;
  packageManager?: string;
  externalFramework?: ExternalFrameworkChoice | string;
  /** Replace an existing target directory transactionally. Defaults to false. */
  overwrite?: boolean;
}

export interface InitializeProjectOptions {
  root: string;
  template: string;
  library?: boolean;
  frameworkVersion: string;
  packageManager?: string;
  externalFramework?: ExternalFrameworkChoice | string;
}

export interface ScaffoldResult {
  root: string;
  packageName: string;
  template: ProjectTemplate;
  createdFiles: readonly string[];
  externalFramework: ExternalFrameworkChoice;
}

export function scaffoldProject(options: ScaffoldProjectOptions): ScaffoldResult {
  const cwd = resolve(options.cwd);
  const descriptor = resolveTemplate(options.template, options.library ?? false);
  const target = resolveProjectTarget(cwd, options.name);
  const packageName = normalizePackageName(options.name);

  const targetExists = existsSync(target);
  if (targetExists) {
    const details = lstatSync(target);
    if (details.isSymbolicLink() || !details.isDirectory()) throw new Error(`Target path '${target}' exists and is not a replaceable directory.`);
    if (options.overwrite !== true) throw new Error(`Target path '${target}' already exists. Pass --overwrite to replace it.`);
  }
  const createdParents: string[] = [];
  ensureDirectoryPath(dirname(target), cwd, createdParents);
  const transactionId = randomUUID();
  const staging = join(dirname(target), `.vx-create-${basename(target)}-${transactionId}`);
  const backup = join(dirname(target), `.vx-backup-${basename(target)}-${transactionId}`);
  let existingMoved = false;
  let stagedInstalled = false;

  try {
    copyTemplate(staging, descriptor);
    const externalFramework = resolveExternalFrameworkChoice(options.externalFramework);
    normalizeManifest(staging, packageName, options.frameworkVersion, options.packageManager ?? 'npm', externalFramework.id, descriptor.name === 'library');
    normalizeReadme(staging, options.packageManager ?? 'npm', externalFramework.id);
    writePackageManagerSettings(staging, options.packageManager ?? 'npm', target);
    normalizeProjectConfig(staging, packageName);
    validateScaffold(staging, descriptor);
    if (targetExists) { renameSync(target, backup); existingMoved = true; }
    renameSync(staging, target);
    stagedInstalled = true;
    if (existingMoved) rmSync(backup, { recursive: true, force: true });
  } catch (cause) {
    rmSync(staging, { recursive: true, force: true });
    if (stagedInstalled) rmSync(target, { recursive: true, force: true });
    if (existingMoved && existsSync(backup) && !existsSync(target)) {
      try { renameSync(backup, target); }
      catch (restoreCause) {
        throw new AggregateError([cause, restoreCause], `VX scaffold replacement failed and automatic rollback could not restore the previous target. The backup is preserved at '${backup}'.`);
      }
    }
    for (const directory of createdParents.reverse()) {
      try { rmdirSync(directory); }
      catch { /* Never remove a directory populated by another writer. */ }
    }
    throw cause;
  }

  return Object.freeze({
    root: target,
    packageName,
    template: descriptor.name,
    createdFiles: Object.freeze(listFiles(target)),
    externalFramework: resolveExternalFrameworkChoice(options.externalFramework).id
  });
}

export function initializeProject(options: InitializeProjectOptions): ScaffoldResult {
  const root = resolve(options.root);
  const descriptor = resolveTemplate(options.template, options.library ?? false);
  const packageName = normalizePackageName(basename(root) || 'vx-project');
  const rootExisted = existsSync(root);
  if (rootExisted && !statSync(root).isDirectory()) throw new Error(`VX initialization target '${root}' is not a directory.`);
  if (!rootExisted) mkdirSync(root, { recursive: true });

  const conflicts = initializationConflicts(root, descriptor);
  if (conflicts.length > 0) {
    if (!rootExisted) rmSync(root, { recursive: true, force: true });
    throw new Error(`VX initialization would overwrite or cross existing files: ${conflicts.join(', ')}.`);
  }

  const staging = join(dirname(root), `.vx-init-${basename(root)}-${randomUUID()}`);
  const installedFiles: string[] = [];
  const installedDirectories: string[] = [];
  try {
    copyTemplate(staging, descriptor);
    const externalFramework = resolveExternalFrameworkChoice(options.externalFramework);
    normalizeManifest(staging, packageName, options.frameworkVersion, options.packageManager ?? 'npm', externalFramework.id, descriptor.name === 'library');
    normalizeReadme(staging, options.packageManager ?? 'npm', externalFramework.id);
    writePackageManagerSettings(staging, options.packageManager ?? 'npm', root);
    normalizeProjectConfig(staging, packageName);
    validateScaffold(staging, descriptor);
    const createdFiles = listFiles(staging);
    for (const path of createdFiles) {
      const source = join(staging, path);
      const destination = join(root, path);
      ensureDirectoryPath(dirname(destination), root, installedDirectories);
      renameSync(source, destination);
      installedFiles.push(destination);
    }
    return Object.freeze({ root, packageName, template: descriptor.name, createdFiles: Object.freeze(createdFiles), externalFramework: resolveExternalFrameworkChoice(options.externalFramework).id });
  } catch (cause) {
    for (const file of installedFiles.reverse()) rmSync(file, { force: true });
    for (const directory of installedDirectories.reverse()) {
      try { rmdirSync(directory); }
      catch { /* Another writer populated the directory; never remove their files. */ }
    }
    if (!rootExisted) rmSync(root, { recursive: true, force: true });
    throw cause;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}

export function validateScaffold(root: string, descriptor: TemplateDescriptor): void {
  for (const required of descriptor.requiredFiles) {
    const path = join(root, required);
    if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`Template '${descriptor.name}' is missing required file '${required}'.`);
  }

  const manifestPath = join(root, 'package.json');
  const manifest = parseRecord(readFileSync(manifestPath, 'utf8'), manifestPath);
  if (typeof manifest['name'] !== 'string' || !PACKAGE_NAME_PATTERN.test(manifest['name'])) {
    throw new Error(`Generated package name '${String(manifest['name'])}' is invalid.`);
  }
  if (manifest['type'] !== 'module') throw new Error(`Template '${descriptor.name}' must generate an ESM package.`);
  if (typeof manifest['packageManager'] !== 'string') throw new Error(`Generated project '${descriptor.name}' must record the selected package manager.`);

  const scripts = recordValue(manifest['scripts']);
  const mandatoryScripts = descriptor.library
    ? ['build', 'check', 'lint', 'test', 'doctor', 'package', 'verify']
    : ['dev', 'build', 'preview', 'check', 'lint', 'test', 'doctor', 'verify'];
  for (const script of mandatoryScripts) {
    if (typeof scripts[script] !== 'string' || scripts[script].trim() === '') {
      throw new Error(`Template '${descriptor.name}' is missing script '${script}'.`);
    }
  }

  for (const path of listFiles(root)) {
    const absolute = join(root, path);
    if (lstatSync(absolute).isSymbolicLink()) throw new Error(`Template '${descriptor.name}' contains symbolic link '${path}'.`);
    if (path.split(/[\\/]/).some((segment) => IGNORED_TEMPLATE_ENTRIES.has(segment))) {
      throw new Error(`Template '${descriptor.name}' contains forbidden entry '${path}'.`);
    }
  }
}

function resolveProjectTarget(cwd: string, name: string): string {
  const trimmed = name.trim();
  if (trimmed.length === 0) throw new Error('Project name cannot be empty.');
  if (isAbsolute(trimmed) || /^[a-z]:[\\/]/i.test(trimmed) || /^\\\\/.test(trimmed)) {
    throw new Error('Project name must be a relative path.');
  }
  const portable = trimmed.replace(/\\/g, '/');
  validatePortableProjectPath(portable);
  const target = resolve(cwd, portable);
  const relativeTarget = relative(cwd, target);
  if (relativeTarget === '' || relativeTarget === '..' || relativeTarget.startsWith(`..${sep}`)) {
    throw new Error(`Project path '${name}' must remain inside '${cwd}'.`);
  }
  return target;
}


function initializationConflicts(root: string, descriptor: TemplateDescriptor): string[] {
  const conflicts = new Set<string>();
  for (const path of templateFiles(descriptor)) {
    const destination = join(root, path);
    if (existsSync(destination)) {
      conflicts.add(path);
      continue;
    }
    let ancestor = dirname(destination);
    while (ancestor !== root && relative(root, ancestor) !== '') {
      if (existsSync(ancestor) && !statSync(ancestor).isDirectory()) {
        conflicts.add(relative(root, ancestor).split(sep).join('/'));
        break;
      }
      ancestor = dirname(ancestor);
    }
  }
  return [...conflicts].sort();
}

function ensureDirectoryPath(directory: string, root: string, created: string[]): void {
  const missing: string[] = [];
  let current = directory;
  while (current !== root && !existsSync(current)) {
    missing.push(current);
    current = dirname(current);
  }
  if (existsSync(current) && !statSync(current).isDirectory()) {
    throw new Error(`VX initialization cannot cross file '${relative(root, current).split(sep).join('/')}'.`);
  }
  for (const path of missing.reverse()) {
    mkdirSync(path);
    created.push(path);
  }
}

function validatePortableProjectPath(path: string): void {
  const segments = path.split('/');
  for (const segment of segments) {
    if (segment === '' || segment === '.' || segment === '..') throw new Error(`Project path segment '${segment || '<empty>'}' is not allowed.`);
    if (INVALID_PATH_CHARACTER.test(segment) || /[. ]$/.test(segment) || WINDOWS_DEVICE_NAME.test(segment)) {
      throw new Error(`Project path segment '${segment}' is not portable across supported operating systems.`);
    }
  }
}

function normalizePackageName(name: string): string {
  const normalized = name.replace(/\\/g, '/').replace(/\/+$/, '');
  const segments = normalized.split('/').filter(Boolean);
  const candidate = normalized.startsWith('@') && segments.length >= 2
    ? `${segments.at(-2)}/${segments.at(-1)}`
    : segments.at(-1) ?? '';
  const lower = candidate.toLowerCase();
  if (!PACKAGE_NAME_PATTERN.test(lower)) {
    throw new Error(`Invalid package name '${candidate}'. Use lowercase letters, numbers, dots, underscores, or hyphens.`);
  }
  return lower;
}

function copyTemplate(target: string, descriptor: TemplateDescriptor): void {
  const source = templateRoot(descriptor.name);
  if (!existsSync(source) || !statSync(source).isDirectory()) throw new Error(`Template '${descriptor.name}' is not installed with @vx-foundation/core.`);
  mkdirSync(target, { recursive: true });
  cpSync(source, target, {
    recursive: true,
    errorOnExist: false,
    force: true,
    filter(path) {
      const rel = relative(source, path);
      if (!rel) return true;
      return !rel.split(/[\\/]/).some((segment) => IGNORED_TEMPLATE_ENTRIES.has(segment));
    }
  });
}

function templateRoot(template: ProjectTemplate): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../../../templates', template);
}

/**
 * pnpm 11 stops an installation until the project says, for each dependency that has an install
 * script, whether the script may run. A new project that says nothing fails at its first
 * `pnpm install`. The only such dependency of a VX project is esbuild, which works without its
 * script, so the answer written here is no: nothing runs code during installation.
 *
 * Inside a pnpm workspace the settings belong to its root, so nothing is written there.
 */
function writePackageManagerSettings(staging: string, packageManagerInput: string, destination: string): void {
  if (packageManagerInput.split('@')[0]?.toLowerCase().trim() !== 'pnpm') return;
  for (let directory = destination; ; directory = dirname(directory)) {
    if (existsSync(join(directory, 'pnpm-workspace.yaml'))) return;
    if (dirname(directory) === directory) break;
  }
  writeFileSync(join(staging, 'pnpm-workspace.yaml'), [
    '# pnpm asks each project whether a dependency may run a script while it is installed.',
    '# esbuild works without its script, so no script runs. Add a line here for a package you trust.',
    'allowBuilds:',
    '  esbuild: false',
    ''
  ].join('\n'), 'utf8');
}

const FORBIDDEN_PROPERTY_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function normalizeManifest(root: string, packageName: string, frameworkVersion: string, packageManagerInput: string, externalFrameworkInput: ExternalFrameworkChoice, publishable: boolean): void {
  const path = join(root, 'package.json');
  const manifest = parseRecord(readFileSync(path, 'utf8'), path);
  manifest['name'] = packageName;
  // The library template is private inside the VX workspace so a release never publishes it;
  // a library created from it is meant to be published by its author.
  if (publishable) delete manifest['private'];

  const pmName = packageManagerInput.split('@')[0]?.toLowerCase().trim() || 'npm';
  let pinnedPm = packageManagerInput;
  const engines: Record<string, string> = { node: '>=22.11.0 <23 || >=24.11.0 <25' };

  if (pmName === 'npm') {
    pinnedPm = packageManagerInput.includes('@') ? packageManagerInput : 'npm@10.8.0';
    engines['npm'] = '>=10.0.0';
  } else if (pmName === 'yarn') {
    pinnedPm = packageManagerInput.includes('@') ? packageManagerInput : 'yarn@1.22.22';
    engines['yarn'] = '>=1.22.0';
  } else if (pmName === 'bun') {
    pinnedPm = packageManagerInput.includes('@') ? packageManagerInput : 'bun@1.1.0';
    engines['bun'] = '>=1.1.0';
  } else if (pmName === 'pnpm') {
    pinnedPm = packageManagerInput.includes('@') ? packageManagerInput : 'pnpm@11.19.0';
    engines['pnpm'] = '>=11.19.0 <12';
  } else {
    throw new TypeError(`Unsupported package manager '${packageManagerInput}'. Choose npm, pnpm, yarn, or bun.`);
  }

  manifest['packageManager'] = pinnedPm;
  manifest['engines'] = engines;
  const externalFramework = resolveExternalFrameworkChoice(externalFrameworkInput);
  if (externalFramework.integrationPackage) {
    const dependencies = recordValue(manifest['dependencies']);
    dependencies[externalFramework.integrationPackage] = frameworkDependencyVersion(frameworkVersion);
    manifest['dependencies'] = dependencies;
  }
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    const rawDeps = recordValue(manifest[field]);
    const dependencies: Record<string, string> = {};
    for (const [key, value] of Object.entries(rawDeps)) {
      if (FORBIDDEN_PROPERTY_KEYS.has(key)) continue;
      dependencies[key] = key.startsWith('@vx-foundation/') ? frameworkDependencyVersion(frameworkVersion) : String(value);
    }
    if (Object.keys(dependencies).length > 0) {
      manifest[field] = dependencies;
    }
  }
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

function normalizeReadme(root: string, packageManagerInput: string, externalFrameworkInput: ExternalFrameworkChoice): void {
  const path = join(root, 'README.md');
  if (!existsSync(path)) return;
  const manager = packageManagerInput.split('@')[0]?.toLowerCase().trim();
  if (manager !== 'pnpm' && manager !== 'npm' && manager !== 'yarn' && manager !== 'bun') {
    throw new TypeError(`Unsupported package manager '${packageManagerInput}'. Choose npm, pnpm, yarn, or bun.`);
  }
  const install = `${manager} install`;
  const run = manager === 'npm' || manager === 'bun' ? `${manager} run` : manager;
  const source = readFileSync(path, 'utf8');
  const externalFramework = resolveExternalFrameworkChoice(externalFrameworkInput);
  const frameworkInstructions = [
    '<!-- vx:external-framework -->',
    externalFramework.integrationPackage
      ? `External framework integration: \`${externalFramework.integrationPackage}\`. VX owns Router, Forms, Render Fabric, server/runtime, and the External Island lifecycle.`
      : 'External framework integration: Pure VX. No external framework library is installed.',
    '<!-- /vx:external-framework -->'
  ].join('\n');
  const instructions = [
    '<!-- vx:package-manager -->',
    `Run \`${install}\`, then \`${run} verify\`.`,
    '<!-- /vx:package-manager -->'
  ].join('\n');
  let normalized = source.replace(
    /<!-- vx:package-manager -->[\s\S]*?<!-- \/vx:package-manager -->/u,
    instructions
  );
  if (/<!-- vx:external-framework -->[\s\S]*?<!-- \/vx:external-framework -->/u.test(normalized)) {
    normalized = normalized.replace(/<!-- vx:external-framework -->[\s\S]*?<!-- \/vx:external-framework -->/u, frameworkInstructions);
  } else {
    normalized = `${normalized.trimEnd()}\n\n${frameworkInstructions}\n`;
  }
  writeFileSync(path, normalized, 'utf8');
}

function normalizeProjectConfig(root: string, packageName: string): void {
  const path = join(root, 'vx.config.ts');
  if (!existsSync(path)) return;
  const title = humanizeProjectName(packageName);
  const description = `${title} is built with VX.`;
  const replacements = new Map<string, string>([
    ['"__VX_PROJECT_TITLE__"', JSON.stringify(title)],
    ['"__VX_PROJECT_TITLE_TEMPLATE__"', JSON.stringify(`{title} · ${title}`)],
    ['"__VX_PROJECT_DESCRIPTION__"', JSON.stringify(description)]
  ]);
  let source = readFileSync(path, 'utf8');
  for (const [token, value] of replacements) source = source.replaceAll(token, value);
  writeFileSync(path, source, 'utf8');
}

function humanizeProjectName(packageName: string): string {
  const bare = packageName.includes('/') ? packageName.slice(packageName.lastIndexOf('/') + 1) : packageName;
  const words = bare.split(/[._-]+/u).filter(Boolean);
  if (words.length === 0) return 'VX App';
  return words.map((word) => {
    const upper = word.toUpperCase();
    if (upper === 'VX' || upper === 'API' || upper === 'UI' || upper === 'SDK' || upper === 'CLI') return upper;
    return `${word.charAt(0).toUpperCase()}${word.slice(1)}`;
  }).join(' ');
}

function frameworkDependencyVersion(version: string): string {
  return version === '0.0.0' ? 'workspace:*' : `^${version}`;
}

function templateFiles(descriptor: TemplateDescriptor): string[] {
  const root = templateRoot(descriptor.name);
  return listFiles(root);
}

function listFiles(root: string): string[] {
  const output: string[] = [];
  const stack = [''];
  while (stack.length > 0) {
    const current = stack.pop()!;
    const directory = join(root, current);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (IGNORED_TEMPLATE_ENTRIES.has(entry.name)) continue;
      const path = join(current, entry.name);
      if (entry.isDirectory()) stack.push(path);
      else if (entry.isFile()) output.push(path.split(sep).join('/'));
      else throw new Error(`Template contains unsupported entry '${path}'.`);
    }
  }
  return output.sort();
}

function parseRecord(source: string, path: string): Record<string, unknown> {
  let value: unknown;
  try { value = JSON.parse(source); }
  catch (cause) { throw new Error(`Invalid JSON in '${path}': ${cause instanceof Error ? cause.message : String(cause)}`); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`'${path}' must contain a JSON object.`);
  return value as Record<string, unknown>;
}

function recordValue(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
