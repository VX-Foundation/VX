/**
 * Core-facing application policy for Official Optional Library external frameworks.
 * The policy is neutral: zero external frameworks means Pure VX; exactly one is
 * allowed; more than one fails closed before any adapter is selected or executed.
 */
export {
  EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION,
  ExternalFrameworkApplicationStateError,
  discoverExternalFrameworkApplicationState,
  resolveExternalFrameworkApplicationState
} from '@vx-foundation/interop/external-framework-state';

export type {
  EnabledExternalFrameworkState,
  ExternalFrameworkApplicationDiagnostic,
  ExternalFrameworkApplicationDiagnosticSeverity,
  ExternalFrameworkApplicationMode,
  ExternalFrameworkApplicationState,
  PureVXExternalFrameworkState
} from '@vx-foundation/interop/external-framework-state';
