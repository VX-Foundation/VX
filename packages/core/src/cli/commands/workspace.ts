import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pc from 'picocolors';
import { formatVX, inspectVX } from '@vx-foundation/tooling';
import { compileComponentProject, createComponentSourceCache } from '@vx-foundation/compiler/project';

import { collectVXFiles, detectPackageManager, run } from './environment.js';
import { typeCheckProject } from './typecheck-project.js';

// Kept here for the callers that import them from this module.
export { collectVXFiles, detectPackageManager, run, shellSafeArguments } from './environment.js';
export { doctorCommand, type DoctorCommandOptions } from './doctor.js';

export interface TestCommandOptions { filter?: string; kind?: string; watch?: boolean; coverage?: boolean; updateSnapshots?: boolean; all?: boolean; }
export interface LintCommandOptions { fix?: boolean; }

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
  // Files do not change during a check: a component used by many pages is read from disk once.
  const sourceCache = createComponentSourceCache();
  const entries = [...files].sort((left, right) => Number(isPageFile(right)) - Number(isPageFile(left)));
  for (const file of entries) {
    const entry = file.replaceAll('\\', '/');
    // A component already compiled as part of an earlier page is not compiled again.
    if (checkedModules.has(entry)) continue;
    const build = compileComponentProject(entry, { rootDir, tsCheck: true, checkedModules, sourceCache, emit: false });
    for (const diagnostic of build.diagnostics) {
      if (diagnostic.severity === 'error') report(diagnostic, diagnostic.span.filePath || file);
    }
  }
  // The project's own TypeScript files, when a folder is checked: the code of an API has no `.vx` file.
  const types = existsSync(resolve(target)) && statSync(resolve(target)).isDirectory() ? typeCheckProject(rootDir) : undefined;
  for (const diagnostic of types?.diagnostics ?? []) {
    errors += 1;
    console.error(pc.red(`[${diagnostic.code}] ${diagnostic.message} (${diagnostic.file}:${diagnostic.line}:${diagnostic.column})`));
  }
  console.log(pc.cyan(`VX check: ${files.length} files${types ? `, ${types.files} TypeScript files` : ''}, ${errors} errors, ${warnings} warnings.`));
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
