import ts from 'typescript';

/** Normalize backslashes to forward slashes (ts.normalizePath is internal/not typed). */
function normalizePath(p: string): string {
  return p.replace(/\\/g, '/');
}

export interface VirtualFileStore {
  getFile(path: string): string | undefined;
  hasFile(path: string): boolean;
}

const sharedLibSourceFiles = new Map<string, ts.SourceFile>();

/**
 * Work that is identical for every program built with the same compiler options: where an import
 * resolves to, and the parsed form of files on disk. Each .vx script gets its own program, so
 * without this every program resolves and parses the same node_modules declarations again.
 */
interface SharedHostState {
  resolution: ts.ModuleResolutionCache;
  sourceFiles: Map<string, { stamp: number; file: ts.SourceFile }>;
  libraries: Map<string, unknown>;
}
let sharedStates = new WeakMap<ts.CompilerOptions, SharedHostState>();

function sharedState(options: ts.CompilerOptions, host: ts.CompilerHost): SharedHostState {
  let state = sharedStates.get(options);
  if (!state) {
    state = {
      resolution: ts.createModuleResolutionCache(host.getCurrentDirectory(), (name) => host.getCanonicalFileName(name), options),
      sourceFiles: new Map(),
      libraries: new Map()
    };
    sharedStates.set(options, state);
  }
  return state;
}

type ResolveLibrary = (libraryName: string, resolveFrom: string, options: ts.CompilerOptions, host: ts.ModuleResolutionHost, cache: ts.ModuleResolutionCache) => unknown;

/**
 * For every standard library file TypeScript looks for a replacement package by walking node_modules,
 * and it does so again for each program. The answer never changes between programs, so it is kept.
 * `resolveLibrary` is not part of the published typings: when it is absent the hook is not installed
 * and only the speed-up is lost.
 */
function libraryResolutionHook(shared: SharedHostState, host: ts.CompilerHost): object {
  const resolveLibrary = (ts as unknown as { resolveLibrary?: ResolveLibrary }).resolveLibrary;
  if (typeof resolveLibrary !== 'function') return {};
  return {
    resolveLibrary(libraryName: string, resolveFrom: string, options: ts.CompilerOptions, libFileName: string): unknown {
      if (!shared.libraries.has(libFileName)) shared.libraries.set(libFileName, resolveLibrary(libraryName, resolveFrom, options, host, shared.resolution));
      return shared.libraries.get(libFileName);
    }
  };
}

/** Forgets resolved imports and parsed disk files. Call when files are added or removed. */
export function clearSharedHostState(): void {
  sharedStates = new WeakMap();
}

/**
 * Creates a hybrid TypeScript CompilerHost that serves virtual .vx.ts files
 * from memory while delegating real files (node_modules, tsconfig, libs) to ts.sys.
 */
export function createVirtualCompilerHost(
  options: ts.CompilerOptions,
  virtualFiles: Map<string, string>,
  imports?: { importer: string; declarations: ReadonlyMap<string, string> }
): ts.CompilerHost {
  const defaultHost = ts.createCompilerHost(options);
  const shared = sharedState(options, defaultHost);

  return {
    ...defaultHost,
    ...libraryResolutionHook(shared, defaultHost),
    resolveModuleNameLiterals(literals, containingFile, redirectedReference, compilerOptions, sourceFile) {
      return literals.map((literal) => {
        const resolvedFileName = imports?.importer === normalizePath(containingFile)
          ? imports.declarations.get(literal.text)
          : undefined;
        if (resolvedFileName) return { resolvedModule: { resolvedFileName, extension: ts.Extension.Dts } };
        return ts.resolveModuleName(literal.text, containingFile, compilerOptions, defaultHost, shared.resolution, redirectedReference,
          ts.getModeForUsageLocation(sourceFile, literal, compilerOptions));
      });
    },
    getModuleResolutionCache: () => shared.resolution,
    getSourceFile(fileName, languageVersionOrOptions, onError, shouldCreateNewSourceFile) {
      const normalizedPath = normalizePath(fileName);
      if (virtualFiles.has(normalizedPath)) {
        return ts.createSourceFile(
          normalizedPath,
          virtualFiles.get(normalizedPath)!,
          options.target ?? ts.ScriptTarget.Latest,
          true,
          ts.ScriptKind.TS
        );
      }
      if (!shouldCreateNewSourceFile && /\/typescript\/lib\/lib(?:\.[^/]+)?\.d\.ts$/u.test(normalizedPath)) {
        const cached = sharedLibSourceFiles.get(normalizedPath);
        if (cached) return cached;
        const sf = defaultHost.getSourceFile(fileName, languageVersionOrOptions, onError, shouldCreateNewSourceFile);
        if (sf) sharedLibSourceFiles.set(normalizedPath, sf);
        return sf;
      }
      // A file on disk is parsed once and reused while its modification time is unchanged.
      const stamp = ts.sys.getModifiedTime?.(fileName)?.getTime();
      const known = shared.sourceFiles.get(normalizedPath);
      if (!shouldCreateNewSourceFile && stamp !== undefined && known?.stamp === stamp) return known.file;
      const parsed = defaultHost.getSourceFile(fileName, languageVersionOrOptions, onError, shouldCreateNewSourceFile);
      if (parsed && stamp !== undefined) shared.sourceFiles.set(normalizedPath, { stamp, file: parsed });
      else shared.sourceFiles.delete(normalizedPath);
      return parsed;
    },
    fileExists(fileName) {
      const normalizedPath = normalizePath(fileName);
      return virtualFiles.has(normalizedPath) || defaultHost.fileExists(fileName);
    },
    readFile(fileName) {
      const normalizedPath = normalizePath(fileName);
      return virtualFiles.get(normalizedPath) ?? defaultHost.readFile(fileName);
    }
  };
}
