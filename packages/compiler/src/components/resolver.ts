import { createRequire } from 'node:module';
/**
 * Security boundary for VX module discovery. Resolution canonicalizes every
 * filesystem target before graph construction and never trusts lexical paths,
 * package manifests, or import text without validation.
 */
import type {
  ComponentModuleIR,
  ComponentProjectResult,
  ExternalComponentDescriptor,
  Diagnostic,
  ImportDeclaration,
  ProgramNode,
  ResolvedComponentImport,
  SourceSpan,
  ViewNode,
  ViewBlockNode
} from '@vx-foundation/types';
import { parse } from '@vx-foundation/language';
import { hashContent } from '@vx-foundation/types';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';

import { verifyFileIntegrity } from '../package/manifest.js';
import { extractComponentContract, findScriptBlock, findViewBlock } from './contract.js';
import { COMPOSITE_WIDGET_SOURCES, WIDGET_REGISTRY } from '../visual/primitives.js';
import { SERVER_MODULE_EXTENSIONS } from './server-module.js';
import { resolveVXPackageImport } from './package-resolver.js';
import { loadTSConfigPathAliases, resolveTypeScriptPathAlias, type TypeScriptPathAlias } from '../typecheck/tsconfig-loader.js';
import { discoverExternalFrameworkSourceOwnership } from './external-source-ownership.js';
import {
  externalFrameworkImportDiagnostic,
  externalSourceOwnedBy,
  type ExternalFrameworkDiagnosticHint,
  type ExternalFrameworkSourceOwnership
} from './external-source-contract.js';

/** The version of the framework that is running: every VX package of a release has the same version. */
const HOST_VX_VERSION = (createRequire(import.meta.url)('../../package.json') as { version: string }).version;

export interface ResolveComponentProjectOptions {
  rootDir: string;
  frameworkVersion?: string;
  maxModules?: number;
  maxDepth?: number;
  maxFileBytes?: number;
  /** Product-level hints used only to enrich external-framework diagnostics. */
  externalFrameworkDiagnosticHints?: readonly ExternalFrameworkDiagnosticHint[];
  /**
   * What was read from disk, kept for the next entries of the same run. A component used by many
   * pages is otherwise read and resolved once per page. Only for runs during which the source files
   * do not change (a build, `vx check`); never for the dev server.
   */
  sourceCache?: ComponentSourceCache;
}

export interface ComponentSourceCache {
  /** Source text by real file path. */
  readonly sources: Map<string, string>;
  /** Real path by the path an import resolved to. */
  readonly realPaths: Map<string, string>;
  /**
   * Parsed files by real path. Give it only when nothing but the resolver reads the result:
   * compilation works on the syntax tree and must get its own.
   */
  readonly parsed?: Map<string, ReturnType<typeof parse>>;
}

export function createComponentSourceCache(options: { parsed?: boolean } = {}): ComponentSourceCache {
  return { sources: new Map(), realPaths: new Map(), ...(options.parsed ? { parsed: new Map() } : {}) };
}

const DEFAULT_MAX_MODULES = 512;
const DEFAULT_MAX_DEPTH = 64;
const DEFAULT_MAX_FILE_BYTES = 1024 * 1024;

/**
 * Resolves one entry component into a canonical, cycle-free module graph.
 * All filesystem boundaries are checked after realpath resolution to prevent
 * traversal and symlink escapes.
 */
