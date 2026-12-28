import { createPublicKey } from 'node:crypto';
import { lstat, readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import pc from 'picocolors';
import { diffDesignSystems, parseDesignSystemIR, parseDesignSystemJson, resolveDesignSystemIR, validateDesignSystemIR } from '@vx-foundation/design-system';
import type { DesignSystemIR, DesignSystemProviderConfigFormat, DesignSystemSourceKind, VXConfig } from '@vx-foundation/types';
import type { GovernanceSigningProvider } from '@vx-foundation/governance';
import type { RemoteDesignSystemAcquisition } from '@vx-foundation/design-system-acquisition';
import type { DesignSystemProviderResult } from '@vx-foundation/design-system-providers';
import { loadConfig, loadDesignSystemProviderWithSource, materializePluginDesignSystemPublication, runIntegrations, type DesignSystemImportCacheMode } from '@vx-foundation/core';
import type * as DesignSystemSecurityPackage from '@vx-foundation/design-system-security';
import { optionalPackage } from '../optional-package.js';

const { assertDesignSystemSigningMode, createDesignSystemAttestation, createDesignSystemLockfile, createDesignSystemSecurityAudit, DEFAULT_DESIGN_SYSTEM_LOCKFILE, signDesignSystemAttestation, signDesignSystemAttestationWithProvider, verifyDesignSystemLockCandidate, verifyDesignSystemSupplyChain, writeDesignSystemLockfile } = await optionalPackage<typeof DesignSystemSecurityPackage>('@vx-foundation/design-system-security', 'Design-system supply-chain commands');

export async function validateDesignSystemCommand(file: string): Promise<void> {
  const input = await readJson(file);
  const diagnostics = validateDesignSystemIR(input);
  if (diagnostics.length === 0) {
    const system = parseDesignSystemIR(input);
    console.log(pc.green(`VX design system '${system.name}@${system.version}' is valid.`));
    return;
  }
  for (const diagnostic of diagnostics) {
    const label = diagnostic.severity === 'error' ? pc.red('error') : pc.yellow('warning');
    console.log(`${label} [${diagnostic.code}] ${diagnostic.path}: ${diagnostic.message}`);
  }
  if (diagnostics.some((item) => item.severity === 'error')) throw new Error('VX design-system validation failed.');
}

export async function inspectDesignSystemCommand(file: string): Promise<void> {
  const system = parseDesignSystemIR(await readJson(file));
  const resolved = resolveDesignSystemIR(system);
  console.log(`design-system: ${system.name}@${system.version}`);
  console.log(`schema: v${system.schemaVersion}`);
  console.log(`tokens: ${Object.keys(system.tokens).length}`);
  console.log(`aliases: ${Object.keys(system.aliases ?? {}).length}`);
  console.log(`themes: ${Object.keys(system.themes ?? {}).join(', ') || 'none'}`);
  console.log(`variants: ${formatVariants(system)}`);
  console.log(`components: ${Object.keys(system.components ?? {}).length}`);
  console.log(`assets: ${Object.keys(system.assets ?? {}).length}`);
  console.log(`roles: ${Object.keys(system.roles ?? {}).length}`);
  console.log(`resolved-tokens: ${Object.keys(resolved.tokens).length}`);
}

export async function diffDesignSystemCommand(previousFile: string, nextFile: string): Promise<void> {
  const previous = parseDesignSystemIR(await readJson(previousFile));
  const next = parseDesignSystemIR(await readJson(nextFile));
  const changes = diffDesignSystems(previous, next);
  if (changes.length === 0) {
    console.log(pc.green('No Design System IR changes detected.'));
    return;
  }
  for (const change of changes) console.log(`${change.breaking ? pc.red('breaking') : pc.cyan('change')} ${change.kind} ${change.path}`);
  console.log(`${changes.length} change(s), ${changes.filter((item) => item.breaking).length} breaking.`);
}

async function readJson(file: string): Promise<unknown> {
  const path = resolve(file);
  if (!path.toLowerCase().endsWith('.json')) throw new TypeError('VX design-system CLI accepts declarative .json files only. Executable configuration is intentionally not loaded by these commands.');
  const metadata = await stat(path);
  if (!metadata.isFile()) throw new TypeError('VX design-system CLI input must be a regular .json file.');
  if (metadata.size > 2 * 1024 * 1024) throw new TypeError('VX design-system document exceeds the 2 MiB CLI input limit.');
  const text = await readFile(path, 'utf8');
  return parseDesignSystemJson(text);
}

function formatVariants(system: Readonly<DesignSystemIR>): string {
  const entries = Object.entries(system.variants ?? {});
  return entries.length === 0 ? 'none' : entries.map(([name, axis]) => `${name}=${axis.default} [${Object.keys(axis.options).join(',')}]`).join('; ');
}


export interface DesignSystemLockCommandOptions {
  out?: string;
  /** Development/baseline-only local private-key path. Enterprise policy can forbid it. */
  signingKey?: string;
  signer?: string;
  /** Provider-backed signer for HSM/KMS/Vault/PKCS#11/remote custody. */
  signingProvider?: GovernanceSigningProvider;
  /** Required only when bootstrapping provider signing without an existing designSystemSecurity trust root. */
  signingPublicKey?: string;
}

export async function lockDesignSystemCommand(root: string, options: DesignSystemLockCommandOptions = {}): Promise<void> {
  const config = await loadConfig(resolve(root));
  if ((options.signingKey && !options.signer) || (!options.signingKey && options.signer)) throw new Error('VX design:lock requires --signing-key and --signer together for local-key signing.');
  if (options.signingProvider && (options.signingKey || options.signer)) throw new Error('VX_DESIGN_SIGNING_AMBIGUOUS: Choose either a managed signing provider or --signing-key/--signer, never both.');
  const signingMode = options.signingProvider ? 'provider' : options.signingKey ? 'local-key' : 'unsigned';
  assertDesignSystemSigningMode(config.designSystemSecurity, signingMode);
  if (config.designSystemSecurity?.frozenLockfile === true) throw new Error('VX_DESIGN_LOCK_FROZEN: design:lock cannot mutate a frozen design-system lockfile.');
  const loaded = await loadConfiguredGovernedDesignSource(config, { cacheMode: 'bypass' });
  const { result, source, sourceId, configuredFormat, sourceKind } = loaded;
  const payload = createDesignSystemAttestation({ sourcePath: sourceId, source, result });
  const signingKey = options.signingKey ? await readSigningKey(options.signingKey) : undefined;
  const attestation = options.signingProvider
    ? await signDesignSystemAttestationWithProvider(payload, options.signingProvider)
    : signingKey && options.signer
      ? signDesignSystemAttestation(payload, { signer: options.signer, privateKey: signingKey })
      : payload;
  const lockfile = createDesignSystemLockfile([{ path: sourceId, configuredFormat, attestation }]);
  const bootstrapSigner = options.signingProvider?.signer ?? options.signer;
  const bootstrapPublicKey = options.signingProvider
    ? options.signingPublicKey
    : signingKey ? createPublicKey(signingKey).export({ type: 'spki', format: 'pem' }).toString() : undefined;
  if (!config.designSystemSecurity && options.signingProvider && !bootstrapPublicKey) throw new Error('VX_DESIGN_PROVIDER_BOOTSTRAP_KEY_REQUIRED: Provider-backed bootstrap signing requires signingPublicKey so VX can verify the candidate before writing the lock.');
  const bootstrapVerificationPolicy = !config.designSystemSecurity && bootstrapSigner && bootstrapPublicKey
    ? { requireSignatures: true as const, allowedSigners: [bootstrapSigner], publicKeys: { [bootstrapSigner]: bootstrapPublicKey } }
    : undefined;
  verifyDesignSystemLockCandidate({ root: config.root, sourcePath: sourceId, configuredFormat, sourceKind, source, result, candidateLockfile: lockfile, ...(config.designSystemSecurity ? { policy: config.designSystemSecurity } : bootstrapVerificationPolicy ? { policy: bootstrapVerificationPolicy } : {}), ...(sourceKind === 'remote' ? { remote: true } : {}) });
  const relative = options.out ?? config.designSystemSecurity?.lockfile ?? DEFAULT_DESIGN_SYSTEM_LOCKFILE;
  const path = writeDesignSystemLockfile(config.root, lockfile, relative);
  console.log(pc.green(`VX design-system lockfile written: ${path}`));
  console.log(`identity: ${result.system.name}@${result.system.version}`);
  console.log(`source-integrity: ${payload.sourceIntegrity}`);
  console.log(`revision: ${payload.revision}`);
  console.log(`signature: ${options.signingProvider ? `ed25519/${options.signingProvider.signer} (managed${options.signingProvider.keyId ? `:${options.signingProvider.keyId}` : ''})` : options.signingKey && options.signer ? `ed25519/${options.signer} (local-key)` : 'none'}`);
}

export async function verifyDesignSystemSupplyChainCommand(root: string): Promise<void> {
  const config = await loadConfig(resolve(root));
  const loaded = await loadConfiguredGovernedDesignSource(config, { cacheMode: 'verify' });
  const { result, source, sourceId, configuredFormat, sourceKind } = loaded;
  const policy = { ...(config.designSystemSecurity ?? {}), requireLockfile: true };
  const verification = verifyDesignSystemSupplyChain({ root: config.root, sourcePath: sourceId, configuredFormat, sourceKind, source, result, policy, ...(sourceKind === 'remote' ? { remote: true } : {}) });
  console.log(pc.green(`VX design-system supply chain verified for '${result.system.name}@${result.system.version}'.`));
  console.log(`locked: ${verification.locked ? 'yes' : 'no'}`);
  console.log(`signed: ${verification.signed ? `yes (${verification.signer})` : 'no'}`);
  console.log(`source-integrity: ${verification.attestation.sourceIntegrity}`);
  console.log(`revision: ${verification.attestation.revision}`);
}

async function readSigningKey(file: string): Promise<string> {
  const path = resolve(file);
  const metadata = await lstat(path);
  if (metadata.isSymbolicLink() || !metadata.isFile()) throw new TypeError('VX design-system signing key must be a regular non-symlink file.');
  if (metadata.size > 64 * 1024) throw new TypeError('VX design-system signing key exceeds 64 KiB.');
  return readFile(path, 'utf8');
}



interface GovernedDesignSource {
  result: DesignSystemProviderResult;
  source: string;
  sourceId: string;
  configuredFormat: DesignSystemProviderConfigFormat;
  sourceKind: Exclude<DesignSystemSourceKind, 'inline'>;
  remote?: RemoteDesignSystemAcquisition;
}

async function loadConfiguredGovernedDesignSource(config: VXConfig, options: { cacheMode?: DesignSystemImportCacheMode } = {}): Promise<GovernedDesignSource> {
  if (config.designSystemProvider) {
    const loaded = await loadDesignSystemProviderWithSource(config.root, config.designSystemProvider, config.designSystemSecurity, { verifySupplyChain: false, ...(options.cacheMode ? { cacheMode: options.cacheMode } : {}) });
    return Object.freeze({ ...loaded, configuredFormat: config.designSystemProvider.format, sourceKind: loaded.remote ? 'remote' as const : 'file' as const });
  }
  if (config.designSystem) throw new Error('VX_DESIGN_INLINE_UNATTESTABLE: Inline designSystem objects cannot be locked or verified as external supply-chain inputs. Use designSystemProvider or a governed plugin publication.');
  const context = await runIntegrations(config, { pluginCacheMode: options.cacheMode ?? 'normal' });
  try {
    if (context.designSystems.length === 0) throw new Error('VX design command requires exactly one design-system source. No provider or plugin publication was found.');
    if (context.designSystems.length > 1) throw new Error('VX_DESIGN_SYSTEM_SOURCE_CONFLICT: More than one plugin design-system publication is active.');
    const loaded = materializePluginDesignSystemPublication(context.designSystems[0]!);
    return Object.freeze({ ...loaded, configuredFormat: 'vx-ir' as const, sourceKind: 'plugin' as const });
  } finally {
    await context.runHook('close', { root: config.root }).catch(() => undefined);
  }
}

export async function auditDesignSystemSupplyChainCommand(root: string): Promise<void> {
  const config = await loadConfig(resolve(root));
  const loaded = await loadConfiguredGovernedDesignSource(config, { cacheMode: 'verify' });
  const { result, source, sourceId, configuredFormat, sourceKind } = loaded;
  const policy = { ...(config.designSystemSecurity ?? {}), lockfile: config.designSystemSecurity?.lockfile ?? DEFAULT_DESIGN_SYSTEM_LOCKFILE };
  const verification = verifyDesignSystemSupplyChain({ root: config.root, sourcePath: sourceId, configuredFormat, sourceKind, source, result, policy, ...(sourceKind === 'remote' ? { remote: true } : {}) });
  const audit = createDesignSystemSecurityAudit({ verification, ...(config.designSystemSecurity ? { policy: config.designSystemSecurity } : {}), warnings: result.warnings });
  console.log(`design-system: ${audit.identity}`);
  console.log(`provider: ${audit.provider} (${audit.format}, pipeline v${audit.pipelineVersion})`);
  console.log(`locked: ${audit.locked ? 'yes' : 'no'}`);
  console.log(`signed: ${audit.signed ? `yes (${audit.signer})` : 'no'}`);
  console.log(`source-integrity: ${audit.sourceIntegrity}`);
  console.log(`revision: ${audit.revision}`);
  if (loaded.remote) {
    console.log(`remote: host=${loaded.remote.host}, cache=${loaded.remote.fromCache ? 'hit' : 'miss'}, offline=${loaded.remote.offline ? 'yes' : 'no'}`);
    console.log(`remote-fingerprint: ${loaded.remote.requestFingerprint}`);
  }
  console.log(`source-kind: ${sourceKind}`);
  console.log(`policy: lock=${audit.policy.requireLockfile ? 'required' : 'optional'}, frozen=${audit.policy.frozenLockfile ? 'yes' : 'no'}, signatures=${audit.policy.requireSignatures ? 'required' : 'optional'}, managed-signing=${audit.policy.managedSigningRequired ? 'required' : 'optional'}, import-cache=${audit.policy.cacheImports ? 'enabled' : 'disabled'}`);
  for (const warning of audit.warnings) console.log(pc.yellow(`warning: ${warning}`));
}
