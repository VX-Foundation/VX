import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import pc from 'picocolors';
import { formatVX, inspectVX } from '@vx-foundation/tooling';
import { loadConfig } from '@vx-foundation/core';
import { compileComponentProject } from '@vx-foundation/compiler/project';
import { readLockfile } from '@vx-foundation/package-system';
import { describeSystem, formatDoctorReport, hideFolders, installedVXPackages } from './doctor-report.js';

export interface TestCommandOptions { filter?: string; kind?: string; watch?: boolean; coverage?: boolean; updateSnapshots?: boolean; all?: boolean; }
export interface LintCommandOptions { fix?: boolean; }
export interface DoctorCommandOptions { report?: boolean; version?: string; }

export function checkCommand(target = process.cwd()): void {
  const files = collectVXFiles(resolve(target));
  let errors = 0; let warnings = 0;
  const reported = new Set<string>();
  const report = (diagnostic: CheckDiagnostic, file: string): void => {
    const output = `[${diagnostic.code}] ${diagnostic.message} (${file}:${diagnostic.span.start.line}:${diagnostic.span.start.column})`;
    const key = output.replaceAll('\\', '/');
    if (reported.has(key)) return;
    reported.add(key);
    if (diagnostic.severity === 'error') { errors += 1; console.error(pc.red(output)); }
    else { warnings += 1; console.warn(pc.yellow(output)); }
  };
  for (const file of files) {
    const inspection = inspectVX(readFileSync(file, 'utf8'), file, false);
    for (const diagnostic of inspection.diagnostics) report(diagnostic, file);
  }
  // The same project compilation and type check that `vx dev` and `vx build` run, so the three agree:
  // property types across components and TypeScript errors inside #script are reported here too.
  const rootDir = projectRoot(resolve(target));
  const checkedModules = new Set<string>();
  const entries = [...files].sort((left, right) => Number(isPageFile(right)) - Number(isPageFile(left)));
  for (const file of entries) {
    const entry = file.replaceAll('\\', '/');
    // A component already compiled as part of an earlier page is not compiled again.
    if (checkedModules.has(entry)) continue;
    const build = compileComponentProject(entry, { rootDir, tsCheck: true, checkedModules, emit: false });
    for (const diagnostic of build.diagnostics) {
      if (diagnostic.severity === 'error') report(diagnostic, diagnostic.span.filePath || file);
    }
  }
  console.log(pc.cyan(`VX check: ${files.length} files, ${errors} errors, ${warnings} warnings.`));
  if (errors > 0) throw new Error('VX check failed.');
}

type CheckDiagnostic = ReturnType<typeof inspectVX>['diagnostics'][number];

function isPageFile(file: string): boolean {
  return /[\\/]pages[\\/]/u.test(file);
}

/** The nearest folder at or above the target that holds a package.json, or the target itself. */
function projectRoot(target: string): string {
  let current = existsSync(target) && statSync(target).isDirectory() ? target : resolve(target, '..');
  for (;;) {
    if (existsSync(resolve(current, 'package.json'))) return current;
    const parent = resolve(current, '..');
    if (parent === current) return target;
    current = parent;
  }
}

export function lintCommand(target = process.cwd(), options: LintCommandOptions = {}): void {
  const files = collectVXFiles(resolve(target));
  let issues = 0;
  let unfixable = 0;
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    const inspection = inspectVX(source, file, false);
    for (const diagnostic of inspection.diagnostics) {
      if (diagnostic.severity === 'error' || diagnostic.severity === 'warning') {
        issues += 1;
        unfixable += 1;
        console.error(`${diagnostic.severity === 'error' ? pc.red('error') : pc.yellow('warning')} [${diagnostic.code}] ${file}:${diagnostic.span.start.line} ${diagnostic.message}`);
      }
    }
    const formatted = formatVX(source, file);
    if (formatted.changed && !formatted.diagnostics.some((item) => item.severity === 'error')) {
      issues += 1;
      if (options.fix) {
        writeFileSync(file, formatted.code, 'utf8');
        console.log(pc.green(`fixed ${file}`));
      } else console.warn(pc.yellow(`[VX_LINT_FORMAT] ${file} is not canonically formatted.`));
    }
  }
  console.log(pc.cyan(`VX lint: ${files.length} files, ${issues} issue${issues === 1 ? '' : 's'}.`));
  // `--fix` only rewrites formatting: whatever the compiler reported is still there and must fail the run.
  if (options.fix ? unfixable > 0 : issues > 0) throw new Error('VX lint failed.');
}

