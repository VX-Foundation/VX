import { createHash } from 'node:crypto';

export type FontCategory = 'sans-serif' | 'serif' | 'monospace';
export type FontDisplay = 'auto' | 'block' | 'swap' | 'fallback' | 'optional';

export interface FontMetrics {
  readonly unitsPerEm: number;
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
  readonly xWidthAvg: number;
  readonly category: FontCategory;
}

export interface FontFallbackAdjustments {
  readonly fallbackFont: string;
  readonly sizeAdjust: string;
  readonly ascentOverride: string;
  readonly descentOverride: string;
  readonly lineGapOverride: string;
}

export interface FontSourceDescriptor {
  readonly path: string;
  readonly weight?: string | number;
  readonly style?: 'normal' | 'italic' | 'oblique';
  readonly format?: 'woff2' | 'woff' | 'truetype' | 'opentype';
  readonly preload?: boolean;
}

export interface LocalFontOptions {
  readonly family: string;
  readonly src: string | readonly FontSourceDescriptor[];
  readonly weight?: string | number;
  readonly style?: 'normal' | 'italic' | 'oblique';
  readonly display?: FontDisplay;
  readonly variable?: string;
  readonly fallback?: readonly string[];
  readonly adjustFontFallback?: boolean | FontCategory;
  readonly preload?: boolean;
  readonly unicodeRange?: string;
  readonly declarations?: readonly { readonly prop: string; readonly value: string }[];
  readonly metrics?: Partial<FontMetrics>;
}

export interface GoogleFontOptions {
  readonly weights?: readonly (string | number)[];
  readonly styles?: readonly ('normal' | 'italic')[];
  readonly subsets?: readonly string[];
  readonly display?: FontDisplay;
  readonly variable?: string;
  readonly fallback?: readonly string[];
  readonly adjustFontFallback?: boolean | FontCategory;
  readonly preload?: boolean;
  readonly selfHostBasePath?: string;
}

export interface FontPreloadLink {
  readonly rel: 'preload';
  readonly href: string;
  readonly as: 'font';
  readonly type: string;
  readonly crossOrigin: 'anonymous';
}

export interface OptimizedFontArtifact {
  readonly family: string;
  readonly fallbackFamily: string;
  readonly fontFamilyStack: string;
  readonly className: string;
  readonly variable?: string;
  readonly style: Readonly<{ readonly fontFamily: string }>;
  readonly css: string;
  readonly preloadLinks: readonly FontPreloadLink[];
  readonly fallbackAdjustments?: FontFallbackAdjustments;
}

const SYSTEM_FALLBACK_METRICS: Readonly<Record<FontCategory, FontMetrics & { readonly name: string }>> = Object.freeze({
  'sans-serif': {
    name: 'Arial',
    category: 'sans-serif',
    unitsPerEm: 2048,
    ascent: 1854,
    descent: -434,
    lineGap: 67,
    xWidthAvg: 904
  },
  serif: {
    name: 'Times New Roman',
    category: 'serif',
    unitsPerEm: 2048,
    ascent: 1825,
    descent: -443,
    lineGap: 87,
    xWidthAvg: 819
  },
  monospace: {
    name: 'Courier New',
    category: 'monospace',
    unitsPerEm: 2048,
    ascent: 1705,
    descent: -615,
    lineGap: 0,
    xWidthAvg: 1229
  }
});

const KNOWN_FONT_METRICS: Readonly<Record<string, FontMetrics>> = Object.freeze({
  inter: { category: 'sans-serif', unitsPerEm: 2048, ascent: 1984, descent: -494, lineGap: 0, xWidthAvg: 974 },
  roboto: { category: 'sans-serif', unitsPerEm: 2048, ascent: 1900, descent: -500, lineGap: 0, xWidthAvg: 911 },
  'open sans': { category: 'sans-serif', unitsPerEm: 2048, ascent: 2189, descent: -600, lineGap: 0, xWidthAvg: 975 },
  lato: { category: 'sans-serif', unitsPerEm: 2000, ascent: 1974, descent: -426, lineGap: 0, xWidthAvg: 913 },
  montserrat: { category: 'sans-serif', unitsPerEm: 1000, ascent: 968, descent: -251, lineGap: 0, xWidthAvg: 486 },
  poppins: { category: 'sans-serif', unitsPerEm: 1000, ascent: 1050, descent: -350, lineGap: 100, xWidthAvg: 498 },
  'plus jakarta sans': { category: 'sans-serif', unitsPerEm: 1000, ascent: 1020, descent: -280, lineGap: 0, xWidthAvg: 484 },
  'jetbrains mono': { category: 'monospace', unitsPerEm: 1000, ascent: 1020, descent: -300, lineGap: 0, xWidthAvg: 600 },
  'fira code': { category: 'monospace', unitsPerEm: 1950, ascent: 1800, descent: -600, lineGap: 0, xWidthAvg: 1170 },
  merriweather: { category: 'serif', unitsPerEm: 2000, ascent: 1968, descent: -546, lineGap: 0, xWidthAvg: 985 },
  'playfair display': { category: 'serif', unitsPerEm: 1000, ascent: 1082, descent: -251, lineGap: 0, xWidthAvg: 458 }
});

