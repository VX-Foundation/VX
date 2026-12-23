import { renderReactExternal } from './server.js';

/**
 * Renders a module namespace that the VX host has already resolved and authorized.
 * This layer intentionally performs no filesystem/package/module resolution.
 */
export async function renderReactModuleExternal(
  moduleId: string,
  module: Readonly<Record<string, unknown>>,
  exportName: string,
  props: Readonly<Record<string, unknown>>
): Promise<string> {
  if (!moduleId || moduleId.length > 4096) throw new TypeError('VX_REACT_SSR_MODULE_INVALID: React SSR module id is invalid.');
  if (!module || typeof module !== 'object' || Array.isArray(module)) throw new TypeError('VX_REACT_SSR_MODULE_NAMESPACE_INVALID: React SSR requires a host-authorized module namespace.');
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(exportName) && exportName !== 'default') {
    throw new TypeError(`VX_REACT_SSR_EXPORT_INVALID: React SSR export '${exportName}' is invalid.`);
  }
  const component = module[exportName];
  if (component === undefined) throw new TypeError(`VX_REACT_SSR_EXPORT_MISSING: Module '${moduleId}' does not export '${exportName}'.`);
  return renderReactExternal(component, props);
}
