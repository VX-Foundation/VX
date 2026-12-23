import {
  EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  defineExternalFrameworkAdapter
} from '@vx-foundation/core/external-framework-adapter';

export const adapter = defineExternalFrameworkAdapter({
  abiVersion: EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  id: '@example/vx-widget-adapter',
  version: '1.0.0',
  extensions: ['.widget'],
  capabilities: ['compile', 'hydration', 'diagnostics'],
  hooks: {
    compile(request) {
      return {
        code: `export default ${JSON.stringify(request.source)};`,
        loader: 'js',
        diagnostics: []
      };
    },
    hydration(request) {
      return {
        runtimeModule: '@example/vx-widget-adapter/runtime',
        mountExport: 'mount',
        hydrateExport: request.strategy === 'none' ? undefined : 'hydrate'
      };
    },
    diagnostics() {
      return [];
    }
  }
});