export function resolveComponentProject(
  entryPath: string,
  options: ResolveComponentProjectOptions
): ComponentProjectResult {
  const diagnostics: Diagnostic[] = [];
  let rootDir: string;
  try {
    rootDir = canonicalDirectory(options.rootDir);
  } catch (cause) {
    diagnostics.push(error(
      'VX_COMPONENT_ROOT',
      `Unable to open VX project root '${options.rootDir}': ${message(cause)}.`,
      emptySpan(options.rootDir)
    ));
    return { diagnostics };
  }
  const entry = resolveEntry(entryPath, rootDir, diagnostics);
  if (!entry) return { diagnostics };

  const modules = new Map<string, ComponentModuleIR>();
  const pathToId = new Map<string, string>();
  const visiting: string[] = [];
  const order: string[] = [];
  const maxModules = options.maxModules ?? DEFAULT_MAX_MODULES;
  const maxDepth = options.maxDepth ?? DEFAULT_MAX_DEPTH;
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
  const frameworkVersion = options.frameworkVersion ?? HOST_VX_VERSION;
  const ownershipResolution = discoverExternalFrameworkSourceOwnership(rootDir, frameworkVersion);
  for (const diagnostic of ownershipResolution.diagnostics) {
    diagnostics.push({
      code: diagnostic.code,
      severity: 'error',
      message: diagnostic.message,
      span: emptySpan(entry),
      ...(diagnostic.suggestion ? { suggestion: diagnostic.suggestion } : {}),
      ...(diagnostic.notes ? { notes: [...diagnostic.notes] } : {})
    });
  }
  if (diagnostics.some((diagnostic) => diagnostic.severity === 'error')) return { diagnostics };
  const externalFrameworkSourceOwnership = ownershipResolution.ownership;
  const integrityByPath = new Map<string, string>();
  const pathAliases = loadTSConfigPathAliases(rootDir);

  const readSourceOnce = (filePath: string, importSpan?: SourceSpan): string | undefined => {
    const expectedIntegrity = integrityByPath.get(filePath);
    // A file with an integrity record is read and verified every time.
    const kept = expectedIntegrity === undefined ? options.sourceCache?.sources.get(filePath) : undefined;
    if (kept !== undefined) return kept;
    const source = readSource(filePath, maxFileBytes, diagnostics, importSpan, expectedIntegrity);
    if (source !== undefined && expectedIntegrity === undefined) options.sourceCache?.sources.set(filePath, source);
    return source;
  };

  const load = (
    filePath: string,
    depth: number,
    importSpan?: SourceSpan,
    boundary: string = rootDir,
    widgetName?: string
  ): ComponentModuleIR | undefined => {
    if (depth > maxDepth) {
      diagnostics.push(error('VX_COMPONENT_MAX_DEPTH', `Component import depth exceeds the configured limit of ${maxDepth}.`, importSpan ?? emptySpan(filePath)));
      return undefined;
    }

    const existingId = pathToId.get(filePath);
    if (existingId) {
      const cycleIndex = visiting.indexOf(existingId);
      if (cycleIndex >= 0) {
        const chain = [...visiting.slice(cycleIndex), existingId]
          .map((id) => modules.get(id)?.filePath ?? id)
          .join(' -> ');
        diagnostics.push(error('VX_COMPONENT_IMPORT_CYCLE', `Component import cycle detected: ${chain}.`, importSpan ?? emptySpan(filePath)));
      }
      return modules.get(existingId);
    }

    if (modules.size >= maxModules) {
      diagnostics.push(error('VX_COMPONENT_MAX_MODULES', `Component graph exceeds the configured limit of ${maxModules} modules.`, importSpan ?? emptySpan(filePath)));
      return undefined;
    }

    const source = widgetName === undefined
      ? readSourceOnce(filePath, importSpan)
      : COMPOSITE_WIDGET_SOURCES[widgetName];
    if (source === undefined) return undefined;
    const keptParse = widgetName === undefined ? options.sourceCache?.parsed?.get(filePath) : undefined;
    const parsed = keptParse ?? parse(source, filePath);
    if (!keptParse && widgetName === undefined) options.sourceCache?.parsed?.set(filePath, parsed);
    diagnostics.push(...parsed.diagnostics);
    const callProperty = widgetName === undefined ? undefined : (WIDGET_REGISTRY as Readonly<Record<string, { callProperty: string | null }>>)[widgetName]?.callProperty;
    const contract = callProperty
      ? { ...extractComponentContract(parsed.ast), callProperty }
      : extractComponentContract(parsed.ast);
    const module: ComponentModuleIR = {
      id: contract.id,
      filePath,
      source,
      ast: parsed.ast,
      contract,
      imports: []
    };
    modules.set(module.id, module);
    pathToId.set(filePath, module.id);
    visiting.push(module.id);

    for (const declaration of importDeclarations(parsed.ast)) {
      const target = resolveImportTarget(
        filePath,
        declaration,
        boundary,
        frameworkVersion,
        externalFrameworkSourceOwnership,
        options.externalFrameworkDiagnosticHints ?? [],
        pathAliases,
        integrityByPath,
        diagnostics,
        options.sourceCache?.realPaths
      );
      if (!target) continue;
      if (target.kind === 'external') {
        const resolvedImport = validateExternalImportBindings(declaration, target.descriptor, diagnostics);
        if (resolvedImport) module.imports.push(resolvedImport);
        continue;
      }
      if (target.kind === 'server-module') {
        (module.serverImports ??= []).push({
          source: declaration.source,
          resolvedPath: target.filePath,
          ...(declaration.defaultImport ? { defaultImport: declaration.defaultImport } : {}),
          bindings: declaration.specifiers.map((specifier) => ({ local: specifier.local, imported: specifier.imported })),
          span: declaration.span
        });
        continue;
      }
      const importedModule = load(target.filePath, depth + 1, declaration.span, target.boundary);
      if (!importedModule) continue;
      const resolvedImport = validateImportBindings(declaration, importedModule, diagnostics);
      if (resolvedImport) module.imports.push(resolvedImport);
    }

    // A built-in widget with an internal structure is a component the author never has to import.
    // An explicit import of the same name wins, and inside its own source the name is the native element.
    const declaredNames = new Set(importDeclarations(parsed.ast).flatMap((declaration) => [
      ...(declaration.defaultImport ? [declaration.defaultImport] : []),
      ...declaration.specifiers.map((specifier) => specifier.local)
    ]));
    for (const [name, span] of compositeWidgetUses(parsed.ast)) {
      if (name === widgetName || declaredNames.has(name)) continue;
      const widgetModule = load(compositeWidgetFilePath(name), depth + 1, span, rootDir, name);
      if (!widgetModule) continue;
      module.imports.push({
        source: `@vx-foundation/widgets/${name}`,
        resolvedPath: widgetModule.filePath,
        moduleId: widgetModule.id,
        moduleKind: 'component',
        bindings: [{ local: name, imported: 'default' }],
        span
      });
    }

    visiting.pop();
    order.push(module.id);
    return module;
  };

  const entryModule = load(entry, 0);
  if (!entryModule) return { diagnostics };

  return {
    project: { rootDir, entryId: entryModule.id, modules, order },
    diagnostics
  };
}

