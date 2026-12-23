import type { Diagnostic, ModelDeclaration, ModelFieldNode, ProgramNode, SourcePosition, TopLevelBlock } from '@vx-foundation/types';

import { createDiagnostic, DiagnosticCodes } from './errors.js';
import { Scanner } from './scanner.js';
import { readLineExpression } from './expression.js';
import { tokenize } from './tokenizer.js';
import type { BlockKind, Token } from './tokens.js';
import { parseScriptBlock } from './script-parser.js';
import { parseViewBlock } from './view-parser.js';
import { parseMetaBlock } from './meta-parser.js';

/**
 * Parses a full `.vx` file into a `ProgramNode`.
 *
 * The pipeline is deliberately two-tiered: `tokenize()` resolves models and
 * top-level region boundaries, then each region's raw text is handed to its
 * dedicated sub-parser. Page metadata remains colocated through `#meta` while
 * behavior and visual intent stay in `#script` and `#view`.
 */
/**
 * Parses a `.vx` source. Pathologically nested input is reported as a diagnostic instead of
 * escaping as a stack overflow from whichever tool called the parser.
 */
export function parse(source: string, filePath: string): { ast: ProgramNode; diagnostics: Diagnostic[] } {
  try {
    return parseProgram(source, filePath);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    const start = { offset: 0, line: 1, column: 1 };
    const span = { filePath, start, end: start };
    return {
      ast: { kind: 'Program', filePath, blocks: [], span },
      diagnostics: [createDiagnostic(DiagnosticCodes.SyntaxError, 'Source is nested too deeply to parse.', span)]
    };
  }
}

function parseProgram(source: string, filePath: string): { ast: ProgramNode; diagnostics: Diagnostic[] } {
  const { tokens, diagnostics: tokenizerDiagnostics } = tokenize(source, filePath);
  const diagnostics: Diagnostic[] = [...tokenizerDiagnostics];
  const blocks: TopLevelBlock[] = [];
  const seenKinds = new Set<BlockKind>();
  const covered: Array<readonly [number, number]> = [];
  let structureBroken = false;

  let index = 0;

  while (index < tokens.length) {
    const token = tokens[index];

    if (!token || token.type === 'EOF') {
      break;
    }

    if (token.type === 'ModelDeclaration') {
      const result = parseModelDeclaration(token);
      diagnostics.push(...result.diagnostics);
      blocks.push(result.ast);
      covered.push([token.span.start.offset, token.span.end.offset]);
      index += 1;
      continue;
    }

    if (token.type === 'BlockClose') {
      structureBroken = true;
      diagnostics.push(
        createDiagnostic(
          DiagnosticCodes.MismatchedBlockEnd,
          `Unexpected '#end ${token.kind}' without a matching '#${token.kind}' block.`,
          token.span
        )
      );
      index += 1;
      continue;
    }

    const openToken = token;
    const closeIndex = findMatchingClose(tokens, index, openToken.kind);

    if (closeIndex === -1) {
      structureBroken = true;
      diagnostics.push(
        createDiagnostic(
          DiagnosticCodes.UnterminatedBlock,
          `Block '#${openToken.kind}' is never closed with '#end ${openToken.kind}'.`,
          openToken.span
        )
      );
      index += 1;
      continue;
    }

    const closeToken = tokens[closeIndex];

    if (!closeToken || closeToken.type !== 'BlockClose') {
      index += 1;
      continue;
    }

    if (seenKinds.has(openToken.kind)) {
      diagnostics.push(
        createDiagnostic(
          DiagnosticCodes.DuplicateBlock,
          `Duplicate '#${openToken.kind}' block: a file may only declare one '#${openToken.kind}' block.`,
          openToken.span
        )
      );
    }
    seenKinds.add(openToken.kind);

    const contentStart = openToken.span.end;
    const contentEnd = closeToken.span.start;
    const contentText = source.slice(contentStart.offset, contentEnd.offset);
    const blockSpan = { filePath, start: openToken.span.start, end: closeToken.span.end };

    if (openToken.kind === 'script') {
      const result = parseScriptBlock(contentText, filePath, contentStart);
      diagnostics.push(...result.diagnostics);
      blocks.push({ kind: 'ScriptBlock', statements: result.statements, span: blockSpan });
    } else if (openToken.kind === 'meta') {
      const result = parseMetaBlock(contentText, filePath, contentStart);
      diagnostics.push(...result.diagnostics);
      blocks.push({ kind: 'MetaBlock', entries: result.entries, span: blockSpan });
    } else if (openToken.kind === 'view') {
      const result = parseViewBlock(contentText, filePath, contentStart);
      diagnostics.push(...result.diagnostics);
      blocks.push({ kind: 'ViewBlock', children: result.children, roles: result.roles, span: blockSpan });
    }

    covered.push([blockSpan.start.offset, blockSpan.end.offset]);
    index = closeIndex + 1;
  }

  // A broken block structure already has its own diagnostic; the text it leaves stranded is not a second problem.
  if (!structureBroken && tokenizerDiagnostics.length === 0) reportStrayText(source, filePath, covered, diagnostics);

  const ast: ProgramNode = {
    kind: 'Program',
    filePath,
    blocks,
    span: { filePath, start: { line: 1, column: 1, offset: 0 }, end: computeEndPosition(source) }
  };

  return { ast, diagnostics };
}

