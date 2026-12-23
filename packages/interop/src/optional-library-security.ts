import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { RegisteredOfficialOptionalLibrary } from './optional-library-registry.js';

export const OFFICIAL_OPTIONAL_LIBRARY_SECURITY_SCAN_VERSION = 1 as const;

export type OfficialOptionalLibrarySecurityDiagnosticSeverity = 'error';

export interface OfficialOptionalLibrarySecurityDiagnostic {
  readonly code: string;
  readonly severity: OfficialOptionalLibrarySecurityDiagnosticSeverity;
  readonly message: string;
  readonly packageName: string;
  readonly file?: string;
  readonly suggestion?: string;
}

export class OfficialOptionalLibrarySecurityError extends Error {
  readonly diagnostics: readonly OfficialOptionalLibrarySecurityDiagnostic[];
  constructor(diagnostics: readonly OfficialOptionalLibrarySecurityDiagnostic[]) {
    super(diagnostics.map((entry) => `[${entry.code}] ${entry.message}`).join('\n'));
    this.name = 'OfficialOptionalLibrarySecurityError';
    this.diagnostics = Object.freeze([...diagnostics]);
  }
}

const FORBIDDEN_NODE_IMPORT = /(?:from\s*|import\s*\(|require\s*\()\s*['"](?:node:)?(?:fs(?:\/promises)?|child_process|process|worker_threads|vm|module|net|tls|http|https|dgram|dns)['"]/;
const FORBIDDEN_HOST_REFERENCE = /\b(?:process\.env|process\.(?:cwd|chdir|exit|kill|binding)|globalThis\.process|eval\s*\(|new\s+Function\s*\(|Function\s*\()/;
const FORBIDDEN_VX_INTERNAL_IMPORT = /['"]@vx-foundation\/(?:compiler|bundler|core|server|runtime|dev-server|tooling|plugins)(?:\/[^'"]*)?['"]/;
const FORBIDDEN_NETWORK_REFERENCE = /\b(?:fetch\s*\(|XMLHttpRequest\b|WebSocket\s*\()/;

/**
 * Runtime defense-in-depth for installed Official Optional Libraries.
 *
 * It verifies package-owned JavaScript only. Third-party framework/toolchain
 * dependencies remain under the package manager's own integrity/trust model.
 */
export function assertInstalledExternalFrameworkPackageSecurity(
  library: RegisteredOfficialOptionalLibrary,
  options: { readonly maxFiles?: number; readonly maxBytes?: number } = {}
): void {
  if (library.kind !== 'external-framework') return;
  const security = library.metadata.adapter?.security;
  if (!security || security.profile !== 'restricted-v1' || security.policyVersion !== 1 || security.privilegedHostCapabilities.length !== 0) {
    throw new OfficialOptionalLibrarySecurityError([
      diagnostic('VX_OPTIONAL_LIBRARY_SECURITY_METADATA_INVALID', library, 'Installed external-framework library does not satisfy the restricted-v1 security metadata contract.')
    ]);
  }
  if (!library.manifestPath) {
    throw new OfficialOptionalLibrarySecurityError([
      diagnostic('VX_OPTIONAL_LIBRARY_SECURITY_ROOT_INVALID', library, 'Installed external-framework library has no canonical manifest path for security verification.')
    ]);
  }
  const root = realpathSync(dirname(library.manifestPath));
  const dist = join(root, 'dist');
  if (!existsSync(dist) || !statSync(dist).isDirectory()) {
    throw new OfficialOptionalLibrarySecurityError([
      diagnostic('VX_OPTIONAL_LIBRARY_SECURITY_RUNTIME_MISSING', library, `Installed external-framework library '${library.id}' does not contain a regular dist directory.`)
    ]);
  }

  const maxFiles = options.maxFiles ?? 256;
  const maxBytes = options.maxBytes ?? 16 * 1024 * 1024;
  let files = 0;
  let bytes = 0;
  const diagnostics: OfficialOptionalLibrarySecurityDiagnostic[] = [];

  const visit = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      const stats = lstatSync(path);
      if (stats.isSymbolicLink()) {
        diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_RUNTIME_SYMLINK_DENIED', library, `Package-owned runtime path '${relativePath(root, path)}' is a symbolic link.`, relativePath(root, path), 'Publish regular package-local runtime files only.'));
        continue;
      }
      if (entry.isDirectory()) { visit(path); continue; }
      if (!entry.isFile() || !/\.(?:m?js|cjs)$/.test(entry.name)) continue;
      files += 1;
      bytes += stats.size;
      if (files > maxFiles || bytes > maxBytes) {
        diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_SECURITY_BUDGET_EXCEEDED', library, `Package-owned runtime exceeds the security scan budget (${maxFiles} files / ${maxBytes} bytes).`));
        return;
      }
      const source = readFileSync(path, 'utf8');
      const file = relativePath(root, path);
      if (FORBIDDEN_NODE_IMPORT.test(source)) diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_PRIVILEGED_MODULE_DENIED', library, `Package-owned runtime '${file}' imports a privileged Node host module.`, file));
      if (FORBIDDEN_HOST_REFERENCE.test(source)) diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_PRIVILEGED_HOST_ACCESS_DENIED', library, `Package-owned runtime '${file}' directly references process/environment or dynamic-code host primitives.`, file));
      if (FORBIDDEN_VX_INTERNAL_IMPORT.test(source)) diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_COMPILER_INTERNAL_ACCESS_DENIED', library, `Package-owned runtime '${file}' imports VX host/compiler internals outside the adapter ABI.`, file));
      if (FORBIDDEN_NETWORK_REFERENCE.test(source)) diagnostics.push(diagnostic('VX_OPTIONAL_LIBRARY_NETWORK_ACCESS_DENIED', library, `Package-owned runtime '${file}' directly requests network access outside the restricted adapter contract.`, file));
    }
  };
  visit(dist);
  if (diagnostics.length) throw new OfficialOptionalLibrarySecurityError(Object.freeze(diagnostics));
}

function relativePath(root: string, path: string): string {
  const normalizedRoot = root.replaceAll('\\', '/').replace(/\/$/, '');
  const normalizedPath = realpathOrSelf(path).replaceAll('\\', '/');
  return normalizedPath.startsWith(`${normalizedRoot}/`) ? normalizedPath.slice(normalizedRoot.length + 1) : normalizedPath;
}

function realpathOrSelf(path: string): string {
  try { return realpathSync(path); } catch { return path; }
}

function diagnostic(
  code: string,
  library: RegisteredOfficialOptionalLibrary,
  message: string,
  file?: string,
  suggestion?: string
): OfficialOptionalLibrarySecurityDiagnostic {
  return Object.freeze({ code, severity: 'error', message, packageName: library.packageName, ...(file ? { file } : {}), ...(suggestion ? { suggestion } : {}) });
}
