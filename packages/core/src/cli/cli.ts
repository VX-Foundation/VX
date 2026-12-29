#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cac } from 'cac';
import pc from 'picocolors';
type LazyFunction<F> = F extends (...args: infer A) => infer R ? (...args: A) => Promise<Awaited<R>> : never;

/**
 * Binds a command to its implementation without loading it. Starting the command line loads only
 * the argument parser; the compiler, the bundler and the optional packages are loaded by the
 * command that uses them, when it runs. `vx --version` and `vx doctor` therefore do not pay for
 * `vx build`, and an API project never loads what only pages need.
 */
function lazy<M, K extends keyof M>(load: () => Promise<M>, name: K): LazyFunction<M[K]> {
  return (async (...args: unknown[]) => ((await load())[name] as (...parameters: unknown[]) => unknown)(...args)) as LazyFunction<M[K]>;
}

const framework = () => import('../index.js');
const build = lazy(framework, 'build');
const dev = lazy(framework, 'dev');
const preview = lazy(framework, 'preview');
const createModule = () => import('./commands/create.js');
const create = lazy(createModule, 'create');
const init = lazy(createModule, 'init');
const generateModule = () => import('./commands/generate.js');
const generateCommand = lazy(generateModule, 'generateCommand');
const scaffoldExternalFrameworkModule = () => import('./scaffold/external-framework.js');
const officialExternalFrameworkDiagnosticHints = lazy(scaffoldExternalFrameworkModule, 'officialExternalFrameworkDiagnosticHints');
const migrationExternalFrameworkModule = () => import('./migration/external-framework.js');
const assertNoLegacyExternalFrameworkMigrationRequired = lazy(migrationExternalFrameworkModule, 'assertNoLegacyExternalFrameworkMigrationRequired');
const dependenciesModule = () => import('./commands/dependencies.js');
const addDependencyCommand = lazy(dependenciesModule, 'addDependencyCommand');
const removeDependencyCommand = lazy(dependenciesModule, 'removeDependencyCommand');
const updateDependencyCommand = lazy(dependenciesModule, 'updateDependencyCommand');
const designSystemModule = () => import('./commands/design-system.js');
const auditDesignSystemSupplyChainCommand = lazy(designSystemModule, 'auditDesignSystemSupplyChainCommand');
const diffDesignSystemCommand = lazy(designSystemModule, 'diffDesignSystemCommand');
const inspectDesignSystemCommand = lazy(designSystemModule, 'inspectDesignSystemCommand');
const lockDesignSystemCommand = lazy(designSystemModule, 'lockDesignSystemCommand');
const validateDesignSystemCommand = lazy(designSystemModule, 'validateDesignSystemCommand');
const verifyDesignSystemSupplyChainCommand = lazy(designSystemModule, 'verifyDesignSystemSupplyChainCommand');
const pluginsModule = () => import('./commands/plugins.js');
const inspectPluginCommand = lazy(pluginsModule, 'inspectPluginCommand');
const listPluginsCommand = lazy(pluginsModule, 'listPluginsCommand');
const verifyPluginsCommand = lazy(pluginsModule, 'verifyPluginsCommand');
const packageModule = () => import('./commands/package.js');
const packageCommand = lazy(packageModule, 'packageCommand');
const publishModule = () => import('./commands/publish.js');
const publishCommand = lazy(publishModule, 'publishCommand');
const releaseModule = () => import('./commands/release.js');
const releaseCheckCommand = lazy(releaseModule, 'releaseCheckCommand');
const releaseSnapshotCommand = lazy(releaseModule, 'releaseSnapshotCommand');
const toolingModule = () => import('./commands/tooling.js');
const formatCommand = lazy(toolingModule, 'formatCommand');
const inspectCommand = lazy(toolingModule, 'inspectCommand');
const migrateCommand = lazy(toolingModule, 'migrateCommand');
const testComponentCommand = lazy(toolingModule, 'testComponentCommand');
const workspaceModule = () => import('./commands/workspace.js');
const checkCommand = lazy(workspaceModule, 'checkCommand');
const detectPackageManager = lazy(() => import('./commands/environment.js'), 'detectPackageManager');
const doctorCommand = lazy(() => import('./commands/doctor.js'), 'doctorCommand');
const upgradeCommand = lazy(() => import('./commands/upgrade.js'), 'upgradeCommand');
const lintCommand = lazy(workspaceModule, 'lintCommand');
const testCommand = lazy(workspaceModule, 'testCommand');
const governanceModule = () => import('./commands/governance.js');
const appendGovernanceTransparencyLogCommand = lazy(governanceModule, 'appendGovernanceTransparencyLogCommand');
const auditGovernanceCommand = lazy(governanceModule, 'auditGovernanceCommand');
const authorizeGovernanceBreakGlassCommand = lazy(governanceModule, 'authorizeGovernanceBreakGlassCommand');
const authorizeGovernanceBundleCommand = lazy(governanceModule, 'authorizeGovernanceBundleCommand');
const authorizeGovernanceCheckpointCommand = lazy(governanceModule, 'authorizeGovernanceCheckpointCommand');
const authorizeGovernanceReleaseAttestationCommand = lazy(governanceModule, 'authorizeGovernanceReleaseAttestationCommand');
const authorizeGovernanceRootCeremonyCommand = lazy(governanceModule, 'authorizeGovernanceRootCeremonyCommand');
const authorizeGovernanceRecoveryCeremonyCommand = lazy(governanceModule, 'authorizeGovernanceRecoveryCeremonyCommand');
const authorizeGovernanceTransparencyLogCheckpointCommand = lazy(governanceModule, 'authorizeGovernanceTransparencyLogCheckpointCommand');
const createGovernanceBreakGlassCommand = lazy(governanceModule, 'createGovernanceBreakGlassCommand');
const createGovernanceCheckpointCommand = lazy(governanceModule, 'createGovernanceCheckpointCommand');
const createGovernanceRootCeremonyCommand = lazy(governanceModule, 'createGovernanceRootCeremonyCommand');
const createGovernanceRecoveryCeremonyCommand = lazy(governanceModule, 'createGovernanceRecoveryCeremonyCommand');
const createGovernanceTransparencyReplicaReceiptCommand = lazy(governanceModule, 'createGovernanceTransparencyReplicaReceiptCommand');
const createGovernanceTransparencyEquivocationProofCommand = lazy(governanceModule, 'createGovernanceTransparencyEquivocationProofCommand');
const createGovernanceTransparencyConsistencyProofCommand = lazy(governanceModule, 'createGovernanceTransparencyConsistencyProofCommand');
const createGovernanceTransparencyInclusionProofCommand = lazy(governanceModule, 'createGovernanceTransparencyInclusionProofCommand');
const createGovernanceTransparencyLogCheckpointCommand = lazy(governanceModule, 'createGovernanceTransparencyLogCheckpointCommand');
const signGovernanceBundleCommand = lazy(governanceModule, 'signGovernanceBundleCommand');
const signGovernancePolicyCommand = lazy(governanceModule, 'signGovernancePolicyCommand');
const signGovernanceReleaseAttestationCommand = lazy(governanceModule, 'signGovernanceReleaseAttestationCommand');
const syncGovernanceDistributionCommand = lazy(governanceModule, 'syncGovernanceDistributionCommand');
const verifyGovernanceBreakGlassCommand = lazy(governanceModule, 'verifyGovernanceBreakGlassCommand');
const verifyGovernanceCheckpointCommand = lazy(governanceModule, 'verifyGovernanceCheckpointCommand');
const verifyGovernanceCommand = lazy(governanceModule, 'verifyGovernanceCommand');
const verifyGovernanceEvidenceCommand = lazy(governanceModule, 'verifyGovernanceEvidenceCommand');
const verifyGovernanceReleaseAttestationCommand = lazy(governanceModule, 'verifyGovernanceReleaseAttestationCommand');
const verifyGovernanceRootCeremonyCommand = lazy(governanceModule, 'verifyGovernanceRootCeremonyCommand');
const verifyGovernanceRecoveryCeremonyCommand = lazy(governanceModule, 'verifyGovernanceRecoveryCeremonyCommand');
const verifyGovernanceTransparencyReplicaQuorumCommand = lazy(governanceModule, 'verifyGovernanceTransparencyReplicaQuorumCommand');
const verifyGovernanceTransparencyEquivocationProofCommand = lazy(governanceModule, 'verifyGovernanceTransparencyEquivocationProofCommand');
const verifyGovernanceTransparencyProgressionCommand = lazy(governanceModule, 'verifyGovernanceTransparencyProgressionCommand');
const verifyGovernanceTransparencyGossipCommand = lazy(governanceModule, 'verifyGovernanceTransparencyGossipCommand');
const createGovernanceRecoveryStateCommand = lazy(governanceModule, 'createGovernanceRecoveryStateCommand');
const transitionGovernanceRecoveryStateCommand = lazy(governanceModule, 'transitionGovernanceRecoveryStateCommand');
const verifyGovernanceRecoveryStateCommand = lazy(governanceModule, 'verifyGovernanceRecoveryStateCommand');
const verifyGovernanceOperationalAuditCommand = lazy(governanceModule, 'verifyGovernanceOperationalAuditCommand');
const verifyGovernanceTransparencyConsistencyProofCommand = lazy(governanceModule, 'verifyGovernanceTransparencyConsistencyProofCommand');
const verifyGovernanceTransparencyInclusionProofCommand = lazy(governanceModule, 'verifyGovernanceTransparencyInclusionProofCommand');
const verifyGovernanceTransparencyLogCheckpointCommand = lazy(governanceModule, 'verifyGovernanceTransparencyLogCheckpointCommand');

