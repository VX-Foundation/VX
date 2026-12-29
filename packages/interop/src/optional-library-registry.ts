import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION, EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION, type ExternalAdapterPrivilegedHostCapability } from './adapter.js';

export const OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION = 1 as const;
export const OFFICIAL_OPTIONAL_LIBRARY_AUTHORITY = 'vx-foundation' as const;

export type OfficialOptionalLibraryKind = 'capability' | 'external-framework';
export type OfficialOptionalLibraryDiagnosticSeverity = 'error' | 'warning' | 'info';

export interface OfficialOptionalLibraryCompatibility {
  readonly minVXVersion: string;
  readonly maxVXVersionExclusive: string;
}

export interface OfficialOptionalLibraryDependencyIsolationMetadata {
  /** Technical packages owned by this optional library and forbidden as direct application dependencies. */
  readonly encapsulatedDependencies: readonly string[];
}

export type OfficialOptionalLibrarySecurityProfile = 'restricted-v1';

export interface OfficialOptionalLibrarySecurityMetadata {
  readonly policyVersion: typeof EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION;
  readonly profile: OfficialOptionalLibrarySecurityProfile;
  /** restricted-v1 intentionally grants no privileged host capability. */
  readonly privilegedHostCapabilities: readonly ExternalAdapterPrivilegedHostCapability[];
}

export interface OfficialOptionalLibraryAdapterMetadata {
  readonly abiVersion: typeof EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION;
  readonly entrypoint: string;
  /** Source extensions exclusively owned by this adapter. Used for fail-closed compiler routing without executing package code. */
  readonly extensions?: readonly string[];
  readonly security: OfficialOptionalLibrarySecurityMetadata;
}

export interface OfficialOptionalLibraryMetadata {
  readonly schemaVersion: typeof OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION;
  readonly authority: typeof OFFICIAL_OPTIONAL_LIBRARY_AUTHORITY;
  readonly official: true;
  readonly id: string;
  readonly kind: OfficialOptionalLibraryKind;
  readonly compatibility: OfficialOptionalLibraryCompatibility;
  readonly adapter?: OfficialOptionalLibraryAdapterMetadata;
  readonly dependencyIsolation?: OfficialOptionalLibraryDependencyIsolationMetadata;
}

export interface OfficialOptionalLibraryDiagnostic {
  readonly code: string;
  readonly severity: OfficialOptionalLibraryDiagnosticSeverity;
  readonly message: string;
  readonly suggestion?: string;
  readonly packageName?: string;
  readonly manifestPath?: string;
}

export interface OfficialOptionalLibraryPackageManifest {
  readonly name: string;
  readonly version: string;
  readonly exports?: unknown;
  readonly vx?: {
    readonly optionalLibrary?: OfficialOptionalLibraryMetadata;
  };
}

export interface RegisteredOfficialOptionalLibrary {
  readonly id: string;
  readonly packageName: string;
  readonly packageVersion: string;
  readonly kind: OfficialOptionalLibraryKind;
  readonly metadata: OfficialOptionalLibraryMetadata;
  readonly manifestPath?: string;
}

export interface DiscoverOfficialOptionalLibrariesOptions {
  readonly root: string;
  readonly hostVXVersion: string;
  readonly dependencySections?: readonly ('dependencies' | 'devDependencies' | 'optionalDependencies')[];
}

export class OfficialOptionalLibraryRegistryError extends Error {
  readonly diagnostics: readonly OfficialOptionalLibraryDiagnostic[];

  constructor(diagnostics: readonly OfficialOptionalLibraryDiagnostic[]) {
    super(diagnostics.map((entry) => `[${entry.code}] ${entry.message}`).join('\n'));
    this.name = 'OfficialOptionalLibraryRegistryError';
    this.diagnostics = Object.freeze([...diagnostics]);
  }
}

export class OfficialOptionalLibraryRegistry {
  readonly hostVXVersion: string;
  readonly #libraries = new Map<string, RegisteredOfficialOptionalLibrary>();

  constructor(hostVXVersion: string) {
    if (!parseSemver(hostVXVersion)) {
      throw new OfficialOptionalLibraryRegistryError([
        diagnostic('VX_OPTIONAL_LIBRARY_HOST_VERSION_INVALID', 'error', `VX host version '${String(hostVXVersion)}' is not a valid semantic version.`)
      ]);
    }
    this.hostVXVersion = hostVXVersion;
  }

