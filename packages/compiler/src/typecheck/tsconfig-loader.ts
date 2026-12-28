import ts from 'typescript';

export interface TypeScriptPathAlias {
  pattern: string;
  replacements: readonly string[];
}

function normalizePath(p: string): string {
  return p.replaceAll('\\', '/');
}

function getDirname(filePath: string): string {
  const normalized = normalizePath(filePath);
  const lastIndex = normalized.lastIndexOf('/');
  return lastIndex >= 0 ? normalized.slice(0, lastIndex) : '.';
}

function formatPlatformPath(p: string): string {
  if (typeof process !== 'undefined' && process.platform === 'win32') {
    return p.replaceAll('/', '\\');
  }
  return p;
}

function resolvePath(base: string, relativePath?: string): string {
  if (!relativePath) {
    return formatPlatformPath(normalizePath(base));
  }
  const normBase = normalizePath(base);
  const normRel = normalizePath(relativePath);

  const isWindowsAbsolute = /^[a-zA-Z]:[\\/]/.test(normRel);
  const isPosixAbsolute = normRel.startsWith('/');

  let segments: string[];
  let prefix = '';

  if (isWindowsAbsolute) {
    prefix = normRel.slice(0, 3);
    segments = normRel.slice(3).split('/');
  } else if (isPosixAbsolute) {
    prefix = '/';
    segments = normRel.slice(1).split('/');
  } else {
    const baseWinMatch = /^[a-zA-Z]:\/?/.exec(normBase);
    if (baseWinMatch) {
      prefix = baseWinMatch[0].endsWith('/') ? baseWinMatch[0] : `${baseWinMatch[0]}/`;
      const baseRest = normBase.slice(baseWinMatch[0].length);
      segments = `${baseRest}/${normRel}`.split('/');
    } else if (normBase.startsWith('/')) {
      prefix = '/';
      segments = `${normBase.slice(1)}/${normRel}`.split('/');
    } else {
      segments = `${normBase}/${normRel}`.split('/');
    }
  }

  const resolved: string[] = [];
  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (resolved.length > 0 && resolved[resolved.length - 1] !== '..') {
        resolved.pop();
      } else if (!prefix) {
        resolved.push('..');
      }
    } else {
      resolved.push(seg);
    }
  }

  const result = `${prefix}${resolved.join('/')}`;
  if (typeof process !== 'undefined' && process.platform === 'win32') {
    return result.replaceAll('/', '\\');
  }
  return result;
}

const defaultCompilerOptions: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.NodeJs,
  strict: false,
  noImplicitAny: false,
  noEmit: true,
  // A .vx file names the server module it imports with its real extension.
  allowImportingTsExtensions: true,
  allowJs: true,
  skipLibCheck: true
};

/**
 * Loads TypeScript compiler options from a tsconfig.json file in the project root.
 * Falls back to default options if no tsconfig is found or if it fails to parse.
 */
export function loadTSConfig(rootDir: string): ts.CompilerOptions {
  const configPath = ts.findConfigFile(rootDir, ts.sys.fileExists, 'tsconfig.json');
  const stamp = configPath ? ts.sys.getModifiedTime?.(configPath)?.getTime() ?? 0 : 0;
  const cached = loadedConfigs.get(rootDir);
  // The same object is returned while the file is unchanged, so per-options caches downstream stay valid.
  if (cached && cached.configPath === configPath && cached.stamp === stamp) return cached.options;
  const options = readTSConfig(configPath);
  loadedConfigs.set(rootDir, { configPath, stamp, options });
  return options;
}

interface LoadedTSConfig { configPath: string | undefined; stamp: number; options: ts.CompilerOptions; }
const loadedConfigs = new Map<string, LoadedTSConfig>();

/** Forgets every loaded tsconfig. A change in an extended config is only seen after this. */
export function clearTSConfigCache(): void {
  loadedConfigs.clear();
  loadedAliases.clear();
}

