import type { ExternalAdapterDiagnostic, ExternalAdapterHmrRequest, ExternalAdapterHmrResult } from '@vx-foundation/interop/adapter';
import { vueSourceExtension } from './source-contract.js';

export function vueHmrPlan(request: ExternalAdapterHmrRequest): ExternalAdapterHmrResult {
  if (!vueSourceExtension(request.file)) {
    const diagnostics: readonly ExternalAdapterDiagnostic[] = Object.freeze([Object.freeze({
      code: 'VX_VUE_SOURCE_EXTENSION_UNSUPPORTED',
      severity: 'error' as const,
      message: `@vx-foundation/vue cannot accept HMR for '${request.file}'.`,
      suggestion: 'Use a .vue source owned by the active Vue integration.'
    })]);
    return Object.freeze({ accepted: false, invalidate: Object.freeze([request.file]), diagnostics });
  }
  const invalidate = Object.freeze([...new Set(request.changedModules.filter((moduleId) => !vueSourceExtension(moduleId)))].sort());
  return Object.freeze({ accepted: true, ...(invalidate.length ? { invalidate } : {}) });
}
