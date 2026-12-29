import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { ComponentArtifact } from '@vx-foundation/types';

/** Lookup order for a name without a set; the same as `@vx-foundation/icons/lazy` uses in the browser. */
const ICON_SETS = ['fa', 'heroic', 'lucide'] as const;

/** The data of one icon, as the icon package publishes it: plain values, written into the code as they are. */
type IconData = Readonly<{ name: string; provider: string; viewBox: string }>;
type IconTable = ReadonlyMap<string, IconData>;

const tables = new Map<string, Promise<IconTable | undefined>>();

/**
 * Code put before the client code of a view: the data of the icons the view names as text, and
 * their registration with the runtime. The data is written into the code of the view, about half a
 * kilobyte an icon, and travels in its chunk. Without this a page downloaded a whole icon set,
 * 1.7 MB for Font Awesome, to show one icon.
 *
 * The data is copied, not imported: the icon package keeps each set in one module, which the
 * browser loads on demand for names that only exist at run time. An import of one icon from that
 * module would make the whole set part of the page.
 *
 * Empty when the view names no icon, when the project has no icon package, and for a name no set
 * has (the browser then answers as for any unknown name).
 */
export async function iconPrelude(root: string, artifact: ComponentArtifact): Promise<string> {
  const names = artifact.iconNames ?? [];
  if (names.length === 0) return '';
  const table = await iconTable(root);
  if (!table) return '';
  const found = names.flatMap((name) => { const icon = table.get(name); return icon ? [{ name, icon }] : []; });
  if (found.length === 0) return '';
  return [
    `import { registerIcons as __vxRegisterIcons } from '@vx-foundation/runtime/client';`,
    `import { renderSvgString as __vxRenderIcon } from '@vx-foundation/icons/svg';`,
    `__vxRegisterIcons(__vxRenderIcon, { ${found.map(({ name, icon }) => `${JSON.stringify(name)}: ${JSON.stringify(icon)}`).join(', ')} });`,
    ''
  ].join('\n');
}

/** Every icon of the icon package the project installed, by `set:name` and by bare name. Read once for each project. */
function iconTable(root: string): Promise<IconTable | undefined> {
  const key = path.resolve(root);
  let pending = tables.get(key);
  if (!pending) {
    pending = readIconTable(key);
    // A failed read is not kept: the package may be installed while the development server runs.
    pending.then((table) => { if (!table) tables.delete(key); }, () => tables.delete(key));
    tables.set(key, pending);
  }
  return pending;
}

async function readIconTable(root: string): Promise<IconTable | undefined> {
  const directory = installedIconPackage(root);
  if (!directory) return undefined;
  const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'package.json'), 'utf8')) as { exports?: Record<string, { import?: string } | undefined> };
  const table = new Map<string, IconData>();
  for (const set of ICON_SETS) {
    const entry = manifest.exports?.[`./${set}`]?.import;
    if (!entry) continue;
    const exported = await import(pathToFileURL(path.join(directory, entry)).href) as Record<string, unknown>;
    for (const value of Object.values(exported)) {
      if (!isIconDefinition(value) || value.provider !== set) continue;
      if (!table.has(`${set}:${value.name}`)) table.set(`${set}:${value.name}`, value);
      if (!table.has(value.name)) table.set(value.name, value);
    }
  }
  return table;
}

function installedIconPackage(root: string): string | undefined {
  for (let directory = root; ; directory = path.dirname(directory)) {
    const candidate = path.join(directory, 'node_modules', '@vx-foundation', 'icons');
    if (fs.existsSync(path.join(candidate, 'package.json'))) return fs.realpathSync(candidate);
    if (path.dirname(directory) === directory) return undefined;
  }
}

function isIconDefinition(value: unknown): value is IconData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as { name?: unknown; provider?: unknown; viewBox?: unknown };
  return typeof candidate.name === 'string' && typeof candidate.provider === 'string' && typeof candidate.viewBox === 'string';
}