/** Stable identity of a built-in widget component. It is not a file: the source ships inside the compiler. */
export function compositeWidgetFilePath(name: string): string {
  return `@vx-foundation/widgets/primitives/${name}.vx`;
}

export function isCompositeWidgetFilePath(filePath: string): boolean {
  return filePath.startsWith('@vx-foundation/widgets/primitives/');
}

function compositeWidgetUses(program: ProgramNode): Map<string, SourceSpan> {
  const uses = new Map<string, SourceSpan>();
  const walk = (node: ViewNode): void => {
    if (node.kind === 'Widget') {
      if (Object.hasOwn(COMPOSITE_WIDGET_SOURCES, node.tagName) && !uses.has(node.tagName)) uses.set(node.tagName, node.span);
      node.children.forEach(walk);
      node.contentRegions.forEach((region) => region.children.forEach(walk));
    } else if (node.kind === 'IfBlock') {
      node.branches.forEach((branch) => branch.children.forEach(walk));
    } else if (node.kind === 'WhenBlock') {
      node.branches.forEach((branch) => branch.children.forEach(walk));
      node.fallback?.forEach(walk);
    } else if (node.kind === 'KeyedCollection') {
      node.children.forEach(walk);
      node.fallbacks.forEach((fallback) => fallback.children.forEach(walk));
    }
  };
  findViewBlock(program)?.children.forEach(walk);
  return uses;
}

function importDeclarations(program: ProgramNode): ImportDeclaration[] {
  return (findScriptBlock(program)?.statements ?? []).filter(
    (statement): statement is ImportDeclaration => statement.kind === 'ImportDeclaration'
  );
}

