import type { Diagnostic, MetaEntryNode, SourcePosition } from '@vx-foundation/types';

import { createDiagnostic, DiagnosticCodes } from './errors.js';
import { Scanner } from './scanner.js';

const META_FIELDS = new Set([
  'title', 'titleTemplate', 'description', 'language', 'canonical', 'image',
  'index', 'robots', 'type', 'siteName', 'locale', 'twitterCard',
  'alternates', 'openGraph', 'twitter', 'structuredData', 'custom'
]);

/** Parses the deliberately compact, expression-based `#meta` region. */
export function parseMetaBlock(
  source: string,
  filePath: string,
  start: SourcePosition
): { entries: MetaEntryNode[]; diagnostics: Diagnostic[] } {
  const scanner = new Scanner(source, filePath, start);
  const entries: MetaEntryNode[] = [];
  const diagnostics: Diagnostic[] = [];
  const seen = new Set<string>();

  while (!scanner.isAtEnd) {
    scanner.skipWhitespace();
    if (scanner.isAtEnd) break;
    const entryStart = scanner.position();
    if (scanner.lookingAt('//')) {
      scanner.advanceUntil('\n');
      continue;
    }
    const name = scanner.readIdentifier();
    if (!name) {
      diagnostics.push(createDiagnostic(DiagnosticCodes.SyntaxError, "Expected a metadata field name.", scanner.span(entryStart)));
      scanner.advanceUntil('\n');
      continue;
    }
    scanner.skipInlineWhitespace();
    if (!scanner.match(':')) {
      diagnostics.push(createDiagnostic(DiagnosticCodes.SyntaxError, `Expected ':' after metadata field '${name}'.`, scanner.span(entryStart)));
      scanner.advanceUntil('\n');
      continue;
    }
    scanner.skipInlineWhitespace();
    const expressionStart = scanner.position();
    const text = scanner.readUntil('\n').trim();
    if (!META_FIELDS.has(name)) {
      diagnostics.push(createDiagnostic(
        DiagnosticCodes.SyntaxError,
        `Unknown metadata field '${name}'.`,
        scanner.span(entryStart),
        { suggestion: `Use one of: ${[...META_FIELDS].join(', ')}.` }
      ));
      continue;
    }
    if (seen.has(name)) {
      diagnostics.push(createDiagnostic(DiagnosticCodes.SyntaxError, `Duplicate metadata field '${name}'.`, scanner.span(entryStart)));
      continue;
    }
    if (!text) {
      diagnostics.push(createDiagnostic(DiagnosticCodes.SyntaxError, `Metadata field '${name}' requires a value.`, scanner.span(expressionStart)));
      continue;
    }
    seen.add(name);
    entries.push({
      kind: 'MetaEntry',
      name,
      expression: { kind: 'Expression', text, span: scanner.span(expressionStart) },
      span: scanner.span(entryStart)
    });
  }

  return { entries, diagnostics };
}
