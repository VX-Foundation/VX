import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type * as TypeScript from 'typescript';

export interface ProjectTypeDiagnostic { file: string; line: number; column: number; code: string; message: string; }
export interface ProjectTypeCheck { files: number; diagnostics: ProjectTypeDiagnostic[]; }

/**
 * Type checks the TypeScript files the project's own `tsconfig.json` lists: services, controllers,
 * endpoints, `vx.config.ts`. The compiler checks the `#script` of a `.vx` file; without this, the
 * code of an API, which has no `.vx` file, was not checked by any command.
 * Returns `undefined` when the project has no `tsconfig.json` or its dependencies are not installed.
 */
export function typeCheckProject(root: string): ProjectTypeCheck | undefined {
  const configPath = join(root, 'tsconfig.json');
  // Types come from the installed dependencies: before the installation there is nothing to check against.
  if (!existsSync(configPath) || !dependenciesInstalled(root)) return undefined;
  const ts = loadTypeScript(root);
  const read = ts.readConfigFile(configPath, (file) => ts.sys.readFile(file));
  const parsed = read.error ? undefined : ts.parseJsonConfigFileContent(read.config, ts.sys, root, { noEmit: true }, configPath);
  // A configuration that lists no file is not an error here: a project may have only `.vx` files.
  const configErrors = [...(read.error ? [read.error] : []), ...(parsed?.errors ?? []).filter((diagnostic) => diagnostic.code !== 18003)];
  const files = parsed?.fileNames ?? [];
  const program = parsed && files.length > 0 ? ts.createProgram({ rootNames: files, options: parsed.options, ...(parsed.projectReferences ? { projectReferences: parsed.projectReferences } : {}) }) : undefined;
  const found = [...configErrors, ...(program ? ts.getPreEmitDiagnostics(program) : [])].filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
  return {
    files: files.length,
    diagnostics: found.map((diagnostic) => {
      const position = diagnostic.file && diagnostic.start !== undefined ? diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start) : undefined;
      return {
        file: diagnostic.file?.fileName ?? configPath,
        line: (position?.line ?? 0) + 1,
        column: (position?.character ?? 0) + 1,
        code: `TS${diagnostic.code}`,
        message: ts.flattenDiagnosticMessageText(diagnostic.messageText, ' ')
      };
    })
  };
}

/** The TypeScript the project installed, so the check agrees with its editor; the framework's own otherwise. */
function loadTypeScript(root: string): typeof TypeScript {
  try { return createRequire(join(root, 'package.json'))('typescript') as typeof TypeScript; }
  catch { return createRequire(import.meta.url)('typescript') as typeof TypeScript; }
}

/**
 * True when the packages the project lists are installed, in its own `node_modules` or in the one
 * of a workspace above it. A project that lists none has nothing to wait for.
 */
function dependenciesInstalled(root: string): boolean {
  let listed: string[];
  try {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, Record<string, string> | undefined>;
    listed = ['dependencies', 'devDependencies', 'peerDependencies'].flatMap((field) => Object.keys(manifest[field] ?? {}));
  } catch { return true; }
  return listed.every((name) => {
    for (let directory = root; ; directory = dirname(directory)) {
      if (existsSync(join(directory, 'node_modules', name))) return true;
      if (dirname(directory) === directory) return false;
    }
  });
}
