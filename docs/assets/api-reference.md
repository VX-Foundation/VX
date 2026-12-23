# Assets API reference

## Project configuration

```ts
interface AssetBuildConfig {
  publicDir?: string;
  publicAssetMode?: 'preserve' | 'hashed' | 'both';
  inlineLimitBytes?: number;
  integrity?: 'sha256' | 'sha384' | 'sha512' | false;
  preload?: boolean;
  prefetch?: boolean;
  optimize?: boolean;
  responsiveImages?: readonly ResponsiveImageBuildConfig[];
}

interface ResponsiveImageBuildConfig {
  source: string;
  widths: readonly number[];
  formats?: readonly ('avif' | 'webp' | 'png' | 'jpeg')[];
  quality?: number;
}

interface FaviconConfig {
  source?: string;
  fallback?: string | false;
  appleTouchIcon?: string | false;
}

type FaviconOption = false | string | FaviconConfig;
```

## Bundler asset surface

The public bundler exports the asset subsystem and site-icon helpers, including `runAssetPipeline`, classification/hash/metadata/hint/responsive helpers, `resolveSiteIcons`, and `writeSiteIconManifest` through the bundler package surface.

The low-level types include `AssetKind`, `AssetRecord`, `AssetManifest`, `ResourceHint`, `ResponsiveImageVariant`, and related pipeline contracts.
