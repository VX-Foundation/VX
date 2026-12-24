/**
 * VX action, effect and lifecycle bodies may write a condition without parentheses, as views do:
 * `if count > 0 {`. The rest of a body is JavaScript, so the condition is wrapped before any
 * JavaScript tooling (code generation, type-checking) reads it. Line count and line starts are kept,
 * so diagnostics still point at the right line.
 */
const CONDITION_LINE = /^(\s*(?:\}\s*else\s+)?(?:if|while))[ \t]+(.+?)[ \t]*\{[ \t]*$/;

export function normalizeControlFlow(body: string): string {
  if (!body.includes('if') && !body.includes('while')) return body;
  return body
    .split('\n')
    .map((line) => {
      const match = CONDITION_LINE.exec(line.endsWith('\r') ? line.slice(0, -1) : line);
      if (!match) return line;
      const condition = match[2]!;
      if (isSingleParenthesizedGroup(condition)) return line;
      return `${match[1]} (${condition}) {${line.endsWith('\r') ? '\r' : ''}`;
    })
    .join('\n');
}

/** True for `(a && b)`, false for `(a || b) && c` and for `a`. Parentheses inside strings are ignored. */
function isSingleParenthesizedGroup(condition: string): boolean {
  if (!condition.startsWith('(') || !condition.endsWith(')')) return false;
  let depth = 0;
  let quote: string | undefined;
  for (let index = 0; index < condition.length; index += 1) {
    const char = condition[index]!;
    if (quote) {
      if (char === '\\') index += 1;
      else if (char === quote) quote = undefined;
      continue;
    }
    if (char === '"' || char === "'" || char === '`') quote = char;
    else if (char === '(') depth += 1;
    else if (char === ')') {
      depth -= 1;
      if (depth === 0 && index < condition.length - 1) return false;
    }
  }
  return depth === 0;
}
