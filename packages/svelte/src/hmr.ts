import type { ExternalAdapterDiagnostic, ExternalAdapterHmrRequest, ExternalAdapterHmrResult } from '@vx-foundation/interop/adapter';
import { svelteSourceExtension } from './source-contract.js';

export function svelteHmrPlan(request: ExternalAdapterHmrRequest): ExternalAdapterHmrResult {
  if (!svelteSourceExtension(request.file)) {
    const diagnostics: readonly ExternalAdapterDiagnostic[] = Object.freeze([Object.freeze({
      code: 'VX_SVELTE_SOURCE_EXTENSION_UNSUPPORTED', severity: 'error' as const,
      message: `@vx-foundation/svelte cannot accept HMR for '${request.file}'.`,
      suggestion: 'Use a .svelte source owned by the active Svelte integration.'
    })]);
    return Object.freeze({ accepted: false, invalidate: Object.freeze([request.file]), diagnostics });
  }
  const invalidate = Object.freeze([...new Set(request.changedModules.filter((moduleId) => !svelteSourceExtension(moduleId)))].sort());
  return Object.freeze({ accepted: true, ...(invalidate.length ? { invalidate } : {}) });
}
