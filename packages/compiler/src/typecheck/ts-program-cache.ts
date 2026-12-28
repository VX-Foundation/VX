import ts from 'typescript';
import type { ComponentContract, Diagnostic, MetaBlockNode, ModelDeclaration, ScriptBlockNode, SourceSpan } from '@vx-foundation/types';
import { generateVirtualTS, type VirtualTSOutput } from './virtual-ts.js';
import { clearSharedHostState, createVirtualCompilerHost } from './ts-host.js';
import { mapTSDiagnostic } from './ts-diagnostic-mapper.js';
import { clearTSConfigCache, loadTSConfig, createTSProgramCacheKey } from './tsconfig-loader.js';
import { clearTypeCheckResults, readTypeCheckResult, typeCheckResultKey, writeTypeCheckResult } from './result-cache.js';

export interface ScriptTypeCheckResult {
  program: ts.Program;
  checker: ts.TypeChecker;
  diagnostics: Diagnostic[];
  virtualOutput: VirtualTSOutput;
}

export interface TSProgramCacheStats {
  readonly hits: number;
  readonly misses: number;
  readonly evictions: number;
  readonly size: number;
  readonly maxSize: number;
}

const defaultCompilerOptions: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.NodeJs,
  // Strict is disabled because VX manages its own scope and undeclared-name
  // checking via VX_UNDECLARED_VARIABLE; strict mode causes too many false
  // positives on VX-specific identifier patterns.
  strict: false,
  noImplicitAny: false,
  noEmit: true,
  // A .vx file names the server module it imports with its real extension.
  allowImportingTsExtensions: true,
  allowJs: true,
  skipLibCheck: true,
  incremental: false
};

// A TypeScript Program retains the standard library and compiler graph. Keeping
// 128 unique programs alive makes large documentation builds exceed Node's heap.
// A small FIFO still benefits repeated imports without turning the cache into a
// process-wide memory leak.
const MAX_CACHE_SIZE = 64;
const resultCache = new Map<string, ScriptTypeCheckResult>();
let cacheHits = 0;
let cacheMisses = 0;
let cacheEvictions = 0;

interface PreparedCheck {
  readonly options: ts.CompilerOptions;
  readonly virtualOutput: VirtualTSOutput;
  readonly virtualPath: string;
  readonly dependencies: readonly { specifier: string; path: string; content: string | undefined }[];
  readonly cacheKey: string;
  /** False when the script imports TypeScript or JavaScript modules, which change on disk on their own. */
  readonly selfContained: boolean;
  readonly fallbackSpan: SourceSpan;
}

function prepareCheck(
  script: ScriptBlockNode | undefined,
  filePath: string,
  fallbackSpan: SourceSpan,
  options: ts.CompilerOptions,
  importedContracts: Map<string, ComponentContract> | undefined,
  rootDir: string | undefined,
  meta: MetaBlockNode | undefined,
  models: readonly ModelDeclaration[]
): PreparedCheck {
  // Load tsconfig if rootDir is provided and options weren't explicitly passed
  const effectiveOptions = rootDir && options === defaultCompilerOptions ? loadTSConfig(rootDir) : options;
  const virtualOutput = generateVirtualTS(script, filePath, importedContracts, meta, models);
  const virtualPath = ts.sys.resolvePath(`${filePath}.ts`).replaceAll('\\', '/');
  const dependencies = [...(importedContracts ?? [])].map(([specifier, contract]) => ({
    specifier,
    path: ts.sys.resolvePath(`${contract.filePath}.d.ts`).replaceAll('\\', '/'),
    content: virtualOutput.dependencies.get(`${specifier}.d.ts`)
  }));
  const cacheKey = createTSProgramCacheKey(JSON.stringify([
    virtualPath, virtualOutput.code, virtualOutput.mappings, fallbackSpan, dependencies
  ]), effectiveOptions);
  const selfContained = !script?.statements.some((statement) =>
    statement.kind === 'ImportDeclaration' && !importedContracts?.has(statement.source)
  );
  return { options: effectiveOptions, virtualOutput, virtualPath, dependencies, cacheKey, selfContained, fallbackSpan };
}

interface CheckRun {
  readonly result: ScriptTypeCheckResult;
  /** Whether TypeScript reported an error anywhere in the script, mapped to the source or not. */
  readonly hasTypeScriptErrors: boolean;
  /** Files outside installed packages that the check read from disk. */
  readonly diskFiles: readonly string[];
}

