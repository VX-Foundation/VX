/**
 * What `vx upgrade` will do to a project, worked out before anything is changed. Nothing here
 * reads the disk, the registry or the clock: the command gathers the facts and this module
 * decides, so every decision is tested with plain values.
 */

export type DependencyField = 'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies';
const DEPENDENCY_FIELDS: readonly DependencyField[] = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];
const SCOPE = '@vx-foundation/';
const CORE = '@vx-foundation/core';

/** The release a project is taken to, as the registry describes it. */
export interface UpgradeTarget {
  readonly version: string;
  /** Breaking changes of each release, from the `vxUpgrade` field of the manifest of the core. */
  readonly breaking: Readonly<Record<string, readonly string[]>>;
}

/** What the command found in the project. */
export interface UpgradeProject {
  readonly manifest: Readonly<Record<string, unknown>>;
  /** Installed version of each declared VX package that is installed. */
  readonly installed: Readonly<Record<string, string>>;
  /** VX packages the code of the project itself imports. */
  readonly imported: ReadonlySet<string>;
  /** Whether a view gives a widget an icon by name. */
  readonly usesIcons: boolean;
  /** Files that import `packageLibrary` from the main entry of the core. */
  readonly packageLibraryFiles: readonly string[];
}

export interface VersionChange { readonly name: string; readonly field: DependencyField; readonly previous: string; readonly next: string }
export interface PackageChange { readonly name: string; readonly field: DependencyField; readonly reason: string }

export interface UpgradePlan {
  readonly from: string;
  readonly to: string;
  /** The project already has the target release and nothing is out of step. */
  readonly upToDate: boolean;
  readonly versions: readonly VersionChange[];
  readonly removed: readonly PackageChange[];
  readonly added: readonly PackageChange[];
  /** Ranges the command leaves alone, such as `workspace:*` or a local folder. */
  readonly untouched: readonly string[];
  readonly breaking: ReadonlyArray<{ readonly version: string; readonly text: string }>;
  /** What the project owner has to do by hand after the upgrade. */
  readonly manual: readonly string[];
}

/** Packages that stopped being installed by a project in 0.4.0: the core brings them. */
const BROUGHT_BY_CORE = ['tooling', 'router', 'runtime', 'forms', 'widgets'].map((name) => `${SCOPE}${name}`);
/** Packages that no longer exist since 0.4.0, and where their exports are now. */
const MERGED: Readonly<Record<string, string>> = {
  [`${SCOPE}seo`]: `${SCOPE}router/seo`,
  [`${SCOPE}dev-server`]: `${SCOPE}bundler/dev-server`,
  [`${SCOPE}shared`]: `${SCOPE}types`
};

