import { describe, expect, it } from 'vitest';
import { parse } from '@vx-foundation/language';

function random(seed: number): () => number {
  let value = seed >>> 0;
  return () => ((value = Math.imul(value ^ (value >>> 15), 1 | value) + 0x6D2B79F5) >>> 0) / 4294967296;
}

describe('VX parser property suite', () => {
  it('preserves widget bindings and diagnoses missing delimiters inside generated VX regions', () => {
    const next = random(711);
    for (let i = 0; i < 100; i++) {
      const newline = next() < 0.5 ? '\n' : '\r\n';
      const padding = ' '.repeat(Math.floor(next() * 8));
      const name = `value${i}`;
      const value = next() < 0.5 ? `${name} ?? "fallback"` : `${name} ? "yes" : "no"`;
      const incomplete = i % 2 === 0;
      const source = [
        '#script', `state ${name} = 1`, '#end script',
        '#view', `${padding}View { label: ${value} title: "Title" }`,
        `Text( ${name}${incomplete ? '' : ')'}`, '#end view'
      ].join(newline);
      const result = parse(source, `/fuzz/regions-${i}.vx`);
      expect(result.diagnostics.map((d) => d.code)).toEqual(incomplete ? ['VX1102'] : []);
      const view = result.ast.blocks[1];
      expect(view?.kind).toBe('ViewBlock');
      if (view?.kind !== 'ViewBlock') continue;
      const widget = view.children[0];
      expect(widget).toMatchObject({ properties: [{ name: 'label' }, { name: 'title' }] });
      if (widget?.kind !== 'Widget') continue;
      const { span } = widget.properties[0]!.expression;
      expect(source.slice(span.start.offset, span.end.offset)).toBe(value);
    }
  });

  it('returns diagnostics instead of throwing for deterministic malformed input', () => {
    const next = random(991);
    const alphabet = '#@{}[]():,\n abcdefghijklmnopqrstuvwxyz0123456789"';
    for (let caseIndex = 0; caseIndex < 300; caseIndex += 1) {
      const length = Math.floor(next() * 2048);
      let source = '';
      for (let index = 0; index < length; index += 1) source += alphabet[Math.floor(next() * alphabet.length)];
      expect(() => parse(source, `/fuzz/${caseIndex}.vx`)).not.toThrow();
      expect(parse(source, `/fuzz/${caseIndex}.vx`).diagnostics).toBeInstanceOf(Array);
    }
  });
});