function readTSConfig(configPath: string | undefined): ts.CompilerOptions {
  if (!configPath) {
    return { ...defaultCompilerOptions };
  }

  try {
    const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
    
    if (configFile.error) {
      console.warn(`VX TypeScript: Failed to read tsconfig.json at ${configPath}, using defaults`);
      return { ...defaultCompilerOptions };
    }

    const parsed = ts.parseJsonConfigFileContent(
      configFile.config,
      ts.sys,
      getDirname(configPath)
    );

    if (parsed.errors.length > 0) {
      // TS18003 ("no inputs were found") is normal for a project made only of .vx files and must not discard its options.
      const hasFatalError = parsed.errors.some((e) => e.category === ts.DiagnosticCategory.Error && e.code !== 18003);
      if (hasFatalError) {
        console.warn(`VX TypeScript: tsconfig.json has errors, using defaults`);
        return { ...defaultCompilerOptions };
      }
    }

    // Merge with defaults, letting tsconfig override specific options
    const mergedOptions: ts.CompilerOptions = {
      ...defaultCompilerOptions,
      ...parsed.options,
      // Ensure these options are always set for VX
      // The virtual program only checks one .vx file and what it imports: a project-reference build
      // (`composite`) would demand that every imported module be listed in that project's file list.
      composite: false,
      incremental: false,
      noEmit: true,
      // A .vx file names the server module it imports with its real extension.
      allowImportingTsExtensions: true,
      skipLibCheck: true
    };
    
    // Only disable incremental if not a composite project
    if (!parsed.options.composite) {
      mergedOptions.incremental = false;
    }
    
    return mergedOptions;
  } catch (error) {
    console.warn(`VX TypeScript: Error loading tsconfig.json, using defaults:`, error);
    return { ...defaultCompilerOptions };
  }
}

/** Reads `compilerOptions.paths` as absolute, reusable aliases for VX and Vite. */
export function loadTSConfigPathAliases(rootDir: string): readonly TypeScriptPathAlias[] {
  const configPath = ts.findConfigFile(rootDir, ts.sys.fileExists, 'tsconfig.json');
  if (!configPath) return Object.freeze([]);
  // Asked for once per compiled entry; the config is parsed again only when the file changes.
  const stamp = ts.sys.getModifiedTime?.(configPath)?.getTime() ?? 0;
  const cached = loadedAliases.get(rootDir);
  if (cached && cached.configPath === configPath && cached.stamp === stamp) return cached.aliases;
  const aliases = readTSConfigPathAliases(configPath);
  loadedAliases.set(rootDir, { configPath, stamp, aliases });
  return aliases;
}

const loadedAliases = new Map<string, { configPath: string; stamp: number; aliases: readonly TypeScriptPathAlias[] }>();

function readTSConfigPathAliases(configPath: string): readonly TypeScriptPathAlias[] {
  const configFile = ts.readConfigFile(configPath, ts.sys.readFile);
  if (configFile.error) return Object.freeze([]);
  const configDirectory = getDirname(configPath);
  const parsed = ts.parseJsonConfigFileContent(configFile.config, ts.sys, configDirectory);
  // Without `baseUrl`, TypeScript resolves `paths` against the config file that declares them, which may be an extended one.
  const pathsBasePath = (parsed.options as { pathsBasePath?: unknown }).pathsBasePath;
  const base = parsed.options.baseUrl ?? (typeof pathsBasePath === 'string' ? pathsBasePath : configDirectory);
  const aliases = Object.entries(parsed.options.paths ?? {}).map(([pattern, replacements]) => Object.freeze({
    pattern,
    replacements: Object.freeze((replacements ?? []).map((replacement) => resolvePath(base, replacement)))
  }));
  aliases.sort((left, right) => aliasSpecificity(right.pattern) - aliasSpecificity(left.pattern));
  return Object.freeze(aliases);
}

export function resolveTypeScriptPathAlias(
  specifier: string,
  aliases: readonly TypeScriptPathAlias[]
): readonly string[] | undefined {
  for (const alias of aliases) {
    const star = alias.pattern.indexOf('*');
    if (star < 0) {
      if (specifier === alias.pattern) return alias.replacements;
      continue;
    }
    const prefix = alias.pattern.slice(0, star);
    const suffix = alias.pattern.slice(star + 1);
    if (!specifier.startsWith(prefix) || !specifier.endsWith(suffix)) continue;
    const wildcard = specifier.slice(prefix.length, specifier.length - suffix.length || undefined);
    return alias.replacements.map((replacement) => resolvePath(replacement.replace('*', wildcard)));
  }
  return undefined;
}

function aliasSpecificity(pattern: string): number {
  const wildcard = pattern.indexOf('*');
  return (wildcard < 0 ? 1_000_000 : 0) + pattern.replace('*', '').length;
}

/**
 * Creates a cache key for TS program compilation based on source and compiler options.
 */
export function createTSProgramCacheKey(source: string, options: ts.CompilerOptions): string {
  const optionsStr = JSON.stringify(options);
  return `${source}:${optionsStr}`;
}
