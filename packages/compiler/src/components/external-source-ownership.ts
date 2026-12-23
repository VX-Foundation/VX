import {
  discoverExternalFrameworkApplicationState,
  type ExternalFrameworkApplicationDiagnostic
} from '@vx-foundation/interop/external-framework-state';
import type { RegisteredOfficialOptionalLibrary } from '@vx-foundation/interop/optional-library-registry';
import type {
  ExternalFrameworkSourceOwnershipDiagnostic,
  ExternalFrameworkSourceOwnershipResolution
} from './external-source-contract.js';

/**
 * Resolves source ownership from validated Official Optional Library metadata.
 * No adapter module is imported or executed here; compiler routing is metadata-only.
 */
export function discoverExternalFrameworkSourceOwnership(
  root: string,
  hostVXVersion: string
): ExternalFrameworkSourceOwnershipResolution {
  try {
    const state = discoverExternalFrameworkApplicationState({ root, hostVXVersion });
    if (state.mode === 'pure-vx') return Object.freeze({ diagnostics: Object.freeze([]) });
    return sourceOwnershipFromLibrary(state.externalFramework);
  } catch (cause) {
    return Object.freeze({ diagnostics: Object.freeze(externalDiagnostics(cause)) });
  }
}

export function sourceOwnershipFromLibrary(
  library: RegisteredOfficialOptionalLibrary
): ExternalFrameworkSourceOwnershipResolution {
  const extensions = library.metadata.adapter?.extensions;
  if (!extensions?.length) {
    return Object.freeze({
      diagnostics: Object.freeze([Object.freeze({
        code: 'VX_EXTERNAL_ADAPTER_SOURCE_OWNERSHIP_MISSING',
        message: `Official Optional Library '${library.id}' does not declare source ownership metadata.`,
        suggestion: 'Install an integration release that declares vx.optionalLibrary.adapter.extensions for this VX release.'
      })])
    });
  }
  return Object.freeze({
    ownership: Object.freeze({
      adapterId: library.id,
      packageName: library.packageName,
      packageVersion: library.packageVersion,
      extensions: Object.freeze([...extensions])
    }),
    diagnostics: Object.freeze([])
  });
}

function externalDiagnostics(cause: unknown): ExternalFrameworkSourceOwnershipDiagnostic[] {
  if (cause && typeof cause === 'object' && 'diagnostics' in cause && Array.isArray((cause as { diagnostics?: unknown }).diagnostics)) {
    return ((cause as { diagnostics: readonly unknown[] }).diagnostics).map((entry) => normalizeDiagnostic(entry));
  }
  return [Object.freeze({
    code: 'VX_EXTERNAL_FRAMEWORK_REGISTRY_INVALID',
    message: cause instanceof Error ? cause.message : String(cause),
    suggestion: 'Validate the installed Official Optional Library metadata before compiling the VX component graph.'
  })];
}

function normalizeDiagnostic(entry: unknown): ExternalFrameworkSourceOwnershipDiagnostic {
  if (entry && typeof entry === 'object') {
    const value = entry as Partial<ExternalFrameworkApplicationDiagnostic> & { code?: unknown; message?: unknown; suggestion?: unknown; notes?: unknown };
    return Object.freeze({
      code: typeof value.code === 'string' ? value.code : 'VX_EXTERNAL_FRAMEWORK_REGISTRY_INVALID',
      message: typeof value.message === 'string' ? value.message : 'External framework registry validation failed.',
      ...(typeof value.suggestion === 'string' ? { suggestion: value.suggestion } : {}),
      ...(Array.isArray(value.notes) && value.notes.every((note: unknown) => typeof note === 'string') ? { notes: Object.freeze([...(value.notes as string[])]) } : {})
    });
  }
  return Object.freeze({ code: 'VX_EXTERNAL_FRAMEWORK_REGISTRY_INVALID', message: String(entry) });
}
