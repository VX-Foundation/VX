import type {
  SEOConfig,
  SEOMetadata,
  SEORobotsPolicy,
  SEOSitemapConfig
} from '@vx-foundation/types';

export type {
  SEOAlternateLanguage,
  SEOConfig,
  SEOMetadata,
  SEOOpenGraphMetadata,
  SEORobotsPolicy,
  SEOSitemapConfig,
  SEOTwitterMetadata,
  SEOVerificationConfig
} from '@vx-foundation/types';

export const PRIVATE_ROBOTS_DIRECTIVE = 'noindex, nofollow, noarchive, nosnippet, noimageindex';

export interface ResolvedSEOConfig extends SEOConfig {
  enabled: boolean;
  indexing: boolean;
  canonicalUrls: boolean;
  robotsTxt: boolean;
  sitemap: Readonly<Required<Pick<SEOSitemapConfig, 'enabled'>> & Omit<SEOSitemapConfig, 'enabled'>>;
}

export interface SitemapEntry {
  pathname: string;
  lastModified?: string | Date;
  changeFrequency?: SEOSitemapConfig['changeFrequency'];
  priority?: number;
}

export function normalizeSEOConfig(input: SEOConfig | false = {}): ResolvedSEOConfig {
  const config: SEOConfig = input === false ? { enabled: false, indexing: false } : input;
  validateSEOConfig(config);
  const siteUrl = config.siteUrl === undefined ? undefined : normalizeSiteUrl(config.siteUrl);
  const rawSitemap = typeof config.sitemap === 'object' ? config.sitemap : {};
  const indexing = config.enabled === false ? false : config.index ?? config.indexing ?? true;
  const sitemapEnabled = !indexing || config.enabled === false
    ? false
    : typeof config.sitemap === 'boolean' ? config.sitemap : rawSitemap.enabled ?? siteUrl !== undefined;
  if (rawSitemap.priority !== undefined && (!Number.isFinite(rawSitemap.priority) || rawSitemap.priority < 0 || rawSitemap.priority > 1)) {
    throw new TypeError('VX seo.sitemap.priority must be between 0 and 1.');
  }
  return Object.freeze({
    ...config,
    ...(siteUrl ? { siteUrl } : {}),
    enabled: config.enabled ?? true,
    indexing,
    canonicalUrls: config.canonicalUrls ?? true,
    robotsTxt: config.robotsTxt ?? true,
    sitemap: Object.freeze({
      ...rawSitemap,
      enabled: sitemapEnabled,
      ...(rawSitemap.exclude ? { exclude: Object.freeze([...rawSitemap.exclude]) } : {})
    })
  });
}