const __dirname = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(join(__dirname, '../../package.json'), 'utf8')) as { version: string };
const cli = cac('vx');

cli.command('new <name>', 'Create a new VX project or library')
  .option('-t, --template <template>', 'Template: basic, starter, fullstack, library')
  .option('--pm, --package-manager <pm>', 'Package manager: npm, pnpm, yarn, bun')
  .option('--external-framework <integration>', 'External framework: pure-vx, react, vue, svelte')
  .option('-y, --yes', 'Use non-interactive defaults')
  .option('--overwrite', 'Overwrite target directory if not empty')
  .option('--library', 'Create a convention-based VX library')
  .action(create);
cli.command('create <name>', 'Alias for vx new')
  .option('-t, --template <template>', 'Template: basic, starter, fullstack, library')
  .option('--pm, --package-manager <pm>', 'Package manager: npm, pnpm, yarn, bun')
  .option('--external-framework <integration>', 'External framework: pure-vx, react, vue, svelte')
  .option('-y, --yes', 'Use non-interactive defaults')
  .option('--overwrite', 'Overwrite target directory if not empty')
  .option('--library', 'Create a convention-based VX library')
  .action(create);
cli.command('init', 'Initialize VX in the current directory')
  .option('-t, --template <template>', 'Choose a template', { default: 'basic' })
  .option('--pm, --package-manager <pm>', 'Package manager: npm, pnpm, yarn, bun')
  .option('--external-framework <integration>', 'External framework: pure-vx, react, vue, svelte')
  .option('--library', 'Initialize a convention-based VX library')
  .action(init);
