import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildVXPackage } from '../src/package/builder.js';

it('preserves sources and metadata and allows repeat builds to a dedicated output', () => {
  const root = mkdtempSync(join(tmpdir(), 'vx-package-output-'));
  const source = '#view\n  Text("Hello")\n#end view\n';
  const manifest = JSON.stringify({ name: 'output-test', version: '1.0.0' });
  try {
    mkdirSync(join(root, 'src'));
    writeFileSync(join(root, 'src', 'index.vx'), source);
    writeFileSync(join(root, 'package.json'), manifest);
    for (const outDir of ['src', 'src/nested', 'src/index.vx', 'package.json']) {
      const build = buildVXPackage(root, { outDir });
      expect(build.diagnostics.map((d) => d.code)).toContain('VX_PACKAGE_OUTPUT_SOURCE');
      expect(readFileSync(join(root, 'src', 'index.vx'), 'utf8')).toBe(source);
      expect(readFileSync(join(root, 'package.json'), 'utf8')).toBe(manifest);
    }
    mkdirSync(join(root, 'notes'));
    writeFileSync(join(root, 'notes', 'draft.txt'), 'keep');
    expect(buildVXPackage(root, { outDir: 'notes' }).diagnostics.map((d) => d.code)).toContain('VX_PACKAGE_OUTPUT_OCCUPIED');
    expect(readFileSync(join(root, 'notes', 'draft.txt'), 'utf8')).toBe('keep');
    for (let build = 0; build < 2; build++) {
      expect(buildVXPackage(root, { outDir: 'staging' }).diagnostics).toEqual([]);
      expect(readFileSync(join(root, 'staging', 'src', 'index.vx'), 'utf8')).toBe(source);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
