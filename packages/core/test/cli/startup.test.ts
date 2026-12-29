import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const source = (file: string): string => readFileSync(fileURLToPath(new URL(`../../src/${file}`, import.meta.url)), 'utf8');
const staticImports = (code: string): string[] => [...code.matchAll(/^import (?!type )[^;]*? from '([^']+)';/gmu)].map((match) => match[1]!);

describe('command line startup', () => {
  it('loads no command implementation before a command runs', () => {
    // Every command is bound with `lazy(() => import(...))`: `vx --version` must not pay for `vx build`.
    expect(staticImports(source('cli/cli.ts')).filter((specifier) => !specifier.startsWith('node:')).sort()).toEqual(['cac', 'picocolors']);
  });

  it('keeps the compiler and the bundler out of the module every vx.config.ts imports', () => {
    const heavy = /^@vx-foundation\/(bundler|compiler|tooling)/u;
    expect(staticImports(source('index.ts')).filter((specifier) => heavy.test(specifier))).toEqual([]);
    expect(source('index.ts')).not.toMatch(/export \{[^}]*\} from '\.\/package\.js'/u);
  });

  it('diagnoses a project without loading the compiler', () => {
    const heavy = /^@vx-foundation\/(bundler|compiler|tooling)|^\.\.\/\.\.\/index\.js$|^\.\/workspace\.js$/u;
    for (const file of ['cli/commands/doctor.ts', 'cli/commands/environment.ts', 'cli/commands/doctor-report.ts']) {
      expect(staticImports(source(file)).filter((specifier) => heavy.test(specifier)), file).toEqual([]);
    }
  });
});
