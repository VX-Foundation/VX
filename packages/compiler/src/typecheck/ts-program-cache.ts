import ts from 'typescript';
import type { ComponentContract, Diagnostic, MetaBlockNode, ModelDeclaration, ScriptBlockNode, SourceSpan } from '@vx-foundation/types';
import { generateVirtualTS, type VirtualTSOutput } from './virtual-ts.js';
import { createVirtualCompilerHost } from './ts-host.js';
import { mapTSDiagnostic } from './ts-diagnostic-mapper.js';
import { loadTSConfig, createTSProgramCacheKey } from './tsconfig-loader.js';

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

/** Checks the source-backed regions of the virtual VX module and maps diagnostics to their source. */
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
  // Load tsconfig if rootDir is provided and options weren't explicitly passed
  const effectiveOptions = rootDir && options === defaultCompilerOptions
    ? loadTSConfig(rootDir)
    : options;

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
  // Regular TS/JS imports can change independently on disk, including previously missing modules.
  const cacheable = !script?.statements.some((statement) =>
    statement.kind === 'ImportDeclaration' && !importedContracts?.has(statement.source)
  );
  const cached = cacheable ? resultCache.get(cacheKey) : undefined;
  if (cached) {
    cacheHits += 1;
    return cached;
  }
  cacheMisses += 1;

  const virtualFiles = new Map<string, string>([[virtualPath, virtualOutput.code]]);
  const declarations = new Map<string, string>();
  for (const { specifier, path, content } of dependencies) {
    if (content === undefined) continue;
    virtualFiles.set(path, content);
    declarations.set(specifier, path);
  }

  const host = createVirtualCompilerHost(effectiveOptions, virtualFiles, { importer: virtualPath, declarations });
  const program = ts.createProgram({ rootNames: [virtualPath], options: effectiveOptions, host });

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
    vxDiagnostics.push(mapTSDiagnostic(d, virtualOutput.mappings, fallbackSpan));
  }

  const result: ScriptTypeCheckResult = {
    program,
    checker,
    diagnostics: vxDiagnostics,
    virtualOutput
  };

  if (!cacheable) return result;

  // Evict oldest entry when cache is full (simple FIFO eviction)
  if (resultCache.size >= MAX_CACHE_SIZE) {
    const firstKey = resultCache.keys().next().value;
    if (firstKey !== undefined) {
      resultCache.delete(firstKey);
      cacheEvictions += 1;
    }
  }
  resultCache.set(cacheKey, result);

  return result;
}

export function getTSProgramCacheStats(): TSProgramCacheStats {
  return Object.freeze({ hits: cacheHits, misses: cacheMisses, evictions: cacheEvictions, size: resultCache.size, maxSize: MAX_CACHE_SIZE });
}

/** Clears the program cache. Useful in tests or after a full project rebuild. */
export function clearTSProgramCache(): void {
  resultCache.clear();
  cacheHits = 0;
  cacheMisses = 0;
  cacheEvictions = 0;
}
