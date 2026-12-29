import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { externalFrameworkChoiceDescriptor, type ExternalFrameworkChoice } from '../scaffold/external-framework.js';

type LegacyFramework = Exclude<ExternalFrameworkChoice, 'pure-vx'>;
type DependencyMap = Record<string, string>;
interface ProjectManifest { dependencies?: DependencyMap; devDependencies?: DependencyMap; optionalDependencies?: DependencyMap; }
export interface ExternalFrameworkMigrationDiagnostic { code: string; message: string; framework?: LegacyFramework; packageName?: string; }
export interface ExternalFrameworkMigrationPlan { root: string; framework?: LegacyFramework; packageName?: string; files: readonly string[]; installed: boolean; diagnostics: readonly ExternalFrameworkMigrationDiagnostic[]; }

const EXTENSIONS: Readonly<Record<string, LegacyFramework>> = Object.freeze({ '.tsx': 'react', '.jsx': 'react', '.vue': 'vue', '.svelte': 'svelte' });

export function detectLegacyExternalFramework(root: string): ExternalFrameworkMigrationPlan {
  const canonicalRoot = resolve(root);
  const manifestPath = resolve(canonicalRoot, 'package.json');
  if (!existsSync(manifestPath)) return Object.freeze({ root: canonicalRoot, files: Object.freeze([]), installed: false, diagnostics: Object.freeze([]) });
  const files = collectFrameworkFiles(canonicalRoot);
  const frameworks = new Set<LegacyFramework>();
  for (const file of files) { const framework = EXTENSIONS[extname(file)]; if (framework) frameworks.add(framework); }
  if (frameworks.size === 0) return Object.freeze({ root: canonicalRoot, files: Object.freeze([]), installed: false, diagnostics: Object.freeze([]) });
  if (frameworks.size > 1) return Object.freeze({ root: canonicalRoot, files: Object.freeze(files), installed: false, diagnostics: Object.freeze([{ code: 'VX_EXTERNAL_FRAMEWORK_MIGRATION_CONFLICT', message: `Legacy sources from multiple external frameworks were detected: ${[...frameworks].sort().join(', ')}. VX applications permit at most one external-framework integration.` }]) });
  const framework = [...frameworks][0]!;
  const packageName = externalFrameworkChoiceDescriptor(framework).integrationPackage!;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ProjectManifest;
  const installed = [manifest.dependencies, manifest.devDependencies, manifest.optionalDependencies].some((field) => Boolean(field?.[packageName]));
  const diagnostics = installed ? [] : [{ code: 'VX_EXTERNAL_FRAMEWORK_MIGRATION_REQUIRED', framework, packageName, message: `Legacy ${framework} source was detected without ${packageName}. Run \`vx migrate ${canonicalRoot} --external-framework --write\` to adopt the official VX integration.` }];
  return Object.freeze({ root: canonicalRoot, framework, packageName, files: Object.freeze(files), installed, diagnostics: Object.freeze(diagnostics) });
}

export function applyExternalFrameworkMigration(root: string): ExternalFrameworkMigrationPlan {
  const plan = detectLegacyExternalFramework(root);
  if (!plan.framework || !plan.packageName || plan.installed || plan.diagnostics.some((item) => item.code === 'VX_EXTERNAL_FRAMEWORK_MIGRATION_CONFLICT')) return plan;
  const manifestPath = resolve(plan.root, 'package.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as ProjectManifest;
  const version = inferVXVersion(manifest);
  manifest.dependencies = { ...(manifest.dependencies ?? {}), [plan.packageName]: version };
  manifest.dependencies = Object.fromEntries(Object.entries(manifest.dependencies).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return Object.freeze({ ...plan, installed: true, diagnostics: Object.freeze([{ code: 'VX_EXTERNAL_FRAMEWORK_MIGRATION_APPLIED', framework: plan.framework, packageName: plan.packageName, message: `Added ${plan.packageName}@${version}. Its encapsulated framework toolchain is owned by the official VX library.` }]) });
}

export function assertNoLegacyExternalFrameworkMigrationRequired(root: string): void {
  const plan = detectLegacyExternalFramework(root);
  const blocking = plan.diagnostics.find((item) => item.code !== 'VX_EXTERNAL_FRAMEWORK_MIGRATION_APPLIED');
  if (blocking) throw new Error(`${blocking.code}: ${blocking.message}`);
}

function inferVXVersion(manifest: ProjectManifest): string {
  for (const field of [manifest.dependencies, manifest.devDependencies]) for (const name of ['@vx-foundation/vx','@vx-foundation/core']) if (typeof field?.[name] === 'string') return field[name]!;
  // A project that lists no VX package gets the version of the command that migrates it.
  return `^${(JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8')) as { version: string }).version}`;
}
function collectFrameworkFiles(root: string): string[] {
  const output: string[] = []; const stack = [resolve(root, 'src')]; if (!existsSync(stack[0]!)) return output;
  while (stack.length) { const directory = stack.pop()!; for (const entry of readdirSync(directory, { withFileTypes: true })) { if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.vx') continue; const path = resolve(directory, entry.name); if (entry.isDirectory()) stack.push(path); else if (entry.isFile() && EXTENSIONS[extname(entry.name)]) output.push(path); } }
  return output.sort();
}