  registerPackageManifest(
    manifest: unknown,
    options: { readonly manifestPath?: string } = {}
  ): RegisteredOfficialOptionalLibrary {
    const diagnostics = validateOfficialOptionalLibraryPackageManifest(manifest, this.hostVXVersion, options);
    if (diagnostics.some((entry) => entry.severity === 'error')) {
      throw new OfficialOptionalLibraryRegistryError(diagnostics);
    }
    const recordManifest = manifest as Record<string, unknown>;
    const metadata = ((recordManifest['vx'] as Record<string, unknown>)['optionalLibrary']) as OfficialOptionalLibraryMetadata;
    const packageName = recordManifest['name'] as string;
    const packageVersion = recordManifest['version'] as string;
    if (this.#libraries.has(metadata.id)) {
      throw new OfficialOptionalLibraryRegistryError([
        diagnostic(
          'VX_OPTIONAL_LIBRARY_DUPLICATE',
          'error',
          `Official Optional Library '${metadata.id}' is already registered.`,
          'Keep only one installed package instance for each Official Optional Library identity.',
          packageName,
          options.manifestPath
        )
      ]);
    }
    const descriptor = freezeDescriptor({
      id: metadata.id,
      packageName,
      packageVersion,
      kind: metadata.kind,
      metadata: freezeMetadata(metadata),
      ...(options.manifestPath ? { manifestPath: options.manifestPath } : {})
    });
    this.#libraries.set(metadata.id, descriptor);
    return descriptor;
  }

  has(id: string): boolean {
    return this.#libraries.has(id);
  }

  get(id: string): RegisteredOfficialOptionalLibrary | undefined {
    return this.#libraries.get(id);
  }

  list(): readonly RegisteredOfficialOptionalLibrary[] {
    return Object.freeze([...this.#libraries.values()].sort((left, right) => left.id.localeCompare(right.id)));
  }
}

export function hasOfficialOptionalLibraryMetadata(manifest: unknown): boolean {
  if (!record(manifest)) return false;
  const vx = manifest['vx'];
  return record(vx) && Object.prototype.hasOwnProperty.call(vx, 'optionalLibrary');
}

export function validateOfficialOptionalLibraryPackageManifest(
  manifest: unknown,
  hostVXVersion: string,
  options: { readonly manifestPath?: string } = {}
): readonly OfficialOptionalLibraryDiagnostic[] {
  const diagnostics: OfficialOptionalLibraryDiagnostic[] = [];
  if (!record(manifest)) {
    return Object.freeze([diagnostic('VX_OPTIONAL_LIBRARY_MANIFEST_INVALID', 'error', 'Optional library package manifest must be a JSON object.', undefined, undefined, options.manifestPath)]);
  }

  const packageName = string(manifest['name']);
  const packageVersion = string(manifest['version']);
  if (!packageName || !validPackageName(packageName)) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_IDENTITY_INVALID', 'error', `Package name '${String(manifest['name'])}' is invalid.`, undefined, packageName, options.manifestPath));
  }
  if (!packageVersion || !parseSemver(packageVersion)) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_PACKAGE_VERSION_INVALID', 'error', `Package '${packageName ?? '<unknown>'}' has invalid version '${String(manifest['version'])}'.`, undefined, packageName, options.manifestPath));
  }
  if (!parseSemver(hostVXVersion)) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_HOST_VERSION_INVALID', 'error', `VX host version '${hostVXVersion}' is not a valid semantic version.`, undefined, packageName, options.manifestPath));
  }

  const vx = manifest['vx'];
  const metadata = record(vx) ? vx['optionalLibrary'] : undefined;
  if (!record(metadata)) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_METADATA_MISSING',
      'error',
      `Package '${packageName ?? '<unknown>'}' does not declare vx.optionalLibrary metadata.`,
      'Only packages with explicit Official Optional Library metadata can be registered.',
      packageName,
      options.manifestPath
    ));
    return Object.freeze(diagnostics);
  }

  if (metadata['schemaVersion'] !== OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_METADATA_SCHEMA_UNSUPPORTED',
      'error',
      `Package '${packageName ?? '<unknown>'}' declares optional-library metadata schema '${String(metadata['schemaVersion'])}', but VX supports schema ${OFFICIAL_OPTIONAL_LIBRARY_METADATA_SCHEMA_VERSION}.`,
      undefined,
      packageName,
      options.manifestPath
    ));
  }
  if (metadata['authority'] !== OFFICIAL_OPTIONAL_LIBRARY_AUTHORITY || metadata['official'] !== true) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_AUTHORITY_INVALID',
      'error',
      `Package '${packageName ?? '<unknown>'}' does not satisfy the Official Optional Library metadata authority contract.`,
      undefined,
      packageName,
      options.manifestPath
    ));
  }

  const metadataId = string(metadata['id']);
  if (!metadataId || !metadataId.startsWith('@vx-foundation/') || metadataId !== packageName) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_IDENTITY_MISMATCH',
      'error',
      `Optional library id '${String(metadata['id'])}' must exactly match its installed @vx-foundation package name '${packageName ?? '<unknown>'}'.`,
      undefined,
      packageName,
      options.manifestPath
    ));
  }

  const kind = metadata['kind'];
  if (kind !== 'capability' && kind !== 'external-framework') {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_KIND_INVALID', 'error', `Package '${packageName ?? '<unknown>'}' declares unknown optional-library kind '${String(kind)}'.`, undefined, packageName, options.manifestPath));
  }

  validateCompatibility(metadata['compatibility'], hostVXVersion, packageName, options.manifestPath, diagnostics);
  validateDependencyIsolationMetadata(metadata['dependencyIsolation'], manifest['dependencies'], packageName, options.manifestPath, diagnostics);

  const adapter = metadata['adapter'];
  if (kind === 'external-framework') {
    validateExternalAdapterMetadata(adapter, manifest['exports'], packageName, options.manifestPath, diagnostics);
  } else if (adapter !== undefined) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_ADAPTER_METADATA_INVALID',
      'error',
      `Capability library '${packageName ?? '<unknown>'}' must not declare an external-framework adapter entrypoint.`,
      undefined,
      packageName,
      options.manifestPath
    ));
  }

  return Object.freeze(diagnostics);
}