function validateImportBindings(
  declaration: ImportDeclaration,
  target: ComponentModuleIR,
  diagnostics: Diagnostic[]
): ResolvedComponentImport | undefined {
  const bindings: ResolvedComponentImport['bindings'] = [];

  if (declaration.defaultImport) {
    if (target.contract.kind !== 'component' && target.contract.kind !== 'interop') {
      diagnostics.push(error(
        'VX_COMPONENT_DEFAULT_IMPORT_KIND',
        `Default import '${declaration.defaultImport}' targets a ${target.contract.kind} module. Default imports are reserved for visual and interop components.`,
        declaration.span
      ));
    } else {
      bindings.push({ local: declaration.defaultImport, imported: 'default' });
    }
  }

  for (const specifier of declaration.specifiers) {
    if (target.contract.kind === 'component') {
      // Named imports from a component are never allowed
      diagnostics.push(error(
        'VX_COMPONENT_NAMED_IMPORT_KIND',
        `Named import '${specifier.imported}' targets a visual component. Named imports are reserved for headless or visual modules.`,
        specifier.span
      ));
      continue;
    }

    if (target.contract.kind === 'headless') {
      const exported = target.contract.exports.find((item) => item.name === specifier.imported);
      if (!exported) {
        diagnostics.push(error(
          'VX_COMPONENT_UNKNOWN_EXPORT',
          `Module '${declaration.source}' does not export '${specifier.imported}'.`,
          specifier.span
        ));
        continue;
      }
      bindings.push({ local: specifier.local, imported: specifier.imported });
      continue;
    }

    if (target.contract.kind === 'visual') {
      // Validate against the visual module's exported roles
      const visualExport = target.contract.visualExports.find((item) => item.name === specifier.imported);
      if (!visualExport) {
        // Check if the name exists but is not exported (private role)
        const allRoleNames = (target.ast.blocks
          .find((b) => b.kind === 'ViewBlock') as ViewBlockNode | undefined)
          ?.roles.map((r) => r.name) ?? [];
        const isPrivate = allRoleNames.includes(specifier.imported);
        diagnostics.push(error(
          isPrivate ? 'VX_VISUAL_PRIVATE_ROLE' : 'VX_VISUAL_UNKNOWN_EXPORT',
          isPrivate
            ? `Visual module '${declaration.source}' declares role '@${specifier.imported}' but it is not exported. Add 'export' before '@${specifier.imported}' to expose it.`
            : `Visual module '${declaration.source}' does not export role '@${specifier.imported}'.`,
          specifier.span
        ));
        continue;
      }
      bindings.push({ local: specifier.local, imported: specifier.imported });
      continue;
    }
  }

  // Validate for duplicate local names across visual imports
  const seen = new Set<string>();
  for (const binding of bindings) {
    if (seen.has(binding.local)) {
      diagnostics.push(error(
        'VX_VISUAL_IMPORT_CONFLICT',
        `Import binding '${binding.local}' is declared more than once in this import statement.`,
        declaration.span
      ));
    }
    seen.add(binding.local);
  }

  if (bindings.length === 0) return undefined;
  return {
    source: declaration.source,
    resolvedPath: target.filePath,
    moduleId: target.id,
    moduleKind: target.contract.kind,
    bindings,
    span: declaration.span
  };
}

interface ResolvedVXImportTarget {
  kind: 'vx';
  filePath: string;
  boundary: string;
}

interface ResolvedExternalImportTarget {
  kind: 'external';
  descriptor: ExternalComponentDescriptor;
}

interface ResolvedServerModuleTarget {
  kind: 'server-module';
  filePath: string;
}

type ResolvedImportTarget = ResolvedVXImportTarget | ResolvedExternalImportTarget | ResolvedServerModuleTarget;

