import ts from 'typescript';

export interface InterpolatedExpression {
  source: string;
  expressions: readonly string[];
}

/**
 * Expands VX string interpolation into a JavaScript expression while leaving
 * ordinary string literals untouched. Interpolation is only recognized when
 * the entire source expression is a string literal.
 */
export function expandInterpolatedExpression(source: string): InterpolatedExpression {
  const file = ts.createSourceFile(
    'vx-interpolation.ts',
    `const __vx = (${source});`,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TS
  );
  const statement = file.statements[0];
  if (!statement || !ts.isVariableStatement(statement)) return { source, expressions: [] };
  let initializer = statement.declarationList.declarations[0]?.initializer;
  while (initializer && ts.isParenthesizedExpression(initializer)) initializer = initializer.expression;
  if (!initializer || (!ts.isStringLiteral(initializer) && !ts.isNoSubstitutionTemplateLiteral(initializer))) {
    return { source, expressions: [] };
  }

  const value = initializer.text;
  const parts: string[] = [];
  const expressions: string[] = [];
  let cursor = 0;

  for (const match of interpolations(value)) {
    const expression = value.slice(match.start + 2, match.end - 2).trim();
    if (!expression) continue;
    const literal = value.slice(cursor, match.start);
    if (literal) parts.push(JSON.stringify(literal));
    parts.push(`String(${expression})`);
    expressions.push(expression);
    cursor = match.end;
  }

  if (expressions.length === 0) return { source, expressions };
  const trailing = value.slice(cursor);
  if (trailing) parts.push(JSON.stringify(trailing));
  return { source: parts.length > 0 ? parts.join(' + ') : `""`, expressions };
}

/**
 * Locates `{{ expression }}` spans. The closing `}}` is the first one found at brace depth zero
 * outside string literals, so object literals such as `{{ fn({ a: { b: 1 }}) }}` stay intact.
 */
function interpolations(value: string): { start: number; end: number }[] {
  const found: { start: number; end: number }[] = [];
  let index = 0;
  while (index < value.length) {
    const start = value.indexOf('{{', index);
    if (start === -1) break;
    let depth = 0;
    let quote = '';
    let end = -1;
    for (let position = start + 2; position < value.length; position += 1) {
      const char = value[position]!;
      if (quote) {
        if (char === '\\') position += 1;
        else if (char === quote) quote = '';
        continue;
      }
      if (char === '"' || char === "'" || char === '`') quote = char;
      else if (char === '{' || char === '(' || char === '[') depth += 1;
      else if (char === ')' || char === ']') depth -= 1;
      else if (char === '}') {
        if (depth === 0 && value[position + 1] === '}') { end = position + 2; break; }
        depth -= 1;
      }
    }
    if (end === -1) break;
    found.push({ start, end });
    index = end;
  }
  return found;
}
