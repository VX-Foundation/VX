import type { CacheDeclaration, RenderFragmentPolicyIR } from '@vx-foundation/types';
import type { DiagnosticCollector } from '../analyze/diagnostics.js';

export function resolveFragmentCachePolicy(
  declaration: CacheDeclaration,
  diagnostics: DiagnosticCollector
): RenderFragmentPolicyIR {
  let strategy: RenderFragmentPolicyIR['strategy'] = 'ttl';
  let scope: RenderFragmentPolicyIR['scope'] = 'public';
  let delivery: RenderFragmentPolicyIR['delivery'] = 'blocking';
  let freshTimeMs = 60_000;
  let staleTimeMs = 0;
  let staleIfErrorTimeMs = 0;
  let tags: readonly string[] = Object.freeze([]);
  const seen = new Set<string>();

  for (const entry of declaration.entries) {
    if (seen.has(entry.name)) {
      diagnostics.error(
        'VX_RENDER_FRAGMENT_DUPLICATE_POLICY',
        `Fragment cache policy '${entry.name}' is declared more than once.`,
        entry.span,
        'Keep one value for each fragment cache policy.'
      );
      continue;
    }
    seen.add(entry.name);
    const source = entry.expression.text.trim();
    switch (entry.name) {
      case 'strategy':
        if (source === 'immutable' || source === 'ttl' || source === 'swr') strategy = source;
        else invalid(entry.name, source, entry.span, diagnostics, "Use 'immutable', 'ttl', or 'swr'.");
        break;
      case 'scope':
        if (source === 'public' || source === 'private' || source === 'partitioned') scope = source;
        else invalid(entry.name, source, entry.span, diagnostics, "Use 'public', 'private', or 'partitioned'.");
        break;
      case 'delivery':
        if (source === 'blocking' || source === 'stream') delivery = source;
        else invalid(entry.name, source, entry.span, diagnostics, "Use 'blocking' or 'stream'.");
        break;
      case 'fresh':
        freshTimeMs = duration(source, entry.name, entry.span, diagnostics);
        break;
      case 'stale':
        staleTimeMs = duration(source, entry.name, entry.span, diagnostics);
        break;
      case 'staleIfError':
        staleIfErrorTimeMs = duration(source, entry.name, entry.span, diagnostics);
        break;
      case 'tags':
        tags = stringArray(source, entry.name, entry.span, diagnostics);
        break;
      default:
        diagnostics.error(
          'VX_RENDER_FRAGMENT_UNKNOWN_POLICY',
          `Unknown fragment cache policy '${entry.name}'.`,
          entry.span,
          'Supported policies: strategy, scope, delivery, fresh, stale, staleIfError, tags.'
        );
    }
  }

  if (strategy === 'immutable') {
    freshTimeMs = 0;
    staleTimeMs = 0;
    staleIfErrorTimeMs = 0;
  }
  if (strategy !== 'swr' && staleTimeMs > 0) {
    diagnostics.error(
      'VX_RENDER_FRAGMENT_STALE_REQUIRES_SWR',
      "Fragment cache policy 'stale' requires strategy 'swr'.",
      declaration.span,
      "Set 'strategy: swr' or remove the stale window."
    );
    staleTimeMs = 0;
  }
  if (strategy !== 'immutable' && freshTimeMs <= 0) {
    diagnostics.error(
      'VX_RENDER_FRAGMENT_INVALID_FRESHNESS',
      'A cached fragment requires a positive fresh duration.',
      declaration.span,
      "Use a positive duration such as 'fresh: 30s'."
    );
  }

  return Object.freeze({
    strategy,
    scope,
    delivery,
    freshTimeMs,
    staleTimeMs,
    staleIfErrorTimeMs,
    tags: Object.freeze([...tags]),
    span: declaration.span
  });
}

function duration(source: string, name: string, span: CacheDeclaration['span'], diagnostics: DiagnosticCollector): number {
  const match = /^(\d+(?:\.\d+)?)(ms|s|m|h|d)$/.exec(source);
  if (!match) {
    invalid(name, source, span, diagnostics, "Use a duration such as '250ms', '30s', '5m', '1h', or '1d'.");
    return 0;
  }
  const value = Number(match[1]);
  const unit = match[2];
  const factor = unit === 'ms' ? 1 : unit === 's' ? 1_000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000;
  return value * factor;
}

function stringArray(source: string, name: string, span: CacheDeclaration['span'], diagnostics: DiagnosticCollector): readonly string[] {
  try {
    const value = JSON.parse(source) as unknown;
    if (!Array.isArray(value) || value.some((item) => typeof item !== 'string' || !item.trim())) throw new TypeError();
    return Object.freeze([...new Set(value.map((item) => item.trim()))].sort());
  } catch {
    invalid(name, source, span, diagnostics, 'Use a JSON string array such as ["products", "catalog"].');
    return Object.freeze([]);
  }
}

function invalid(
  name: string,
  source: string,
  span: CacheDeclaration['span'],
  diagnostics: DiagnosticCollector,
  suggestion: string
): void {
  diagnostics.error(
    'VX_RENDER_FRAGMENT_INVALID_POLICY',
    `Invalid value '${source}' for fragment cache policy '${name}'.`,
    span,
    suggestion
  );
}
