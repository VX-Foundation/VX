import { describe, expect, it } from 'vitest';
import {
  PRIVATE_ROBOTS_DIRECTIVE,
  normalizeSEOConfig,
  renderRobotsTxt,
  renderSitemapXml,
  robotsDirective,
  resolveSEOMetadata,
  searchEngineHeaders
} from '../src/index.js';

describe('Foundation VX SEO', () => {
  it('combines application and route metadata with absolute canonical and social URLs', () => {
    const metadata = resolveSEOMetadata({
      siteUrl: 'https://example.com',
      title: 'Example',
      titleTemplate: '%s · Example',
      description: 'Default description',
      image: '/social.png',
      verification: { google: 'google-token' }
    }, { title: 'Dashboard', description: 'Route description' }, 'https://internal.test/dashboard?tab=1');
    expect(metadata.canonical).toBe('https://example.com/dashboard');
    expect(metadata.openGraph?.url).toBe('https://example.com/dashboard');
    expect(metadata.image).toBe('https://example.com/social.png');
    expect(metadata.custom?.['google-site-verification']).toBe('google-token');
  });

  it('honors every SEOMetadata field exposed globally through SEOConfig', () => {
    const metadata = resolveSEOMetadata({
      siteUrl: 'https://example.com',
      title: 'Example',
      description: 'Global description',
      language: 'pt-BR',
      robots: 'index, follow, max-image-preview:large',
      canonical: '/canonical-root',
      image: '/global.png',
      alternates: [{ language: 'en', href: '/en' }],
      type: 'website',
      siteName: 'Example Site',
      locale: 'pt_BR',
      twitterCard: 'summary_large_image',
      structuredData: { '@type': 'WebSite' },
      custom: { 'x-vx-meta': 'global' }
    }, {}, 'https://internal.test/page');

    expect(metadata).toMatchObject({
      title: 'Example',
      description: 'Global description',
      language: 'pt-BR',
      robots: 'index, follow, max-image-preview:large',
      canonical: 'https://example.com/canonical-root',
      image: 'https://example.com/global.png',
      openGraph: { type: 'website', siteName: 'Example Site', locale: 'pt_BR', url: 'https://example.com/canonical-root' },
      twitter: { card: 'summary_large_image' },
      structuredData: { '@type': 'WebSite' },
      custom: { 'x-vx-meta': 'global' }
    });
    expect(metadata.alternates).toEqual([{ language: 'en', href: 'https://example.com/en' }]);
  });

  it('lets route metadata override global metadata without bypassing global noindex policy', () => {
    const metadata = resolveSEOMetadata({
      siteUrl: 'https://example.com',
      canonical: '/global-canonical',
      robots: 'index, follow',
      type: 'website',
      siteName: 'Global Site',
      locale: 'en_US',
      twitterCard: 'summary'
    }, {
      canonical: '/route-canonical',
      robots: 'noarchive',
      openGraph: { url: '/route-social' },
      type: 'article',
      siteName: 'Route Site',
      locale: 'pt_BR',
      twitterCard: 'summary_large_image'
    }, 'https://example.com/post');

    expect(metadata.canonical).toBe('https://example.com/route-canonical');
    expect(metadata.robots).toBe('noarchive');
    expect(metadata.openGraph).toMatchObject({ type: 'article', siteName: 'Route Site', locale: 'pt_BR', url: 'https://example.com/route-social' });
    expect(metadata.twitter).toMatchObject({ card: 'summary_large_image' });

    const privateMetadata = resolveSEOMetadata({ indexing: false, robots: 'index, follow' }, { robots: 'index, follow' }, 'https://example.com/private');
    expect(privateMetadata.robots).toBe(PRIVATE_ROBOTS_DIRECTIVE);
  });

  it('uses the application title as a clean fallback and reserves titleTemplate for route titles', () => {
    const config = { title: 'My VX App', titleTemplate: '%s · My VX App', description: 'Default description' };
    const fallback = resolveSEOMetadata(config, {});
    expect(fallback.title).toBe('My VX App');
    expect(fallback.titleTemplate).toBeUndefined();

    const route = resolveSEOMetadata(config, { title: 'About' });
    expect(route.title).toBe('About');
    expect(route.titleTemplate).toBe('%s · My VX App');
  });

  it('forces private applications to remain non-indexable in HTML, headers, and robots.txt', () => {
    const metadata = resolveSEOMetadata({ indexing: false }, { robots: 'index, follow' }, 'https://example.com/private');
    expect(metadata.robots).toBe(PRIVATE_ROBOTS_DIRECTIVE);
    expect(searchEngineHeaders(metadata)['x-robots-tag']).toBe(PRIVATE_ROBOTS_DIRECTIVE);
    expect(renderRobotsTxt({ indexing: false }, 'https://example.com')).toBe('User-agent: *\nAllow: /\n');
    expect(renderSitemapXml([{ pathname: '/' }], { indexing: false }, 'https://example.com')).toBeUndefined();
  });

  it('supports zero-config private shorthand and concise page social metadata', () => {
    expect(normalizeSEOConfig(false)).toMatchObject({ enabled: false, indexing: false, sitemap: { enabled: false } });
    const metadata = resolveSEOMetadata({}, {
      title: 'Keyboard', index: false, type: 'product', siteName: 'Acme', locale: 'pt_BR',
      twitterCard: 'summary_large_image'
    }, 'https://shop.example/products/keyboard');
    expect(metadata).toMatchObject({
      robots: PRIVATE_ROBOTS_DIRECTIVE,
      openGraph: { type: 'product', siteName: 'Acme', locale: 'pt_BR' },
      twitter: { card: 'summary_large_image' }
    });
    expect(() => normalizeSEOConfig({ index: true, indexing: false })).toThrow(/cannot disagree/);
  });

  it('renders a deterministic sitemap with exclusions', () => {
    const xml = renderSitemapXml([
      { pathname: '/products', priority: 0.8 },
      { pathname: '/', priority: 1 },
      { pathname: '/admin' }
    ], { siteUrl: 'https://example.com', sitemap: { exclude: ['/admin*'], changeFrequency: 'weekly' } }, 'https://fallback.test');
    expect(xml).toContain('<loc>https://example.com/</loc>');
    expect(xml).toContain('<loc>https://example.com/products</loc>');
    expect(xml).not.toContain('/admin');
    expect(xml?.indexOf('https://example.com/</loc>')).toBeLessThan(xml?.indexOf('https://example.com/products</loc>') ?? 0);
  });

  it('supports site base paths for canonical, sitemap, robots, and absolute assets', () => {
    const config = { siteUrl: 'https://vx.veellv.tech' };
    const metadata = resolveSEOMetadata(config, { image: '/social.png' }, 'http://vx.local/language');
    expect(metadata.canonical).toBe('https://vx.veellv.tech/language');
    expect(metadata.image).toBe('https://vx.veellv.tech/social.png');
    expect(renderRobotsTxt(config, 'http://vx.local')).toContain('Sitemap: https://vx.veellv.tech/sitemap.xml');
    expect(renderSitemapXml([{ pathname: '/language' }], config, 'http://vx.local')).toContain('<loc>https://vx.veellv.tech/language</loc>');
    expect(resolveSEOMetadata(config, { image: '//cdn.example.com/social.png' }, 'http://vx.local/language').image).toBe('https://cdn.example.com/social.png');
  });

  it('rejects unsafe site URLs and invalid sitemap priorities', () => {
    expect(() => normalizeSEOConfig({ siteUrl: 'javascript:alert(1)' })).toThrow(/HTTP\(S\)/);
    expect(normalizeSEOConfig({ siteUrl: 'https://example.com/base/' }).siteUrl).toBe('https://example.com/base');
    expect(() => normalizeSEOConfig({ sitemap: { priority: 2 } })).toThrow(/between 0 and 1/);
  });

  it('renders advanced robots policies and supports disabling SEO documents', () => {
    expect(robotsDirective({
      index: true,
      follow: false,
      archive: false,
      snippet: false,
      imageIndex: false,
      maxSnippet: 120,
      maxImagePreview: 'large',
      maxVideoPreview: 30
    })).toBe('index, nofollow, noarchive, nosnippet, noimageindex, max-snippet:120, max-image-preview:large, max-video-preview:30');
    expect(robotsDirective(undefined)).toBeUndefined();
    expect(renderRobotsTxt({ robotsTxt: false }, 'https://example.com')).toBeUndefined();
    expect(renderRobotsTxt({ sitemap: false }, 'https://example.com')).toBe('User-agent: *\nAllow: /\n');
    expect(searchEngineHeaders({})).toEqual({});
  });

  it('keeps document title metadata while disabled SEO forces noindex', () => {
    const metadata = resolveSEOMetadata({
      enabled: false,
      title: 'Private App',
      titleTemplate: '%s · Private App',
      description: 'Private application'
    }, { title: 'Dashboard' }, 'https://example.com/dashboard');
    expect(metadata.title).toBe('Dashboard');
    expect(metadata.titleTemplate).toBe('%s · Private App');
    expect(metadata.description).toBe('Private application');
    expect(metadata.robots).toBe(PRIVATE_ROBOTS_DIRECTIVE);
    expect(searchEngineHeaders(metadata)['x-robots-tag']).toBe(PRIVATE_ROBOTS_DIRECTIVE);
    expect(renderRobotsTxt({ enabled: false }, 'https://example.com')).toBe('User-agent: *\nAllow: /\n');
    expect(renderSitemapXml([{ pathname: '/dashboard' }], { enabled: false }, 'https://example.com')).toBeUndefined();
  });

  it('preserves colocated page titles with the seo:false shorthand', () => {
    const metadata = resolveSEOMetadata(false, { title: 'Account settings', description: 'Manage your account.' }, 'https://example.com/settings');
    expect(metadata.title).toBe('Account settings');
    expect(metadata.description).toBe('Manage your account.');
    expect(metadata.robots).toBe(PRIVATE_ROBOTS_DIRECTIVE);
  });

  it('supports sitemap dates, defaults, deduplication, and request-origin fallback', () => {
    const xml = renderSitemapXml([
      { pathname: '/news', lastModified: new Date('2026-01-02T00:00:00.000Z') },
      { pathname: '/news', lastModified: '2026-02-03T00:00:00.000Z' },
      { pathname: 'relative' }
    ], { sitemap: { enabled: true, priority: 0.5, changeFrequency: 'daily' } }, 'https://request.example/sitemap.xml');
    expect(xml).toContain('<loc>https://request.example/news</loc>');
    expect(xml).toContain('<lastmod>2026-02-03T00:00:00.000Z</lastmod>');
    expect(xml).toContain('<changefreq>daily</changefreq>');
    expect(xml).toContain('<priority>0.5</priority>');
    expect(xml?.match(/<url>/g)).toHaveLength(1);
    expect(() => renderSitemapXml([{ pathname: '/', lastModified: 'invalid' }], { sitemap: true }, 'https://example.com')).toThrow(/lastModified/);
  });

  it('validates untrusted nested SEO configuration', () => {
    expect(() => normalizeSEOConfig({ indexing: 'yes' } as never)).toThrow(/indexing must be a boolean/);
    expect(() => normalizeSEOConfig({ sitemap: { exclude: ['relative'] } })).toThrow(/absolute pathname/);
    expect(() => normalizeSEOConfig({ verification: { google: '' } })).toThrow(/non-empty strings/);
    expect(() => robotsDirective({ maxSnippet: -2 })).toThrow(/greater than or equal to -1/);
    expect(() => resolveSEOMetadata({ siteUrl: 'https://example.com' }, { image: 'javascript:alert(1)' })).toThrow(/Invalid VX SEO URL/);
  });
});

describe('sitemap entry values', () => {
  it('rejects a priority or change frequency that is not a sitemap value', () => {
    const config = { siteUrl: 'https://example.com' };
    expect(() => renderSitemapXml([{ pathname: '/a', priority: 3 }], config, 'https://example.com')).toThrow(/priority/);
    expect(() => renderSitemapXml([{ pathname: '/a', changeFrequency: 'daily</changefreq><x>' as never }], config, 'https://example.com')).toThrow(/changeFrequency/);
    expect(renderSitemapXml([{ pathname: '/a', priority: 0.5, changeFrequency: 'daily' }], config, 'https://example.com')).toContain('<priority>0.5</priority>');
  });

  it('never writes the request host into the automatic canonical when no site address is configured', () => {
    const forged = resolveSEOMetadata({}, {}, 'https://attacker.example/pricing?ref=1');
    expect(forged.canonical).toBe('/pricing');
    expect(forged.openGraph?.url).toBeUndefined();

    const configured = resolveSEOMetadata({ siteUrl: 'https://example.com' }, {}, 'https://attacker.example/pricing?ref=1');
    expect(configured.canonical).toBe('https://example.com/pricing');
    expect(configured.openGraph?.url).toBe('https://example.com/pricing');
  });
});