export function calculateFontFallbackAdjustments(
  metrics: FontMetrics,
  categoryOverride?: FontCategory
): FontFallbackAdjustments {
  const category = categoryOverride ?? metrics.category;
  const fallback = SYSTEM_FALLBACK_METRICS[category];
  const targetAvgRatio = metrics.xWidthAvg / metrics.unitsPerEm;
  const fallbackAvgRatio = fallback.xWidthAvg / fallback.unitsPerEm;
  const sizeAdjustFactor = targetAvgRatio / fallbackAvgRatio;

  const adjustedUnits = metrics.unitsPerEm * sizeAdjustFactor;
  const ascentPct = (metrics.ascent / adjustedUnits) * 100;
  const descentPct = (Math.abs(metrics.descent) / adjustedUnits) * 100;
  const lineGapPct = (metrics.lineGap / adjustedUnits) * 100;

  return Object.freeze({
    fallbackFont: fallback.name,
    sizeAdjust: `${(sizeAdjustFactor * 100).toFixed(2)}%`,
    ascentOverride: `${ascentPct.toFixed(2)}%`,
    descentOverride: `${descentPct.toFixed(2)}%`,
    lineGapOverride: `${lineGapPct.toFixed(2)}%`
  });
}

export function defineFont(options: LocalFontOptions): OptimizedFontArtifact {
  const family = options.family.trim();
  if (!family) throw new TypeError('VX font definition requires a non-empty family name.');
  const display = options.display ?? 'swap';
  const sources: readonly FontSourceDescriptor[] =
    typeof options.src === 'string'
      ? [{ path: options.src, ...(options.weight !== undefined ? { weight: options.weight } : {}), ...(options.style ? { style: options.style } : {}) }]
      : options.src;

  const hash = createHash('sha256')
    .update(`${family}:${JSON.stringify(sources)}:${options.variable ?? ''}`)
    .digest('hex')
    .slice(0, 8);
  const className = `vx-font-${slugify(family)}-${hash}`;
  const fallbackFamily = `${family} Fallback`;

  const resolvedMetrics = resolveMetrics(family, options.metrics, options.adjustFontFallback);
  const fallbackAdjustments =
    options.adjustFontFallback === false
      ? undefined
      : calculateFontFallbackAdjustments(
          resolvedMetrics,
          typeof options.adjustFontFallback === 'string' ? options.adjustFontFallback : undefined
        );

  const cssBlocks: string[] = [];
  const preloadLinks: FontPreloadLink[] = [];

  for (const source of sources) {
    const format = source.format ?? inferFontFormat(source.path);
    const weight = source.weight ?? options.weight ?? '400';
    const style = source.style ?? options.style ?? 'normal';
    const extraDeclarations = (options.declarations ?? [])
      .map((decl) => `  ${decl.prop}: ${decl.value};`)
      .join('\n');
    const unicodeLine = options.unicodeRange ? `\n  unicode-range: ${options.unicodeRange};` : '';

    cssBlocks.push(
      `@font-face {\n  font-family: '${escapeCssString(family)}';\n  src: url('${escapeCssString(source.path)}') format('${format}');\n  font-weight: ${weight};\n  font-style: ${style};\n  font-display: ${display};${unicodeLine}${extraDeclarations ? `\n${extraDeclarations}` : ''}\n}`
    );

    if ((source.preload ?? options.preload ?? true) && format === 'woff2') {
      preloadLinks.push(
        Object.freeze({
          rel: 'preload',
          href: source.path,
          as: 'font',
          type: 'font/woff2',
          crossOrigin: 'anonymous'
        })
      );
    }
  }

  if (fallbackAdjustments) {
    cssBlocks.push(
      `@font-face {\n  font-family: '${escapeCssString(fallbackFamily)}';\n  src: local('${fallbackAdjustments.fallbackFont}');\n  ascent-override: ${fallbackAdjustments.ascentOverride};\n  descent-override: ${fallbackAdjustments.descentOverride};\n  line-gap-override: ${fallbackAdjustments.lineGapOverride};\n  size-adjust: ${fallbackAdjustments.sizeAdjust};\n}`
    );
  }

  const stackParts = [
    `'${escapeCssString(family)}'`,
    ...(fallbackAdjustments ? [`'${escapeCssString(fallbackFamily)}'`] : []),
    ...(options.fallback ?? [resolvedMetrics.category])
  ];
  const fontFamilyStack = stackParts.join(', ');

  cssBlocks.push(`.${className} {\n  font-family: ${fontFamilyStack};\n}`);
  if (options.variable) {
    cssBlocks.push(`:root {\n  ${options.variable}: ${fontFamilyStack};\n}`);
  }

  return Object.freeze({
    family,
    fallbackFamily,
    fontFamilyStack,
    className,
    ...(options.variable ? { variable: options.variable } : {}),
    style: Object.freeze({ fontFamily: fontFamilyStack }),
    css: cssBlocks.join('\n\n'),
    preloadLinks: Object.freeze(preloadLinks),
    ...(fallbackAdjustments ? { fallbackAdjustments } : {})
  });
}

