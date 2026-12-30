/**
 * VX action, effect and lifecycle bodies may write a condition without parentheses, as views do:
 * `if count > 0 {`. The rest of a body is JavaScript, so the condition is wrapped before any
 * JavaScript tooling (code generation, type-checking) reads it. Line count and line starts are kept,
 * so diagnostics still point at the right line.
 */

export function normalizeControlFlow(body: string): string {
  if (!body.includes('if') && !body.includes('while')) return body;
  return body
    .split('\n')
    .map((line) => {
      const match = matchConditionLine(line.endsWith('\r') ? line.slice(0, -1) : line);
      if (!match) return line;
      if (isSingleParenthesizedGroup(match.condition)) return line;
      return `${match.head} (${match.condition}) {${line.endsWith('\r') ? '\r' : ''}`;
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

const LINE_BREAK = /[\r\n\u2028\u2029]/;

function isSpace(char: string | undefined): boolean {
  return char !== undefined && /\s/.test(char);
}

function isBlank(char: string | undefined): boolean {
  return char === ' ' || char === '\t';
}

/**
 * Reads a line of the form `if condition {`, `while condition {` or `} else if condition {`: the head
 * is everything up to the keyword, the condition is what lies between the keyword and the `{` that
 * ends the line. The line is read once from each end, so its length is all that the time depends on.
 */
function matchConditionLine(line: string): { readonly head: string; readonly condition: string } | undefined {
  let index = 0;
  while (isSpace(line[index])) index += 1;
  if (line[index] === '}') {
    index += 1;
    while (isSpace(line[index])) index += 1;
    if (!line.startsWith('else', index)) return undefined;
    index += 'else'.length;
    const afterElse = index;
    while (isSpace(line[index])) index += 1;
    if (index === afterElse) return undefined;
  }
  const keyword = line.startsWith('if', index) ? 'if' : line.startsWith('while', index) ? 'while' : undefined;
  if (!keyword) return undefined;
  const headEnd = index + keyword.length;
  let conditionStart = headEnd;
  while (isBlank(line[conditionStart])) conditionStart += 1;
  if (conditionStart === headEnd) return undefined;

  let brace = line.length - 1;
  while (brace >= conditionStart && isBlank(line[brace])) brace -= 1;
  if (brace < conditionStart || line[brace] !== '{') return undefined;
  let conditionEnd = brace;
  while (conditionEnd > conditionStart && isBlank(line[conditionEnd - 1])) conditionEnd -= 1;

  const head = line.slice(0, headEnd);
  if (conditionEnd > conditionStart) {
    const condition = line.slice(conditionStart, conditionEnd);
    return LINE_BREAK.test(condition) ? undefined : { head, condition };
  }
  // Nothing but blanks between the keyword and the brace: the last blank stands for the condition,
  // when there is another one left to separate it from the keyword.
  return conditionStart - headEnd >= 2 ? { head, condition: line[conditionStart - 1]! } : undefined;
}
