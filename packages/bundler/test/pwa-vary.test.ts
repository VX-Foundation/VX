import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const sourceDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const read = (file: string): string => fs.readFileSync(path.join(sourceDir, file), 'utf8');

function loadVaryHelper(): (response: Response) => string {
  const line = read('pwa-security.ts').split('\n').find((candidate) => candidate.startsWith('const vxSecurityVary = '));
  if (!line) throw new Error('vxSecurityVary helper is missing from the generated worker source.');
  return new Function(`${line}\nreturn vxSecurityVary;`)() as (response: Response) => string;
}

const responseWith = (vary?: string): Response => new Response('', vary === undefined ? {} : { headers: { vary } });

describe('service worker Vary policy', () => {
  const vary = loadVaryHelper();

  it('treats the compression negotiation header as cacheable', () => {
    // The Node adapter compresses by default and therefore always sends this header.
    expect(vary(responseWith('Accept-Encoding'))).toBe('');
    expect(vary(responseWith(' accept-encoding , ACCEPT-ENCODING '))).toBe('');
    expect(vary(responseWith())).toBe('');
  });

  it('still reports every other Vary dimension', () => {
    expect(vary(responseWith('Cookie'))).toBe('Cookie');
    expect(vary(responseWith('Accept-Encoding, Origin'))).toBe('Origin');
    expect(vary(responseWith('*'))).toBe('*');
  });

  it('is the only Vary reader in the offline and runtime cache workers', () => {
    for (const file of ['offline.ts', 'runtime-cache.ts']) {
      const source = read(file);
      expect(source).toContain('const vary = vxSecurityVary(response);');
      expect(source).not.toContain("response.headers.get('vary')");
    }
  });
});

describe('client bundle secret check', () => {
  it('finds process.env after comments and escaped quotes, and ignores it inside text', async () => {
    const { containsProcessEnvReference } = await import('../src/build/client-secrets.js');
    expect(containsProcessEnvReference('// banner\nconst k = process.env.SECRET;')).toBe(true);
    expect(containsProcessEnvReference('const s = "a\\"b"; const k = process.env.SECRET;')).toBe(true);
    expect(containsProcessEnvReference('const k = process.env["SECRET"];')).toBe(true);
    expect(containsProcessEnvReference('const { SECRET } = process.env;')).toBe(true);
    expect(containsProcessEnvReference("const a = 'it\\'s'; const b = 'see process.env.FOO';")).toBe(false);
    expect(containsProcessEnvReference('// process.env.X is not available here\nconst a = 1;')).toBe(false);
    expect(containsProcessEnvReference('const a = my.process.env.X + process.environment;')).toBe(false);
  });
});
