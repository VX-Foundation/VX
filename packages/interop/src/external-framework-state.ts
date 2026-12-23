import {
  type OfficialOptionalLibraryRegistry,
  discoverInstalledOfficialOptionalLibraries,
  type DiscoverOfficialOptionalLibrariesOptions,
  type RegisteredOfficialOptionalLibrary
} from './optional-library-registry.js';

export const EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION = 1 as const;

export type ExternalFrameworkApplicationMode = 'pure-vx' | 'external-framework';
export type ExternalFrameworkApplicationDiagnosticSeverity = 'error';

export interface ExternalFrameworkApplicationDiagnostic {
  readonly code: 'VX_EXTERNAL_FRAMEWORK_CONFLICT' | 'VX_EXTERNAL_FRAMEWORK_STATE_INVALID';
  readonly severity: ExternalFrameworkApplicationDiagnosticSeverity;
  readonly message: string;
  readonly suggestion?: string;
  readonly externalFrameworks: readonly string[];
}

export interface PureVXExternalFrameworkState {
  readonly version: typeof EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION;
  readonly mode: 'pure-vx';
  readonly externalFramework: null;
}

export interface EnabledExternalFrameworkState {
  readonly version: typeof EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION;
  readonly mode: 'external-framework';
  readonly externalFramework: RegisteredOfficialOptionalLibrary;
}

export type ExternalFrameworkApplicationState =
  | PureVXExternalFrameworkState
  | EnabledExternalFrameworkState;

export class ExternalFrameworkApplicationStateError extends Error {
  readonly diagnostics: readonly ExternalFrameworkApplicationDiagnostic[];

  constructor(diagnostics: readonly ExternalFrameworkApplicationDiagnostic[]) {
    super(diagnostics.map((entry) => `[${entry.code}] ${entry.message}`).join('\n'));
    this.name = 'ExternalFrameworkApplicationStateError';
    this.diagnostics = Object.freeze([...diagnostics]);
  }
}

export function resolveExternalFrameworkApplicationState(
  registry: OfficialOptionalLibraryRegistry
): ExternalFrameworkApplicationState {
  if (!registry || typeof registry.list !== 'function') {
    throw new ExternalFrameworkApplicationStateError([
      diagnostic(
        'VX_EXTERNAL_FRAMEWORK_STATE_INVALID',
        'Cannot resolve the external-framework application state without a valid Official Optional Library registry.',
        'Discover and validate Official Optional Libraries before resolving the application framework state.',
        []
      )
    ]);
  }

  const externalFrameworks = registry.list()
    .filter((library) => library.kind === 'external-framework')
    .sort((left, right) => left.id.localeCompare(right.id));

  if (externalFrameworks.length > 1) {
    const identities = externalFrameworks.map((library) => library.id);
    throw new ExternalFrameworkApplicationStateError([
      diagnostic(
        'VX_EXTERNAL_FRAMEWORK_CONFLICT',
        `VX found multiple external-framework integrations: ${identities.join(', ')}. An application may enable at most one external framework.`,
        'Remove all but one external-framework Official Optional Library from the application dependencies.',
        identities
      )
    ]);
  }

  const externalFramework = externalFrameworks[0];
  if (!externalFramework) {
    return Object.freeze({
      version: EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION,
      mode: 'pure-vx',
      externalFramework: null
    });
  }

  return Object.freeze({
    version: EXTERNAL_FRAMEWORK_APPLICATION_STATE_VERSION,
    mode: 'external-framework',
    externalFramework
  });
}

export function discoverExternalFrameworkApplicationState(
  options: DiscoverOfficialOptionalLibrariesOptions
): ExternalFrameworkApplicationState {
  return resolveExternalFrameworkApplicationState(discoverInstalledOfficialOptionalLibraries(options));
}

function diagnostic(
  code: ExternalFrameworkApplicationDiagnostic['code'],
  message: string,
  suggestion: string | undefined,
  externalFrameworks: readonly string[]
): ExternalFrameworkApplicationDiagnostic {
  return Object.freeze({
    code,
    severity: 'error',
    message,
    ...(suggestion ? { suggestion } : {}),
    externalFrameworks: Object.freeze([...externalFrameworks])
  });
}