export function discoverInstalledOfficialOptionalLibraries(
  options: DiscoverOfficialOptionalLibrariesOptions
): OfficialOptionalLibraryRegistry {
  const root = realDirectory(options.root);
  const registry = new OfficialOptionalLibraryRegistry(options.hostVXVersion);
  const projectManifestPath = join(root, 'package.json');
  if (!existsSync(projectManifestPath)) return registry;
  const projectManifest = readJsonObject(projectManifestPath);
  const sections = options.dependencySections ?? ['dependencies', 'devDependencies', 'optionalDependencies'];
  const dependencyNames = directDependencyNames(projectManifest, sections);

  for (const packageName of dependencyNames) {
    if (!packageName.startsWith('@vx-foundation/')) continue;
    const packageRoot = locateInstalledPackageRoot(root, packageName);
    if (!packageRoot) continue;
    const manifestPath = join(packageRoot, 'package.json');
    const manifest = readJsonObject(manifestPath);
    if (!hasOfficialOptionalLibraryMetadata(manifest)) continue;
    registry.registerPackageManifest(manifest, { manifestPath });
  }
  return registry;
}

export function loadInstalledOfficialOptionalLibrary(
  root: string,
  packageName: string,
  hostVXVersion: string
): RegisteredOfficialOptionalLibrary {
  if (!validPackageName(packageName) || !packageName.startsWith('@vx-foundation/')) {
    throw new OfficialOptionalLibraryRegistryError([
      diagnostic('VX_OPTIONAL_LIBRARY_IDENTITY_INVALID', 'error', `Official Optional Library package name '${packageName}' is invalid.`)
    ]);
  }
  const projectRoot = realDirectory(root);
  const packageRoot = locateInstalledPackageRoot(projectRoot, packageName);
  if (!packageRoot) {
    throw new OfficialOptionalLibraryRegistryError([
      diagnostic(
        'VX_OPTIONAL_LIBRARY_NOT_INSTALLED',
        'error',
        `Official Optional Library '${packageName}' is not installed for project '${projectRoot}'.`,
        `Install '${packageName}' explicitly before enabling it.`,
        packageName
      )
    ]);
  }
  const manifestPath = join(packageRoot, 'package.json');
  const registry = new OfficialOptionalLibraryRegistry(hostVXVersion);
  return registry.registerPackageManifest(readJsonObject(manifestPath), { manifestPath });
}