cli.command('generate <schematic> <name>', 'Generate industrial backend schematics (module, controller, service, resource)')
  .option('--root <root>', 'Target project root directory')
  .option('--force', 'Overwrite existing files')
  .action((schematic: string, name: string, options: { root?: string; force?: boolean }) => generateCommand(schematic, name, options));
cli.command('g <schematic> <name>', 'Alias for vx generate')
  .option('--root <root>', 'Target project root directory')
  .option('--force', 'Overwrite existing files')
  .action((schematic: string, name: string, options: { root?: string; force?: boolean }) => generateCommand(schematic, name, options));

cli.command('dev [root]', 'Start the development server').action(async (root: string = process.cwd()) => {
  console.log(pc.cyan(`Starting VX dev server in ${root}...`));
  await assertNoLegacyExternalFrameworkMigrationRequired(root);
  await dev(root, {
    externalFrameworkDiagnosticHints: await officialExternalFrameworkDiagnosticHints(await detectPackageManager(root))
  });
});

interface BuildCliOptions { mode?: 'development' | 'production'; target?: string; adapter?: string; sourcemap?: 'none' | 'linked' | 'hidden' | 'inline'; incremental?: boolean; analysis?: boolean; }
cli.command('build [root]', 'Build one or more deployment targets')
  .option('--mode <mode>', 'development or production', { default: 'production' })
  .option('--target <targets>', 'browser,server,edge,static,library')
  .option('--adapter <adapter>', 'Official or custom deployment adapter')
  .option('--sourcemap <policy>', 'none, linked, hidden, inline')
  .option('--no-incremental', 'Disable incremental build cache')
  .option('--no-analysis', 'Disable bundle analysis')
  .action(async (root: string = process.cwd(), options: BuildCliOptions) => {
    await assertNoLegacyExternalFrameworkMigrationRequired(root);
    const targets = options.target ? options.target.split(',').map((item) => item.trim()).filter(Boolean) as ('browser' | 'server' | 'edge' | 'static' | 'library')[] : undefined;
    await build(root, {
      externalFrameworkDiagnosticHints: await officialExternalFrameworkDiagnosticHints(await detectPackageManager(root)),
      ...(options.mode ? { mode: options.mode } : {}),
      ...(targets ? { targets } : {}),
      ...(options.adapter ? { adapter: options.adapter } : {}),
      ...(options.sourcemap ? { sourceMaps: options.sourcemap === 'none' ? false : options.sourcemap } : {}),
      ...(options.incremental === false ? { incremental: false } : {}),
      ...(options.analysis === false ? { bundleAnalysis: false } : {})
    });
    console.log(pc.green('VX build completed.'));
  });
cli.command('preview [root]', 'Preview an existing production build locally')
  .option('--host <host>', 'Host interface', { default: '127.0.0.1' })
  .option('--port <port>', 'TCP port', { default: '4173' })
  .action(async (root: string = process.cwd(), options: { host?: string; port?: string }) => {
    const port = Number(options.port ?? 4173);
    const handle = await preview(root, { ...(options.host ? { host: options.host } : {}), port });
    console.log(pc.green(`VX preview listening on ${handle.url}`));
  });
cli.command('test [root]', 'Run official VX tests')
  .option('--filter <pattern>', 'Filter tests')
  .option('--kind <kinds>', 'unit,component,dom,ssr,hydration,route,action,endpoint,browser,visual,accessibility,performance,security,fuzz')
  .option('--watch', 'Keep the test runner active')
  .option('--coverage', 'Collect coverage when supported by the configured runner')
  .option('--update-snapshots', 'Update visual and text snapshots')
  .option('--all', 'Run every configured test layer')
  .action((root: string = process.cwd(), options: { filter?: string; kind?: string; watch?: boolean; coverage?: boolean; updateSnapshots?: boolean; all?: boolean }) => testCommand(root, options));
cli.command('check [target]', 'Run compiler-backed project checks').action((target: string = process.cwd()) => checkCommand(target));
cli.command('format [target]', 'Format VX files with the canonical printer').option('--check', 'Check without writing').action((target: string = process.cwd(), options: { check?: boolean }) => formatCommand(target, options));
cli.command('lint [target]', 'Run VX diagnostics and formatting policy').option('--fix', 'Apply safe formatting fixes').action((target: string = process.cwd(), options: { fix?: boolean }) => lintCommand(target, options));
cli.command('inspect <file>', 'Inspect compiler graphs, boundaries, and generated output').option('--generated', 'Include generated client and server output').action((file: string, options: { generated?: boolean }) => inspectCommand(file, options));
cli.command('migrate [target]', 'Migrate deterministic legacy VX syntax and external-framework integrations').option('--write', 'Write safe migrations').option('--external-framework', 'Detect legacy .tsx/.jsx/.vue/.svelte usage and add only the matching official VX integration').action((target: string = process.cwd(), options: { write?: boolean; externalFramework?: boolean }) => migrateCommand(target, options));
cli.command('doctor [root]', 'Diagnose the VX toolchain and workspace')
  .option('--report', 'Print the versions and checks as text to paste into a bug report')
  .action((root: string = process.cwd(), options: { report?: boolean }) => doctorCommand(root, { report: options.report === true, version: pkg.version }));

