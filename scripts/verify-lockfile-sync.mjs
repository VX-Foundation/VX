import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const lockPath = join(root, 'pnpm-lock.yaml');
const workspacePath = join(root, 'pnpm-workspace.yaml');
if (!existsSync(lockPath)) throw new Error('pnpm-lock.yaml is required for reproducible VX source verification.');

const lockText = readFileSync(lockPath, 'utf8');
const importers = parseImporters(lockText);
const manifests = discoverWorkspaceManifests();
const issues = [];
const managedSections = ['dependencies', 'devDependencies', 'optionalDependencies'];

for (const [importer, manifest] of manifests) {
  const locked = importers.get(importer);
  if (!locked) {
    issues.push(`${importer}: missing lockfile importer.`);
    continue;
  }
  for (const section of managedSections) {
    const expected = manifest[section] ?? {};
    const actual = locked.get(section) ?? new Map();
    for (const [name, specifier] of Object.entries(expected)) {
      if (!actual.has(name)) {
        issues.push(`${importer}: ${section}.${name} is missing from pnpm-lock.yaml.`);
        continue;
      }
      if (actual.get(name) !== specifier) {
        issues.push(`${importer}: ${section}.${name} lock specifier is '${actual.get(name)}', expected '${specifier}'.`);
      }
    }
    for (const name of actual.keys()) {
      if (!(name in expected)) issues.push(`${importer}: ${section}.${name} exists in pnpm-lock.yaml but not package.json.`);
    }
  }
}
for (const importer of importers.keys()) {
  if (!manifests.has(importer)) issues.push(`${importer}: lockfile importer has no workspace package.json.`);
}

const workspaceOverrides = parseTopLevelMapping(readFileSync(workspacePath, 'utf8'), 'overrides');
const lockOverrides = parseTopLevelMapping(lockText, 'overrides');
for (const [name, specifier] of workspaceOverrides) {
  if (lockOverrides.get(name) !== specifier) {
    issues.push(`override '${name}' is '${lockOverrides.get(name) ?? '<missing>'}' in pnpm-lock.yaml, expected '${specifier}'.`);
  }
}
for (const name of lockOverrides.keys()) {
  if (!workspaceOverrides.has(name)) issues.push(`override '${name}' exists in pnpm-lock.yaml but not pnpm-workspace.yaml.`);
}

if (issues.length > 0) {
  console.error(`Lockfile synchronization failed with ${issues.length} issue(s):`);
  for (const issue of issues) console.error(`- ${issue}`);
  process.exit(1);
}
console.log(`Lockfile synchronization passed for ${manifests.size} workspace importers and ${workspaceOverrides.size} repository override(s).`);

function discoverWorkspaceManifests() {
  const output = new Map();
  output.set('.', readJson(join(root, 'package.json')));
  for (const group of ['apps', 'packages']) {
    const directory = join(root, group);
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory()) continue;
      const path = join(directory, entry.name, 'package.json');
      if (!existsSync(path)) continue;
      output.set(relative(root, join(directory, entry.name)).replaceAll('\\', '/'), readJson(path));
    }
  }
  const templatesDir = join(root, 'packages', 'core', 'templates');
  if (existsSync(templatesDir)) {
    for (const entry of readdirSync(templatesDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (!entry.isDirectory()) continue;
      const path = join(templatesDir, entry.name, 'package.json');
      if (!existsSync(path)) continue;
      output.set(relative(root, join(templatesDir, entry.name)).replaceAll('\\', '/'), readJson(path));
    }
  }
  const tests = join(root, 'tests', 'package.json');
  if (existsSync(tests)) output.set('tests', readJson(tests));
  return output;
}

function parseImporters(source) {
  const output = new Map();
  const lines = source.split(/\r?\n/u);
  let inImporters = false;
  let importer;
  let section;
  let dependency;
  for (const line of lines) {
    if (line === 'importers:') {
      inImporters = true;
      continue;
    }
    if (!inImporters) continue;
    // pnpm may write the lockfile as several YAML documents: a first one that records the package
    // manager itself, then the workspace. Each has its own `importers` block, so keep reading.
    if (line === '---' || /^[A-Za-z][A-Za-z0-9-]*:/u.test(line)) {
      inImporters = false;
      importer = undefined;
      section = undefined;
      dependency = undefined;
      continue;
    }
    let match = /^  (\S.*?):(?: \{\})?$/u.exec(line);
    if (match) {
      importer = unquote(match[1]);
      if (!output.has(importer)) output.set(importer, new Map());
      section = undefined;
      dependency = undefined;
      continue;
    }
    match = /^    (\S.*?):(?: \{\})?$/u.exec(line);
    if (match && importer) {
      // A section this check does not manage must not lend its entries to the previous one.
      section = ['dependencies', 'devDependencies', 'optionalDependencies'].includes(match[1]) ? match[1] : undefined;
      if (section && !output.get(importer).has(section)) output.get(importer).set(section, new Map());
      dependency = undefined;
      continue;
    }
    match = /^      (\S.*?):$/u.exec(line);
    if (match && importer && section) {
      dependency = unquote(match[1]);
      continue;
    }
    match = /^        specifier:\s*(.+)$/u.exec(line);
    if (match && importer && section && dependency) {
      output.get(importer).get(section).set(dependency, unquote(match[1].trim()));
    }
  }
  return output;
}

function parseTopLevelMapping(source, key) {
  const output = new Map();
  const lines = source.split(/\r?\n/u);
  const start = lines.findIndex((line) => line === `${key}:`);
  if (start < 0) return output;
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index];
    if (/^[A-Za-z][A-Za-z0-9-]*:/u.test(line)) break;
    const match = /^  (.+?):\s*(.+)$/u.exec(line);
    if (!match) continue;
    output.set(unquote(match[1]), unquote(match[2].trim()));
  }
  return output;
}

function unquote(value) {
  if (value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
  if (value.startsWith('"') && value.endsWith('"')) return JSON.parse(value);
  return value;
}
function readJson(path) { return JSON.parse(readFileSync(path, 'utf8')); }
