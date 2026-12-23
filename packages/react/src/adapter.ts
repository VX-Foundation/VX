import {
  EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  defineExternalFrameworkAdapter,
  type ExternalAdapterDiagnostic,
  type ExternalAdapterDiagnosticsRequest,
  type ExternalAdapterHydrationRequest
} from '@vx-foundation/interop/adapter';
import { REACT_SOURCE_EXTENSIONS, reactSourceExtension } from './source-contract.js';

const VERSION = '0.2.0';
const CAPABILITIES = Object.freeze([
  'compile',
  'transform',
  'ssr',
  'hydration',
  'hmr',
  'source-map',
  'diagnostics'
] as const);

/** Official VX adapter identity for the React optional integration. */
export const reactExternalFrameworkAdapter = defineExternalFrameworkAdapter({
  abiVersion: EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  id: '@vx-foundation/react',
  version: VERSION,
  extensions: REACT_SOURCE_EXTENSIONS,
  capabilities: CAPABILITIES,
  hooks: {
    async compile(request) {
      const { compileReactSource } = await import('./compiler.js');
      return compileReactSource(request);
    },
    async transform(request) {
      const { transformReactSource } = await import('./compiler.js');
      return transformReactSource(request);
    },
    async ssr(request) {
      const { renderReactModuleExternal } = await import('./ssr-runtime.js');
      return Object.freeze({ html: await renderReactModuleExternal(request.moduleId, request.module, request.exportName, request.props) });
    },
    hydration(_request: ExternalAdapterHydrationRequest) {
      return Object.freeze({
        runtimeModule: '@vx-foundation/react/client',
        mountExport: 'mountExternal',
        hydrateExport: 'mountExternal'
      });
    },
    async hmr(request) {
      const { reactHmrPlan } = await import('./hmr.js');
      return reactHmrPlan(request);
    },
    async sourceMap(request) {
      const { reactSourceMap } = await import('./compiler.js');
      return reactSourceMap(request);
    },
    diagnostics(request: ExternalAdapterDiagnosticsRequest) {
      const output: ExternalAdapterDiagnostic[] = [];
      const file = request.file;
      if (file && !reactSourceExtension(file)) {
        output.push(Object.freeze({
          code: 'VX_REACT_SOURCE_EXTENSION_UNSUPPORTED',
          severity: 'error',
          message: `@vx-foundation/react does not own source '${file}'.`,
          suggestion: 'Use a .tsx or .jsx source file for this integration.'
        }));
      }
      return Object.freeze(output);
    }
  }
});

export default reactExternalFrameworkAdapter;
