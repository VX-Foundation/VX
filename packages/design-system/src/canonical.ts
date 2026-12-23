export function canonicalizeDesignSystemValue(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

export function prettyDesignSystemValue(value: unknown): string {
  return `${JSON.stringify(sortValue(value), null, 2)}\n`;
}

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortValue);
  if (!value || typeof value !== 'object') return value;
  const object = value as Record<string, unknown>;
  const output: Record<string, unknown> = {};
  for (const key of Object.keys(object).sort()) output[key] = sortValue(object[key]);
  return output;
}
