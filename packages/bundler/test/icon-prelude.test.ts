import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ComponentArtifact } from '@vx-foundation/types';
import { iconPrelude } from '../src/icon-prelude.js';

const roots: string[] = [];
/** A project with a small icon package: `bars` in two sets, `house` only in the second. */
function project(withIcons = true): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'vx-icon-prelude-')));
  roots.push(root);
  if (!withIcons) return root;
  const directory = join(root, 'node_modules', '@vx-foundation', 'icons');
  mkdirSync(join(directory, 'dist'), { recursive: true });
  writeFileSync(join(directory, 'package.json'), JSON.stringify({ name: '@vx-foundation/icons', type: 'module', exports: { './fa': { import: './dist/fa.js' }, './heroic': { import: './dist/heroic.js' } } }));
  writeFileSync(join(directory, 'dist', 'fa.js'), 'export const fa_bars = Object.freeze({ name: "bars", provider: "fa", viewBox: "0 0 448 512", elements: [{ tag: "path", attrs: { d: "M0 0" } }], stroke: false });\nexport const Fa_bars = () => "component";\nexport const faIconsMap = { bars: fa_bars };\n');
  writeFileSync(join(directory, 'dist', 'heroic.js'), 'export const heroic_bars = Object.freeze({ name: "bars", provider: "heroic", viewBox: "0 0 24 24", elements: [], stroke: true });\nexport const heroic_house = Object.freeze({ name: "house", provider: "heroic", viewBox: "0 0 24 24", elements: [], stroke: true });\n');
  return root;
}
const artifact = (iconNames?: readonly string[]): ComponentArtifact => ({ id: 'page', ...(iconNames ? { iconNames } : {}) }) as unknown as ComponentArtifact;

afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });

describe('icons a view names as text', () => {
  it('writes the data of each icon into the code of the view and registers it', async () => {
    const code = await iconPrelude(project(), artifact(['bars', 'heroic:bars', 'house']));
    expect(code).toContain(`import { registerIcons as __vxRegisterIcons } from '@vx-foundation/runtime/client';`);
    expect(code).toContain(`import { renderSvgString as __vxRenderIcon } from '@vx-foundation/icons/svg';`);
    // The set itself is never imported: only the three icons travel with the view.
    expect(code).not.toMatch(/icons\/(?:fa|heroic|lucide|lazy)/u);
    const registered = /__vxRegisterIcons\(__vxRenderIcon, (\{.*\})\);/u.exec(code)?.[1];
    const icons = JSON.parse(registered!) as Record<string, { provider: string; viewBox: string }>;
    // A bare name takes the first set that has it; a prefixed name takes its own set.
    expect(icons['bars']).toMatchObject({ provider: 'fa', viewBox: '0 0 448 512' });
    expect(icons['heroic:bars']).toMatchObject({ provider: 'heroic' });
    expect(icons['house']).toMatchObject({ provider: 'heroic' });
  });

  it('writes nothing for a view without icon names, for unknown names and without the icon package', async () => {
    expect(await iconPrelude(project(), artifact())).toBe('');
    expect(await iconPrelude(project(), artifact(['no-such-icon', 'lucide:bars']))).toBe('');
    expect(await iconPrelude(project(false), artifact(['bars']))).toBe('');
  });
});