function runCheck(prepared: PreparedCheck): CheckRun {
  const { virtualPath, virtualOutput, options } = prepared;
  const virtualFiles = new Map<string, string>([[virtualPath, virtualOutput.code]]);
  const declarations = new Map<string, string>();
  for (const { specifier, path, content } of prepared.dependencies) {
    if (content === undefined) continue;
    virtualFiles.set(path, content);
    declarations.set(specifier, path);
  }

  const host = createVirtualCompilerHost(options, virtualFiles, { importer: virtualPath, declarations });
  const program = ts.createProgram({ rootNames: [virtualPath], options, host });

  const checker = program.getTypeChecker();
  const entry = program.getSourceFile(virtualPath)!;
  const tsDiagnostics = [...program.getSyntacticDiagnostics(entry), ...program.getSemanticDiagnostics(entry)];

  const vxDiagnostics: Diagnostic[] = [];
  for (const d of tsDiagnostics) {
    // Report diagnostics from source-backed VX expressions and declarations. The virtual
    // module's unused wrappers and imports (also consumed by #view) are implementation details.
    if (d.file?.fileName !== virtualPath || d.start === undefined) continue;
    if (d.code === 6133 || d.code === 6192 || d.code === 6196) continue;
    const start = d.start;
    if (!virtualOutput.mappings.some((span) => start >= span.virtualStart && start < span.virtualEnd)) continue;
    vxDiagnostics.push(mapTSDiagnostic(d, virtualOutput.mappings, prepared.fallbackSpan));
  }

  const diskFiles = program.getSourceFiles()
    .filter((file) => !virtualFiles.has(file.fileName) && !program.isSourceFileDefaultLibrary(file) && !file.fileName.includes('/node_modules/'))
    .map((file) => file.fileName);
  return {
    result: { program, checker, diagnostics: vxDiagnostics, virtualOutput },
    hasTypeScriptErrors: tsDiagnostics.some((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error),
    diskFiles
  };
}

/**
 * Type-checks a script and returns its diagnostics, mapped to the source.
 *
 * With `rootDir`, results are kept in `.vx/cache/typecheck.json`: a script is checked again only
 * when its own code, a component it imports, a module it reads from disk, the compiler options or
 * the lockfile changed. Set `VX_TYPECHECK_CACHE=0` to always check.
 */
export function checkScriptTypes(
  script: ScriptBlockNode | undefined,
  filePath: string,
  fallbackSpan: SourceSpan,
  importedContracts?: Map<string, ComponentContract>,
  rootDir?: string,
  meta?: MetaBlockNode,
  models: readonly ModelDeclaration[] = []
): readonly Diagnostic[] {
  const prepared = prepareCheck(script, filePath, fallbackSpan, defaultCompilerOptions, importedContracts, rootDir, meta, models);
  const key = rootDir ? typeCheckResultKey(prepared.cacheKey) : undefined;
  if (rootDir && key) {
    const stored = readTypeCheckResult(rootDir, key);
    if (stored) {
      cacheHits += 1;
      return stored;
    }
  }
  cacheMisses += 1;
  const run = runCheck(prepared);
  // An import that does not resolve is an error, and it starts resolving when the missing file appears,
  // which no recorded file would show. Such a result is checked again every time.
  if (rootDir && key && (prepared.selfContained || !run.hasTypeScriptErrors)) {
    writeTypeCheckResult(rootDir, key, run.diskFiles, run.result.diagnostics);
  }
  return run.result.diagnostics;
}

/**
 * Checks the source-backed regions of the virtual VX module and maps diagnostics to their source.
 * Returns the TypeScript program as well, for tooling that inspects types. The compiler itself
 * uses `checkScriptTypes`, which keeps results between runs and holds no program in memory.
 */
export function analyzeScriptWithTSProgram(
  script: ScriptBlockNode | undefined,
  filePath: string,
  fallbackSpan: SourceSpan,
  options: ts.CompilerOptions = defaultCompilerOptions,
  importedContracts?: Map<string, ComponentContract>,
  rootDir?: string,
  meta?: MetaBlockNode,
  models: readonly ModelDeclaration[] = []
): ScriptTypeCheckResult {
  const prepared = prepareCheck(script, filePath, fallbackSpan, options, importedContracts, rootDir, meta, models);
  // Regular TS/JS imports can change independently on disk, including previously missing modules.
  const cached = prepared.selfContained ? resultCache.get(prepared.cacheKey) : undefined;
  if (cached) {
    cacheHits += 1;
    return cached;
  }
  cacheMisses += 1;
  const { result } = runCheck(prepared);
  if (!prepared.selfContained) return result;

  // Evict oldest entry when cache is full (simple FIFO eviction)
  if (resultCache.size >= MAX_CACHE_SIZE) {
    const firstKey = resultCache.keys().next().value;
    if (firstKey !== undefined) {
      resultCache.delete(firstKey);
      cacheEvictions += 1;
    }
  }
  resultCache.set(prepared.cacheKey, result);
  return result;
}

export function getTSProgramCacheStats(): TSProgramCacheStats {
  return Object.freeze({ hits: cacheHits, misses: cacheMisses, evictions: cacheEvictions, size: resultCache.size, maxSize: MAX_CACHE_SIZE });
}

/** Clears the program cache. Useful in tests or after a full project rebuild. */
export function clearTSProgramCache(): void {
  resultCache.clear();
  clearTypeCheckResults();
  clearSharedHostState();
  clearTSConfigCache();
  cacheHits = 0;
  cacheMisses = 0;
  cacheEvictions = 0;
}