/** An ordinary module of the project, inside the project boundary, that only server declarations may use. */
function canonicalServerModule(candidate: string, boundary: string, span: SourceSpan, diagnostics: Diagnostic[]): string | undefined {
  try {
    const real = realpathSync(candidate);
    if (!statSync(real).isFile()) throw new Error('resolved path is not a file');
    if (!isWithin(boundary, real)) {
      diagnostics.push(error('VX_COMPONENT_BOUNDARY_ESCAPE', `Import resolves outside the module boundary: '${real}'.`, span));
      return undefined;
    }
    return real;
  } catch (cause) {
    diagnostics.push(error('VX_SERVER_MODULE_RESOLUTION', `Unable to resolve server module '${candidate}': ${message(cause)}.`, span));
    return undefined;
  }
}

function resolveImportTarget(
  importerPath: string,
  declaration: ImportDeclaration,
  boundary: string,
  frameworkVersion: string,
  externalFrameworkSourceOwnership: ExternalFrameworkSourceOwnership | undefined,
  externalFrameworkDiagnosticHints: readonly ExternalFrameworkDiagnosticHint[],
  pathAliases: readonly TypeScriptPathAlias[],
  integrityByPath: Map<string, string>,
  diagnostics: Diagnostic[],
  realPaths?: Map<string, string>
): ResolvedImportTarget | undefined {
  const specifier = declaration.source;
  if (!isSafeSpecifier(specifier)) {
    diagnostics.push(error(
      'VX_COMPONENT_UNSAFE_IMPORT',
      `Import specifier '${specifier}' is not allowed. VX imports must be static local paths or automatically discovered package modules.`,
      declaration.span
    ));
    return undefined;
  }

  if (specifier.startsWith('.')) {
    const candidate = resolve(dirname(importerPath), specifier);
    if (externalSourceOwnedBy(candidate, externalFrameworkSourceOwnership)) {
      const external = canonicalExternalFile(candidate, boundary, declaration, externalFrameworkSourceOwnership!, diagnostics);
      return external ? { kind: 'external', descriptor: external } : undefined;
    }
    if (SERVER_MODULE_EXTENSIONS.has(extname(candidate).toLowerCase())) {
      const serverModule = canonicalServerModule(candidate, boundary, declaration.span, diagnostics);
      return serverModule ? { kind: 'server-module', filePath: serverModule } : undefined;
    }
    if (extname(candidate).toLowerCase() !== '.vx') {
      diagnostics.push(externalFrameworkNotEnabled(candidate, declaration.span, externalFrameworkSourceOwnership, externalFrameworkDiagnosticHints));
      return undefined;
    }
    const filePath = canonicalVXFile(candidate, boundary, declaration.span, diagnostics, 'module boundary', realPaths);
    return filePath ? { kind: 'vx', filePath, boundary } : undefined;
  }

  const aliasTargets = resolveTypeScriptPathAlias(specifier, pathAliases);
  if (aliasTargets) {
    let externalCandidate: string | undefined;
    for (const candidate of aliasTargets) {
      if (externalSourceOwnedBy(candidate, externalFrameworkSourceOwnership)) {
        const external = canonicalExternalFile(candidate, boundary, declaration, externalFrameworkSourceOwnership!, diagnostics, false);
        if (external) return { kind: 'external', descriptor: external };
      } else if (SERVER_MODULE_EXTENSIONS.has(extname(candidate).toLowerCase())) {
        try {
          if (statSync(candidate).isFile()) {
            const serverModule = canonicalServerModule(candidate, boundary, declaration.span, diagnostics);
            return serverModule ? { kind: 'server-module', filePath: serverModule } : undefined;
          }
        } catch { /* not this alias target */ }
        externalCandidate ??= candidate;
      } else if (extname(candidate) && extname(candidate).toLowerCase() !== '.vx') {
        externalCandidate ??= candidate;
      }
      const filePath = resolveAliasVXFile(candidate, boundary);
      if (filePath) return { kind: 'vx', filePath, boundary };
    }
    if (externalCandidate) diagnostics.push(externalFrameworkNotEnabled(externalCandidate, declaration.span, externalFrameworkSourceOwnership, externalFrameworkDiagnosticHints));
    else diagnostics.push(error(
      'VX_COMPONENT_ALIAS_RESOLUTION',
      `TypeScript path alias '${specifier}' did not resolve to a readable VX module or a source owned by the enabled external framework adapter.`,
      declaration.span
    ));
    return undefined;
  }

  const resolvedPackage = resolveVXPackageImport(
    specifier,
    importerPath,
    frameworkVersion,
    declaration.span,
    diagnostics
  );
  if (!resolvedPackage) return undefined;
  for (const [filePath, expected] of resolvedPackage.integrity) integrityByPath.set(filePath, expected);
  return { kind: 'vx', filePath: resolvedPackage.filePath, boundary: resolvedPackage.boundary };
}

