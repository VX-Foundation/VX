import pluginVue from '@vitejs/plugin-vue';
import { createOwnedDependencyResolver, withoutRootResolution } from '@vx-foundation/interop/owned-dependencies';
import { fileURLToPath } from 'node:url';

export interface VXVueVitePluginOptions {
  readonly include?: string | readonly RegExp[] | RegExp;
  readonly exclude?: string | readonly RegExp[] | RegExp;
  readonly isProduction?: boolean;
}

/** Returns the native Vue SFC Vite plugin owned by @vx-foundation/vue. */
export function createVueVitePlugin(options: VXVueVitePluginOptions = {}): unknown {
  return [
    createOwnedDependencyResolver({
      name: 'vx-vue-owned-dependencies',
      owner: '@vx-foundation/vue',
      packages: ['vue'],
      // The entry of Vue for Node re-exports CommonJS, which a browser does not load: the
      // development server picks the browser build and prepares it.
      browserEntries: ['vue'],
      importer: fileURLToPath(import.meta.url),
      resolve: (specifier) => fileURLToPath(import.meta.resolve(specifier))
    }),
    withoutRootResolution(pluginVue({ ...options }))
  ];
}

/** Standard VX bundler toolchain factory consumed through the adapter identity. */
export { createVueVitePlugin as createExternalFrameworkVitePlugin };
