import type { ScriptBlockNode } from '@vx-foundation/types';

/**
 * A `.vx` file may import an ordinary TypeScript or JavaScript module of the project (a database client,
 * a mailer, shared business rules). Such a module never reaches the browser: its bindings exist only in
 * the server build and may be used only by `server` declarations.
 */
export const SERVER_MODULE_EXTENSIONS: ReadonlySet<string> = new Set(['.ts', '.mts', '.js', '.mjs']);

export function isServerModuleSpecifier(source: string): boolean {
  const dot = source.lastIndexOf('.');
  if (dot < 0 || source.lastIndexOf('/') > dot) return false;
  return SERVER_MODULE_EXTENSIONS.has(source.slice(dot).toLowerCase());
}

/** Local names bound by server-module imports of a script. */
export function serverModuleNames(script: ScriptBlockNode | undefined): ReadonlySet<string> {
  const names = new Set<string>();
  for (const statement of script?.statements ?? []) {
    if (statement.kind !== 'ImportDeclaration' || !isServerModuleSpecifier(statement.source)) continue;
    if (statement.defaultImport) names.add(statement.defaultImport);
    for (const specifier of statement.specifiers) names.add(specifier.local);
  }
  return names;
}
