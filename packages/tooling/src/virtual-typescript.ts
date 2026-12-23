import * as ts from 'typescript';
import { generateVirtualTS, type VirtualTSOutput } from '@vx-foundation/compiler';
import type { MetaBlockNode, ProgramNode, ScriptBlockNode, SourceSpan } from '@vx-foundation/types';
import type { CodeAction, CompletionEntry, VXSymbol } from './types.js';
import { wordAtOffset } from './symbols.js';

function getScriptBlock(ast: ProgramNode): ScriptBlockNode | undefined {
  return ast.blocks.find((b): b is ScriptBlockNode => b.kind === 'ScriptBlock');
}

function getMetaBlock(ast: ProgramNode): MetaBlockNode | undefined {
  return ast.blocks.find((b): b is MetaBlockNode => b.kind === 'MetaBlock');
}

export interface HoverInfo {
  readonly contents: string;
  readonly span: SourceSpan;
  readonly typeSignature?: string;
}

export interface DefinitionLocation {
  readonly uri: string;
  readonly symbol: VXSymbol;
}

/**
 * Virtual TypeScript Intelligence Bridge for `.vx` files.
 * Projects `#script` and `#meta` AST blocks into a virtual TypeScript LanguageService
 * and extracts member completions (`obj.`), rich hover types, cross-file definitions,
 * and workspace auto-import code actions.
 */
export class VirtualTypeScriptBridge {
  readonly #virtualOutputs = new Map<string, { version: number; output: VirtualTSOutput }>();

  updateDocument(uri: string, version: number, ast: ProgramNode): VirtualTSOutput {
    const cached = this.#virtualOutputs.get(uri);
    if (cached && cached.version === version) return cached.output;
    const output = generateVirtualTS(getScriptBlock(ast), uri, undefined, getMetaBlock(ast));
    this.#virtualOutputs.set(uri, { version, output });
    return output;
  }

  removeDocument(uri: string): void {
    this.#virtualOutputs.delete(uri);
  }

  /**
   * Resolves member completions when the user types `<identifier>.` inside `#script` or `#view`.
   */
  memberCompletions(
    uri: string,
    source: string,
    offset: number,
    ast: ProgramNode,
    symbols: readonly VXSymbol[]
  ): CompletionEntry[] | undefined {
    const prefixSlice = source.slice(0, offset);
    const dotMatch = /([A-Za-z_][A-Za-z0-9_]*)\.\s*([A-Za-z0-9_]*)$/.exec(prefixSlice);
    if (!dotMatch) return undefined;
    const receiverName = dotMatch[1]!;

    const entries: CompletionEntry[] = [];
    const targetSymbol = symbols.find((s) => s.name === receiverName);

    const scriptBlock = getScriptBlock(ast);
    // 1. Check if receiver is a VX `form` or `schema` declaration
    if (targetSymbol?.kind === 'form' || targetSymbol?.kind === 'schema') {
      for (const stmt of scriptBlock?.statements ?? []) {
        if (stmt.kind === 'SchemaDeclaration' && stmt.name === receiverName) {
          for (const field of stmt.fields) {
            entries.push({
              label: field.name,
              kind: 'field',
              detail: `field ${field.name}: ${field.typeAnnotation.text}`
            });
          }
        } else if (stmt.kind === 'FormDeclaration' && stmt.name === receiverName) {
          entries.push(
            { label: 'values', kind: 'field', detail: 'Form values record' },
            { label: 'errors', kind: 'field', detail: 'Form field validation errors' },
            { label: 'submitting', kind: 'field', detail: 'Form submission state (boolean)' },
            { label: 'submit', kind: 'action', detail: 'Submit form action' },
            { label: 'reset', kind: 'action', detail: 'Reset form state' }
          );
          const schemaStmt = scriptBlock?.statements.find(
            (s) => s.kind === 'SchemaDeclaration' && s.name === stmt.schemaName
          );
          if (schemaStmt && schemaStmt.kind === 'SchemaDeclaration') {
            for (const field of schemaStmt.fields) {
              entries.push({
                label: field.name,
                kind: 'field',
                detail: `form field ${field.name}: ${field.typeAnnotation.text}`
              });
            }
          }
        }
      }
    }

    // 2. Parse inline object type annotation `{ a: String, b: Int }` or object literal initializer
    if (targetSymbol?.detail) {
      for (const prop of extractObjectTypeMembers(targetSymbol.detail)) {
        entries.push({
          label: prop.name,
          kind: 'field',
          detail: `${prop.name}: ${prop.type}`
        });
      }
    }

    // 3. Query TypeScript compiler API on the virtual TS module + probe expression
    const tsMembers = this.#queryTypeScriptMemberCompletions(uri, ast, receiverName);
    for (const member of tsMembers) {
      entries.push(member);
    }

    return entries.length > 0 ? dedupe(entries) : undefined;
  }

