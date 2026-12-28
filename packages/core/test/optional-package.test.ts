import { describe, expect, it } from 'vitest';
import type * as SeoPackage from '@vx-foundation/router/seo';
import { isPackageAvailable, optionalPackage } from '../src/optional-package.js';

describe('optional first-party packages', () => {
  it('returns the real package when it is installed', async () => {
    const seo = await optionalPackage<typeof SeoPackage>('@vx-foundation/router/seo', 'SEO');
    expect(isPackageAvailable(seo)).toBe(true);
    expect(typeof seo.normalizeSEOConfig).toBe('function');
  });

  it('returns a stand-in that fails closed when the package is missing', async () => {
    const missing = await optionalPackage<{ run(): void }>('@vx-foundation/not-a-real-package', 'The example feature');
    expect(isPackageAvailable(missing)).toBe(false);
    const { run } = missing;
    expect(() => run()).toThrow(/VX_OPTIONAL_PACKAGE_REQUIRED: '@vx-foundation\/not-a-real-package' is not installed and is needed for: The example feature/u);
  });
});