function validateCompatibility(
  value: unknown,
  hostVXVersion: string,
  packageName: string | undefined,
  manifestPath: string | undefined,
  diagnostics: OfficialOptionalLibraryDiagnostic[]
): void {
  if (!record(value)) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_COMPATIBILITY_INVALID', 'error', `Package '${packageName ?? '<unknown>'}' must declare a VX compatibility window.`, undefined, packageName, manifestPath));
    return;
  }
  const min = string(value['minVXVersion']);
  const max = string(value['maxVXVersionExclusive']);
  const minVersion = min ? parseSemver(min) : undefined;
  const maxVersion = max ? parseSemver(max) : undefined;
  if (!minVersion || !maxVersion || compareSemver(minVersion, maxVersion) >= 0) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_COMPATIBILITY_INVALID', 'error', `Package '${packageName ?? '<unknown>'}' declares an invalid VX compatibility window.`, undefined, packageName, manifestPath));
    return;
  }
  // A compatibility window names release lines, so a prerelease host (0.4.0-next.1) is judged
  // by the release it leads to: it belongs to the 0.4 line and is outside a window that ends at 0.4.0.
  const parsedHost = parseSemver(hostVXVersion);
  const host = parsedHost ? { ...parsedHost, prerelease: [] } : undefined;
  if (host && (compareSemver(host, minVersion) < 0 || compareSemver(host, maxVersion) >= 0)) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_VERSION_INCOMPATIBLE',
      'error',
      `Package '${packageName ?? '<unknown>'}' supports VX >=${min} and <${max}, but the active VX version is ${hostVXVersion}.`,
      'Install an optional-library release compatible with the active VX release line.',
      packageName,
      manifestPath
    ));
  }
}


function validateDependencyIsolationMetadata(
  value: unknown,
  packageDependencies: unknown,
  packageName: string | undefined,
  manifestPath: string | undefined,
  diagnostics: OfficialOptionalLibraryDiagnostic[]
): void {
  if (value === undefined) return;
  if (!record(value)) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_DEPENDENCY_ISOLATION_INVALID', 'error', `Package '${packageName ?? '<unknown>'}' declares invalid dependency-isolation metadata.`, undefined, packageName, manifestPath));
    return;
  }
  const encapsulated = value['encapsulatedDependencies'];
  if (!Array.isArray(encapsulated) || encapsulated.length === 0 || encapsulated.some((name) => typeof name !== 'string' || !validPackageName(name) || name.startsWith('@vx-foundation/')) || new Set(encapsulated).size !== encapsulated.length) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_DEPENDENCY_ISOLATION_INVALID', 'error', `Package '${packageName ?? '<unknown>'}' must declare a non-empty unique list of non-VX encapsulatedDependencies.`, undefined, packageName, manifestPath));
    return;
  }
  const dependencies = record(packageDependencies) ? packageDependencies : {};
  for (const dependency of encapsulated) {
    if (!Object.prototype.hasOwnProperty.call(dependencies, dependency)) {
      diagnostics.push(diagnostic(
        'VX_OPTIONAL_LIBRARY_DEPENDENCY_OWNERSHIP_INVALID',
        'error',
        `Package '${packageName ?? '<unknown>'}' claims encapsulated dependency '${dependency}' but does not own it in dependencies.`,
        `Move '${dependency}' into the optional library dependencies or remove it from dependencyIsolation.encapsulatedDependencies.`,
        packageName,
        manifestPath
      ));
    }
  }
}

