import pluginReact from '@vitejs/plugin-react';
import { createOwnedDependencyResolver, withoutRootResolution } from '@vx-foundation/interop/owned-dependencies';
import { fileURLToPath } from 'node:url';

export interface VXReactVitePluginOptions {
  readonly include?: string | readonly string[];
  readonly exclude?: string | readonly string[];
  readonly jsxImportSource?: string;
}

/**
 * Returns the native React Vite plugin owned by @vx-foundation/react.
 * The VX bundler loads this generic toolchain entrypoint only after the
 * Official Optional Library registry has selected and security-validated the
 * single active external-framework integration.
 */
export function createReactVitePlugin(options: VXReactVitePluginOptions = {}): unknown {
  return [
    createOwnedDependencyResolver({
      name: 'vx-react-owned-dependencies',
      owner: '@vx-foundation/react',
      packages: ['react', 'react-dom'],
      // What a page's own code and the adapter's browser runtime import from React. React is
      // published as CommonJS, so the development server has to prepare it for the browser.
      browserEntries: ['react', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'react-dom', 'react-dom/client'],
      importer: fileURLToPath(import.meta.url),
      resolve: (specifier) => fileURLToPath(import.meta.resolve(specifier))
    }),
    withoutRootResolution(pluginReact({ ...options }))
  ];
}

/** Standard VX bundler toolchain factory consumed through the adapter identity. */
export { createReactVitePlugin as createExternalFrameworkVitePlugin };
