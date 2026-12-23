import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const APPLICATION_DEPENDENCY_SECTIONS = Object.freeze(['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']);

export function loadOfficialExternalFrameworkDependencyPolicies(root) {
  const repositoryRoot = resolve(root);
  const packagesRoot = join(repositoryRoot, 'packages');
  const policies = [];
  for (const directory of readdirSync(packagesRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()) {
    const manifestPath = join(packagesRoot, directory, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = readJson(manifestPath);
    const metadata = record(manifest.vx)?.optionalLibrary;
    if (!record(metadata) || metadata.kind !== 'external-framework' || metadata.official !== true) continue;
    const isolation = record(metadata.dependencyIsolation) ? metadata.dependencyIsolation : undefined;
    const encapsulated = isolation?.encapsulatedDependencies;
    if (!Array.isArray(encapsulated) || encapsulated.length === 0 || encapsulated.some((name) => typeof name !== 'string')) {
      throw new Error(`VX_EXTERNAL_DEPENDENCY_ISOLATION_METADATA_MISSING: ${manifest.name} must declare vx.optionalLibrary.dependencyIsolation.encapsulatedDependencies.`);
    }
    if (new Set(encapsulated).size !== encapsulated.length) {
      throw new Error(`VX_EXTERNAL_DEPENDENCY_ISOLATION_METADATA_INVALID: ${manifest.name} declares duplicate encapsulated dependencies.`);
    }
    const owned = record(manifest.dependencies) ? manifest.dependencies : {};
    for (const dependency of encapsulated) {
      if (!Object.prototype.hasOwnProperty.call(owned, dependency)) {
        throw new Error(`VX_EXTERNAL_DEPENDENCY_OWNERSHIP_INVALID: ${manifest.name} does not own '${dependency}' in dependencies.`);
      }
    }
    policies.push(Object.freeze({
      integrationPackage: String(manifest.name),
      encapsulatedDependencies: Object.freeze([...encapsulated].sort()),
      manifestPath
    }));
  }
  return Object.freeze(policies.sort((left, right) => left.integrationPackage.localeCompare(right.integrationPackage)));
}

export function validateApplicationDependencyIsolation(manifest, policies) {
  if (!record(manifest)) throw new TypeError('Application package manifest must be an object.');
  const diagnostics = [];
  const direct = dependencyLocations(manifest);
  const policyByIntegration = new Map(policies.map((policy) => [policy.integrationPackage, policy]));
  const selected = [...policyByIntegration.keys()].filter((name) => direct.has(name)).sort();

  if (selected.length > 1) {
    diagnostics.push(diagnostic(
      'VX_EXTERNAL_FRAMEWORK_CONFLICT',
      `Application declares multiple Official External Framework integrations: ${selected.join(', ')}.`,
      'Keep exactly one external-framework integration package.'
    ));
  }

  for (const integration of selected) {
    for (const section of direct.get(integration) ?? []) {
      if (section !== 'dependencies') {
        diagnostics.push(diagnostic(
          'VX_EXTERNAL_INTEGRATION_DEPENDENCY_SECTION_INVALID',
          `Official external-framework integration '${integration}' must be an application dependency, not '${section}'.`,
          `Move '${integration}' to dependencies.`
        ));
      }
    }
  }

  for (const policy of policies) {
    for (const dependency of policy.encapsulatedDependencies) {
      const sections = direct.get(dependency);
      if (!sections) continue;
      diagnostics.push(diagnostic(
        'VX_EXTERNAL_DEPENDENCY_LEAK',
        `Application directly declares technical dependency '${dependency}', which is encapsulated by '${policy.integrationPackage}'.`,
        selected.includes(policy.integrationPackage)
          ? `Remove '${dependency}' from the application manifest; keep only '${policy.integrationPackage}'.`
          : `Remove '${dependency}'. If this application intentionally uses that external framework, Phase 11 creation flows will add only '${policy.integrationPackage}'.`
      ));
    }
  }

  const mode = selected.length === 0 ? 'pure-vx' : selected.length === 1 ? 'external-framework' : 'invalid';
  return Object.freeze({
    mode,
    selectedIntegration: selected.length === 1 ? selected[0] : undefined,
    diagnostics: Object.freeze(diagnostics),
    valid: diagnostics.length === 0
  });
}

export function assertApplicationDependencyIsolation(manifest, policies) {
  const result = validateApplicationDependencyIsolation(manifest, policies);
  if (!result.valid) {
    const error = new Error(result.diagnostics.map((entry) => `[${entry.code}] ${entry.message}`).join('\n'));
    error.name = 'OfficialOptionalLibraryDependencyIsolationError';
    error.diagnostics = result.diagnostics;
    throw error;
  }
  return result;
}

export function verifyWorkspaceDependencyIsolation(root, policies = loadOfficialExternalFrameworkDependencyPolicies(root)) {
  const repositoryRoot = resolve(root);
  const ownerByDependency = new Map();
  for (const policy of policies) for (const dependency of policy.encapsulatedDependencies) ownerByDependency.set(dependency, policy.integrationPackage);
  const violations = [];
  const manifests = [join(repositoryRoot, 'package.json')];
  for (const parent of ['apps', 'packages']) {
    const parentRoot = join(repositoryRoot, parent);
    if (!existsSync(parentRoot)) continue;
    for (const directory of readdirSync(parentRoot, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort()) {
      const path = join(parentRoot, directory, 'package.json');
      if (existsSync(path)) manifests.push(path);
    }
  }
  for (const manifestPath of manifests) {
    const manifest = readJson(manifestPath);
    const packageName = typeof manifest.name === 'string' ? manifest.name : manifestPath;
    const locations = dependencyLocations(manifest);
    for (const [dependency, owner] of ownerByDependency) {
      if (!locations.has(dependency) || packageName === owner) continue;
      violations.push(Object.freeze({ packageName, dependency, owner, sections: Object.freeze([...(locations.get(dependency) ?? [])]) }));
    }
  }
  return Object.freeze(violations);
}

function dependencyLocations(manifest) {
  const locations = new Map();
  for (const section of APPLICATION_DEPENDENCY_SECTIONS) {
    const dependencies = record(manifest[section]) ? manifest[section] : {};
    for (const name of Object.keys(dependencies)) {
      const sections = locations.get(name) ?? [];
      sections.push(section);
      locations.set(name, sections);
    }
  }
  return locations;
}

function diagnostic(code, message, suggestion) {
  return Object.freeze({ code, severity: 'error', message, suggestion });
}

function readJson(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function record(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value) ? value : undefined;
}
