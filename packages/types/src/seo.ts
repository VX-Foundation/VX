export interface SEOOpenGraphMetadata {
  title?: string;
  description?: string;
  type?: string;
  url?: string;
  siteName?: string;
  locale?: string;
  images?: readonly string[];
}

export interface SEOTwitterMetadata {
  card?: 'summary' | 'summary_large_image' | 'app' | 'player';
  site?: string;
  creator?: string;
  title?: string;
  description?: string;
  images?: readonly string[];
}

export interface SEOAlternateLanguage {
  language: string;
  href: string;
}

export interface SEOMetadata {
  title?: string;
  titleTemplate?: string;
  description?: string;
  language?: string;
  robots?: string;
  canonical?: string;
  image?: string;
  alternates?: readonly SEOAlternateLanguage[];
  openGraph?: SEOOpenGraphMetadata;
  twitter?: SEOTwitterMetadata;
  structuredData?: Readonly<Record<string, unknown>> | readonly Readonly<Record<string, unknown>>[];
  custom?: Readonly<Record<string, string>>;
  /** Colocated convenience policy. `false` always wins over route robots directives. */
  index?: boolean;
  /** Concise aliases expanded into Open Graph/Twitter metadata by the framework. */
  type?: string;
  siteName?: string;
  locale?: string;
  twitterCard?: SEOTwitterMetadata['card'];
}

export interface SEORobotsPolicy {
  index?: boolean;
  follow?: boolean;
  archive?: boolean;
  snippet?: boolean;
  imageIndex?: boolean;
  maxSnippet?: number;
  maxImagePreview?: 'none' | 'standard' | 'large';
  maxVideoPreview?: number;
}

export interface SEOSitemapConfig {
  enabled?: boolean;
  exclude?: readonly string[];
  changeFrequency?: 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
  priority?: number;
}

export interface SEOVerificationConfig {
  google?: string;
  bing?: string;
  yandex?: string;
  other?: Readonly<Record<string, string>>;
}

/** Application-wide search-engine policy. Route metadata may extend it but cannot bypass indexing=false. */
export interface SEOConfig extends SEOMetadata {
  /** `false` disables search indexing/SEO discovery features; document title/description metadata remains renderable. */
  enabled?: boolean;
  indexing?: boolean;
  siteUrl?: string;
  canonicalUrls?: boolean;
  robotsPolicy?: SEORobotsPolicy;
  robotsTxt?: boolean;
  sitemap?: boolean | SEOSitemapConfig;
  verification?: SEOVerificationConfig;
}