/** Source outside `model` declarations and `#` blocks is never compiled, so anything but comments there is reported. */
function reportStrayText(
  source: string,
  filePath: string,
  covered: ReadonlyArray<readonly [number, number]>,
  diagnostics: Diagnostic[]
): void {
  const ranges = [...covered].sort((left, right) => left[0] - right[0]);
  let cursor = 0;
  for (const [start, end] of [...ranges, [source.length, source.length] as const]) {
    const stray = firstStrayOffset(source, cursor, start);
    if (stray !== -1) {
      const lineEnd = source.indexOf('\n', stray);
      const stop = Math.min(start, lineEnd === -1 ? source.length : lineEnd);
      diagnostics.push(createDiagnostic(
        DiagnosticCodes.SyntaxError,
        'Text outside a block is not compiled.',
        { filePath, start: positionAt(source, stray), end: positionAt(source, stop) },
        { suggestion: "Move it inside '#script', '#view' or '#meta', or turn it into a comment." }
      ));
      return;
    }
    cursor = Math.max(cursor, end);
  }
}

/** Finds the first character in a gap that is neither whitespace nor part of a comment. */
function firstStrayOffset(source: string, from: number, to: number): number {
  let offset = from;
  while (offset < to) {
    const char = source[offset]!;
    if (char === '\uFEFF' || char.trim() === '') {
      offset += 1;
    } else if (source.startsWith('//', offset)) {
      const lineEnd = source.indexOf('\n', offset);
      offset = lineEnd === -1 ? to : lineEnd + 1;
    } else if (source.startsWith('/*', offset)) {
      const close = source.indexOf('*/', offset + 2);
      offset = close === -1 ? to : close + 2;
    } else {
      return offset;
    }
  }
  return -1;
}

function positionAt(source: string, offset: number): SourcePosition {
  let line = 1;
  let lineStart = 0;
  for (let index = source.indexOf('\n'); index !== -1 && index < offset; index = source.indexOf('\n', index + 1)) {
    line += 1;
    lineStart = index + 1;
  }
  return { offset, line, column: offset - lineStart + 1 };
}

function parseModelDeclaration(token: Extract<Token, { type: 'ModelDeclaration' }>): { ast: ModelDeclaration, diagnostics: Diagnostic[] } {
  const scanner = new Scanner(token.content, token.span.filePath, token.contentStart);
  const fields: ModelFieldNode[] = [];
  const diagnostics: Diagnostic[] = [];

  while (!scanner.isAtEnd) {
    scanner.skipWhitespaceAndComments();
    if (scanner.isAtEnd) break;

    const fieldStart = scanner.position();
    const fieldName = scanner.readIdentifier();
    
    scanner.skipInlineWhitespace();
    if (scanner.peek() !== ':') {
      diagnostics.push(createDiagnostic(DiagnosticCodes.SyntaxError, "Expected ':' after field name in model declaration.", scanner.span(fieldStart)));
      scanner.advanceUntil('\n');
      continue;
    }
    scanner.match(':');
    scanner.skipInlineWhitespace();

    const type = readLineExpression(scanner);
    
    if (!type.text) {
      diagnostics.push(createDiagnostic(DiagnosticCodes.SyntaxError, "Expected type annotation after ':'.", type.span));
      continue;
    }

    fields.push({
      kind: 'ModelField',
      name: fieldName,
      typeAnnotation: {
        kind: 'TypeExpression',
        text: type.text,
        span: type.span
      },
      span: scanner.span(fieldStart, type.span.end)
    });
  }

  return {
    ast: {
      kind: 'ModelDeclaration',
      name: token.name,
      fields,
      span: token.span
    },
    diagnostics
  };
}

function findMatchingClose(tokens: Token[], openIndex: number, kind: BlockKind): number {
  for (let i = openIndex + 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token && token.type === 'BlockClose' && token.kind === kind) {
      return i;
    }
  }
  return -1;
}

function computeEndPosition(source: string): SourcePosition {
  const lines = source.split('\n');
  const lastLine = lines[lines.length - 1] ?? '';
  return { line: lines.length, column: lastLine.length + 1, offset: source.length };
}
