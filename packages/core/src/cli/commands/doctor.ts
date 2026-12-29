import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import pc from 'picocolors';
import { readLockfile } from '@vx-foundation/package-system';
import { loadConfig } from '../../config.js';
import { collectVXFiles, commandVersion, detectPackageManager } from './environment.js';
import { checkVXPackageStability, checkVXPackageVersions, describeSystem, doctorStatus, formatDoctorReport, hideFolders, installedVXPackages } from './doctor-report.js';

export interface DoctorCommandOptions { report?: boolean; version?: string; }

export async function doctorCommand(root = process.cwd(), options: DoctorCommandOptions = {}): Promise<void> {
  const workspace = resolve(root);
  const checks: Array<{ name: string; ok: boolean; detail: string }> = [];
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  checks.push({ name: 'Node.js', ok: nodeMajor >= 20, detail: process.versions.node });
  const manager = detectPackageManager(workspace);
  const managerVersion = commandVersion(manager);
  checks.push({ name: 'Package manager', ok: managerVersion !== undefined, detail: managerVersion ? `${manager} ${managerVersion}` : manager });
  let adapter: string | undefined;
  try {
    const config = await loadConfig(workspace);
    adapter = typeof config.adapter === 'string' ? config.adapter : undefined;
    checks.push({ name: 'VX configuration', ok: true, detail: `${config.srcDir} -> ${config.outDir}` });
  } catch (cause) { checks.push({ name: 'VX configuration', ok: false, detail: cause instanceof Error ? cause.message : String(cause) }); }
  try {
    const files = collectVXFiles(workspace);
    const hasServerEntry = [
      'src/server/app.module.ts',
      'src/app.module.ts',
      'src/server.ts',
      'src/server/index.ts'
    ].some((candidate) => existsSync(resolve(workspace, candidate)));
    const ok = files.length > 0 || hasServerEntry;
    const detail = files.length > 0
      ? `${files.length} file${files.length === 1 ? '' : 's'}${hasServerEntry ? ' + server module' : ''}`
      : hasServerEntry
        ? 'server module entrypoint'
        : '0 files';
    checks.push({ name: 'VX sources', ok, detail });
  } catch (cause) { checks.push({ name: 'VX sources', ok: false, detail: cause instanceof Error ? cause.message : String(cause) }); }
  const lockPath = resolve(workspace, 'vx.lock');
  if (existsSync(lockPath)) {
    try { const lock = readLockfile(workspace); checks.push({ name: 'VX lockfile', ok: true, detail: `${Object.keys(lock.packages).length} packages` }); }
    catch (cause) { checks.push({ name: 'VX lockfile', ok: false, detail: cause instanceof Error ? cause.message : String(cause) }); }
  } else checks.push({ name: 'VX lockfile', ok: true, detail: 'not required until package mutation' });
  const packages = installedVXPackages(workspace);
  checks.push(checkVXPackageVersions(packages, manager));
  if (packages.some((item) => item.stability !== undefined)) checks.push(checkVXPackageStability(packages));
  if (options.report) {
    // Plain text, without colours, so it can be copied or redirected into the bug report as it is.
    console.log(formatDoctorReport({
      vx: options.version ?? 'unknown',
      node: process.versions.node,
      system: describeSystem(),
      packageManager: managerVersion ? `${manager} ${managerVersion}` : `${manager} (not found)`,
      ...(adapter ? { adapter } : {}),
      packages
    }, checks.map((check) => ({ ...check, detail: hideFolders(check.detail, workspace) }))));
  } else for (const check of checks) { const status = doctorStatus(check); console.log(`${status === 'PASS' ? pc.green(status) : status === 'FAIL' ? pc.red(status) : pc.yellow(status)} ${check.name}: ${check.detail}`); }
  if (checks.some((check) => !check.ok)) throw new Error('VX doctor found blocking problems.');
}