export function planUpgrade(project: UpgradeProject, target: UpgradeTarget): UpgradePlan {
  const declared = declaredVXPackages(project.manifest);
  if (declared.length === 0) throw new Error('This project declares no @vx-foundation package, so there is nothing to upgrade.');
  const from = currentVersion(project, declared);
  if (compareVersions(target.version, from) < 0) {
    throw new Error(`The project has VX ${from} and the registry offers ${target.version}, which is older. Nothing was changed; choose another release with --tag.`);
  }
  // A prerelease already carries the changes of the release it leads to, so 0.4.0-next.1 counts
  // as having crossed 0.4.0, on the project's side and on the target's side alike.
  const release = (version: string): string => version.replace(/[-+].*$/u, '');
  const crosses = (version: string): boolean => compareVersions(release(from), version) < 0 && compareVersions(version, release(target.version)) <= 0;

  const removed: PackageChange[] = [];
  const added: PackageChange[] = [];
  const manual: string[] = [];
  const names = new Set(declared.map((item) => item.name));

  if (crosses('0.4.0')) {
    for (const item of declared) {
      if (item.name === `${SCOPE}cli`) removed.push({ name: item.name, field: item.field, reason: `merged into ${CORE}, which provides the vx command` });
      else if (MERGED[item.name]) {
        removed.push({ name: item.name, field: item.field, reason: `no longer exists; its exports are in ${MERGED[item.name]}` });
        if (project.imported.has(item.name)) manual.push(`Change the imports of '${item.name}' to '${MERGED[item.name]}'.`);
      } else if (BROUGHT_BY_CORE.includes(item.name) && !project.imported.has(item.name)) {
        removed.push({ name: item.name, field: item.field, reason: `brought by ${CORE}; the code of the project does not import it` });
      }
    }
    if (!names.has(CORE)) added.push({ name: CORE, field: 'dependencies', reason: 'the one framework package a project lists' });
    if (project.usesIcons && !names.has(`${SCOPE}icons`)) added.push({ name: `${SCOPE}icons`, field: 'dependencies', reason: 'icons are an optional package and a view of this project shows icons by name' });
    for (const file of project.packageLibraryFiles) manual.push(`In ${file}, import 'packageLibrary' from '${CORE}/package' instead of '${CORE}'.`);
  }

  const gone = new Set(removed.map((item) => item.name));
  const versions: VersionChange[] = [];
  const untouched: string[] = [];
  const next = `^${target.version}`;
  for (const item of declared) {
    if (gone.has(item.name)) continue;
    if (/^(?:workspace:|file:|link:|portal:|git\+|https?:|npm:)/iu.test(item.range)) { untouched.push(`${item.name} (${item.range})`); continue; }
    if (item.range !== next) versions.push({ name: item.name, field: item.field, previous: item.range, next });
  }

  const breaking = Object.entries(target.breaking)
    .filter(([version]) => crosses(version))
    .sort(([left], [right]) => compareVersions(left, right))
    .flatMap(([version, entries]) => entries.map((text) => ({ version, text })));

  const installedVersions = new Set(Object.entries(project.installed).filter(([name]) => !gone.has(name)).map(([, version]) => version));
  const aligned = installedVersions.size === 0 || (installedVersions.size === 1 && installedVersions.has(target.version));
  const upToDate = versions.length === 0 && removed.length === 0 && added.length === 0 && aligned;
  return { from, to: target.version, upToDate, versions, removed, added, untouched, breaking, manual };
}

/** The manifest after the plan: versions changed, packages removed and added. The order of the entries is kept. */
export function applyUpgradePlan(manifest: Readonly<Record<string, unknown>>, plan: UpgradePlan): Record<string, unknown> {
  const next: Record<string, unknown> = structuredClone(manifest) as Record<string, unknown>;
  const group = (field: DependencyField, create: boolean): Record<string, string> | undefined => {
    const value = next[field];
    if (value && typeof value === 'object' && !Array.isArray(value)) return value as Record<string, string>;
    if (!create) return undefined;
    const created: Record<string, string> = {};
    next[field] = created;
    return created;
  };
  for (const item of plan.removed) {
    const entries = group(item.field, false);
    if (!entries) continue;
    delete entries[item.name];
    if (Object.keys(entries).length === 0) delete next[item.field];
  }
  for (const item of plan.versions) { const entries = group(item.field, false); if (entries) entries[item.name] = item.next; }
  for (const item of plan.added) {
    const entries = group(item.field, true)!;
    entries[item.name] = `^${plan.to}`;
    next[item.field] = Object.fromEntries(Object.entries(entries).sort(([left], [right]) => left.localeCompare(right)));
  }
  return next;
}