function validateExternalAdapterMetadata(
  value: unknown,
  exportsValue: unknown,
  packageName: string | undefined,
  manifestPath: string | undefined,
  diagnostics: OfficialOptionalLibraryDiagnostic[]
): void {
  if (!record(value)) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_ADAPTER_METADATA_INVALID', 'error', `External-framework library '${packageName ?? '<unknown>'}' must declare adapter metadata.`, undefined, packageName, manifestPath));
    return;
  }
  if (value['abiVersion'] !== EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_ADAPTER_ABI_MISMATCH',
      'error',
      `External-framework library '${packageName ?? '<unknown>'}' declares adapter ABI '${String(value['abiVersion'])}', but VX requires ABI ${EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION}.`,
      undefined,
      packageName,
      manifestPath
    ));
  }
  validateExternalAdapterSecurityMetadata(value['security'], packageName, manifestPath, diagnostics);
  const extensions = value['extensions'];
  if (extensions !== undefined && (!Array.isArray(extensions) || extensions.length === 0 || extensions.some((extension) => !validAdapterExtension(extension)) || new Set(extensions).size !== extensions.length || extensions.includes('.vx'))) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_ADAPTER_EXTENSIONS_INVALID',
      'error',
      `External-framework library '${packageName ?? '<unknown>'}' must declare a non-empty, unique list of lowercase source extensions and may not claim '.vx'.`,
      undefined,
      packageName,
      manifestPath
    ));
  }
  const entrypoint = string(value['entrypoint']);
  if (!entrypoint || !validExportSubpath(entrypoint)) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_ADAPTER_METADATA_INVALID', 'error', `External-framework library '${packageName ?? '<unknown>'}' declares unsafe adapter entrypoint '${String(value['entrypoint'])}'.`, undefined, packageName, manifestPath));
    return;
  }
  if (!exportsSubpath(exportsValue, entrypoint)) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_ADAPTER_EXPORT_MISSING',
      'error',
      `External-framework library '${packageName ?? '<unknown>'}' metadata points to '${entrypoint}', but package.json does not export that subpath.`,
      undefined,
      packageName,
      manifestPath
    ));
  }
  for (const subpath of new Set([entrypoint, './client', './server', './vite'])) {
    validatePackageLocalExportTarget(exportsValue, subpath, packageName, manifestPath, diagnostics);
  }
}

function validateExternalAdapterSecurityMetadata(
  value: unknown,
  packageName: string | undefined,
  manifestPath: string | undefined,
  diagnostics: OfficialOptionalLibraryDiagnostic[]
): void {
  if (!record(value) || value['policyVersion'] !== EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION || value['profile'] !== 'restricted-v1') {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_SECURITY_METADATA_INVALID',
      'error',
      `External-framework library '${packageName ?? '<unknown>'}' must declare adapter.security policyVersion ${EXTERNAL_ADAPTER_SECURITY_POLICY_VERSION} with profile 'restricted-v1'.`,
      undefined,
      packageName,
      manifestPath
    ));
    return;
  }
  const privileged = value['privilegedHostCapabilities'];
  if (!Array.isArray(privileged) || privileged.length !== 0) {
    diagnostics.push(diagnostic(
      'VX_OPTIONAL_LIBRARY_PRIVILEGED_HOST_ACCESS_DENIED',
      'error',
      `External-framework library '${packageName ?? '<unknown>'}' requests privileged host capabilities. restricted-v1 grants none.`,
      'Remove filesystem, process, environment, child-process, network, and compiler-internal host access from the adapter contract.',
      packageName,
      manifestPath
    ));
  }
}

function validatePackageLocalExportTarget(
  exportsValue: unknown,
  subpath: string,
  packageName: string | undefined,
  manifestPath: string | undefined,
  diagnostics: OfficialOptionalLibraryDiagnostic[]
): void {
  const targets = exportTargets(exportsValue, subpath);
  if (targets.length === 0) {
    diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_ADAPTER_EXPORT_MISSING', 'error', `External-framework library '${packageName ?? '<unknown>'}' must export '${subpath}'.`, undefined, packageName, manifestPath));
    return;
  }
  for (const target of targets) {
    if (!/^\.\/[A-Za-z0-9._/-]+$/.test(target) || target.includes('..') || target.includes('\\')) {
      diagnostics.push(diagnostic(
        'VX_OPTIONAL_LIBRARY_ENTRYPOINT_ESCAPE',
        'error',
        `External-framework library '${packageName ?? '<unknown>'}' export '${subpath}' targets unsafe path '${target}'.`,
        'All external-framework entrypoints must resolve to package-local files.',
        packageName,
        manifestPath
      ));
    }
  }
}

function directDependencyNames(
  manifest: Record<string, unknown>,
  sections: readonly ('dependencies' | 'devDependencies' | 'optionalDependencies')[]
): readonly string[] {
  const names = new Set<string>();
  for (const section of sections) {
    const value = manifest[section];
    if (!record(value)) continue;
    for (const name of Object.keys(value)) names.add(name);
  }
  return [...names].sort();
}

