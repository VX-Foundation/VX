import {
  EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  defineExternalFrameworkAdapter,
  type ExternalAdapterDiagnostic,
  type ExternalAdapterDiagnosticsRequest,
  type ExternalAdapterHydrationRequest
} from '@vx-foundation/interop/adapter';
import { VUE_SOURCE_EXTENSIONS, vueSourceExtension } from './source-contract.js';

const VERSION = '0.2.0';
const CAPABILITIES = Object.freeze(['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics'] as const);

/** Official VX adapter identity for the Vue optional integration. */
export const vueExternalFrameworkAdapter = defineExternalFrameworkAdapter({
  abiVersion: EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  id: '@vx-foundation/vue',
  version: VERSION,
  extensions: VUE_SOURCE_EXTENSIONS,
  capabilities: CAPABILITIES,
  hooks: {
    async compile(request) {
      const { compileVueSource } = await import('./compiler.js');
      return compileVueSource(request);
    },
    async transform(request) {
      const { transformVueSource } = await import('./compiler.js');
      return transformVueSource(request);
    },
    async ssr(request) {
      const { renderVueModuleExternal } = await import('./ssr-runtime.js');
      return Object.freeze({ html: await renderVueModuleExternal(request.moduleId, request.module, request.exportName, request.props) });
    },
    hydration(_request: ExternalAdapterHydrationRequest) {
      return Object.freeze({ runtimeModule: '@vx-foundation/vue/client', mountExport: 'mountExternal', hydrateExport: 'mountExternal' });
    },
    async hmr(request) {
      const { vueHmrPlan } = await import('./hmr.js');
      return vueHmrPlan(request);
    },
    async sourceMap(request) {
      const { vueSourceMap } = await import('./compiler.js');
      return vueSourceMap(request);
    },
    diagnostics(request: ExternalAdapterDiagnosticsRequest) {
      const output: ExternalAdapterDiagnostic[] = [];
      if (request.file && !vueSourceExtension(request.file)) {
        output.push(Object.freeze({
          code: 'VX_VUE_SOURCE_EXTENSION_UNSUPPORTED', severity: 'error',
          message: `@vx-foundation/vue does not own source '${request.file}'.`,
          suggestion: 'Use a .vue Single File Component for this integration.'
        }));
      }
      return Object.freeze(output);
    }
  }
});

export default vueExternalFrameworkAdapter;
