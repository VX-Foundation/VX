/** Detect a runtime process.env reference while ignoring literals and comments. */
export function containsProcessEnvReference(source: string): boolean {
  let mode: 'code' | 'single' | 'double' | 'template' | 'lineComment' | 'blockComment' = 'code';
  let escaped = false;
  let templateExpressionDepth = 0;
  for (let index = 0; index < source.length; index += 1) {
    const current = source[index]!;
    const next = source[index + 1];
    if (mode === 'lineComment') {
      if (current === '\n' || current === '\r') mode = 'code';
      continue;
    }
    if (mode === 'blockComment') {
      if (current === '*' && next === '/') { mode = 'code'; index += 1; }
      continue;
    }
    if (mode === 'single' || mode === 'double') {
      if (escaped) { escaped = false; continue; }
      if (current === '\\') { escaped = true; continue; }
      if ((mode === 'single' && current === "'") || (mode === 'double' && current === '"')) mode = 'code';
      continue;
    }
    if (mode === 'template') {
      if (escaped) { escaped = false; continue; }
      if (current === '\\') { escaped = true; continue; }
      if (current === '`') { mode = 'code'; continue; }
      if (current === '$' && next === '{') { mode = 'code'; templateExpressionDepth = 1; index += 1; }
      continue;
    }
    if (current === '/' && next === '/') { mode = 'lineComment'; index += 1; continue; }
    if (current === '/' && next === '*') { mode = 'blockComment'; index += 1; continue; }
    if (current === "'") { mode = 'single'; continue; }
    if (current === '"') { mode = 'double'; continue; }
    if (current === '`') { mode = 'template'; continue; }
    if (templateExpressionDepth > 0) {
      if (current === '{') { templateExpressionDepth += 1; continue; }
      if (current === '}') {
        templateExpressionDepth -= 1;
        if (templateExpressionDepth === 0) mode = 'template';
        continue;
      }
    }
    // Any use counts: `process.env.X`, `process.env["X"]` and `const { X } = process.env`.
    if (source.startsWith('process.env', index)
      && !/[\w$.]/.test(source[index - 1] ?? '')
      && !/[\w$]/.test(source[index + 'process.env'.length] ?? '')) return true;
  }
  return false;
}
