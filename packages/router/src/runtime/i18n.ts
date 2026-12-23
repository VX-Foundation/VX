import type { RouteAlternateLanguage } from '../types.js';

export const VX_LOCALE_COOKIE_NAME = 'VX_LOCALE';
export const VX_LOCALE_HEADER_NAME = 'x-vx-locale';

export interface I18nDomainConfig {
  readonly domain: string;
  readonly defaultLocale: string;
  readonly locales?: readonly string[];
}

export interface I18nRoutingConfig {
  readonly locales: readonly string[];
  readonly defaultLocale: string;
  readonly domains?: readonly I18nDomainConfig[];
  readonly localeDetection?: boolean;
  readonly prefixDefaultLocale?: boolean;
  readonly cookieName?: string;
}

export interface ResolvedRequestLocale {
  readonly locale: string;
  readonly defaultLocale: string;
  readonly pathnameWithoutLocale: string;
  readonly hasExplicitLocalePrefix: boolean;
  readonly redirectTo?: string;
}

export function stripLocalePrefix(
  pathname: string,
  locales: readonly string[]
): { readonly locale?: string; readonly pathname: string } {
  const normalized = pathname.startsWith('/') ? pathname : `/${pathname}`;
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) {
    return { pathname: '/' };
  }
  const first = segments[0]!;
  const matchedLocale = findMatchingLocale(first, locales);
  if (!matchedLocale) {
    return { pathname: normalized };
  }
  const rest = segments.slice(1).join('/');
  return {
    locale: matchedLocale,
    pathname: rest ? `/${rest}` : '/'
  };
}

export function negotiateAcceptLanguage(
  acceptLanguageHeader: string | null | undefined,
  supportedLocales: readonly string[],
  defaultLocale: string
): string {
  if (!acceptLanguageHeader || supportedLocales.length === 0) return defaultLocale;
  const ranges = acceptLanguageHeader
    .split(',')
    .map((entry, index) => {
      const [rawTag, ...params] = entry.trim().split(';');
      const tag = (rawTag ?? '').trim();
      let q = 1;
      for (const param of params) {
        const [k, v] = param.trim().split('=');
        if (k === 'q' && v !== undefined) {
          const parsed = Number.parseFloat(v);
          if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1) q = parsed;
        }
      }
      return { tag, q, index };
    })
    .filter((item) => item.tag.length > 0 && item.q > 0)
    .sort((a, b) => (b.q !== a.q ? b.q - a.q : a.index - b.index));

  for (const range of ranges) {
    if (range.tag === '*') return defaultLocale;
    const exact = findMatchingLocale(range.tag, supportedLocales);
    if (exact) return exact;
    const primary = range.tag.split('-')[0]?.toLowerCase();
    if (primary) {
      const primaryMatch = supportedLocales.find(
        (loc) => loc.toLowerCase() === primary || loc.toLowerCase().startsWith(`${primary}-`)
      );
      if (primaryMatch) return primaryMatch;
    }
  }
  return defaultLocale;
}

export function formatLocalizedPath(
  pathname: string,
  locale: string,
  config: I18nRoutingConfig,
  basePath = ''
): string {
  const stripped = stripLocalePrefix(pathname, config.locales).pathname;
  const targetLocale = findMatchingLocale(locale, config.locales) ?? config.defaultLocale;
  const shouldPrefix = config.prefixDefaultLocale === true || targetLocale !== config.defaultLocale;
  const localeSegment = shouldPrefix ? `/${targetLocale}` : '';
  const cleanPath = stripped === '/' ? (localeSegment || '/') : `${localeSegment}${stripped}`;
  if (!basePath || basePath === '/') return cleanPath;
  const normalizedBase = basePath.endsWith('/') ? basePath.slice(0, -1) : basePath;
  return cleanPath === '/' ? normalizedBase : `${normalizedBase}${cleanPath}`;
}