export function testCommand(root = process.cwd(), options: TestCommandOptions = {}): void {
  const manager = detectPackageManager(root);
  const manifestPath = resolve(root, 'package.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) as { scripts?: Record<string, string> } : {};
  const requested = options.all ? ['unit', 'component', 'dom', 'ssr', 'hydration', 'route', 'action', 'endpoint', 'browser', 'visual', 'accessibility', 'performance', 'security', 'fuzz'] : (options.kind?.split(',').map((item) => item.trim()).filter(Boolean) ?? []);
  const scripts = requested.length === 0 ? ['test'] : [...new Set(requested.map((kind) => testScriptForKind(kind)))];
  for (const script of scripts) {
    if (!manifest.scripts?.[script]) {
      if (script === 'test') throw new Error("The project does not define a 'test' script.");
      console.warn(pc.yellow(`Skipping unconfigured VX test layer '${script}'.`));
      continue;
    }
    const args = manager === 'npm' ? ['run', script, '--'] : ['run', script];
    if (options.filter) args.push('--filter', options.filter);
    if (options.watch) args.push('--watch');
    if (options.coverage) args.push('--coverage');
    if (options.updateSnapshots) args.push('--update');
    run(manager, args, root);
  }
}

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
  if (options.report) {
    // Plain text, without colours, so it can be copied or redirected into the bug report as it is.
    console.log(formatDoctorReport({
      vx: options.version ?? 'unknown',
      node: process.versions.node,
      system: describeSystem(),
      packageManager: managerVersion ? `${manager} ${managerVersion}` : `${manager} (not found)`,
      ...(adapter ? { adapter } : {}),
      packages: installedVXPackages(workspace)
    }, checks.map((check) => ({ ...check, detail: hideFolders(check.detail, workspace) }))));
  } else for (const check of checks) console.log(`${check.ok ? pc.green('PASS') : pc.red('FAIL')} ${check.name}: ${check.detail}`);
  if (checks.some((check) => !check.ok)) throw new Error('VX doctor found blocking problems.');
}

export function collectVXFiles(target: string): string[] {
  if (!existsSync(target)) throw new Error(`Path '${target}' does not exist.`);
  if (statSync(target).isFile()) {
    if (extname(target) !== '.vx') throw new Error(`Expected a .vx file, received '${target}'.`);
    return [target];
  }
  const output: string[] = []; const stack = [target];
  while (stack.length > 0) {
    const directory = stack.pop()!;
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (['node_modules', 'dist', '.git', '.vx', 'coverage', 'build'].includes(entry.name)) continue;
      const path = resolve(directory, entry.name);
      if (entry.isDirectory()) stack.push(path); else if (entry.isFile() && extname(entry.name) === '.vx') output.push(path);
    }
  }
  return output.sort();
}

export function detectPackageManager(root: string): 'pnpm' | 'npm' | 'yarn' | 'bun' {
  const manifestPath = resolve(root, 'package.json');
  if (existsSync(manifestPath)) {
    try {
      const manifest: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
      const declared = manifest && typeof manifest === 'object' && !Array.isArray(manifest)
        ? (manifest as Record<string, unknown>)['packageManager']
        : undefined;
      if (typeof declared === 'string') {
        const manager = declared.split('@', 1)[0];
        if (manager === 'pnpm' || manager === 'npm' || manager === 'yarn' || manager === 'bun') return manager;
      }
    } catch { /* Invalid manifests are reported by the command that consumes them. */ }
  }
  if (existsSync(resolve(root, 'pnpm-lock.yaml'))) return 'pnpm';
  if (existsSync(resolve(root, 'bun.lock')) || existsSync(resolve(root, 'bun.lockb'))) return 'bun';
  if (existsSync(resolve(root, 'yarn.lock'))) return 'yarn';
  return 'npm';
}
/** The version a command prints, or undefined when the command cannot be run. */
function commandVersion(command: string): string | undefined {
  const executable = process.platform === 'win32' && !command.endsWith('.cmd') && !command.endsWith('.exe') ? `${command}.cmd` : command;
  const result = spawnSync(executable, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], shell: process.platform === 'win32' });
  if (result.status !== 0) return undefined;
  return result.stdout.trim().split(/\r?\n/)[0]?.trim() || 'unknown version';
}

/**
 * Windows can only start `.cmd` shims through cmd.exe, which re-parses the command line.
 * Arguments are therefore quoted when they contain spaces and refused when they contain
 * characters cmd.exe would interpret, so a value such as `--filter "a & b"` can neither be
 * split nor run a second command. Other platforms spawn without a shell.
 */
export function shellSafeArguments(args: readonly string[], platform: NodeJS.Platform = process.platform): string[] {
  if (platform !== 'win32') return [...args];
  return args.map((argument) => {
    if (/[&|<>^%!"\r\n]/.test(argument)) {
      throw new Error(`Argument '${argument}' contains characters that cannot be passed safely to a Windows command.`);
    }
    return /\s/.test(argument) || argument === '' ? `"${argument}"` : argument;
  });
}

/** Runs a package-manager command; on Windows these are `.cmd` shims that only start through the shell. */
export function run(command: string, args: string[], cwd: string): void {
  const executable = process.platform === 'win32' && !command.endsWith('.cmd') && !command.endsWith('.exe') ? `${command}.cmd` : command;
  const result = spawnSync(executable, shellSafeArguments(args), { cwd, stdio: 'inherit', shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} exited with code ${result.status ?? 1}.`);
}


function testScriptForKind(kind: string): string {
  const normalized = kind.toLowerCase();
  const mapping: Record<string, string> = {
    unit: 'test', component: 'test:component', dom: 'test:dom', ssr: 'test:ssr', hydration: 'test:hydration',
    route: 'test:route', action: 'test:action', endpoint: 'test:endpoint', browser: 'test:e2e', visual: 'test:visual',
    accessibility: 'test:accessibility', performance: 'test:performance', security: 'test:security', fuzz: 'test:fuzz'
  };
  const script = mapping[normalized];
  if (!script) throw new Error(`Unknown VX test kind '${kind}'.`);
  return script;
}