function validateExternalImportBindings(
  declaration: ImportDeclaration,
  descriptor: ExternalComponentDescriptor,
  diagnostics: Diagnostic[]
): ResolvedComponentImport | undefined {
  if (!declaration.defaultImport) {
    diagnostics.push(error(
      'VX_EXTERNAL_DEFAULT_IMPORT_REQUIRED',
      `External ${descriptor.framework} component '${declaration.source}' requires a default import.`,
      declaration.span
    ));
    return undefined;
  }
  if (declaration.specifiers.length > 0) {
    diagnostics.push(error(
      'VX_EXTERNAL_NAMED_IMPORT_UNSUPPORTED',
      `External component '${declaration.source}' cannot expose named imports through the VX component graph. Import framework utilities from a native TypeScript module instead.`,
      declaration.span
    ));
    return undefined;
  }
  return {
    source: declaration.source,
    resolvedPath: descriptor.resolvedPath,
    moduleId: descriptor.id,
    moduleKind: 'interop',
    bindings: [{ local: declaration.defaultImport, imported: 'default' }],
    external: descriptor,
    span: declaration.span
  };
}

function canonicalExternalFile(
  candidate: string,
  boundary: string,
  declaration: ImportDeclaration,
  ownership: ExternalFrameworkSourceOwnership,
  diagnostics: Diagnostic[],
  reportFailure = true
): ExternalComponentDescriptor | undefined {
  try {
    const real = realpathSync(candidate);
    if (!isWithin(boundary, real)) {
      if (reportFailure) diagnostics.push(error('VX_COMPONENT_BOUNDARY_ESCAPE', `External import resolves outside the module boundary: '${real}'.`, declaration.span));
      return undefined;
    }
    if (!statSync(real).isFile()) throw new Error('resolved path is not a regular file');
    if (!externalSourceOwnedBy(real, ownership)) throw new Error(`resolved extension is not owned by adapter '${ownership.adapterId}'`);
    return Object.freeze({
      id: `vx:external:${hashContent(real, 20)}`,
      framework: ownership.adapterId,
      source: declaration.source,
      resolvedPath: real,
      exportName: 'default' as const
    });
  } catch (cause) {
    if (reportFailure) diagnostics.push(error('VX_EXTERNAL_RESOLUTION', `Unable to resolve external component '${declaration.source}' for adapter '${ownership.adapterId}': ${message(cause)}.`, declaration.span));
    return undefined;
  }
}

function externalFrameworkNotEnabled(
  candidate: string,
  span: SourceSpan,
  ownership: ExternalFrameworkSourceOwnership | undefined,
  hints: readonly ExternalFrameworkDiagnosticHint[]
): Diagnostic {
  let diagnostic: ReturnType<typeof externalFrameworkImportDiagnostic>;
  try {
    diagnostic = externalFrameworkImportDiagnostic(candidate, ownership, hints);
  } catch (cause) {
    return {
      code: 'VX_EXTERNAL_DIAGNOSTIC_HINTS_INVALID',
      severity: 'error',
      message: message(cause),
      span,
      suggestion: 'Fix the host-provided external framework diagnostic hint catalog before compiling.'
    };
  }
  return {
    code: diagnostic.code,
    severity: 'error',
    message: diagnostic.message,
    span,
    ...(diagnostic.suggestion ? { suggestion: diagnostic.suggestion } : {}),
    ...(diagnostic.notes ? { notes: [...diagnostic.notes] } : {})
  };
}

