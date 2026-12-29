import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import pc from 'picocolors';
import { synchronizeLockfile } from './dependencies.js';
import { detectPackageManager, run } from './environment.js';
import { installedVXPackages } from './doctor-report.js';
import { applyUpgradePlan, describeUpgradePlan, planUpgrade, type UpgradeProject, type UpgradeTarget } from './upgrade-plan.js';

export interface UpgradeCommandOptions {
  /** Change the project. Without it the command only prints the plan. */
  write?: boolean;
  /** Distribution tag or exact version to go to. Default: `latest`. */
  tag?: string;
  /** Write package.json and stop before the installation. */
  noInstall?: boolean;
  /** For tests: answers for the registry. */
  lookup?: (root: string, tag: string) => UpgradeTarget;
}

const SOURCE_EXTENSIONS = new Set(['.vx', '.ts', '.tsx', '.mts', '.cts', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte']);
const SKIPPED_FOLDERS = new Set(['node_modules', 'dist', '.git', '.vx', 'coverage', 'build', '.turbo']);

/**
 * Takes a project from the VX release it has to a newer one. It says first what will change and
 * what the new release breaks; with `--write` it changes package.json, installs, lets the new
 * release migrate the sources and ends with the doctor. A failed installation puts package.json
 * back as it was.
 */
export function upgradeCommand(root = process.cwd(), options: UpgradeCommandOptions = {}): void {
  const workspace = resolve(root);
  const manifestPath = join(workspace, 'package.json');
  if (!existsSync(manifestPath)) throw new Error(`No package.json in '${workspace}'. Run vx upgrade in the folder of a project.`);
  const before = readFileSync(manifestPath, 'utf8');
  const manifest = JSON.parse(before) as Record<string, unknown>;
  const tag = options.tag ?? 'latest';
  const target = (options.lookup ?? lookupRelease)(workspace, tag);
  const plan = planUpgrade(readProject(workspace, manifest), target);
  for (const line of describeUpgradePlan(plan)) console.log(line);
  if (plan.upToDate) return;

  if (!options.write) {
    console.log(`\n${pc.yellow('Nothing was changed.')} Run 'vx upgrade --write' to apply this plan.`);
    return;
  }

  const indentation = /^(\s+)"/mu.exec(before)?.[1] ?? '  ';
  writeFileSync(manifestPath, `${JSON.stringify(applyUpgradePlan(manifest, plan), null, indentation)}\n`, 'utf8');
  const manager = detectPackageManager(workspace);
  if (options.noInstall) {
    console.log(`\n${pc.green('package.json was updated.')} Run '${manager} install', then 'vx migrate --write' and 'vx doctor'.`);
    return;
  }
  try {
    console.log('');
    run(manager, ['install'], workspace);
  } catch (cause) {
    writeFileSync(manifestPath, before, 'utf8');
    throw new Error(`The installation failed and package.json was put back as it was. ${cause instanceof Error ? cause.message : String(cause)}`);
  }

  // A project that keeps vx.lock has it written again from what was installed.
  if (existsSync(join(workspace, 'vx.lock'))) synchronizeLockfile(workspace);

  // From here the release that was just installed does the work: it knows its own migrations and checks.
  const installed = join(workspace, 'node_modules', '@vx-foundation', 'core', 'bin', 'vx.js');
  if (!existsSync(installed)) throw new Error(`The packages were installed, but '${relative(workspace, installed)}' was not found, so the sources were not migrated. Run 'vx migrate --write' and 'vx doctor'.`);
  console.log(`\n${pc.bold('Migrating the sources')}`);
  const migrated = runInstalled(installed, ['migrate', '.', '--write'], workspace);
  console.log(`\n${pc.bold('Checking the project')}`);
  const healthy = runInstalled(installed, ['doctor', '.'], workspace);

  console.log('');
  const pending = [
    ...(migrated ? [] : ["Some sources need a change by hand: see the lines above, then run 'vx migrate --write' again."]),
    ...plan.manual,
    ...(healthy ? [] : ["'vx doctor' found problems: see the lines above."])
  ];
  if (pending.length === 0) { console.log(pc.green(`The project is at VX ${plan.to}.`)); return; }
  console.log(pc.yellow(`The packages are at VX ${plan.to}. Still to do:`));
  for (const item of pending) console.log(`  ${item}`);
  if (!healthy) throw new Error('VX upgrade finished with problems the doctor reported.');
}

function runInstalled(binary: string, args: readonly string[], cwd: string): boolean {
  return spawnSync(process.execPath, [binary, ...args], { cwd, stdio: 'inherit' }).status === 0;
}

/**
 * Asks the registry of the project which release a tag names and what the releases break. It goes
 * through `npm view`, which ships with Node.js and reads the registry and the credentials of the
 * project from its `.npmrc`. Only the public name of the core is sent.
 */
export function lookupRelease(root: string, tag: string): UpgradeTarget {
  if (!/^[0-9A-Za-z][0-9A-Za-z._-]*$/u.test(tag)) throw new Error(`'${tag}' is not a distribution tag or a version.`);
  const executable = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const result = spawnSync(executable, ['view', `@vx-foundation/core@${tag}`, 'version', 'vxUpgrade', '--json'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' });
  if (result.error || result.status !== 0 || !result.stdout.trim()) {
    const reason = (result.stderr || result.error?.message || '').split(/\r?\n/u).find((line) => /E404|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|401|403/u.test(line))?.trim();
    throw new Error(`The registry did not answer for @vx-foundation/core@${tag}${reason ? ` (${reason})` : ''}. Check the connection and the tag; nothing was changed.`);
  }
  return parseRelease(result.stdout, tag);
}

/** `npm view ... --json` prints the bare version when a release has no notes, and an object when it has. */
export function parseRelease(output: string, tag: string): UpgradeTarget {
  let value: unknown;
  try { value = JSON.parse(output); } catch { throw new Error(`The registry answer for @vx-foundation/core@${tag} could not be read.`); }
  if (Array.isArray(value)) value = value[value.length - 1];
  if (typeof value === 'string') return { version: value, breaking: {} };
  const record = value && typeof value === 'object' ? value as { version?: unknown; vxUpgrade?: { breaking?: unknown } } : {};
  if (typeof record.version !== 'string') throw new Error(`The registry answer for @vx-foundation/core@${tag} names no version.`);
  const breaking: Record<string, string[]> = {};
  const notes = record.vxUpgrade?.breaking;
  if (notes && typeof notes === 'object' && !Array.isArray(notes)) {
    for (const [version, entries] of Object.entries(notes)) {
      if (Array.isArray(entries)) breaking[version] = entries.filter((entry): entry is string => typeof entry === 'string').map(printable);
    }
  }
  return { version: record.version, breaking };
}

/** Notes come from the network and are printed to a terminal: control characters are dropped. */
function printable(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/[\u0000-\u001f\u007f-\u009f]/gu, ' ').slice(0, 600);
}

function readProject(workspace: string, manifest: Record<string, unknown>): UpgradeProject {
  const installed: Record<string, string> = {};
  for (const item of installedVXPackages(workspace)) if (item.version !== 'not installed' && item.name.startsWith('@vx-foundation/')) installed[item.name] = item.version;
  const imported = new Set<string>();
  const packageLibraryFiles: string[] = [];
  let usesIcons = false;
  const stack = [workspace];
  while (stack.length > 0) {
    const directory = stack.pop()!;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) { if (!SKIPPED_FOLDERS.has(entry.name)) stack.push(path); continue; }
      if (!entry.isFile() || !SOURCE_EXTENSIONS.has(extname(entry.name))) continue;
      const source = readFileSync(path, 'utf8');
      for (const match of source.matchAll(/(?:from\s*|import\s*\(\s*|import\s+|require\s*\(\s*)["'](@vx-foundation\/[a-z0-9-]+)(?:\/[^"']*)?["']/gu)) imported.add(match[1]!);
      if (extname(entry.name) === '.vx' && /\b(?:iconLeft|iconRight|dataIcon)\s*:/u.test(source)) usesIcons = true;
      if (/import\s*(?:type\s*)?\{[^}]*\bpackageLibrary\b[^}]*\}\s*from\s*["']@vx-foundation\/core["']/u.test(source)) packageLibraryFiles.push(relative(workspace, path).replaceAll('\\', '/'));
    }
  }
  return { manifest, installed, imported, usesIcons, packageLibraryFiles: packageLibraryFiles.sort() };
}