/** The plan as the lines the command prints. */
export function describeUpgradePlan(plan: UpgradePlan): string[] {
  const lines: string[] = [];
  if (plan.upToDate) return [`The project is already at VX ${plan.to}: every VX package has that version. Nothing to do.`];
  lines.push(plan.from === plan.to ? `VX ${plan.to}: the packages of the project are out of step and will be aligned.` : `VX ${plan.from} -> ${plan.to}`);
  if (plan.versions.length > 0) { lines.push('', 'Versions'); for (const item of plan.versions) lines.push(`  ${item.name}  ${item.previous} -> ${item.next}`); }
  if (plan.removed.length > 0) { lines.push('', 'Removed from package.json'); for (const item of plan.removed) lines.push(`  ${item.name}: ${item.reason}`); }
  if (plan.added.length > 0) { lines.push('', 'Added to package.json'); for (const item of plan.added) lines.push(`  ${item.name}: ${item.reason}`); }
  if (plan.untouched.length > 0) { lines.push('', 'Left as they are'); for (const item of plan.untouched) lines.push(`  ${item}`); }
  if (plan.breaking.length > 0) {
    lines.push('', 'Breaking changes between the two releases');
    for (const item of plan.breaking) lines.push(`  [${item.version}] ${item.text}`);
    lines.push('  Every change, with the reason: https://github.com/VX-Foundation/vx/blob/main/CHANGELOG.md');
  }
  if (plan.manual.length > 0) { lines.push('', 'To do by hand after the upgrade'); for (const item of plan.manual) lines.push(`  ${item}`); }
  return lines;
}

function declaredVXPackages(manifest: Readonly<Record<string, unknown>>): Array<{ name: string; field: DependencyField; range: string }> {
  const found: Array<{ name: string; field: DependencyField; range: string }> = [];
  const seen = new Set<string>();
  for (const field of DEPENDENCY_FIELDS) {
    const entries = manifest[field];
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) continue;
    for (const [name, range] of Object.entries(entries)) {
      if (!name.startsWith(SCOPE) || typeof range !== 'string' || seen.has(`${field}:${name}`)) continue;
      seen.add(`${field}:${name}`);
      found.push({ name, field, range });
    }
  }
  return found;
}

/** The release the project has: what is installed, or else what its manifest asks for. */
function currentVersion(project: UpgradeProject, declared: ReadonlyArray<{ name: string; range: string }>): string {
  const order = (name: string): number => name === CORE ? 0 : name === `${SCOPE}cli` ? 1 : 2;
  const sorted = [...declared].sort((left, right) => order(left.name) - order(right.name));
  for (const item of sorted) { const version = project.installed[item.name]; if (version && parseVersion(version)) return version; }
  for (const item of sorted) { const version = /\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/u.exec(item.range)?.[0]; if (version) return version; }
  throw new Error('The VX release of this project could not be read: its VX packages are not installed and their ranges name no version. Install the project first.');
}

interface ParsedVersion { readonly numbers: readonly [number, number, number]; readonly prerelease: readonly string[] }

function parseVersion(version: string): ParsedVersion | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u.exec(version);
  if (!match) return undefined;
  return { numbers: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease: match[4] ? match[4].split('.') : [] };
}

/** Semantic Versioning order: negative when `left` is older. A prerelease is older than its release. */
export function compareVersions(left: string, right: string): number {
  const a = parseVersion(left);
  const b = parseVersion(right);
  if (!a || !b) throw new Error(`'${a ? right : left}' is not a version.`);
  for (let index = 0; index < 3; index += 1) if (a.numbers[index] !== b.numbers[index]) return a.numbers[index]! - b.numbers[index]!;
  if (a.prerelease.length === 0 || b.prerelease.length === 0) return b.prerelease.length - a.prerelease.length;
  for (let index = 0; index < Math.max(a.prerelease.length, b.prerelease.length); index += 1) {
    const x = a.prerelease[index];
    const y = b.prerelease[index];
    if (x === undefined) return -1;
    if (y === undefined) return 1;
    if (x === y) continue;
    const numeric = /^\d+$/u;
    if (numeric.test(x) && numeric.test(y)) return Number(x) - Number(y);
    if (numeric.test(x)) return -1;
    if (numeric.test(y)) return 1;
    return x < y ? -1 : 1;
  }
  return 0;
}