function resolveAliasVXFile(
  candidate: string,
  boundary: string
): string | undefined {
  const candidates = extname(candidate) ? [candidate] : [candidate, `${candidate}.vx`, resolve(candidate, 'index.vx')];
  for (const target of candidates) {
    try {
      const real = realpathSync(target);
      if (!isWithin(boundary, real) || !statSync(real).isFile() || extname(real).toLowerCase() !== '.vx') continue;
      return real;
    } catch {
      // Try the next TypeScript-compatible VX candidate.
    }
  }
  return undefined;
}

function readSource(
  filePath: string,
  maxFileBytes: number,
  diagnostics: Diagnostic[],
  span?: SourceSpan,
  expectedIntegrity?: string
): string | undefined {
  try {
    const stats = statSync(filePath);
    if (!stats.isFile()) throw new Error('resolved path is not a file');
    if (stats.size > maxFileBytes) {
      diagnostics.push(error(
        'VX_COMPONENT_FILE_SIZE',
        `VX module '${filePath}' exceeds the configured ${maxFileBytes}-byte source limit.`,
        span ?? emptySpan(filePath)
      ));
      return undefined;
    }
    const source = readFileSync(filePath, 'utf8');
    if (expectedIntegrity && !verifyFileIntegrity(source, expectedIntegrity)) {
      diagnostics.push(error(
        'VX_PACKAGE_INTEGRITY_MISMATCH',
        `VX package file '${filePath}' does not match its generated integrity record.`,
        span ?? emptySpan(filePath)
      ));
      return undefined;
    }
    return source;
  } catch (cause) {
    diagnostics.push(error('VX_COMPONENT_READ_ERROR', `Unable to read VX module '${filePath}': ${message(cause)}.`, span ?? emptySpan(filePath)));
    return undefined;
  }
}

const SUPPORTED_COMPONENT_EXTENSIONS = new Set(['.vx']);

function canonicalVXFile(
  candidate: string,
  boundary: string,
  span: SourceSpan,
  diagnostics: Diagnostic[],
  boundaryLabel: string,
  realPaths?: Map<string, string>
): string | undefined {
  const ext = extname(candidate).toLowerCase();
  if (!SUPPORTED_COMPONENT_EXTENSIONS.has(ext)) {
    diagnostics.push(error(
      'VX_COMPONENT_EXTENSION',
      `VX component imports must resolve to .vx or to a source extension owned by the enabled external framework adapter: '${candidate}'.`,
      span
    ));
    return undefined;
  }
  try {
    const real = realPaths?.get(candidate) ?? realpathSync(candidate);
    realPaths?.set(candidate, real);
    if (!isWithin(boundary, real)) {
      diagnostics.push(error(
        'VX_COMPONENT_BOUNDARY_ESCAPE',
        `Import resolves outside the ${boundaryLabel}: '${real}'.`,
        span
      ));
      return undefined;
    }
    return real;
  } catch (cause) {
    diagnostics.push(error('VX_COMPONENT_RESOLUTION', `Unable to resolve VX import '${candidate}': ${message(cause)}.`, span));
    return undefined;
  }
}

function resolveEntry(entryPath: string, rootDir: string, diagnostics: Diagnostic[]): string | undefined {
  const candidate = isAbsolute(entryPath) ? entryPath : resolve(rootDir, entryPath);
  return canonicalVXFile(candidate, rootDir, emptySpan(candidate), diagnostics, 'project root');
}

function canonicalDirectory(path: string): string {
  const real = realpathSync(path);
  if (!statSync(real).isDirectory()) throw new Error(`VX project root is not a directory: ${path}`);
  return real;
}

function isSafeSpecifier(specifier: string): boolean {
  return Boolean(specifier) &&
    !specifier.includes('\0') &&
    !specifier.includes('\\') &&
    !specifier.includes('?') &&
    !specifier.includes('#') &&
    !isAbsolute(specifier) &&
    !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(specifier);
}

function isWithin(boundary: string, candidate: string): boolean {
  const rel = relative(boundary, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function emptySpan(filePath: string): SourceSpan {
  const position = { line: 1, column: 1, offset: 0 };
  return { filePath, start: position, end: position };
}

function error(code: string, messageText: string, span: SourceSpan): Diagnostic {
  return { code, message: messageText, severity: 'error', span };
}

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}