export function assertOfficialOptionalLibraryResolvedEntrypoint(
  library: RegisteredOfficialOptionalLibrary,
  exportSubpath: string,
  resolvedPath: string
): string {
  if (!library.manifestPath) {
    throw new OfficialOptionalLibraryRegistryError([diagnostic('VX_OPTIONAL_LIBRARY_ENTRYPOINT_CONFINEMENT_INVALID', 'error', `Optional library '${library.id}' has no canonical manifest path for entrypoint confinement.`, undefined, library.packageName)]);
  }
  const packageRoot = realpathSync(dirname(library.manifestPath));
  const canonical = realpathSync(resolvedPath);
  if (!statSync(canonical).isFile() || !pathWithin(canonical, packageRoot)) {
    throw new OfficialOptionalLibraryRegistryError([diagnostic(
      'VX_OPTIONAL_LIBRARY_ENTRYPOINT_ESCAPE',
      'error',
      `Optional library '${library.id}' export '${exportSubpath}' resolved outside its installed package root.`,
      'Reinstall the official optional library and do not replace its exported entrypoints with symlinks or external files.',
      library.packageName,
      library.manifestPath
    )]);
  }
  const manifest = readJsonObject(library.manifestPath);
  if (!exportsSubpath(manifest['exports'], exportSubpath)) {
    throw new OfficialOptionalLibraryRegistryError([diagnostic('VX_OPTIONAL_LIBRARY_ADAPTER_EXPORT_MISSING', 'error', `Optional library '${library.id}' does not export '${exportSubpath}'.`, undefined, library.packageName, library.manifestPath)]);
  }
  return canonical;
}

function pathWithin(path: string, root: string): boolean {
  let normalizedPath = path.replaceAll('\\', '/');
  let normalizedRoot = root.replaceAll('\\', '/');
  if (process.platform === 'win32') {
    normalizedPath = normalizedPath.toLowerCase();
    normalizedRoot = normalizedRoot.toLowerCase();
  }
  const prefix = normalizedRoot.endsWith('/') ? normalizedRoot : `${normalizedRoot}/`;
  return normalizedPath === normalizedRoot || normalizedPath.startsWith(prefix);
}

