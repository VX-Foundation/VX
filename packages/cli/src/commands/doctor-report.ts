import { existsSync, readFileSync } from 'node:fs';
import { arch, homedir, release, type, version } from 'node:os';
import { dirname, join } from 'node:path';

export interface DoctorCheck { name: string; ok: boolean; detail: string; }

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
    ...checks.map((check) => `- ${check.ok ? 'PASS' : 'FAIL'} ${check.name}: ${check.detail.replace(/\s*\r?\n\s*/g, ' ').trim()}`),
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
export function installedVXPackages(workspace: string): Array<{ name: string; version: string }> {
  const manifest = readManifest(join(workspace, 'package.json'));
  if (!manifest) return [];
  const names = new Set<string>();
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies']) {
    const entries = manifest[field];
    if (!entries || typeof entries !== 'object') continue;
    for (const name of Object.keys(entries)) if (name.startsWith('@vx-foundation/') || name === 'create-vx') names.add(name);
  }
  return [...names].sort().map((name) => ({ name, version: installedVersion(workspace, name) ?? 'not installed' }));
}

function installedVersion(workspace: string, name: string): string | undefined {
  let directory = workspace;
  for (;;) {
    const manifest = readManifest(join(directory, 'node_modules', name, 'package.json'));
    if (manifest && typeof manifest['version'] === 'string') return manifest['version'];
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
