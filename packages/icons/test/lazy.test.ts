import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadIconDefinition, renderIconLazy } from '../src/lazy.js';
import { renderIconByName } from '../src/core/registry.js';

describe('@vx-foundation/icons/lazy', () => {
  it('resolves a provider-qualified icon and matches the synchronous registry output', async () => {
    const lazy = await renderIconLazy('lucide:sparkles', { size: '20px' });
    expect(lazy).toContain('<svg');
    expect(lazy).toBe(renderIconByName('lucide:sparkles', { size: '20px' }));
  });

  it('resolves bare names with the same provider precedence as the registry', async () => {
    for (const name of ['house', 'sparkles', 'academic-cap', 'check']) {
      const definition = await loadIconDefinition(name);
      expect(definition, name).toBeDefined();
      expect(await renderIconLazy(name)).toBe(renderIconByName(name));
    }
  });

  it('returns nothing for unknown providers, unknown names, and inherited object members', async () => {
    expect(await renderIconLazy('unknown:house')).toBeNull();
    expect(await renderIconLazy('lucide:does-not-exist')).toBeNull();
    expect(await loadIconDefinition('lucide:constructor')).toBeUndefined();
    expect(await loadIconDefinition('__proto__')).toBeUndefined();
  });

  it('keeps provider data behind dynamic imports so bundlers can split it', () => {
    const source = readFileSync(fileURLToPath(new URL('../src/lazy.ts', import.meta.url)), 'utf8');
    expect(source).not.toMatch(/^import\s[^;]*definitions\.js/m);
    expect(source).not.toMatch(/from '\.\/core\/registry\.js'/);
    expect(source).not.toMatch(/from '\.\/register\.js'/);
  });
});
