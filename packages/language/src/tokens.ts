import type { SourcePosition, SourceSpan } from '@vx-foundation/types';

export type BlockKind = 'script' | 'meta' | 'view';

export type Token =
  | { type: 'BlockOpen'; kind: BlockKind; span: SourceSpan }
  | { type: 'BlockClose'; kind: BlockKind; span: SourceSpan }
  | { type: 'ModelDeclaration'; name: string; content: string; contentStart: SourcePosition; span: SourceSpan }
  | { type: 'EOF'; span: SourceSpan };

export const BLOCK_KINDS: readonly BlockKind[] = ['script', 'meta', 'view'];

export function isBlockKind(word: string): word is BlockKind {
  return (BLOCK_KINDS as readonly string[]).includes(word);
}