export function resolveRequestLocale(
  request: Request,
  url: URL,
  config: I18nRoutingConfig,
  logicalPathname: string,
  basePath = ''
): ResolvedRequestLocale {
  const domainMatch = matchDomainLocale(url.hostname, config.domains);
  const effectiveDefaultLocale = domainMatch?.defaultLocale ?? config.defaultLocale;
  const stripped = stripLocalePrefix(logicalPathname, config.locales);
  if (stripped.locale) {
    return {
      locale: stripped.locale,
      defaultLocale: effectiveDefaultLocale,
      pathnameWithoutLocale: stripped.pathname,
      hasExplicitLocalePrefix: true
    };
  }

  let detectedLocale = effectiveDefaultLocale;
  if (config.localeDetection !== false) {
    const cookieName = config.cookieName ?? VX_LOCALE_COOKIE_NAME;
    const cookieLocale = readCookieValue(request.headers.get('cookie'), cookieName);
    const validCookieLocale = cookieLocale ? findMatchingLocale(cookieLocale, config.locales) : undefined;
    if (validCookieLocale) {
      detectedLocale = validCookieLocale;
    } else {
      detectedLocale = negotiateAcceptLanguage(
        request.headers.get('accept-language'),
        config.locales,
        effectiveDefaultLocale
      );
    }
  }

  const needsRedirect =
    (config.prefixDefaultLocale === true || detectedLocale !== effectiveDefaultLocale) &&
    logicalPathname === '/';

  const redirectTo = needsRedirect
    ? formatLocalizedPath(logicalPathname, detectedLocale, { ...config, defaultLocale: effectiveDefaultLocale }, basePath) +
      url.search
    : undefined;

  return {
    locale: detectedLocale,
    defaultLocale: effectiveDefaultLocale,
    pathnameWithoutLocale: stripped.pathname,
    hasExplicitLocalePrefix: false,
    ...(redirectTo ? { redirectTo } : {})
  };
}

export function buildI18nAlternates(
  pathnameWithoutLocale: string,
  currentUrl: URL,
  config: I18nRoutingConfig,
  basePath = ''
): readonly RouteAlternateLanguage[] {
  const alternates: RouteAlternateLanguage[] = [];
  for (const locale of config.locales) {
    const domainEntry = config.domains?.find(
      (d) =>
        d.defaultLocale.toLowerCase() === locale.toLowerCase() ||
        d.locales?.some((l) => l.toLowerCase() === locale.toLowerCase())
    );
    const localizedPath = formatLocalizedPath(
      pathnameWithoutLocale,
      locale,
      domainEntry ? { ...config, defaultLocale: domainEntry.defaultLocale } : config,
      basePath
    );
    const targetOrigin = domainEntry ? `${currentUrl.protocol}//${domainEntry.domain}` : currentUrl.origin;
    alternates.push(
      Object.freeze({
        language: locale,
        href: new URL(localizedPath, targetOrigin).toString()
      })
    );
  }
  const defaultPath = formatLocalizedPath(pathnameWithoutLocale, config.defaultLocale, config, basePath);
  alternates.push(
    Object.freeze({
      language: 'x-default',
      href: new URL(defaultPath, currentUrl.origin).toString()
    })
  );
  return Object.freeze(alternates);
}

function findMatchingLocale(candidate: string, locales: readonly string[]): string | undefined {
  const lower = candidate.trim().toLowerCase();
  return locales.find((locale) => locale.toLowerCase() === lower);
}

function matchDomainLocale(
  hostname: string,
  domains: readonly I18nDomainConfig[] | undefined
): I18nDomainConfig | undefined {
  if (!domains || domains.length === 0) return undefined;
  const lower = hostname.toLowerCase();
  return domains.find((entry) => entry.domain.toLowerCase().split(':')[0] === lower);
}

function readCookieValue(cookieHeader: string | null, name: string): string | undefined {
  if (!cookieHeader) return undefined;
  for (const part of cookieHeader.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    if (part.slice(0, eq).trim() === name) {
      // A cookie the visitor can write must not be able to fail the request.
      try { return decodeURIComponent(part.slice(eq + 1).trim()); } catch { return undefined; }
    }
  }
  return undefined;
}
