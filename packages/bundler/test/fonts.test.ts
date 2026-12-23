import { describe, expect, it } from 'vitest';
import { defineFont, defineGoogleFont } from '../src/fonts.js';

describe('Frente 5 — Build-Time Font Optimization (Zero-CLS @font-face & Fallback Metrics)', () => {
  it('generates self-hosted @font-face, preload links, CSS variable, and zero-CLS fallback size-adjust for Google Fonts', () => {
    const inter = defineGoogleFont('Inter', {
      weights: ['400', '700'],
      styles: ['normal'],
      variable: '--font-sans'
    });

    expect(inter.family).toBe('Inter');
    expect(inter.fallbackFamily).toBe('Inter Fallback');
    expect(inter.variable).toBe('--font-sans');
    expect(inter.preloadLinks).toHaveLength(2);
    expect(inter.preloadLinks[0]).toEqual({
      rel: 'preload',
      href: '/_vx/fonts/inter-400-normal.woff2',
      as: 'font',
      type: 'font/woff2',
      crossOrigin: 'anonymous'
    });
    expect(inter.fallbackAdjustments).toEqual(
      expect.objectContaining({
        fallbackFont: 'Arial',
        sizeAdjust: '107.74%'
      })
    );
    expect(inter.css).toContain("font-family: 'Inter Fallback';");
    expect(inter.css).toContain('size-adjust: 107.74%;');
    expect(inter.css).toContain('ascent-override:');
    expect(inter.css).toContain('--font-sans:');
  });

  it('supports custom local font definitions with custom metric overrides', () => {
    const brandFont = defineFont({
      family: 'VX Display',
      src: '/assets/fonts/vx-display.woff2',
      weight: '600',
      display: 'optional',
      variable: '--font-display',
      adjustFontFallback: 'serif'
    });

    expect(brandFont.fallbackAdjustments?.fallbackFont).toBe('Times New Roman');
    expect(brandFont.css).toContain("src: url('/assets/fonts/vx-display.woff2') format('woff2');");
    expect(brandFont.css).toContain('font-display: optional;');
  });
});
