/**
 * Core-facing export of the neutral External Framework Adapter ABI.
 * Concrete framework implementations live outside the mandatory foundation.
 */
export {
  EXTERNAL_FRAMEWORK_ADAPTER_ABI_VERSION,
  ExternalFrameworkAdapterError,
  assertExternalAdapterCapability,
  createExternalAdapterRequestContext,
  defineExternalFrameworkAdapter,
  invokeExternalAdapterCapability,
  validateExternalFrameworkAdapter
} from '@vx-foundation/interop/adapter';

export type {
  ExternalAdapterBuildMode,
  ExternalAdapterCapabilityRequestMap,
  ExternalAdapterCapabilityResultMap,
  ExternalAdapterCompileRequest,
  ExternalAdapterCompileResult,
  ExternalAdapterDiagnostic,
  ExternalAdapterDiagnosticLocation,
  ExternalAdapterDiagnosticSeverity,
  ExternalAdapterDiagnosticsRequest,
  ExternalAdapterHmrRequest,
  ExternalAdapterHmrResult,
  ExternalAdapterHook,
  ExternalAdapterHydrationPlan,
  ExternalAdapterHydrationRequest,
  ExternalAdapterRequestContext,
  ExternalAdapterSourceMapRequest,
  ExternalAdapterSourceMapResult,
  ExternalAdapterSsrRequest,
  ExternalAdapterSsrResult,
  ExternalAdapterTarget,
  ExternalAdapterTransformRequest,
  ExternalAdapterTransformResult,
  ExternalFrameworkAdapter,
  ExternalFrameworkAdapterCapability,
  ExternalFrameworkAdapterHooks
} from '@vx-foundation/interop/adapter';
