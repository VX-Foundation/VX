import type {
  ConstDeclaration, DeriveDeclaration, Diagnostic, ExecutionSide, PropDeclaration,
  SourcePosition, StateDeclaration, TypeExpressionNode
} from '@vx-foundation/types';
import { createDiagnostic, DiagnosticCodes } from './errors.js';
import { readLineExpression } from './expression.js';
import type { Scanner } from './scanner.js';

export function parseValueDeclaration(
  scanner: Scanner,
  keyword: 'prop' | 'const' | 'state' | 'derive',
  side: ExecutionSide,
  start: SourcePosition,
  diagnostics: Diagnostic[]
): PropDeclaration | ConstDeclaration | StateDeclaration | DeriveDeclaration {
  scanner.skipInlineWhitespace();
  const nameStart = scanner.position();
  const name = scanner.readIdentifier();
  if (!name) {
    diagnostics.push(createDiagnostic(DiagnosticCodes.ExpectedToken, `Expected a name after '${keyword}'.`, scanner.span(nameStart)));
  }
  scanner.skipInlineWhitespace();
  scanner.match(':');
  scanner.skipInlineWhitespace();
  const type = readLineExpression(scanner, ['=']);
  const typeAnnotation: TypeExpressionNode = { ...type, kind: 'TypeExpression' };

  const hasInitializer = scanner.match('=');
  scanner.skipInlineWhitespace();
  const value = readLineExpression(scanner);
  if ((hasInitializer || keyword !== 'prop') && !value.text) {
    diagnostics.push(createDiagnostic(DiagnosticCodes.ExpectedToken, `Expected an initializer for '${keyword} ${name}'.`, value.span));
  }
  const fields = { name, side, typeAnnotation, span: scanner.span(start) };
  switch (keyword) {
    case 'prop': return { ...fields, kind: 'PropDeclaration', ...(hasInitializer ? { defaultValue: value } : {}) };
    case 'const': return { ...fields, kind: 'ConstDeclaration', initializer: value };
    case 'state': return { ...fields, kind: 'StateDeclaration', initializer: value };
    case 'derive': return { ...fields, kind: 'DeriveDeclaration', expression: value };
  }
}