/**
 * Describes a self-hosted copy of a Google font family.
 *
 * This does not download anything: it only emits `@font-face` rules that point at
 * `<selfHostBasePath>/<family-slug>-<weight>-<style>.woff2` (default base `/_vx/fonts`).
 * The application must ship those files itself (for example under `public/_vx/fonts/`),
 * otherwise the browser requests 404 and silently keeps the metric-adjusted fallback.
 */
export function defineGoogleFont(
  family: string,
  options: GoogleFontOptions = {}
): OptimizedFontArtifact {
  const weights = options.weights ?? ['400'];
  const styles = options.styles ?? ['normal'];
  const basePath = stripTrailing(options.selfHostBasePath ?? '/_vx/fonts', '/');
  const slug = slugify(family);
  const sources: FontSourceDescriptor[] = [];

  for (const style of styles) {
    for (const weight of weights) {
      sources.push({
        path: `${basePath}/${slug}-${weight}-${style}.woff2`,
        weight,
        style,
        format: 'woff2',
        preload: options.preload ?? true
      });
    }
  }

  return defineFont({
    family,
    src: sources,
    ...(options.display ? { display: options.display } : {}),
    ...(options.variable ? { variable: options.variable } : {}),
    ...(options.fallback ? { fallback: options.fallback } : {}),
    ...(options.adjustFontFallback !== undefined ? { adjustFontFallback: options.adjustFontFallback } : {}),
    ...(options.preload !== undefined ? { preload: options.preload } : {})
  });
}

function resolveMetrics(
  family: string,
  custom?: Partial<FontMetrics>,
  categoryHint?: boolean | FontCategory
): FontMetrics {
  const known = KNOWN_FONT_METRICS[family.toLowerCase()];
  const defaultCategory: FontCategory =
    typeof categoryHint === 'string' ? categoryHint : (known?.category ?? 'sans-serif');
  const base = known ?? {
    category: defaultCategory,
    unitsPerEm: 2048,
    ascent: 1900,
    descent: -480,
    lineGap: 0,
    xWidthAvg: 920
  };
  return {
    category: custom?.category ?? base.category,
    unitsPerEm: custom?.unitsPerEm ?? base.unitsPerEm,
    ascent: custom?.ascent ?? base.ascent,
    descent: custom?.descent ?? base.descent,
    lineGap: custom?.lineGap ?? base.lineGap,
    xWidthAvg: custom?.xWidthAvg ?? base.xWidthAvg
  };
}

function inferFontFormat(path: string): NonNullable<FontSourceDescriptor['format']> {
  const lower = path.toLowerCase();
  if (lower.endsWith('.woff2')) return 'woff2';
  if (lower.endsWith('.woff')) return 'woff';
  if (lower.endsWith('.otf')) return 'opentype';
  return 'truetype';
}

function slugify(value: string): string {
  return stripEdges(value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-'), '-');
}

function escapeCssString(value: string): string {
  return value.replace(/['\\]/g, '\\$&');
}

/** Removes every `-` from the start and from the end of a text. It reads the text once, whatever it holds. */
function stripEdges(value: string, char: string): string {
  let start = 0;
  let end = value.length;
  while (start < end && value[start] === char) start += 1;
  while (end > start && value[end - 1] === char) end -= 1;
  return value.slice(start, end);
}

/** Removes every `/` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