interface DependencyOptions { dev?: boolean; peer?: boolean; optional?: boolean; install?: boolean; }
const dependencyOptions = (command: ReturnType<typeof cli.command>) => command
  .option('-D, --dev', 'Use devDependencies')
  .option('--peer', 'Use peerDependencies')
  .option('--optional', 'Use optionalDependencies')
  .option('--no-install', 'Only update metadata');
dependencyOptions(cli.command('add <package>', 'Add an official extra by its short name (icons, devtools, data, cache, pwa, testing, react, vue, svelte) or any registry package, and synchronize vx.lock'))
  .example('vx add icons')
  .action((specification: string, options: DependencyOptions) => addDependencyCommand(specification, { ...options, noInstall: options.install === false, frameworkVersion: pkg.version }));
dependencyOptions(cli.command('remove <package>', 'Remove a package and synchronize vx.lock'))
  .action((name: string, options: DependencyOptions) => removeDependencyCommand(name, { ...options, noInstall: options.install === false }));
dependencyOptions(cli.command('update [package]', 'Update one package or all VX packages'))
  .action((specification: string | undefined, options: DependencyOptions) => updateDependencyCommand(specification, { ...options, noInstall: options.install === false }));
cli.command('upgrade [root]', 'Take the project to a newer VX release: shows the plan and the breaking changes, and applies it with --write')
  .option('--write', 'Change package.json, install, migrate the sources and run the doctor')
  .option('--tag <tag>', 'Distribution tag or exact version to go to', { default: 'latest' })
  .option('--no-install', 'With --write: change package.json and stop before the installation')
  .example('vx upgrade')
  .example('vx upgrade --write')
  .example('vx upgrade --tag next --write')
  .action((root: string = process.cwd(), options: { write?: boolean; tag?: string; install?: boolean }) => upgradeCommand(root, { write: options.write === true, ...(options.tag ? { tag: String(options.tag) } : {}), noInstall: options.install === false }));
cli.command('design:validate <file>', 'Validate a declarative VX Design System IR document').action((file: string) => validateDesignSystemCommand(file));
cli.command('design:inspect <file>', 'Inspect a declarative VX Design System IR document').action((file: string) => inspectDesignSystemCommand(file));
cli.command('design:diff <previous> <next>', 'Compare two VX Design System IR documents').action((previous: string, next: string) => diffDesignSystemCommand(previous, next));
cli.command('design:lock [root]', 'Create an exact VX Design System supply-chain lockfile')
  .option('--out <file>', 'Project-relative lockfile path')
  .option('--signing-key <file>', 'Ed25519 private key used to sign the design-system attestation')
  .option('--signer <identity>', 'Stable signer identity recorded in the attestation')
  .action((root: string = process.cwd(), options: { out?: string; signingKey?: string; signer?: string }) => lockDesignSystemCommand(root, options));
cli.command('design:verify [root]', 'Verify the active VX Design System source, lockfile, provenance, and signature policy').action((root: string = process.cwd()) => verifyDesignSystemSupplyChainCommand(root));
cli.command('design:audit [root]', 'Audit the active VX Design System provider, lock, provenance, policy, and warnings').action((root: string = process.cwd()) => auditDesignSystemSupplyChainCommand(root));
cli.command('governance:audit [root]', 'Audit the active signed organization policy without activating plugins').action((root: string = process.cwd()) => auditGovernanceCommand(root));
cli.command('governance:verify [root]', 'Run the organization-governed CI verification gate')
  .option('--evidence-out <file>', 'Write a tamper-evident CI/release evidence bundle')
  .option('--checkpoint <file>', 'Bind and verify the Phase 8 state/history transparency checkpoint')
  .option('--log-checkpoint <file>', 'Bind a witness-federated append-only transparency-log checkpoint')
  .option('--inclusion-proof <file>', 'Bind proof that the active policy bundle is included in the transparency log')
  .option('--break-glass <file>', 'Bind an explicitly verified emergency authorization into evidence')
  .action((root: string = process.cwd(), options: { evidenceOut?: string; checkpoint?: string; logCheckpoint?: string; inclusionProof?: string; breakGlass?: string }) => verifyGovernanceCommand(root, options));
cli.command('governance:sync [root]', 'Synchronize centrally distributed organization policy and commit anti-rollback state')
  .option('--url <url>', 'HTTPS organization policy distribution endpoint')
  .option('--bootstrap-trust-store <file>', 'Externally pinned bootstrap trust store')
  .option('--distribution-file <file>', 'External cache for the verified distribution chain')
  .option('--state-file <file>', 'External anti-rollback governance state')
  .option('--history-file <file>', 'External tamper-evident governance history JSONL')
  .option('--token-env <name>', 'Environment variable containing a bearer token for the central endpoint')
  .option('--allow-private-network', 'Explicitly allow a central authority on a private network')
  .action((root: string = process.cwd(), options: { url?: string; bootstrapTrustStore?: string; distributionFile?: string; stateFile?: string; historyFile?: string; tokenEnv?: string; allowPrivateNetwork?: boolean }) => syncGovernanceDistributionCommand(root, options));
cli.command('governance:sign <file>', 'Sign a VX organization policy with Ed25519')
  .option('--signing-key <file>', 'Ed25519 private key used only for signing')
  .option('--signer <identity>', 'Stable organization signer identity')
  .option('--out <file>', 'Output path; defaults to replacing the input file')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => signGovernancePolicyCommand(file, options));
