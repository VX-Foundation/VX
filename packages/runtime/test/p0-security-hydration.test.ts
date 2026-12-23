import { describe, expect, it } from 'vitest';
import { renderAttribute, renderElement } from '../src/server-platform/render-markup.js';

describe('SSR markup security regressions (P0 audit fixes)', () => {
  it('blocks srcdoc, innerHTML, and outerHTML attributes during SSR', () => {
    expect(renderAttribute('srcdoc', '<script>alert(1)</script>', 'iframe')).toBe('');
    expect(renderAttribute('innerHTML', '<img onerror=alert(1)>', 'div')).toBe('');
    expect(renderAttribute('outerHTML', '<script>alert(1)</script>', 'div')).toBe('');
    const html = renderElement('iframe', { srcdoc: '<script>alert(1)</script>', title: 'frame' }, '');
    expect(html).not.toContain('srcdoc');
    expect(html).toContain('title="frame"');
  });

  it('sanitizes string style attributes against CSS injection vectors', () => {
    const safe = renderAttribute('style', 'color: red; background: url(javascript:alert(1)); width: expression(alert(1)); padding: 8px');
    expect(safe).toContain('color:red');
    expect(safe).toContain('padding:8px');
    expect(safe).not.toContain('javascript:');
    expect(safe).not.toContain('expression(');
  });
});
