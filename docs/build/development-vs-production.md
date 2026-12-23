# Development and production build behavior

The production bundler and the Vite-powered development server share `vitePluginVX`, but they are not identical pipelines.

## Development

- `.vx` files compile on demand through the Vite plugin.
- HMR signatures determine whether component state can be preserved.
- `virtual:vx-dev-styles.css` can represent generated Visual CSS for the active graph.
- `public/` is served through the dev path rather than copied by the production asset pipeline.
- the DevTools bridge and integrated Shadow DOM overlay are dynamically imported only when `import.meta.hot` exists;
- `/_vx/devtools/manifest` exposes bounded project-relative component/route/source metadata only from the development server;
- HMR/compiler/runtime observations feed the same DevTools protocol and floating status indicator.

## Production

- Vite emits explicit target directories;
- production mode uses esbuild minification;
- browser CSS is consolidated;
- the asset pipeline copies/hashes/validates public and Design System assets;
- security/compatibility scans run;
- adapters materialize deployment output;
- bundle analysis and build fingerprints are written;
- the integrated DevTools overlay, development manifest client, and HMR DevTools listeners are not installed.

`BuildMode` can also be set to `development` for a non-minified build invocation, but that is still a build output, not the same as `vx dev` and HMR.
