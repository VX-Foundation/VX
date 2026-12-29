#!/usr/bin/env node
// Every package a published file imports must be listed by the package that ships the file.
// An import that only works because another package happens to install the same dependency
// breaks under a strict installation (Yarn Plug'n'Play, pnpm without hoisting).
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const builtins = new Set(builtinModules);
const failures = [];

for (const folder of readdirSync(join(root, 'packages')).sort()) {
  const directory = join(root, 'packages', folder);
  const manifestPath = join(directory, 'package.json');
  if (!existsSync(manifestPath) || !existsSync(join(directory, 'dist'))) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (manifest.private) continue;
  const declared = new Set([manifest.name, ...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {}), ...Object.keys(manifest.optionalDependencies ?? {})]);
  for (const file of javascriptFiles(join(directory, 'dist'))) {
    for (const specifier of importedSpecifiers(file)) {
      const name = packageName(specifier);
      if (name && !declared.has(name)) failures.push(`${manifest.name}: ${relative(root, file).replaceAll('\\', '/')} imports '${specifier}', and '${name}' is not in its dependencies.`);
    }
  }
}

if (failures.length > 0) {
  console.error(`Undeclared dependencies:\n${[...new Set(failures)].map((line) => `  ${line}`).join('\n')}`);
  process.exit(1);
}
console.log('Every published file imports only packages its own package declares.');

function javascriptFiles(directory) {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    return statSync(path).isDirectory() ? javascriptFiles(path) : /\.(?:js|mjs|cjs)$/u.test(entry) ? [path] : [];
  });
}

/** Static imports, re-exports and `import('literal')` of the file, read from its syntax tree: an import written inside a string is not one. */
function importedSpecifiers(file) {
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false, ts.ScriptKind.JS);
  const found = [];
  const visit = (node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) found.push(node.moduleSpecifier.text);
    else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword && node.arguments[0] && ts.isStringLiteralLike(node.arguments[0])) found.push(node.arguments[0].text);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function packageName(specifier) {
  if (specifier.startsWith('.') || specifier.startsWith('/') || specifier.startsWith('node:') || specifier.startsWith('virtual:') || specifier.startsWith('#')) return undefined;
  const name = specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0];
  return builtins.has(name) ? undefined : name;
}
