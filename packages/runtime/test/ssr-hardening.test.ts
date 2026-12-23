import { describe, expect, it } from 'vitest';
import { renderAttribute, renderComment, renderElement } from '../src/server-platform/render-markup.js';

describe('SSR markup hardening', () => {
  it('never lets a comment value close the comment early', () => {
    for (const value of ['>', '->', 'a-->b', 'a--!>b', 'trailing-', '><script>alert(1)</script>']) {
      const html = renderComment(value);
      expect(html.startsWith('<!--') && html.endsWith('-->'), value).toBe(true);
      const inner = html.slice(4, -3);
      expect(inner, value).not.toMatch(/^-?>/);
      expect(inner, value).not.toContain('--');
      expect(inner, value).not.toMatch(/-$/);
    }
    expect(renderComment('vx:stream:abc:start')).toBe('<!--vx:stream:abc:start-->');
  });

  it('sanitizes script-capable URLs on every URL attribute, including SVG xlink:href', () => {
    expect(renderAttribute('xlink:href', 'javascript:alert(1)', 'a')).toBe('');
    expect(renderAttribute('ping', 'javascript:alert(1)', 'a')).toBe('');
    expect(renderAttribute('background', ' JaVaScRiPt:alert(1)', 'body')).toBe('');
    expect(renderAttribute('xlink:href', '#icon', 'use')).toBe(' xlink:href="#icon"');
    expect(renderAttribute('href', 'https://example.com/a?b=1&c=2', 'a')).toBe(' href="https://example.com/a?b=1&amp;c=2"');
  });

  it('drops style values that would inject declarations or script-capable CSS', () => {
    const html = renderElement('div', {
      style: {
        color: 'red',
        width: '10px; position: fixed',
        height: 'expression(alert(1))',
        backgroundImage: 'url(data:image/png;base64,AAAA)',
        'bad name': 'blue',
        content: '"</style><script>"'
      }
    }, '');
    expect(html).toBe('<div style="background-image:url(data:image/png;base64,AAAA);color:red"></div>');
  });
});
