/**
 * @file packages/icons/src/register.ts
 * Auto-registers Font Awesome, Heroicons, and Lucide with the global registry.
 */

import { registerProvider, renderIconByName } from './core/registry.js';
import { faIconsMap } from './fa/definitions.js';
import { heroicIconsMap } from './heroic/definitions.js';
import { lucideIconsMap } from './lucide/definitions.js';

registerProvider('fa', faIconsMap);
registerProvider('heroic', heroicIconsMap);
registerProvider('lucide', lucideIconsMap);

const globalScope = globalThis as unknown as {
  __VX_ICON_RESOLVER__?: (name: string, props?: Record<string, unknown>) => string | null;
};
globalScope.__VX_ICON_RESOLVER__ = (name, props) => renderIconByName(name, props);

export { getIcon, hasIcon, listRegisteredIcons, renderIconByName } from './core/registry.js';
