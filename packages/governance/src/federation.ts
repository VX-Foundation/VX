import type { OrganizationRegionalQuorumPolicy } from './types.js';

export interface OrganizationRegionalQuorumResult {
  requiredRegions: number;
  satisfiedRegions: readonly string[];
  regionStatus: Readonly<Record<string, Readonly<{ validSigners: number; threshold: number; satisfied: boolean }>>>;
}

export function evaluateOrganizationRegionalQuorum(
  validSigners: Iterable<string>,
  policy: OrganizationRegionalQuorumPolicy | undefined
): OrganizationRegionalQuorumResult | undefined {
  if (!policy) return undefined;
  const signerSet = new Set(validSigners);
  const status: Record<string, Readonly<{ validSigners: number; threshold: number; satisfied: boolean }>> = Object.create(null) as Record<string, Readonly<{ validSigners: number; threshold: number; satisfied: boolean }>>;
  const satisfiedRegions: string[] = [];
  for (const regionName of Object.keys(policy.regions).sort()) {
    const region = policy.regions[regionName];
    if (!region) continue;
    let valid = 0;
    for (const signer of region.signers) if (signerSet.has(signer)) valid += 1;
    const satisfied = valid >= region.threshold;
    if (satisfied) satisfiedRegions.push(regionName);
    status[regionName] = Object.freeze({ validSigners: valid, threshold: region.threshold, satisfied });
  }
  return Object.freeze({
    requiredRegions: policy.regionThreshold,
    satisfiedRegions: Object.freeze(satisfiedRegions),
    regionStatus: Object.freeze(status)
  });
}

export function assertOrganizationRegionalQuorum(
  validSigners: Iterable<string>,
  policy: OrganizationRegionalQuorumPolicy | undefined,
  code: string,
  label: string
): OrganizationRegionalQuorumResult | undefined {
  const result = evaluateOrganizationRegionalQuorum(validSigners, policy);
  if (result && result.satisfiedRegions.length < result.requiredRegions) {
    throw new Error(`${code}: ${label} satisfied ${result.satisfiedRegions.length} regions; ${result.requiredRegions} required.`);
  }
  return result;
}