function locateInstalledPackageRoot(root: string, packageName: string): string | undefined {
  let directory = root;
  for (;;) {
    const candidate = join(directory, 'node_modules', ...packageName.split('/'));
    const manifestPath = join(candidate, 'package.json');
    if (existsSync(manifestPath)) {
      const real = realpathSync(candidate);
      if (!lstatSync(real).isDirectory()) return undefined;
      const manifest = readJsonObject(join(real, 'package.json'));
      return manifest['name'] === packageName ? real : undefined;
    }
    const parent = dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

function realDirectory(path: string): string {
  const absolute = resolve(path);
  if (!existsSync(absolute)) {
    throw new OfficialOptionalLibraryRegistryError([
      diagnostic('VX_OPTIONAL_LIBRARY_PROJECT_ROOT_INVALID', 'error', `Project root '${absolute}' does not exist.`)
    ]);
  }
  const real = realpathSync(absolute);
  if (!statSync(real).isDirectory()) {
    throw new OfficialOptionalLibraryRegistryError([
      diagnostic('VX_OPTIONAL_LIBRARY_PROJECT_ROOT_INVALID', 'error', `Project root '${absolute}' is not a directory.`)
    ]);
  }
  return real;
}

function readJsonObject(path: string): Record<string, unknown> {
  const stats = statSync(path);
  if (!stats.isFile() || stats.size > 1024 * 1024) {
    throw new OfficialOptionalLibraryRegistryError([
      diagnostic('VX_OPTIONAL_LIBRARY_MANIFEST_INVALID', 'error', `Package manifest '${path}' must be a regular JSON file under 1 MiB.`, undefined, undefined, path)
    ]);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause);
    throw new OfficialOptionalLibraryRegistryError([
      diagnostic('VX_OPTIONAL_LIBRARY_MANIFEST_INVALID', 'error', `Package manifest '${path}' is not valid JSON: ${message}`, undefined, undefined, path)
    ]);
  }
  if (!record(parsed)) {
    throw new OfficialOptionalLibraryRegistryError([
      diagnostic('VX_OPTIONAL_LIBRARY_MANIFEST_INVALID', 'error', `Package manifest '${path}' must contain a JSON object.`, undefined, undefined, path)
    ]);
  }
  return parsed;
}

function freezeDescriptor(value: RegisteredOfficialOptionalLibrary): RegisteredOfficialOptionalLibrary {
  return Object.freeze({ ...value });
}

function freezeMetadata(value: OfficialOptionalLibraryMetadata): OfficialOptionalLibraryMetadata {
  return Object.freeze({
    ...value,
    compatibility: Object.freeze({ ...value.compatibility }),
    ...(value.adapter ? { adapter: Object.freeze({ ...value.adapter, ...(value.adapter.extensions ? { extensions: Object.freeze([...value.adapter.extensions]) } : {}), security: Object.freeze({ ...value.adapter.security, privilegedHostCapabilities: Object.freeze([]) }) }) } : {}),
    ...(value.dependencyIsolation ? { dependencyIsolation: Object.freeze({ ...value.dependencyIsolation, encapsulatedDependencies: Object.freeze([...value.dependencyIsolation.encapsulatedDependencies]) }) } : {})
  });
}

function diagnostic(
  code: string,
  severity: OfficialOptionalLibraryDiagnosticSeverity,
  message: string,
  suggestion?: string,
  packageName?: string,
  manifestPath?: string
): OfficialOptionalLibraryDiagnostic {
  return Object.freeze({
    code,
    severity,
    message,
    ...(suggestion ? { suggestion } : {}),
    ...(packageName ? { packageName } : {}),
    ...(manifestPath ? { manifestPath } : {})
  });
}

interface ParsedSemver {
  readonly major: number;
  readonly minor: number;
  readonly patch: number;
  readonly prerelease: readonly (string | number)[];
}

function parseSemver(value: string): ParsedSemver | undefined {
  if (typeof value !== 'string') return undefined;
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value);
  if (!match) return undefined;
  const rawPrerelease = match[4] ? match[4].split('.') : [];
  if (rawPrerelease.some((part) => /^\d+$/.test(part) && !/^(0|[1-9]\d*)$/.test(part))) return undefined;
  const prerelease = rawPrerelease.map((part) => /^(0|[1-9]\d*)$/.test(part) ? Number(part) : part);
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease };
}

function compareSemver(left: ParsedSemver, right: ParsedSemver): number {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (left[key] !== right[key]) return left[key] < right[key] ? -1 : 1;
  }
  if (left.prerelease.length === 0 && right.prerelease.length === 0) return 0;
  if (left.prerelease.length === 0) return 1;
  if (right.prerelease.length === 0) return -1;
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const a = left.prerelease[index];
    const b = right.prerelease[index];
    if (a === undefined) return -1;
    if (b === undefined) return 1;
    if (a === b) continue;
    if (typeof a === 'number' && typeof b === 'number') return a < b ? -1 : 1;
    if (typeof a === 'number') return -1;
    if (typeof b === 'number') return 1;
    return a < b ? -1 : 1;
  }
  return 0;
}

function exportsSubpath(value: unknown, subpath: string): boolean {
  if (subpath === '.') return value !== undefined;
  return record(value) && Object.prototype.hasOwnProperty.call(value, subpath);
}

function exportTargets(exportsValue: unknown, subpath: string): readonly string[] {
  if (!record(exportsValue)) return Object.freeze([]);
  const target = exportsValue[subpath];
  const output: string[] = [];
  const walk = (value: unknown): void => {
    if (typeof value === 'string') { output.push(value); return; }
    if (!record(value)) return;
    for (const nested of Object.values(value)) walk(nested);
  };
  walk(target);
  return Object.freeze(output);
}

function validPackageName(value: string): boolean {
  return /^(?:@[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._-]*|[a-z0-9][a-z0-9._-]*)$/.test(value);
}

function validAdapterExtension(value: unknown): value is string {
  return typeof value === 'string' && /^\.[a-z0-9][a-z0-9._-]*$/.test(value);
}

function validExportSubpath(value: string): boolean {
  if (value === '.') return true;
  if (!value.startsWith('./') || value.includes('\\') || /[\0\r\n]/.test(value)) return false;
  const segments = value.slice(2).split('/');
  return segments.length > 0 && segments.every((segment) => /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(segment));
}

function record(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}