export function resolveSEOMetadata(configInput: SEOConfig | false | undefined, route: SEOMetadata = {}, url?: URL | string): SEOMetadata {
  const config = normalizeSEOConfig(configInput);
  const current = url === undefined ? undefined : url instanceof URL ? url : new URL(url);
  const base = config.siteUrl ?? current?.origin;
  const globalOpenGraph = {
    ...(config.openGraph ? normalizeOpenGraph(config.openGraph, base) : {}),
    ...(config.type ? { type: config.type } : {}),
    ...(config.siteName ? { siteName: config.siteName } : {}),
    ...(config.locale ? { locale: config.locale } : {})
  };
  const globalTwitter = {
    ...(config.twitter ? {
      ...config.twitter,
      ...(config.twitter.images ? { images: config.twitter.images.map((image) => absoluteUrl(image, base)) } : {})
    } : {}),
    ...(config.twitterCard ? { card: config.twitterCard } : {})
  };
  const globalMetadata: SEOMetadata = {
    ...(config.title ? { title: config.title } : {}),
    ...(config.titleTemplate ? { titleTemplate: config.titleTemplate } : {}),
    ...(config.description ? { description: config.description } : {}),
    ...(config.language ? { language: config.language } : {}),
    ...(config.robots ? { robots: config.robots } : {}),
    ...(config.canonical ? { canonical: absoluteUrl(config.canonical, base) } : {}),
    ...(config.image ? { image: absoluteUrl(config.image, base) } : {}),
    ...(config.alternates ? { alternates: config.alternates.map((entry) => ({ ...entry, href: absoluteUrl(entry.href, base) })) } : {}),
    ...(Object.keys(globalOpenGraph).length > 0 ? { openGraph: globalOpenGraph } : {}),
    ...(Object.keys(globalTwitter).length > 0 ? { twitter: globalTwitter } : {}),
    ...(config.structuredData !== undefined ? { structuredData: config.structuredData } : {}),
    custom: verificationMetadata(config)
  };
  const canonical = route.canonical
    ? absoluteUrl(route.canonical, base)
    : globalMetadata.canonical
      ?? (config.canonicalUrls && current ? canonicalUrl(current, config.siteUrl) : undefined);
  const robots = config.enabled && config.indexing && route.index !== false
    ? route.robots ?? globalMetadata.robots ?? robotsDirective(config.robotsPolicy)
    : PRIVATE_ROBOTS_DIRECTIVE;
  const openGraph = {
    ...globalMetadata.openGraph,
    ...route.openGraph,
    ...(route.type ? { type: route.type } : {}),
    ...(route.siteName ? { siteName: route.siteName } : {}),
    ...(route.locale ? { locale: route.locale } : {}),
    ...(route.openGraph?.url ? { url: absoluteUrl(route.openGraph.url, base) } : {}),
    ...(route.openGraph?.images ? { images: route.openGraph.images.map((image) => absoluteUrl(image, base)) } : {})
  };
  const twitter = {
    ...globalMetadata.twitter,
    ...route.twitter,
    ...(route.twitterCard ? { card: route.twitterCard } : {}),
    ...(route.twitter?.images ? { images: route.twitter.images.map((image) => absoluteUrl(image, base)) } : {})
  };
  const merged: SEOMetadata = {
    ...globalMetadata,
    ...route,
    ...(canonical ? { canonical } : {}),
    ...(robots ? { robots } : {}),
    ...(route.image ? { image: absoluteUrl(route.image, base) } : globalMetadata.image ? { image: globalMetadata.image } : {}),
    ...(Object.keys(openGraph).length > 0 ? { openGraph } : {}),
    ...(Object.keys(twitter).length > 0 ? { twitter } : {}),
    ...(globalMetadata.alternates || route.alternates ? {
      alternates: (route.alternates ?? globalMetadata.alternates ?? []).map((entry) => ({ ...entry, href: absoluteUrl(entry.href, base) }))
    } : {}),
    custom: { ...globalMetadata.custom, ...route.custom }
  };
  // The application title is the document fallback. A global titleTemplate decorates
  // route/layout titles, but must not turn an untitled page into "App · App".
  if (route.title === undefined && route.titleTemplate === undefined) delete merged.titleTemplate;
  // og:url must be absolute, so a path-only canonical is not copied into it.
  if (!merged.openGraph?.url && canonical && /^https?:\/\//i.test(canonical)) merged.openGraph = { ...merged.openGraph, url: canonical };
  return freezeMetadata(merged);
}

export function robotsDirective(policy: SEORobotsPolicy | undefined): string | undefined {
  if (!policy) return undefined;
  const directives = [
    policy.index === false ? 'noindex' : policy.index === true ? 'index' : undefined,
    policy.follow === false ? 'nofollow' : policy.follow === true ? 'follow' : undefined,
    policy.archive === false ? 'noarchive' : undefined,
    policy.snippet === false ? 'nosnippet' : undefined,
    policy.imageIndex === false ? 'noimageindex' : undefined,
    policy.maxSnippet !== undefined ? `max-snippet:${integer(policy.maxSnippet, 'maxSnippet')}` : undefined,
    policy.maxImagePreview ? `max-image-preview:${policy.maxImagePreview}` : undefined,
    policy.maxVideoPreview !== undefined ? `max-video-preview:${integer(policy.maxVideoPreview, 'maxVideoPreview')}` : undefined
  ].filter((value): value is string => Boolean(value));
  return directives.length > 0 ? directives.join(', ') : undefined;
}

export function searchEngineHeaders(metadata: SEOMetadata): Readonly<Record<string, string>> {
  return metadata.robots ? Object.freeze({ 'x-robots-tag': metadata.robots }) : Object.freeze({});
}

export function renderRobotsTxt(configInput: SEOConfig | undefined, requestUrl: URL | string): string | undefined {
  const config = normalizeSEOConfig(configInput);
  if (!config.robotsTxt) return undefined;
  // noindex must be crawlable: blocking these URLs in robots.txt can prevent
  // compliant search engines from seeing the HTML/HTTP noindex directive.
  if (!config.enabled || !config.indexing) return 'User-agent: *\nAllow: /\n';
  // robots.txt is widely cached: the sitemap address is only the request's own origin when nothing better is configured.
  const origin = config.siteUrl ?? (requestUrl instanceof URL ? requestUrl.origin : new URL(requestUrl).origin);
  const lines = ['User-agent: *', 'Allow: /'];
  if (config.sitemap.enabled) lines.push(`Sitemap: ${sitePathUrl(origin, '/sitemap.xml')}`);
  return `${lines.join('\n')}\n`;
}

export function renderSitemapXml(entries: readonly SitemapEntry[], configInput: SEOConfig | undefined, requestUrl: URL | string): string | undefined {
  const config = normalizeSEOConfig(configInput);
  if (!config.enabled || !config.indexing || !config.sitemap.enabled) return undefined;
  const origin = config.siteUrl ?? (requestUrl instanceof URL ? requestUrl.origin : new URL(requestUrl).origin);
  const excluded = config.sitemap.exclude ?? [];
  const unique = new Map<string, SitemapEntry>();
  for (const entry of entries) {
    if (!entry.pathname.startsWith('/') || excluded.some((pattern) => matchesPath(entry.pathname, pattern))) continue;
    unique.set(entry.pathname, entry);
  }
  const body = [...unique.values()].sort((a, b) => a.pathname.localeCompare(b.pathname)).map((entry) => {
    const location = sitePathUrl(origin, entry.pathname);
    const changeFrequency = entry.changeFrequency ?? config.sitemap.changeFrequency;
    const priority = entry.priority ?? config.sitemap.priority;
    if (priority !== undefined && (!Number.isFinite(priority) || priority < 0 || priority > 1)) throw new TypeError(`VX sitemap priority for '${entry.pathname}' must be between 0 and 1.`);
    if (changeFrequency !== undefined && !SITEMAP_CHANGE_FREQUENCIES.has(changeFrequency)) throw new TypeError(`VX sitemap changeFrequency for '${entry.pathname}' is not a sitemap value.`);
    return [
      '  <url>',
      `    <loc>${escapeXml(location)}</loc>`,
      ...(entry.lastModified ? [`    <lastmod>${escapeXml(dateValue(entry.lastModified))}</lastmod>`] : []),
      ...(changeFrequency ? [`    <changefreq>${changeFrequency}</changefreq>`] : []),
      ...(priority !== undefined ? [`    <priority>${priority.toFixed(1)}</priority>`] : []),
      '  </url>'
    ].join('\n');
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}${body ? '\n' : ''}</urlset>\n`;
}

const SITEMAP_CHANGE_FREQUENCIES: ReadonlySet<string> = new Set(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']);

function verificationMetadata(config: SEOConfig): Record<string, string> {
  const verification = config.verification;
  return {
    ...(verification?.google ? { 'google-site-verification': verification.google } : {}),
    ...(verification?.bing ? { 'msvalidate.01': verification.bing } : {}),
    ...(verification?.yandex ? { 'yandex-verification': verification.yandex } : {}),
    ...verification?.other,
    ...config.custom
  };
}

/**
 * The canonical address the framework adds on its own. Without a configured `siteUrl` the only origin at
 * hand is the one the request claims (its Host header), which a client controls: writing it into a page
 * that may be cached would let one request choose the canonical host for everybody. A path-only reference
 * says the same thing and is resolved by the reader against the address it actually fetched.
 */
function canonicalUrl(current: URL, siteUrl: string | undefined): string {
  const path = `${current.pathname}`;
  return siteUrl ? sitePathUrl(siteUrl, path) : path;
}

function normalizeSiteUrl(value: string): string {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new TypeError('VX seo.siteUrl must be an HTTP(S) URL without credentials, query, or hash.');
  }
  const pathname = url.pathname === '/' ? '' : url.pathname.replace(/\/+$/, '');
  return `${url.origin}${pathname}`;
}

function sitePathUrl(base: string, pathname: string): string {
  const site = new URL(`${stripTrailing(base, '/')}/`);
  const basePath = site.pathname === '/' ? '' : stripTrailing(site.pathname, '/');
  const routePath = pathname.startsWith('/') ? pathname : `/${pathname}`;
  site.pathname = `${basePath}${routePath}`.replace(/\/{2,}/g, '/');
  site.search = '';
  site.hash = '';
  return site.href;
}

function absoluteUrl(value: string, base: string | undefined): string {
  if (!base) return value;
  try {
    const parsed = new URL(value, `${stripTrailing(base, '/')}/`);
    if (!['http:', 'https:'].includes(parsed.protocol)) throw new TypeError();
    if (value.startsWith('/') && !value.startsWith('//')) return sitePathUrl(base, value);
    return parsed.href;
  }
  catch { throw new TypeError(`Invalid VX SEO URL '${value}'.`); }
}

function validateSEOConfig(value: SEOConfig): void {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('VX seo configuration must be an object.');
  for (const name of ['enabled', 'index', 'indexing', 'canonicalUrls', 'robotsTxt'] as const) {
    if (value[name] !== undefined && typeof value[name] !== 'boolean') throw new TypeError(`VX seo.${name} must be a boolean.`);
  }
  if (value.index !== undefined && value.indexing !== undefined && value.index !== value.indexing) {
    throw new TypeError('VX seo.index and seo.indexing cannot disagree.');
  }
  for (const name of ['title', 'titleTemplate', 'description', 'language', 'robots', 'canonical', 'image', 'siteUrl'] as const) {
    if (value[name] !== undefined && (typeof value[name] !== 'string' || value[name].trim() === '')) throw new TypeError(`VX seo.${name} must be a non-empty string.`);
  }
  if (value.sitemap !== undefined && typeof value.sitemap !== 'boolean' && (!value.sitemap || typeof value.sitemap !== 'object' || Array.isArray(value.sitemap))) {
    throw new TypeError('VX seo.sitemap must be a boolean or object.');
  }
  const sitemap = typeof value.sitemap === 'object' ? value.sitemap : undefined;
  if (sitemap?.enabled !== undefined && typeof sitemap.enabled !== 'boolean') throw new TypeError('VX seo.sitemap.enabled must be a boolean.');
  if (sitemap?.exclude !== undefined && (!Array.isArray(sitemap.exclude) || sitemap.exclude.some((item) => typeof item !== 'string' || !item.startsWith('/')))) {
    throw new TypeError('VX seo.sitemap.exclude must contain absolute pathname patterns.');
  }
  if (value.verification !== undefined) {
    if (!value.verification || typeof value.verification !== 'object' || Array.isArray(value.verification)) throw new TypeError('VX seo.verification must be an object.');
    for (const token of [value.verification.google, value.verification.bing, value.verification.yandex, ...Object.values(value.verification.other ?? {})]) {
      if (token !== undefined && (typeof token !== 'string' || token.trim() === '')) throw new TypeError('VX SEO verification tokens must be non-empty strings.');
    }
  }
}

function normalizeOpenGraph(value: NonNullable<SEOConfig['openGraph']>, base: string | undefined): NonNullable<SEOMetadata['openGraph']> {
  return {
    ...value,
    ...(value.url ? { url: absoluteUrl(value.url, base) } : {}),
    ...(value.images ? { images: value.images.map((image) => absoluteUrl(image, base)) } : {})
  };
}

function freezeMetadata(value: SEOMetadata): SEOMetadata {
  return Object.freeze({
    ...value,
    ...(value.alternates ? { alternates: Object.freeze(value.alternates.map((entry) => Object.freeze({ ...entry }))) } : {}),
    ...(value.openGraph ? { openGraph: Object.freeze({ ...value.openGraph, ...(value.openGraph.images ? { images: Object.freeze([...value.openGraph.images]) } : {}) }) } : {}),
    ...(value.twitter ? { twitter: Object.freeze({ ...value.twitter, ...(value.twitter.images ? { images: Object.freeze([...value.twitter.images]) } : {}) }) } : {}),
    ...(value.custom ? { custom: Object.freeze({ ...value.custom }) } : {})
  });
}

function matchesPath(pathname: string, pattern: string): boolean {
  if (pattern.endsWith('*')) return pathname.startsWith(pattern.slice(0, -1));
  return pathname === pattern;
}

function dateValue(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new TypeError(`Invalid sitemap lastModified value '${String(value)}'.`);
  return date.toISOString();
}

function integer(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < -1) throw new TypeError(`VX SEO robots ${name} must be a safe integer greater than or equal to -1.`);
  return value;
}

function escapeXml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** Removes every `/` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
