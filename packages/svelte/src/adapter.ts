import {
  EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  defineExternalFrameworkAdapter,
  type ExternalAdapterDiagnostic,
  type ExternalAdapterDiagnosticsRequest,
  type ExternalAdapterHydrationRequest
} from '@vx-foundation/interop/adapter';
import { SVELTE_SOURCE_EXTENSIONS, svelteSourceExtension } from './source-contract.js';

const VERSION = '0.2.0';
const CAPABILITIES = Object.freeze(['compile', 'transform', 'ssr', 'hydration', 'hmr', 'source-map', 'diagnostics'] as const);

export const svelteExternalFrameworkAdapter = defineExternalFrameworkAdapter({
  abiVersion: EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  id: '@vx-foundation/svelte',
  version: VERSION,
  extensions: SVELTE_SOURCE_EXTENSIONS,
  capabilities: CAPABILITIES,
  hooks: {
    async compile(request) { const { compileSvelteSource } = await import('./compiler.js'); return compileSvelteSource(request); },
    async transform(request) { const { transformSvelteSource } = await import('./compiler.js'); return transformSvelteSource(request); },
    async ssr(request) { const { renderSvelteModuleExternal } = await import('./ssr-runtime.js'); return Object.freeze({ html: await renderSvelteModuleExternal(request.moduleId, request.module, request.exportName, request.props) }); },
    hydration(_request: ExternalAdapterHydrationRequest) { return Object.freeze({ runtimeModule: '@vx-foundation/svelte/client', mountExport: 'mountExternal', hydrateExport: 'mountExternal' }); },
    async hmr(request) { const { svelteHmrPlan } = await import('./hmr.js'); return svelteHmrPlan(request); },
    async sourceMap(request) { const { svelteSourceMap } = await import('./compiler.js'); return svelteSourceMap(request); },
    diagnostics(request: ExternalAdapterDiagnosticsRequest) {
      const output: ExternalAdapterDiagnostic[] = [];
      if (request.file && !svelteSourceExtension(request.file)) output.push(Object.freeze({
        code: 'VX_SVELTE_SOURCE_EXTENSION_UNSUPPORTED', severity: 'error',
        message: `@vx-foundation/svelte does not own source '${request.file}'.`, suggestion: 'Use a .svelte component for this integration.'
      }));
      return Object.freeze(output);
    }
  }
});
export default svelteExternalFrameworkAdapter;
