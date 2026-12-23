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
 * Creates a hybrid TypeScript CompilerHost that serves virtual .vx.ts files
 * from memory while delegating real files (node_modules, tsconfig, libs) to ts.sys.
 */
export function createVirtualCompilerHost(
  options: ts.CompilerOptions,
  virtualFiles: Map<string, string>,
  imports?: { importer: string; declarations: ReadonlyMap<string, string> }
): ts.CompilerHost {
  const defaultHost = ts.createCompilerHost(options);

  return {
    ...defaultHost,
    resolveModuleNameLiterals(literals, containingFile, redirectedReference, compilerOptions, sourceFile) {
      return literals.map((literal) => {
        const resolvedFileName = imports?.importer === normalizePath(containingFile)
          ? imports.declarations.get(literal.text)
          : undefined;
        if (resolvedFileName) return { resolvedModule: { resolvedFileName, extension: ts.Extension.Dts } };
        return ts.resolveModuleName(literal.text, containingFile, compilerOptions, defaultHost, undefined, redirectedReference,
          ts.getModeForUsageLocation(sourceFile, literal, compilerOptions));
      });
    },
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
      return defaultHost.getSourceFile(fileName, languageVersionOrOptions, onError, shouldCreateNewSourceFile);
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
