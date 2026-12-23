import type { ExternalAdapterDiagnostic, ExternalAdapterHmrRequest, ExternalAdapterHmrResult } from '@vx-foundation/interop/adapter';
import { reactSourceExtension } from './source-contract.js';

export function reactHmrPlan(request: ExternalAdapterHmrRequest): ExternalAdapterHmrResult {
  if (!reactSourceExtension(request.file)) {
    const diagnostics: readonly ExternalAdapterDiagnostic[] = Object.freeze([Object.freeze({
      code: 'VX_REACT_SOURCE_EXTENSION_UNSUPPORTED',
      severity: 'error' as const,
      message: `@vx-foundation/react cannot accept HMR for '${request.file}'.`,
      suggestion: 'Use a .tsx or .jsx source owned by the active React integration.'
    })]);
    return Object.freeze({ accepted: false, invalidate: Object.freeze([request.file]), diagnostics });
  }

  const invalidate = Object.freeze(
    [...new Set(request.changedModules.filter((moduleId) => !reactSourceExtension(moduleId)))].sort()
  );
  return Object.freeze({
    accepted: true,
    ...(invalidate.length ? { invalidate } : {})
  });
}