cli.command('governance:bundle:sign <file>', 'Sign an epoch-bound VX enterprise policy bundle')
  .option('--signing-key <file>', 'Ed25519 private key of the currently trusted authority root')
  .option('--signer <identity>', 'Stable authority signer identity')
  .option('--out <file>', 'Output path; defaults to replacing the input file')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => signGovernanceBundleCommand(file, options));
cli.command('governance:bundle:authorize <file>', 'Add an independent authority signature to an enterprise policy bundle')
  .option('--signing-key <file>', 'Ed25519 private key of another trusted authority')
  .option('--signer <identity>', 'Stable authority signer identity')
  .option('--out <file>', 'Output path; defaults to replacing the input file')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => authorizeGovernanceBundleCommand(file, options));
cli.command('governance:checkpoint:create [root]', 'Create and sign a transparency checkpoint from the accepted external governance state')
  .option('--signing-key <file>', 'Ed25519 private key of a transparency witness')
  .option('--signer <identity>', 'Stable transparency witness identity')
  .option('--out <file>', 'Checkpoint output file')
  .action((root: string = process.cwd(), options: { signingKey?: string; signer?: string; out?: string }) => createGovernanceCheckpointCommand(root, options));
cli.command('governance:checkpoint:authorize <file>', 'Add another transparency witness signature')
  .option('--signing-key <file>', 'Ed25519 private key of another transparency witness')
  .option('--signer <identity>', 'Stable transparency witness identity')
  .option('--out <file>', 'Output path; defaults to replacing the input file')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => authorizeGovernanceCheckpointCommand(file, options));
cli.command('governance:checkpoint:verify <file>', 'Verify transparency witness quorum and checkpoint integrity')
  .option('--trust-store <file>', 'Active enterprise trust store containing transparency witnesses')
  .action((file: string, options: { trustStore?: string }) => verifyGovernanceCheckpointCommand(file, options));
cli.command('governance:root-ceremony:create <candidateTrustStore>', 'Create the first signature for an offline trust-root rotation ceremony')
  .option('--organization <name>', 'Organization bound to the rotation')
  .option('--policy-epoch <epoch>', 'Policy epoch that will carry the trust rotation')
  .option('--from-trust-epoch <epoch>', 'Previously accepted trust epoch')
  .option('--to-trust-epoch <epoch>', 'Candidate trust epoch; must be previous + 1')
  .option('--ceremony-id <id>', 'Unique offline ceremony identifier')
  .option('--signing-key <file>', 'Offline Ed25519 root-ceremony private key')
  .option('--signer <identity>', 'Root-ceremony signer identity')
  .option('--out <file>', 'Ceremony output file')
  .action((candidateTrustStore: string, options: { organization?: string; policyEpoch?: string; fromTrustEpoch?: string; toTrustEpoch?: string; ceremonyId?: string; signingKey?: string; signer?: string; out?: string }) => createGovernanceRootCeremonyCommand(candidateTrustStore, options));
cli.command('governance:root-ceremony:authorize <file>', 'Add another offline root-ceremony signature')
  .option('--signing-key <file>', 'Offline Ed25519 root-ceremony private key')
  .option('--signer <identity>', 'Root-ceremony signer identity')
  .option('--out <file>', 'Output path; defaults to replacing the ceremony')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => authorizeGovernanceRootCeremonyCommand(file, options));
cli.command('governance:root-ceremony:verify <file>', 'Verify offline root-ceremony quorum/federation and candidate fingerprint')
  .option('--trust-store <file>', 'Previous trust store containing offline ceremony roots')
  .option('--candidate-trust-store <file>', 'Optional candidate trust store to compare against the ceremony fingerprint')
  .action((file: string, options: { trustStore?: string; candidateTrustStore?: string }) => verifyGovernanceRootCeremonyCommand(file, options));

cli.command('governance:recovery:create <candidateTrustStore>', 'Create the first signature for an independently governed disaster-recovery ceremony')
  .option('--previous-bundle <file>', 'Last known-good accepted policy bundle')
  .option('--last-checkpoint <file>', 'Optional last known-good signed transparency-log checkpoint')
  .option('--organization <name>', 'Organization')
  .option('--policy-epoch <epoch>', 'Recovering policy epoch')
  .option('--from-trust-epoch <epoch>', 'Current trust epoch')
  .option('--to-trust-epoch <epoch>', 'Candidate trust epoch')
  .option('--recovery-id <id>', 'Unique recovery ceremony identifier')
  .option('--reason <reason>', 'authority-loss, authority-compromise, regional-disaster, or control-plane-loss')
  .option('--ticket <ticket>', 'Incident/change ticket')
  .option('--signing-key <file>', 'Recovery-custody Ed25519 private key')
  .option('--signer <identity>', 'Recovery authority identity')
  .option('--out <file>', 'Recovery ceremony output')
  .action((candidateTrustStore: string, options: { previousBundle?: string; lastCheckpoint?: string; organization?: string; policyEpoch?: string; fromTrustEpoch?: string; toTrustEpoch?: string; recoveryId?: string; reason?: 'authority-loss'|'authority-compromise'|'regional-disaster'|'control-plane-loss'; ticket?: string; signingKey?: string; signer?: string; out?: string }) => createGovernanceRecoveryCeremonyCommand(candidateTrustStore, options));
cli.command('governance:recovery:authorize <file>', 'Add another independent disaster-recovery signature')
  .option('--signing-key <file>', 'Recovery-custody Ed25519 private key')
  .option('--signer <identity>', 'Recovery authority identity')
  .option('--out <file>', 'Output path; defaults to replacing the ceremony')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => authorizeGovernanceRecoveryCeremonyCommand(file, options));
