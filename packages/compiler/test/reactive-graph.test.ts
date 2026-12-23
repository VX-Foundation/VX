import { describe, expect, it } from 'vitest';
import { parse } from '@vx-foundation/language';
import { analyze, lower } from '../src/core.js';

function analyzeScript(body: string) {
  const { ast, diagnostics } = parse(`#script\n${body}\n#end script`, 'graph.vx');
  expect(diagnostics).toEqual([]);
  return { ast, ...analyze(ast) };
}

describe('Reactive graph and derived values', () => {
  it('initializes dependencies of enabled before a query and ignores static policy names', () => {
    const { ast, graph, diagnostics, visual, data } = analyzeScript(`
      query products from "/catalog" {
        page: page
        policy {
          execute: universal
          enabled: ready && page > 0
        }
      }
      state ready = false
      state page = 1
      state universal = false
    `);
    expect(diagnostics).toEqual([]);
    expect(graph.nodes.get('products')?.dependencies).toEqual(new Set(['page', 'ready']));
    expect(data.queries[0]?.dependencies).toEqual(['page', 'ready']);
    expect(graph.order.indexOf('ready')).toBeLessThan(graph.order.indexOf('products'));
    const { clientCode } = lower(ast, graph, visual, data);
    expect(clientCode).toMatch(/const ready = state\([\s\S]*const products = createQuery\(/);
  });

  it('detects a cycle through a query enabled expression', () => {
    const { diagnostics } = analyzeScript(`
      query products from "/catalog" {
        policy { enabled: ready }
      }
      derive ready = !products.loading
    `);
    expect(diagnostics.map(({ code }) => code)).toEqual(['VX_CYCLE_DETECTED']);
  });

  it.each(['derive', 'state', 'const'])('reports a direct self-reference in %s as a cycle', (kind) => {
    const { diagnostics } = analyzeScript(`${kind} count = count + 1`);
    expect(diagnostics).toMatchObject([{ code: 'VX_CYCLE_DETECTED', message: expect.stringContaining('count -> count') }]);
  });

  it('allows an effect label to match a referenced object', () => {
    const { diagnostics } = analyzeScript('effect analytics { analytics.track("opened") }');
    expect(diagnostics).toEqual([]);
  });

  it('allows an action to call itself and preserves other dependencies', () => {
    const { graph, diagnostics } = analyzeScript(`
      state total = 0
      action sum(n: Int) {
        if (n > 0) { total += n; sum(n - 1) }
      }
    `);
    expect(diagnostics).toEqual([]);
    expect(graph.nodes.get('sum')?.dependencies).toEqual(new Set(['total']));
  });

  it.each(['items.sort()', 'items.reverse()', 'items[0].values.push(1)', '(items).pop()', 'items["splice"](0)'])(
    'rejects in-place mutation in a derive expression using %s',
    (expression) => {
      const { diagnostics } = analyzeScript(`state items = []\nderive result = ${expression}`);
      expect(diagnostics.map(({ code }) => code)).toEqual(['VX_DERIVE_NOT_PURE']);
    }
  );

  it.each(['[...items].sort()', 'items.slice().reverse()', 'items.toSorted()', '(() => { const copy = [...items]; return copy.sort() })()'])(
    'allows a derive expression that preserves its input using %s',
    (expression) => {
      const { diagnostics } = analyzeScript(`state items = [3, 1, 2]\nderive result = ${expression}`);
      expect(diagnostics).toEqual([]);
    }
  );
});
