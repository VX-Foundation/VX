import pc from 'picocolors';
import { loadConfig, runIntegrations } from '@vx-foundation/core';
import { discoverPluginCandidates, officialPluginCatalog } from '@vx-foundation/plugins/registry';

export async function listPluginsCommand(root = process.cwd()): Promise<void> {
  const config = await loadConfig(root);
  const candidates = discoverPluginCandidates(config.root, { references: config.integrations });
  if (candidates.length === 0) {
    console.log(pc.yellow('No VX plugin candidates were discovered.'));
    return;
  }
  for (const candidate of candidates) {
    const manifest = candidate.manifest;
    const flags = [candidate.origin, candidate.availability, candidate.explicit ? 'configured' : undefined].filter(Boolean).join(', ');
    console.log(`${candidate.explicit ? pc.green('●') : pc.dim('○')} ${candidate.moduleSpecifier}${manifest ? ` ${pc.dim(`v${manifest.version}`)}` : ''} ${pc.dim(`[${flags}]`)}`);
  }
}

export async function inspectPluginCommand(name: string, root = process.cwd()): Promise<void> {
  const config = await loadConfig(root);
  const candidate = discoverPluginCandidates(config.root, { references: config.integrations }).find((item) => item.moduleSpecifier === name);
  if (!candidate) throw new Error(`VX plugin '${name}' was not discovered.`);
  console.log(`plugin: ${candidate.moduleSpecifier}`);
  console.log(`origin: ${candidate.origin}`);
  console.log(`availability: ${candidate.availability}`);
  console.log(`configured: ${candidate.explicit ? 'yes' : 'no'}`);
  if (candidate.packageVersion) console.log(`package: ${candidate.packageVersion}`);
  if (candidate.manifest) {
    console.log(`manifest: v${candidate.manifest.manifestVersion}`);
    console.log(`plugin-version: ${candidate.manifest.version}`);
    console.log(`api: ${candidate.manifest.apiVersion}`);
    console.log(`vx: ${candidate.manifest.framework}`);
    console.log(`capabilities: ${candidate.manifest.capabilities.join(',') || 'none'}`);
    console.log(`permissions: ${candidate.manifest.permissions.join(',') || 'none'}`);
    console.log(`requires: ${formatRequires(candidate.manifest.requires)}`);
  } else {
    const official = Object.values(officialPluginCatalog()).find((entry) => entry.module === name);
    if (official) {
      console.log(`catalog-api: ${official.apiVersion}`);
      console.log(`catalog-vx: ${official.framework}`);
      console.log(`description: ${official.description}`);
    }
    console.log('manifest: unavailable without resolving/executing the sandboxed module');
  }
}

export async function verifyPluginsCommand(root = process.cwd()): Promise<void> {
  const config = await loadConfig(root);
  const host = await runIntegrations(config);
  try {
    const security = new Map(host.securitySnapshot().map((record) => [record.name, record] as const));
    const snapshot = host.pluginSnapshot();
    for (const record of snapshot.records) {
      if (record.state !== 'active' || !record.name) continue;
      const securityRecord = security.get(record.name);
      const details = securityRecord
        ? ` execution=${securityRecord.execution} source=${securityRecord.sourceKind ?? 'trusted'} capabilities=${securityRecord.capabilities.join(',') || 'none'} permissions=${securityRecord.permissions.join(',') || 'none'} integrity=${securityRecord.sourceIntegrity ? 'verified' : 'unavailable'}${securityRecord.signer ? ` signer=${securityRecord.signer}` : ''}`
        : '';
      console.log(pc.green(`verified ${record.name}@${record.version ?? '?'} vx=${record.framework ?? '?'}${details}`));
    }
    if (snapshot.activationOrder.length > 0) console.log(pc.dim(`activation-order: ${snapshot.activationOrder.join(' -> ')}`));
    for (const diagnostic of host.diagnostics) {
      console.log(`${diagnostic.severity === 'error' ? pc.red('error') : diagnostic.severity === 'warning' ? pc.yellow('warning') : pc.cyan('info')} [${diagnostic.code}] ${diagnostic.plugin}: ${diagnostic.message}`);
    }
    if (host.diagnostics.some((diagnostic) => diagnostic.severity === 'error')) throw new Error('VX plugin verification failed.');
  } finally {
    await host.runHook('close', { root: config.root });
  }
}

function formatRequires(value: Readonly<Record<string, string>> | undefined): string {
  const entries = Object.entries(value ?? {});
  return entries.length === 0 ? 'none' : entries.map(([name, range]) => `${name}@${range}`).join(',');
}
