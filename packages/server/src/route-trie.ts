import type { CompiledControllerRoute } from './modules.js';

export type ParamConstraint = 'int' | 'uuid' | 'slug' | 'string';

export interface ParsedPathSegment {
  readonly kind: 'static' | 'param' | 'catch-all';
  readonly value: string;
  readonly constraint: ParamConstraint;
  readonly optional: boolean;
}

export function normalizeRoutePrefix(prefix: string): string {
  const trimmed = prefix.trim();
  if (!trimmed || trimmed === '/') return '/';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  return stripTrailing(withLeading, '/');
}

export function joinRoutePaths(...parts: readonly string[]): string {
  const segments: string[] = [];
  for (const part of parts) {
    for (const seg of part.split('/')) {
      const trimmed = seg.trim();
      if (trimmed) segments.push(trimmed);
    }
  }
  return segments.length === 0 ? '/' : `/${segments.join('/')}`;
}

export function parsePatternSegments(pattern: string): readonly ParsedPathSegment[] {
  const normalized = joinRoutePaths(pattern);
  const rawSegments = normalized === '/' ? [] : normalized.slice(1).split('/');
  return rawSegments.map((raw): ParsedPathSegment => {
    if (raw.startsWith('*')) {
      const optional = raw.endsWith('?');
      const name = raw.slice(1, optional ? -1 : undefined) || 'wildcard';
      return { kind: 'catch-all', value: name, constraint: 'string', optional };
    }
    if (raw.startsWith('[[...') && raw.endsWith(']]')) {
      return { kind: 'catch-all', value: raw.slice(5, -2) || 'wildcard', constraint: 'string', optional: true };
    }
    if (raw.startsWith('[...') && raw.endsWith(']')) {
      return { kind: 'catch-all', value: raw.slice(4, -1) || 'wildcard', constraint: 'string', optional: false };
    }
    if (raw.startsWith('[') && raw.endsWith(']')) {
      const inner = raw.slice(1, -1);
      const [name = 'param', rawType] = inner.split(':', 2);
      const constraint: ParamConstraint = rawType === 'int' || rawType === 'uuid' || rawType === 'slug' ? rawType : 'string';
      return { kind: 'param', value: name, constraint, optional: false };
    }
    if (raw.startsWith(':')) {
      if (raw.endsWith('*')) {
        return { kind: 'catch-all', value: raw.slice(1, -1) || 'wildcard', constraint: 'string', optional: false };
      }
      const optional = raw.endsWith('?');
      const body = optional ? raw.slice(1, -1) : raw.slice(1);
      const match = /^([A-Za-z0-9_]+)\((int|uuid|slug)\)$/.exec(body);
      if (match) {
        return { kind: 'param', value: match[1]!, constraint: match[2] as ParamConstraint, optional };
      }
      return { kind: 'param', value: body, constraint: 'string', optional };
    }
    return { kind: 'static', value: raw, constraint: 'string', optional: false };
  });
}

