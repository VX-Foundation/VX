import type {
  SourceSpan,
  VisualConditionArgumentNode,
  VisualDesignSystem,
  VisualResolvedCondition
} from '@vx-foundation/types';
import type { DiagnosticCollector } from '../analyze/diagnostics.js';

export const CONDITION_NAMES = new Set([
  'hover', 'pressed', 'focus', 'focusVisible', 'disabled', 'selected', 'checked',
  'expanded', 'invalid', 'loading', 'dark', 'light', 'motion', 'viewport',
  'container', 'orientation', 'contrast', 'pointer',
  // New non-dimensional media conditions
  'print', 'screen', 'hoverNone', 'coarsePointer', 'forced', 'hdr', 'reducedData'
]);

export function resolveCondition(
  name: string,
  args: VisualConditionArgumentNode[],
  diagnostics: DiagnosticCollector,
  span: SourceSpan,
  designSystem?: VisualDesignSystem
): VisualResolvedCondition {
  if (!CONDITION_NAMES.has(name)) {
    diagnostics.error(
      'VX_VISUAL_UNKNOWN_CONDITION',
      `Unknown visual condition '${name}'.`,
      span,
      'Use an interaction state or a supported environment query.'
    );
    return { name, arguments: args, selector: `[data-vx-state~="${escapeCss(name)}"]` };
  }

  const selectors: Record<string, string> = {
    hover: ':hover', pressed: ':active', focus: ':focus', focusVisible: ':focus-visible',
    disabled: ':disabled,[aria-disabled="true"]', selected: '[aria-selected="true"],[data-vx-state~="selected"]',
    checked: ':checked,[aria-checked="true"]', expanded: '[aria-expanded="true"]', invalid: ':invalid,[aria-invalid="true"]',
    loading: '[aria-busy="true"],[data-vx-state~="loading"]'
  };
  if (selectors[name]) return { name, arguments: args, selector: selectors[name] };
  if (name === 'dark') return { name, arguments: args, media: '(prefers-color-scheme: dark)' };
  if (name === 'light') return { name, arguments: args, media: '(prefers-color-scheme: light)' };
  const keyword = (allowed: Readonly<Record<string, string>>, fallback: string): string => {
    const value = argValue(args, 'value', 0);
    if (!value) return fallback;
    if (Object.hasOwn(allowed, value)) return allowed[value]!;
    diagnostics.error(
      'VX_VISUAL_INVALID_CONDITION_ARGUMENT',
      `Visual condition '${name}' does not accept '${value}'.`,
      span,
      `Use one of: ${Object.keys(allowed).join(', ')}.`
    );
    return fallback;
  };
  if (name === 'motion') return { name, arguments: args, media: `(prefers-reduced-motion: ${keyword({ reduced: 'reduce', reduce: 'reduce', full: 'no-preference', noPreference: 'no-preference', 'no-preference': 'no-preference' }, 'no-preference')})` };
  if (name === 'orientation') return { name, arguments: args, media: `(orientation: ${keyword({ portrait: 'portrait', landscape: 'landscape' }, 'portrait')})` };
  if (name === 'contrast') return { name, arguments: args, media: `(prefers-contrast: ${keyword({ more: 'more', less: 'less', custom: 'custom', noPreference: 'no-preference', 'no-preference': 'no-preference' }, 'more')})` };
  if (name === 'pointer') return { name, arguments: args, media: `(pointer: ${keyword({ fine: 'fine', coarse: 'coarse', none: 'none' }, 'fine')})` };
  if (name === 'viewport') return { name, arguments: args, media: dimensionQuery(name, args, diagnostics, span, designSystem) };
  if (name === 'container') return { name, arguments: args, container: dimensionQuery(name, args, diagnostics, span, designSystem) };
  if (name === 'print') return { name, arguments: args, media: 'print' };
  if (name === 'screen') return { name, arguments: args, media: 'screen' };
  if (name === 'hoverNone') return { name, arguments: args, media: '(hover: none)' };
  if (name === 'coarsePointer') return { name, arguments: args, media: '(pointer: coarse)' };
  if (name === 'forced') return { name, arguments: args, media: '(forced-colors: active)' };
  if (name === 'hdr') return { name, arguments: args, media: '(dynamic-range: high)' };
  if (name === 'reducedData') return { name, arguments: args, media: '(prefers-reduced-data: reduce)' };
  return { name, arguments: args };
}

function dimensionQuery(
  name: string,
  args: VisualConditionArgumentNode[],
  diagnostics: DiagnosticCollector,
  span: SourceSpan,
  designSystem?: VisualDesignSystem
): string {
  // A bare breakpoint, `viewport(md)`, means "from this width up".
  const min = argValue(args, 'min', 0);
  const max = argValue(args, 'max');
  const clauses: string[] = [];
  const resolve = (value: string): string | undefined => {
    const resolved = breakpoint(value, designSystem);
    if (/^\d+(?:\.\d+)?(?:px|rem|em|vw|vh|vi|vb|cqw|cqi|ch)$/.test(resolved)) return resolved;
    diagnostics.error(
      'VX_VISUAL_INVALID_CONDITION_ARGUMENT',
      `Visual condition '${name}' does not know the breakpoint '${value}'.`,
      span,
      'Use a breakpoint name (xs, sm, md, lg, xl, 2xl or one from the design system), a number of pixels, or a length such as 48rem.'
    );
    return undefined;
  };
  const minimum = min ? resolve(min) : undefined;
  const maximum = max ? resolve(max) : undefined;
  if (minimum) clauses.push(`(min-width: ${minimum})`);
  if (maximum) clauses.push(`(max-width: ${maximum})`);
  return clauses.join(' and ') || '(min-width: 0px)';
}

function argValue(args: VisualConditionArgumentNode[], name: string, positionalIndex?: number): string {
  const named = args.find((argument) => argument.name === name);
  const positional = positionalIndex === undefined ? undefined : args.filter((argument) => !argument.name)[positionalIndex];
  return stripQuotes((named ?? positional)?.expression.text.trim() ?? '');
}

function breakpoint(value: string, designSystem?: VisualDesignSystem): string {
  const values: Record<string, string> = { xs: '30rem', sm: '40rem', md: '48rem', lg: '64rem', xl: '80rem', '2xl': '96rem' };
  const configured = designSystem?.breakpoints?.[value];
  if (configured !== undefined) return typeof configured === 'number' ? `${configured}px` : String(configured);
  if (values[value]) return values[value]!;
  if (/^\d+(\.\d+)?$/.test(value)) return `${value}px`;
  return value;
}

function stripQuotes(value: string): string {
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
    return value.slice(1, -1);
  }
  return value;
}

function escapeCss(value: string): string {
  return value.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
}