cli.command('governance:recovery:verify <file>', 'Verify recovery quorum/federation and last-known-good anchors')
  .option('--trust-store <file>', 'Previous trust store containing recovery authority')
  .option('--candidate-trust-store <file>', 'Candidate trust store to fingerprint')
  .option('--previous-bundle <file>', 'Last known-good accepted policy bundle')
  .option('--last-checkpoint <file>', 'Optional last known-good transparency checkpoint')
  .action((file: string, options: { trustStore?: string; candidateTrustStore?: string; previousBundle?: string; lastCheckpoint?: string }) => verifyGovernanceRecoveryCeremonyCommand(file, options));
cli.command('governance:transparency-replica:receipt <checkpoint>', 'Create a signed receipt from one transparency-service replica')
  .option('--signing-key <file>', 'Replica Ed25519 private key')
  .option('--replica <identity>', 'Replica identity')
  .option('--out <file>', 'Receipt output file')
  .action((checkpoint: string, options: { signingKey?: string; replica?: string; out?: string }) => createGovernanceTransparencyReplicaReceiptCommand(checkpoint, options));
cli.command('governance:transparency-replica:verify <checkpoint>', 'Verify replicated transparency-service quorum/federation')
  .option('--trust-store <file>', 'Active trust store containing transparencyService replicas')
  .option('--receipts <files>', 'Comma-separated replica receipt files')
  .option('--minimum-tree-size <size>', 'Optional freshness floor')
  .action((checkpoint: string, options: { trustStore?: string; receipts?: string; minimumTreeSize?: string }) => verifyGovernanceTransparencyReplicaQuorumCommand(checkpoint, options));
cli.command('governance:transparency-equivocation:prove <left> <right>', 'Create a cryptographic proof that a witness signed conflicting roots')
  .option('--trust-store <file>', 'Active trust store containing transparency witnesses')
  .option('--out <file>', 'Equivocation proof output')
  .action((left: string, right: string, options: { trustStore?: string; out?: string }) => createGovernanceTransparencyEquivocationProofCommand(left, right, options));
cli.command('governance:transparency-equivocation:verify <file>', 'Verify a witness-equivocation proof')
  .option('--trust-store <file>', 'Active trust store containing transparency witnesses')
  .action((file: string, options: { trustStore?: string }) => verifyGovernanceTransparencyEquivocationProofCommand(file, options));
cli.command('governance:transparency-progression:verify <first> <second> <consistency>', 'Verify append-only progression between two signed checkpoints')
  .option('--trust-store <file>', 'Active trust store containing transparency witnesses')
  .action((first: string, second: string, consistency: string, options: { trustStore?: string }) => verifyGovernanceTransparencyProgressionCommand(first, second, consistency, options));

cli.command('governance:transparency-gossip:verify <left> <right>', 'Verify signed replica gossip and reject split-view observations')
  .option('--trust-store <file>', 'Active trust store containing witnesses and transparency replicas')
  .option('--consistency <file>', 'Required consistency proof when the two gossip checkpoints have different tree sizes')
  .action((left: string, right: string, options: { trustStore?: string; consistency?: string }) => verifyGovernanceTransparencyGossipCommand(left, right, options));
cli.command('governance:recovery-state:create <ceremony>', 'Initialize the persistent disaster-recovery state machine from a verified ceremony')
  .option('--trust-store <file>', 'Trust store containing recovery authority')
  .option('--out <file>', 'Recovery state file; must not already exist')
  .action((ceremony: string, options: { trustStore?: string; out?: string }) => createGovernanceRecoveryStateCommand(ceremony, options));
cli.command('governance:recovery-state:transition <file>', 'Advance the recovery state machine using atomic compare-and-swap persistence')
  .option('--status <status>', 'applying, committed, or aborted')
  .option('--bundle-hash <digest>', 'Required recovered bundle digest when committing')
  .option('--checkpoint-digest <digest>', 'Optional transparency checkpoint digest bound to recovery')
  .option('--reason <text>', 'Operational reason for the transition')
  .option('--out <file>', 'Optional output file; default updates the state atomically in place')
  .action((file: string, options: { status?: 'applying'|'committed'|'aborted'; bundleHash?: string; checkpointDigest?: string; reason?: string; out?: string }) => transitionGovernanceRecoveryStateCommand(file, options));
cli.command('governance:recovery-state:verify <file>', 'Verify recovery state integrity and binding to its authorized recovery ceremony')
  .option('--ceremony <file>', 'Authorized recovery ceremony')
  .option('--trust-store <file>', 'Trust store containing recovery authority')
  .action((file: string, options: { ceremony?: string; trustStore?: string }) => verifyGovernanceRecoveryStateCommand(file, options));
cli.command('governance:ops:audit:verify <file>', 'Verify a tamper-evident operational audit JSONL trail and surface security alerts')
  .option('--include-warnings', 'Include warning-level records in alert output')
  .action((file: string, options: { includeWarnings?: boolean }) => verifyGovernanceOperationalAuditCommand(file, options));
