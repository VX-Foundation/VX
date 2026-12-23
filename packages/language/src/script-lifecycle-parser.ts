import type { Diagnostic, LifecycleDirective, LifecycleDirectiveName } from '@vx-foundation/types';
import { createDiagnostic, DiagnosticCodes } from './errors.js';
import { readLiteralOrComment } from './expression.js';
import { type Scanner } from './scanner.js';
import { recoverToNextLine } from './script-parser-utils.js';

const LIFECYCLE_NAMES: readonly LifecycleDirectiveName[] = ['mount', 'unmount', 'update', 'auth'];

export function parseLifecycleDirective(scanner: Scanner, diagnostics: Diagnostic[]): LifecycleDirective {
  const start = scanner.position();
  scanner.advance(); // consume '@'
  const name = scanner.readIdentifier();

  if (!LIFECYCLE_NAMES.includes(name as LifecycleDirectiveName)) {
    diagnostics.push(
      createDiagnostic(
        DiagnosticCodes.UnknownDataStatement,
        `Unknown lifecycle directive '@${name}'. Expected one of: ${LIFECYCLE_NAMES.map((n) => `@${n}`).join(', ')}.`,
        scanner.span(start)
      )
    );
  }

  recoverToNextLine(scanner);
  scanner.skipWhitespaceAndComments();

  const { body, terminated } = readUntilDirectiveEnd(scanner, name);

  if (!terminated) {
    diagnostics.push(
      createDiagnostic(
        DiagnosticCodes.UnterminatedLifecycleBlock,
        `'@${name}' is never closed with '@end ${name}'.`,
        scanner.span(start)
      )
    );
  }

  return {
    kind: 'LifecycleDirective',
    name: name as LifecycleDirectiveName,
    side: 'client',
    body,
    span: scanner.span(start)
  };
}

function readUntilDirectiveEnd(scanner: Scanner, name: string): { body: string; terminated: boolean } {
  let body = '';

  while (!scanner.isAtEnd) {
    if (scanner.matchDirectiveEnd(name)) {
      return { body: body.trim(), terminated: true };
    }

    // Strings, template literals, comments and regular expressions are skipped as units, so a quote
    // inside a comment cannot hide the closing directive.
    const literal = readLiteralOrComment(scanner);
    if (literal !== undefined) {
      body += literal;
      continue;
    }

    body += scanner.advance();
  }

  return { body: body.trim(), terminated: false };
}
