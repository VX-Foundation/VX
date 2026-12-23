import type { CacheDeclaration, CachePolicyEntryNode, Diagnostic, SourcePosition } from '@vx-foundation/types';
import { createDiagnostic, DiagnosticCodes } from './errors.js';
import { readLineExpression } from './expression.js';
import type { Scanner } from './scanner.js';
import { recoverToNextLine } from './script-parser-utils.js';

/** Parses a component-owned render cache boundary: `cache fragment { ... }`. */
export function parseCacheDeclaration(
  scanner: Scanner,
  start: SourcePosition,
  diagnostics: Diagnostic[]
): CacheDeclaration {
  scanner.skipInlineWhitespace();
  const target = scanner.readIdentifier();
  if (target !== 'fragment') {
    diagnostics.push(createDiagnostic(
      DiagnosticCodes.SyntaxError,
      `Unknown cache target '${target || '<missing>'}'.`,
      scanner.span(start),
      { suggestion: "Use 'cache fragment { ... }' for a component render cache boundary." }
    ));
  }

  scanner.skipWhitespaceAndComments();
  const entries: CachePolicyEntryNode[] = [];
  if (!scanner.match('{')) {
    diagnostics.push(createDiagnostic(
      DiagnosticCodes.ExpectedToken,
      "Expected '{' after 'cache fragment'.",
      scanner.span(start)
    ));
    recoverToNextLine(scanner);
    return { kind: 'CacheDeclaration', target: 'fragment', side: 'server', entries, span: scanner.span(start) };
  }

  while (!scanner.isAtEnd) {
    scanner.skipWhitespaceAndComments();
    if (scanner.peek() === '}') {
      scanner.advance();
      return { kind: 'CacheDeclaration', target: 'fragment', side: 'server', entries, span: scanner.span(start) };
    }

    const entryStart = scanner.position();
    const name = scanner.readIdentifier();
    scanner.skipInlineWhitespace();
    if (!name || !scanner.match(':')) {
      diagnostics.push(createDiagnostic(
        DiagnosticCodes.ExpectedToken,
        "Expected a fragment cache policy entry in the form 'name: value'.",
        scanner.span(entryStart)
      ));
      recoverToNextLine(scanner);
      continue;
    }
    scanner.skipInlineWhitespace();
    const expression = readLineExpression(scanner, ['}']);
    entries.push({ kind: 'CachePolicyEntry', name, expression, span: scanner.span(entryStart) });
  }

  diagnostics.push(createDiagnostic(
    DiagnosticCodes.ExpectedToken,
    "Expected '}' to close the fragment cache block.",
    scanner.span(start)
  ));
  return { kind: 'CacheDeclaration', target: 'fragment', side: 'server', entries, span: scanner.span(start) };
}
