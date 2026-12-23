import { extname } from 'node:path';

export interface ExternalFrameworkSourceOwnership {
  readonly adapterId: string;
  readonly packageName: string;
  readonly packageVersion: string;
  readonly extensions: readonly string[];
}

/** Product-level diagnostic metadata. It never participates in source ownership resolution. */
export interface ExternalFrameworkDiagnosticHint {
  readonly adapterId: string;
  readonly label: string;
  readonly extensions: readonly string[];
  readonly installCommand?: string;
}

export interface ExternalFrameworkSourceOwnershipDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly suggestion?: string;
  readonly notes?: readonly string[];
}

export interface ExternalFrameworkSourceOwnershipResolution {
  readonly ownership?: ExternalFrameworkSourceOwnership;
  readonly diagnostics: readonly ExternalFrameworkSourceOwnershipDiagnostic[];
}

export function externalSourceExtension(
  filePath: string,
  ownership: ExternalFrameworkSourceOwnership | undefined
): string | undefined {
  if (!ownership) return undefined;
  const extension = extname(filePath).toLowerCase();
  return ownership.extensions.includes(extension) ? extension : undefined;
}

export function externalSourceOwnedBy(
  filePath: string,
  ownership: ExternalFrameworkSourceOwnership | undefined
): boolean {
  return externalSourceExtension(filePath, ownership) !== undefined;
}

export function requiredExternalFrameworkHint(
  filePath: string,
  hints: readonly ExternalFrameworkDiagnosticHint[] = []
): ExternalFrameworkDiagnosticHint | undefined {
  const extension = extname(filePath).toLowerCase();
  if (!extension) return undefined;
  let matched: ExternalFrameworkDiagnosticHint | undefined;
  for (const hint of hints) {
    if (!hint.extensions.includes(extension)) continue;
    if (matched && matched.adapterId !== hint.adapterId) {
      throw new TypeError(`VX_EXTERNAL_DIAGNOSTIC_HINTS_INVALID: extension '${extension}' is claimed by both '${matched.adapterId}' and '${hint.adapterId}'.`);
    }
    matched = hint;
  }
  return matched;
}

export function externalFrameworkImportDiagnostic(
  filePath: string,
  ownership: ExternalFrameworkSourceOwnership | undefined,
  hints: readonly ExternalFrameworkDiagnosticHint[] = []
): ExternalFrameworkSourceOwnershipDiagnostic {
  const extension = extname(filePath).toLowerCase() || '<none>';
  const required = requiredExternalFrameworkHint(filePath, hints);
  const requiredId = required?.adapterId;
  const requiredLabel = required?.label ?? requiredId;
  const activeId = ownership?.adapterId;

  if (!ownership) {
    if (requiredId) {
      return Object.freeze({
        code: 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED',
        message: `External source '${filePath}' requires '${requiredLabel}' (${requiredId}), but the application is Pure VX and no external framework integration is active.`,
        suggestion: required.installCommand
          ? `Enable only '${requiredId}' by running '${required.installCommand}', then compile again.`
          : `Install and enable only '${requiredId}', then compile again.`,
        notes: Object.freeze([
          `Source file: ${filePath}`,
          `Required integration: ${requiredId}`,
          'Active integration: None (Pure VX)',
          `Owned extension: ${extension}`
        ])
      });
    }
    return Object.freeze({
      code: 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED',
      message: `Source '${filePath}' uses extension '${extension}', but this application has no enabled external framework adapter that owns it.`,
      suggestion: 'Install exactly one Official Optional Library that declares ownership of this source extension, then compile again.',
      notes: Object.freeze([
        `Source file: ${filePath}`,
        'Required integration: Unknown',
        'Active integration: None (Pure VX)',
        `Owned extension: ${extension}`
      ])
    });
  }

  if (requiredId && requiredId !== activeId) {
    return Object.freeze({
      code: 'VX_EXTERNAL_SOURCE_OWNED_BY_OTHER_ADAPTER',
      message: `External source '${filePath}' requires '${requiredLabel}' (${requiredId}), but the active integration is '${activeId}'. VX permits exactly one external framework integration per application.`,
      suggestion: `Either replace this source with one owned by '${activeId}', or remove '${activeId}' and enable only '${requiredId}'. Do not install both integrations together.`,
      notes: Object.freeze([
        `Source file: ${filePath}`,
        `Required integration: ${requiredId}`,
        `Active integration: ${activeId}`,
        `Owned extension: ${extension}`
      ])
    });
  }

  return Object.freeze({
    code: 'VX_EXTERNAL_FRAMEWORK_NOT_ENABLED',
    message: `Source '${filePath}' uses extension '${extension}', which is not owned by the active adapter '${activeId}'.`,
    suggestion: `Use a source extension declared by '${activeId}' (${ownership.extensions.join(', ')}) or change the installed external framework integration.`,
    notes: Object.freeze([
      `Source file: ${filePath}`,
      `Required integration: ${requiredId ?? 'Unknown'}`,
      `Active integration: ${activeId}`,
      `Owned extension: ${extension}`
    ])
  });
}


/** @deprecated Use externalFrameworkImportDiagnostic for the complete P12 import diagnostic contract. */
export function externalFrameworkNotEnabledDiagnostic(
  filePath: string,
  ownership: ExternalFrameworkSourceOwnership | undefined,
  hints: readonly ExternalFrameworkDiagnosticHint[] = []
): ExternalFrameworkSourceOwnershipDiagnostic {
  return externalFrameworkImportDiagnostic(filePath, ownership, hints);
}