export function matchesConstraint(value: string, constraint: ParamConstraint): boolean {
  if (constraint === 'int') return /^-?\d+$/.test(value);
  if (constraint === 'uuid') return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
  if (constraint === 'slug') return /^[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$/.test(value);
  return value.length > 0;
}

export function canonicalRouteSignature(pattern: string): string {
  const segments = parsePatternSegments(pattern);
  if (segments.length === 0) return '/';
  return `/${segments
    .map((seg) => {
      if (seg.kind === 'static') return seg.value;
      if (seg.kind === 'catch-all') return seg.optional ? `*?` : `*`;
      return `:${seg.constraint}${seg.optional ? '?' : ''}`;
    })
    .join('/')}`;
}

export function compilePathPattern(pattern: string): (pathname: string) => Readonly<Record<string, string>> | null {
  const patternSegments = parsePatternSegments(pattern);
  return (pathname: string) => {
    const normalizedPath = joinRoutePaths(pathname);
    const pathSegments = normalizedPath === '/' ? [] : normalizedPath.slice(1).split('/');
    return matchParsedSegments(patternSegments, pathSegments);
  };
}

export function matchParsedSegments(
  patternSegments: readonly ParsedPathSegment[],
  pathSegments: readonly string[]
): Readonly<Record<string, string>> | null {
  const params: Record<string, string> = {};
  let cursor = 0;
  for (let index = 0; index < patternSegments.length; index += 1) {
    const expected = patternSegments[index]!;
    if (expected.kind === 'catch-all') {
      const remaining = pathSegments.slice(cursor);
      if (remaining.length === 0 && !expected.optional) return null;
      try {
        params[expected.value] = remaining.map((seg) => decodeURIComponent(seg)).join('/');
      } catch {
        return null;
      }
      cursor = pathSegments.length;
      continue;
    }
    const actual = pathSegments[cursor];
    if (actual === undefined) {
      if (expected.kind === 'param' && expected.optional) continue;
      return null;
    }
    let decoded: string;
    try {
      decoded = decodeURIComponent(actual);
    } catch {
      return null;
    }
    if (expected.kind === 'static') {
      if (decoded !== expected.value) return null;
    } else {
      if (!matchesConstraint(decoded, expected.constraint)) return null;
      params[expected.value] = decoded;
    }
    cursor += 1;
  }
  return cursor === pathSegments.length ? Object.freeze(params) : null;
}

interface ModuleTrieNode {
  readonly statics: Map<string, ModuleTrieNode>;
  readonly params: Array<{ readonly segment: ParsedPathSegment; readonly node: ModuleTrieNode }>;
  readonly catchAlls: Array<{ readonly segment: ParsedPathSegment; readonly node: ModuleTrieNode }>;
  readonly terminals: Array<{ readonly route: CompiledControllerRoute; readonly order: number }>;
}

function createModuleTrieNode(): ModuleTrieNode {
  return {
    statics: new Map(),
    params: [],
    catchAlls: [],
    terminals: []
  };
}

export function createModuleRouteTrie(routes: readonly CompiledControllerRoute[]): {
  matchAll(pathname: string): ReadonlyArray<{ readonly route: CompiledControllerRoute; readonly params: Readonly<Record<string, string>> }>;
} {
  const root = createModuleTrieNode();

  routes.forEach((route, order) => {
    const segments = parsePatternSegments(route.pattern);
    let current = root;
    for (const seg of segments) {
      if (seg.kind === 'static') {
        let child = current.statics.get(seg.value);
        if (!child) {
          child = createModuleTrieNode();
          current.statics.set(seg.value, child);
        }
        current = child;
      } else if (seg.kind === 'param') {
        let edge = current.params.find(
          (e) => e.segment.value === seg.value && e.segment.constraint === seg.constraint && e.segment.optional === seg.optional
        );
        if (!edge) {
          edge = { segment: seg, node: createModuleTrieNode() };
          current.params.push(edge);
        }
        current = edge.node;
      } else {
        let edge = current.catchAlls.find((e) => e.segment.value === seg.value && e.segment.optional === seg.optional);
        if (!edge) {
          edge = { segment: seg, node: createModuleTrieNode() };
          current.catchAlls.push(edge);
        }
        current = edge.node;
      }
    }
    current.terminals.push({ route, order });
  });

  return Object.freeze({
    matchAll(pathname: string) {
      const normalizedPath = joinRoutePaths(pathname);
      const values = normalizedPath === '/' ? [] : normalizedPath.slice(1).split('/');
      const hits: Array<{ readonly route: CompiledControllerRoute; readonly order: number; readonly params: Readonly<Record<string, string>> }> = [];

      const walk = (node: ModuleTrieNode, cursor: number, accParams: Record<string, string>): void => {
        if (cursor === values.length) {
          for (const term of node.terminals) {
            hits.push({ route: term.route, order: term.order, params: Object.freeze({ ...accParams }) });
          }
          for (const edge of node.params) {
            if (edge.segment.optional) {
              walk(edge.node, cursor, accParams);
            }
          }
          for (const edge of node.catchAlls) {
            if (edge.segment.optional) {
              walk(edge.node, cursor, { ...accParams, [edge.segment.value]: '' });
            }
          }
          return;
        }

        let decoded: string;
        try {
          decoded = decodeURIComponent(values[cursor]!);
        } catch {
          return;
        }

        const staticChild = node.statics.get(decoded);
        if (staticChild) {
          walk(staticChild, cursor + 1, accParams);
        }

        for (const edge of node.params) {
          if (matchesConstraint(decoded, edge.segment.constraint)) {
            walk(edge.node, cursor + 1, { ...accParams, [edge.segment.value]: decoded });
          }
        }

        for (const edge of node.catchAlls) {
          try {
            const joined = values
              .slice(cursor)
              .map((seg) => decodeURIComponent(seg))
              .join('/');
            walk(edge.node, values.length, { ...accParams, [edge.segment.value]: joined });
          } catch {
            /* invalid URI component in catch-all */
          }
        }
      };

      walk(root, 0, {});
      hits.sort((a, b) => a.order - b.order);
      return hits.map(({ route, params }) => ({ route, params }));
    }
  });
}

/** Removes every `/` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
