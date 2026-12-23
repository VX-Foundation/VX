import { parseDesignSystemJson } from '@vx-foundation/design-system';
import { finishProviderResult } from './common.js';
import type { DesignSystemImportOptions, DesignSystemProviderResult } from './types.js';

/** Import the canonical VX Design System IR JSON format through the same
 * deterministic provider pipeline used by external token formats. */
export function importVxDesignSystemIR(source: string, options: DesignSystemImportOptions): DesignSystemProviderResult {
  const system = parseDesignSystemJson(source);
  if (system.name !== options.name) throw new Error(`VX Design System IR identity '${system.name}' does not match configured provider name '${options.name}'.`);
  if (system.version !== options.version) throw new Error(`VX Design System IR version '${system.version}' does not match configured provider version '${options.version}'.`);
  return finishProviderResult('vx:ir', 'vx-ir', system, options);
}