cli.command('governance:break-glass:create', 'Create a short-lived, scoped, quorum-governed emergency authorization')
  .option('--trust-store <file>', 'Active trust store containing emergency authority and TTL policy')
  .option('--organization <name>', 'Organization')
  .option('--policy-epoch <epoch>', 'Active policy epoch')
  .option('--trust-epoch <epoch>', 'Active trust epoch')
  .option('--scope <scopes>', 'Comma-separated scopes: policy-distribution,transparency,release')
  .option('--ticket <id>', 'Incident/change ticket')
  .option('--reason <text>', 'Emergency reason')
  .option('--ttl-seconds <seconds>', 'Short authorization lifetime bounded by trust policy')
  .option('--authorization-id <id>', 'Unique replay-resistant authorization identifier')
  .option('--signing-key <file>', 'Emergency-authority Ed25519 private key')
  .option('--signer <identity>', 'Emergency signer identity')
  .option('--out <file>', 'Authorization output file')
  .action((options: { trustStore?: string; organization?: string; policyEpoch?: string; trustEpoch?: string; scope?: string; ticket?: string; reason?: string; ttlSeconds?: string; authorizationId?: string; signingKey?: string; signer?: string; out?: string }) => createGovernanceBreakGlassCommand(options));
cli.command('governance:break-glass:authorize <file>', 'Add another independent emergency-authority signature')
  .option('--signing-key <file>', 'Emergency-authority Ed25519 private key')
  .option('--signer <identity>', 'Emergency signer identity')
  .option('--out <file>', 'Output path; defaults to replacing the authorization')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => authorizeGovernanceBreakGlassCommand(file, options));
cli.command('governance:break-glass:verify <file>', 'Verify emergency quorum, region federation, scope, TTL, and expiry')
  .option('--trust-store <file>', 'Active enterprise trust store')
  .option('--scope <scope>', 'Require one explicit emergency scope')
  .action((file: string, options: { trustStore?: string; scope?: 'policy-distribution'|'transparency'|'release' }) => verifyGovernanceBreakGlassCommand(file, options));
cli.command('governance:transparency-log:append', 'Append a verified governance artifact digest to the organization transparency log')
  .option('--log-file <file>', 'Transparency JSONL log')
  .option('--organization <name>', 'Organization')
  .option('--kind <kind>', 'policy-bundle, governance-evidence, release-attestation, root-ceremony, recovery-ceremony, or break-glass')
  .option('--artifact <file>', 'Governance artifact whose semantic digest is published')
  .option('--bootstrap-trust-store <file>', 'Bootstrap trust required when publishing distributed governance evidence')
  .action((options: { logFile?: string; organization?: string; kind?: 'policy-bundle'|'governance-evidence'|'release-attestation'|'root-ceremony'|'recovery-ceremony'|'break-glass'; artifact?: string; bootstrapTrustStore?: string }) => appendGovernanceTransparencyLogCommand(options));
cli.command('governance:transparency-log:checkpoint', 'Create the first witness signature over the current append-only Merkle root')
  .option('--log-file <file>', 'Transparency JSONL log')
  .option('--signing-key <file>', 'Transparency witness Ed25519 private key')
  .option('--signer <identity>', 'Witness identity')
  .option('--out <file>', 'Signed Merkle checkpoint')
  .action((options: { logFile?: string; signingKey?: string; signer?: string; out?: string }) => createGovernanceTransparencyLogCheckpointCommand(options));
cli.command('governance:transparency-log:authorize <file>', 'Add another witness signature to a Merkle checkpoint')
  .option('--signing-key <file>', 'Transparency witness Ed25519 private key')
  .option('--signer <identity>', 'Witness identity')
  .option('--out <file>', 'Output path; defaults to replacing the checkpoint')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => authorizeGovernanceTransparencyLogCheckpointCommand(file, options));
cli.command('governance:transparency-log:verify <file>', 'Verify witness quorum/federation and optionally compare a checkpoint to a log')
  .option('--trust-store <file>', 'Active trust store containing transparency witnesses')
  .option('--log-file <file>', 'Optional transparency JSONL log to recompute')
  .action((file: string, options: { trustStore?: string; logFile?: string }) => verifyGovernanceTransparencyLogCheckpointCommand(file, options));
cli.command('governance:transparency-log:inclusion', 'Create a Merkle inclusion proof for one transparency-log entry')
  .option('--log-file <file>', 'Transparency JSONL log')
  .option('--index <index>', 'Zero-based leaf index')
  .option('--tree-size <size>', 'Optional historical tree size; defaults to the full log')
  .option('--out <file>', 'Proof output file')
  .action((options: { logFile?: string; index?: string; treeSize?: string; out?: string }) => createGovernanceTransparencyInclusionProofCommand(options));
cli.command('governance:transparency-log:inclusion:verify <file>', 'Verify a Merkle inclusion proof and optionally anchor it to a signed checkpoint')
  .option('--checkpoint <file>', 'Signed Merkle checkpoint')
  .option('--trust-store <file>', 'Trust store required when a checkpoint is supplied')
  .action((file: string, options: { checkpoint?: string; trustStore?: string }) => verifyGovernanceTransparencyInclusionProofCommand(file, options));
cli.command('governance:transparency-log:consistency', 'Create an RFC6962-style consistency proof between two tree sizes')
  .option('--log-file <file>', 'Transparency JSONL log')
  .option('--first-size <size>', 'Older tree size')
  .option('--second-size <size>', 'Newer tree size; defaults to the full log')
  .option('--out <file>', 'Proof output file')
  .action((options: { logFile?: string; firstSize?: string; secondSize?: string; out?: string }) => createGovernanceTransparencyConsistencyProofCommand(options));
cli.command('governance:transparency-log:consistency:verify <file>', 'Verify append-only consistency and optionally anchor both roots to signed checkpoints')
  .option('--first-checkpoint <file>', 'Older signed Merkle checkpoint')
  .option('--second-checkpoint <file>', 'Newer signed Merkle checkpoint')
  .option('--trust-store <file>', 'Trust store required when signed checkpoints are supplied')
  .action((file: string, options: { firstCheckpoint?: string; secondCheckpoint?: string; trustStore?: string }) => verifyGovernanceTransparencyConsistencyProofCommand(file, options));