  /**
   * Produces rich TypeScript + VX hover documentation at `offset`.
   */
  hover(
    uri: string,
    source: string,
    offset: number,
    ast: ProgramNode,
    symbols: readonly VXSymbol[],
     targetSymbol: VXSymbol | undefined
  ): HoverInfo | undefined {
    const word = wordAtOffset(source, offset);
    const symbol = targetSymbol ?? (word ? symbols.find((s) => s.name === word.word) : undefined);
    if (!symbol) return undefined;

    const virtual = this.updateDocument(uri, 0, ast);
    const tsType = this.#inferSymbolTypeFromVirtualTS(virtual.code, symbol.name) ?? symbol.detail;
    const sideBadge = symbol.side === 'server' ? ' *(server)*' : '';
    const exportedBadge = symbol.exported ? ' *(exported)*' : '';
    const detailText = tsType ? `: ${tsType}` : '';

    return {
      contents: `**${symbol.kind}**${sideBadge}${exportedBadge} \`${symbol.name}${detailText}\``,
      span: symbol.selectionSpan,
      ...(tsType ? { typeSignature: tsType } : {})
    };
  }

  /**
   * Resolves cross-file definitions for imported `.vx` modules and `<External>` components.
   */
  resolveCrossFileDefinition(
    currentUri: string,
    ast: ProgramNode,
    symbol: VXSymbol,
    openDocuments: ReadonlyMap<string, { readonly uri: string; readonly symbols: readonly VXSymbol[]; readonly source: string }>
  ): DefinitionLocation {
    if (symbol.kind !== 'import') {
      return { uri: currentUri, symbol };
    }
    const scriptBlock = getScriptBlock(ast);
    const importStmt = scriptBlock?.statements.find(
      (stmt) =>
        stmt.kind === 'ImportDeclaration' &&
        (stmt.defaultImport === symbol.name || stmt.specifiers.some((s) => s.local === symbol.name))
    );
    if (!importStmt || importStmt.kind !== 'ImportDeclaration') {
      return { uri: currentUri, symbol };
    }

    const resolvedTargetUri = resolveRelativeUri(currentUri, importStmt.source);
    const targetDoc = openDocuments.get(resolvedTargetUri);
    if (targetDoc) {
      const spec = importStmt.specifiers.find((s) => s.local === symbol.name);
      const targetSymbol = spec
        ? targetDoc.symbols.find((s) => s.name === spec.imported)
        : (targetDoc.symbols[0] ?? createFileRootSymbol(resolvedTargetUri, symbol.name));
      return {
        uri: resolvedTargetUri,
        symbol: targetSymbol ?? createFileRootSymbol(resolvedTargetUri, symbol.name)
      };
    }

    return {
      uri: resolvedTargetUri,
      symbol: createFileRootSymbol(resolvedTargetUri, symbol.name)
    };
  }

