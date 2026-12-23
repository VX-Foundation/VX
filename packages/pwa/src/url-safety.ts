/**
 * True when a URL path contains whitespace or a control character. URL parsers strip TAB, CR and LF,
 * so `/<TAB>/evil.example` resolves to another origin although it does not start with `//`.
 */
export function hasWhitespaceOrControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 32 || code === 127) return true;
  }
  return false;
}