cli.command('governance:release:attest', 'Create a governed release attestation binding evidence, SBOM, provenance, and release subjects')
  .option('--evidence <file>', 'Verified governance evidence bundle')
  .option('--bootstrap-trust-store <file>', 'Required bootstrap trust store used to verify distributed evidence')
  .option('--checkpoint <file>', 'Optional external transparency checkpoint')
  .option('--sbom <file>', 'SPDX or CycloneDX SBOM file')
  .option('--sbom-format <format>', 'spdx-json or cyclonedx-json')
  .option('--provenance <file>', 'Release provenance document')
  .option('--subject <entries>', 'Comma-separated name=path release subjects')
  .option('--signing-key <file>', 'Ed25519 private key of a release attestor')
  .option('--signer <identity>', 'Stable release attestor identity')
  .option('--out <file>', 'Release attestation output file')
  .action((options: { evidence?: string; bootstrapTrustStore?: string; checkpoint?: string; sbom?: string; sbomFormat?: 'spdx-json'|'cyclonedx-json'; provenance?: string; subject?: string; signingKey?: string; signer?: string; out?: string }) => signGovernanceReleaseAttestationCommand(options));
cli.command('governance:release:authorize <file>', 'Add another release-attestor signature')
  .option('--signing-key <file>', 'Ed25519 private key of another release attestor')
  .option('--signer <identity>', 'Stable release attestor identity')
  .option('--out <file>', 'Output path; defaults to replacing the input file')
  .action((file: string, options: { signingKey?: string; signer?: string; out?: string }) => authorizeGovernanceReleaseAttestationCommand(file, options));
cli.command('governance:release:verify <file>', 'Verify release-attestor quorum and bound governance evidence/checkpoint')
  .option('--trust-store <file>', 'Active enterprise trust store containing release attestors')
  .option('--evidence <file>', 'Governance evidence bundle referenced by the attestation')
  .option('--bootstrap-trust-store <file>', 'Required bootstrap trust store used to verify distributed evidence')
  .option('--checkpoint <file>', 'Transparency checkpoint referenced by the attestation')
  .action((file: string, options: { trustStore?: string; evidence?: string; bootstrapTrustStore?: string; checkpoint?: string }) => verifyGovernanceReleaseAttestationCommand(file, options));
cli.command('governance:evidence:verify <file>', 'Verify a VX governance CI/release evidence bundle')
  .option('--bootstrap-trust-store <file>', 'Verify the embedded distribution chain from this bootstrap trust store')
  .action((file: string, options: { bootstrapTrustStore?: string }) => verifyGovernanceEvidenceCommand(file, options));
cli.command('plugins:list [root]', 'Discover VX plugin candidates without executing them').action((root: string = process.cwd()) => listPluginsCommand(root));
cli.command('plugins:inspect <name> [root]', 'Inspect discovered plugin metadata without activation').action((name: string, root: string = process.cwd()) => inspectPluginCommand(name, root));
cli.command('plugins:verify [root]', 'Resolve, authorize, and verify configured VX plugins').action((root: string = process.cwd()) => verifyPluginsCommand(root));
cli.command('integrations:verify [root]', 'Compatibility alias for plugins:verify').action((root: string = process.cwd()) => verifyPluginsCommand(root));
cli.command('iv [root]', 'Alias for plugins:verify').action((root: string = process.cwd()) => verifyPluginsCommand(root));

cli.command('package [root]', 'Validate and stage a VX library for publication').option('-o, --out <directory>', 'Override staging directory').action((root: string = process.cwd(), options: { out?: string }) => packageCommand(root, options));
cli.command('publish [root]', 'Stage, verify provenance, and publish a VX package')
  .option('--tag <tag>', 'latest, next, or canary', { default: 'latest' })
  .option('--access <access>', 'public or restricted', { default: 'public' })
  .option('--execute', 'Perform publication; default is registry dry-run')
  .option('--otp <otp>', 'Registry one-time password')
  .option('--signing-key <file>', 'Ed25519 private key used to sign release provenance')
  .option('--signer <identity>', 'Stable signer identity recorded in vx.signature.json')
  .action((root: string = process.cwd(), options: { tag?: 'latest' | 'next' | 'canary'; access?: 'public' | 'restricted'; execute?: boolean; otp?: string; signingKey?: string; signer?: string }) => publishCommand(root, options));
cli.command('release:check [root]', 'Validate release policy and API compatibility').option('--channel <channel>', 'canary, next, stable', { default: 'next' }).option('--baseline <file>', 'Override API baseline').option('--json', 'Print JSON').action((root: string = process.cwd(), options: { channel?: 'canary' | 'next' | 'stable'; baseline?: string; json?: boolean }) => releaseCheckCommand(root, options));
cli.command('release:snapshot [root]', 'Write the public API compatibility baseline').option('--out <file>', 'Override snapshot path').action((root: string = process.cwd(), options: { out?: string }) => releaseSnapshotCommand(root, options));
cli.command('test:component <file>', 'Compile one component through the production harness').action(testComponentCommand);

cli.help();
cli.version(pkg.version);

// Commands may be asynchronous: run the matched command here so a rejection is reported like any other error.
try {
  cli.parse(process.argv, { run: false });
  await cli.runMatchedCommand();
} catch (error) { console.error(pc.red(error instanceof Error ? error.message : String(error))); process.exitCode = 1; }