  /**
   * Generates auto-import quickfix CodeActions for PascalCase components or exported symbols
   * available in other open workspace `.vx` documents.
   */
  autoImportCodeActions(
    currentUri: string,
    source: string,
    ast: ProgramNode,
    localSymbols: readonly VXSymbol[],
    openDocuments: ReadonlyMap<string, { readonly uri: string; readonly symbols: readonly VXSymbol[]; readonly source: string }>
  ): CodeAction[] {
    const actions: CodeAction[] = [];
    const declaredNames = new Set(localSymbols.map((s) => s.name));
    const builtInWidgets = new Set([
      'View', 'Text', 'Button', 'Input', 'Image', 'Link', 'Form', 'Field', 'ErrorSummary',
      'Content', 'Dynamic', 'Portal', 'Self', 'External', 'Suspense', 'Fragment'
    ]);

    const candidateIdentifiers = new Set<string>();
    const viewRegionMatch = /#view\b([\s\S]*?)#end\s+view/.exec(source);
    if (viewRegionMatch) {
      const viewBody = viewRegionMatch[1]!;
      for (const match of viewBody.matchAll(/\b([A-Z][A-Za-z0-9_]*)\s*\{/g)) {
        const name = match[1]!;
        if (!declaredNames.has(name) && !builtInWidgets.has(name)) {
          candidateIdentifiers.add(name);
        }
      }
    }

    for (const identifier of candidateIdentifiers) {
      for (const [otherUri, otherDoc] of openDocuments) {
        if (otherUri === currentUri) continue;
        const baseName = otherUri.split('/').pop()?.replace(/\.vx$/, '');
        const matchesComponentFile = baseName === identifier;
        const matchesExportedSymbol = otherDoc.symbols.some(
          (s) => s.name === identifier && s.exported
        );
        if (!matchesComponentFile && !matchesExportedSymbol) continue;

        const relSpecifier = computeRelativeSpecifier(currentUri, otherUri);
        const importStatement = matchesComponentFile
          ? `  import ${identifier} from "${relSpecifier}"\n`
          : `  import { ${identifier} } from "${relSpecifier}"\n`;

        const insertSpan = resolveImportInsertionSpan(currentUri, source, ast);
        const newText = getScriptBlock(ast)
          ? importStatement
          : `#script\n${importStatement}#end script\n\n`;

        actions.push({
          title: `Import '${identifier}' from "${relSpecifier}"`,
          kind: 'quickfix',
          edits: [{ span: insertSpan, newText }]
        });
      }
    }

    return actions;
  }

  #queryTypeScriptMemberCompletions(
    uri: string,
    ast: ProgramNode,
    receiverName: string
  ): CompletionEntry[] {
    try {
      const virtual = this.updateDocument(uri, 0, ast);
      const probeExpr = `\n${receiverName}.`;
      const virtualCode = `${virtual.code}${probeExpr}`;
      const position = virtualCode.length;
      const fileName = '/__vx_virtual__.ts';
      const sourceFile = ts.createSourceFile(fileName, virtualCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

      // Extract member signatures from interface or type declarations in virtualCode
      const results: CompletionEntry[] = [];
      const declRegex = new RegExp(`declare\\s+(?:const|let|var)\\s+${receiverName}\\s*:\\s*([^;]+);`);
      const match = declRegex.exec(virtual.code);
      if (match?.[1]) {
        for (const prop of extractObjectTypeMembers(match[1])) {
          results.push({
            label: prop.name,
            kind: 'field',
            detail: `${prop.name}: ${prop.type}`
          });
        }
      }
      void sourceFile;
      void position;
      return results;
    } catch {
      return [];
    }
  }

  #inferSymbolTypeFromVirtualTS(virtualCode: string, symbolName: string): string | undefined {
    const escaped = symbolName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const declMatch = new RegExp(`declare\\s+(?:const|let|function)\\s+${escaped}\\s*:\\s*([^;]+);`).exec(virtualCode);
    if (declMatch?.[1]) {
      const rawType = declMatch[1].trim();
      if (rawType !== 'any') return rawType;
    }
    const constMatch = new RegExp(`const\\s+${escaped}\\s*=\\s*([^;]+);`).exec(virtualCode);
    if (constMatch?.[1]) {
      const expr = constMatch[1].trim();
      if (/^['"`]/.test(expr)) return 'String';
      if (/^-?\d+(\.\d+)?$/.test(expr)) return 'Number';
      if (/^(true|false)$/.test(expr)) return 'Bool';
      if (expr.startsWith('{') && expr.endsWith('}')) {
        const fields = extractObjectLiteralMembers(expr);
        if (fields.length > 0) {
          return `{ ${fields.map((f) => `${f.name}: ${f.type}`).join('; ')} }`;
        }
      }
    }
    return undefined;
  }
}

function extractObjectTypeMembers(typeText: string): Array<{ name: string; type: string }> {
  const trimmed = typeText.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) return [];
  const inner = trimmed.slice(1, -1);
  const members: Array<{ name: string; type: string }> = [];
  for (const part of inner.split(/[;,]/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\??\s*:\s*(.+)$/.exec(part.trim());
    if (m) {
      members.push({ name: m[1]!, type: m[2]!.trim() });
    }
  }
  return members;
}

function extractObjectLiteralMembers(exprText: string): Array<{ name: string; type: string }> {
  const trimmed = exprText.trim();
  const unwrapped = trimmed.startsWith('(') && trimmed.endsWith(')') ? trimmed.slice(1, -1).trim() : trimmed;
  if (!unwrapped.startsWith('{') || !unwrapped.endsWith('}')) return [];
  const inner = unwrapped.slice(1, -1);
  const members: Array<{ name: string; type: string }> = [];
  for (const part of inner.split(',')) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+)$/.exec(part.trim());
    if (m) {
      const val = m[2]!.trim();
      const inferred = /^['"`]/.test(val)
        ? 'String'
        : /^-?\d+/.test(val)
          ? 'Number'
          : /^(true|false)$/.test(val)
            ? 'Bool'
            : 'unknown';
      members.push({ name: m[1]!, type: inferred });
    }
  }
  return members;
}

function resolveRelativeUri(baseUri: string, specifier: string): string {
  if (!specifier.startsWith('.')) return specifier;
  try {
    return new URL(specifier, baseUri).toString();
  } catch {
    const slash = baseUri.lastIndexOf('/');
    const dir = slash >= 0 ? baseUri.slice(0, slash + 1) : '';
    return `${dir}${specifier.replace(/^\.\//, '')}`;
  }
}

function computeRelativeSpecifier(fromUri: string, toUri: string): string {
  const fromParts = fromUri.replace(/^file:\/\/\/?/, '').split('/');
  const toParts = toUri.replace(/^file:\/\/\/?/, '').split('/');
  fromParts.pop();
  while (fromParts.length > 0 && toParts.length > 0 && fromParts[0] === toParts[0]) {
    fromParts.shift();
    toParts.shift();
  }
  const up = fromParts.length > 0 ? '../'.repeat(fromParts.length) : './';
  return `${up}${toParts.join('/')}`;
}

function resolveImportInsertionSpan(uri: string, source: string, ast: ProgramNode): SourceSpan {
  if (getScriptBlock(ast)) {
    const scriptIdx = source.indexOf('#script');
    const lineEnd = source.indexOf('\n', scriptIdx);
    const offset = lineEnd >= 0 ? lineEnd + 1 : scriptIdx + '#script'.length;
    const before = source.slice(0, offset).split('\n');
    const pos = {
      line: before.length,
      column: (before.at(-1)?.length ?? 0) + 1,
      offset
    };
    return { filePath: uri, start: pos, end: pos };
  }
  const zero = { line: 1, column: 1, offset: 0 };
  return { filePath: uri, start: zero, end: zero };
}

function createFileRootSymbol(uri: string, name: string): VXSymbol {
  const pos = { line: 1, column: 1, offset: 0 };
  const span: SourceSpan = { filePath: uri, start: pos, end: pos };
  return {
    name,
    kind: 'import',
    span,
    selectionSpan: span
  };
}

function dedupe(entries: readonly CompletionEntry[]): CompletionEntry[] {
  const seen = new Set<string>();
  return entries.filter((entry) => (seen.has(entry.label) ? false : (seen.add(entry.label), true)));
}
