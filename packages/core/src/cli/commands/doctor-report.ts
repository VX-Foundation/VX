import { existsSync, readFileSync } from 'node:fs';
import { arch, homedir, release, type, version } from 'node:os';
import { dirname, join } from 'node:path';

export interface DoctorCheck { name: string; ok: boolean; detail: string; /** Something to know that does not block: printed as NOTE. */ note?: boolean; }

/** `PASS`, `FAIL`, or `NOTE` for a line that informs without blocking. */
export function doctorStatus(check: DoctorCheck): 'PASS' | 'FAIL' | 'NOTE' {
  return !check.ok ? 'FAIL' : check.note ? 'NOTE' : 'PASS';
}

export interface DoctorEnvironment {
  /** Version of the CLI that wrote the report. */
  vx: string;
  node: string;
  system: string;
  packageManager: string;
  adapter?: string;
  /** Installed VX packages and the version found in `node_modules`. */
  packages: Array<{ name: string; version: string }>;
}

/**
 * The text `vx doctor --report` prints: the answers to the "VX version" and "Environment"
 * fields of the bug report form, and the details for its diagnostics field.
 * It names no folder, user or host, so it is safe to paste in a public issue.
 */
export function formatDoctorReport(environment: DoctorEnvironment, checks: readonly DoctorCheck[]): string {
  const summary = [
    `Node ${environment.node}`,
    environment.system,
    environment.packageManager,
    ...(environment.adapter ? [`adapter ${environment.adapter}`] : []),
    'browser: <name and version, when the problem is in the browser>'
  ].join(', ');
  const packages = environment.packages.length > 0
    ? environment.packages.map((entry) => `- ${entry.name} ${entry.version}`)
    : ['- none found in this project'];
  return [
    'VX version',
    environment.vx,
    '',
    'Environment',
    summary,
    '',
    'Diagnostics (vx doctor)',
    ...checks.map((check) => `- ${doctorStatus(check)} ${check.name}: ${check.detail.replace(/\s*\r?\n\s*/g, ' ').trim()}`),
    '',
    'Installed VX packages',
    ...packages
  ].join('\n');
}

/**
 * Error messages can quote the folder they came from. The report replaces the project folder
 * and the home folder, written with either kind of slash, so neither reaches a public issue.
 */
export function hideFolders(text: string, workspace: string, home = homedir()): string {
  let output = text;
  for (const [folder, label] of [[workspace, '<project>'], [home, '<home>']] as const) {
    if (folder.length < 2) continue;
    for (const spelling of new Set([folder, folder.replaceAll('\\', '/'), folder.replaceAll('/', '\\')])) output = output.replaceAll(spelling, label);
  }
  return output;
}

export function describeSystem(): string {
  if (process.platform === 'win32') return `${version()} ${release()} ${arch()}`;
  if (process.platform === 'darwin') return `macOS (Darwin ${release()}) ${arch()}`;
  return `${type()} ${release()} ${arch()}`;
}

/** The VX packages the project asks for, with the version that is really installed. */
export function installedVXPackages(workspace: string): Array<{ name: string; version: string; stability?: string }> {
  const manifest = readManifest(join(workspace, 'package.json'));
  if (!manifest) return [];
  const names = new Set<string>();
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
    const entries = manifest[field];
    if (!entries || typeof entries !== 'object') continue;
    for (const name of Object.keys(entries)) if (name.startsWith('@vx-foundation/') || name === 'create-vx') names.add(name);
  }
  return [...names].sort().map((name) => {
    const installed = installedManifest(workspace, name);
    const version = typeof installed?.['version'] === 'string' ? installed['version'] : 'not installed';
    // Each VX package says in its manifest how stable it is: docs/STABILITY.md.
    const stability = (installed?.['vx'] as { stability?: unknown } | undefined)?.stability;
    return { name, version, ...(typeof stability === 'string' ? { stability } : {}) };
  });
}

/**
 * Every VX package is released together, under one version, and they are built to work with each
 * other at that version only. A project with `@vx-foundation/core` 0.4.0 and an adapter left at
 * 0.2.0 fails later with errors that do not name the cause, so the doctor names it here.
 */
export function checkVXPackageVersions(packages: ReadonlyArray<{ name: string; version: string }>, manager = 'pnpm'): DoctorCheck {
  const name = 'VX packages';
  const framework = packages.filter((item) => item.name.startsWith('@vx-foundation/'));
  if (framework.length === 0) return { name, ok: true, detail: 'none declared' };
  const installed = framework.filter((item) => item.version !== 'not installed');
  if (installed.length === 0) return { name, ok: true, detail: `not installed yet: run '${manager} install'` };
  const missing = framework.filter((item) => item.version === 'not installed');
  if (missing.length > 0) return { name, ok: false, detail: `${missing.map((item) => item.name).join(', ')} ${missing.length === 1 ? 'is' : 'are'} declared but not installed. Run '${manager} install'.` };
  // The core decides the version of a project; without it, the version most packages have.
  const reference = installed.find((item) => item.name === '@vx-foundation/core') ?? mostCommonVersion(installed);
  const different = installed.filter((item) => item.version !== reference.version);
  if (different.length === 0) return { name, ok: true, detail: `${installed.length} at ${reference.version}` };
  const expected = reference.name === '@vx-foundation/core' ? `@vx-foundation/core ${reference.version}` : `${reference.version}, the version of the others`;
  return { name, ok: false, detail: `${different.map((item) => `${item.name} ${item.version}`).join(', ')} ${different.length === 1 ? 'does' : 'do'} not match ${expected}. Run 'vx update' to bring every VX package to the same version.` };
}

/**
 * A project may depend on a package that carries no compatibility promise. That is allowed, and the
 * owner should know: an internal package can change in a patch, an experimental one in any release.
 */
export function checkVXPackageStability(packages: ReadonlyArray<{ name: string; stability?: string }>): DoctorCheck {
  const name = 'VX stability';
  const of = (tier: string): string[] => packages.filter((item) => item.stability === tier).map((item) => item.name);
  const parts = [
    ...(of('experimental').length > 0 ? [`experimental, may change or be removed in any release: ${of('experimental').join(', ')}`] : []),
    ...(of('internal').length > 0 ? [`internal, comes with @vx-foundation/core and is not meant to be listed by a project: ${of('internal').join(', ')}`] : [])
  ];
  if (parts.length === 0) return { name, ok: true, detail: 'every VX package the project lists is stable' };
  return { name, ok: true, note: true, detail: `${parts.join('; ')}. See https://github.com/VX-Foundation/vx/blob/main/docs/STABILITY.md` };
}

function mostCommonVersion(packages: ReadonlyArray<{ name: string; version: string }>): { name: string; version: string } {
  const count = new Map<string, number>();
  for (const item of packages) count.set(item.version, (count.get(item.version) ?? 0) + 1);
  const version = [...count].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))[0]![0];
  return { name: '', version };
}

function installedManifest(workspace: string, name: string): Record<string, unknown> | undefined {
  let directory = workspace;
  for (;;) {
    const manifest = readManifest(join(directory, 'node_modules', name, 'package.json'));
    if (manifest && typeof manifest['version'] === 'string') return manifest;
    const parent = dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

function readManifest(path: string): Record<string, unknown> | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const value: unknown = JSON.parse(readFileSync(path, 'utf8'));
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
  } catch { return undefined; }
}
