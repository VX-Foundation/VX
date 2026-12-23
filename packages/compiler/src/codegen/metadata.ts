import type { MetaBlockNode } from '@vx-foundation/types';
import type { JavaScriptBinding } from './javascript.js';
import { lowerExpression } from './javascript.js';

export function emitMetadataObject(
  block: MetaBlockNode | undefined,
  bindings: ReadonlyMap<string, JavaScriptBinding>
): string {
  if (!block || block.entries.length === 0) return '{}';
  const properties = block.entries.map((entry) =>
    `${JSON.stringify(entry.name)}: ${lowerExpression(entry.expression.text, { bindings })}`
  );
  return `{ ${properties.join(', ')} }`;
}
