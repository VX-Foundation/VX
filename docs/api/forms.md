# @vx-foundation/forms

Typed VX forms, schema validation, progressive enhancement, and multipart handling.

Current package line: `0.3.0`.

## Public entries

- `.` -> `./dist/index.d.ts`
- `./client` -> `./dist/client.d.ts`
- `./server` -> `./dist/server.d.ts`

## Exported symbols

- `announceFormResult` - function in `accessibility.ts`
- `applyFieldAccessibility` - function in `accessibility.ts`
- `bindErrorSummary` - function in `client.ts`
- `bindFieldError` - function in `client.ts`
- `bindFormElement` - function in `client.ts`
- `bindFormError` - function in `client.ts`
- `bindFormField` - function in `client.ts`
- `cloneValue` - function in `path.ts`
- `createForm` - function in `controller.ts`
- `createMemoryFormFlashStore` - function in `server.ts`
- `createServerForm` - function in `server.ts`
- `decodeFormData` - function in `decode.ts`
- `DecodeFormDataOptions` - interface in `decode.ts`
- `deletePath` - function in `path.ts`
- `DispatchServerFormOptions` - interface in `server.ts`
- `encodeFormData` - function in `decode.ts`
- `enhanceForm` - function in `client.ts`
- `EnhanceFormOptions` - interface in `client.ts`
- `errorSummaryId` - function in `accessibility.ts`
- `ExternalStandardValidator` - interface in `schema.ts`
- `fieldControlId` - function in `accessibility.ts`
- `fieldError` - function in `server.ts`
- `fieldErrorId` - function in `accessibility.ts`
- `FieldSnapshot` - interface in `types.ts`
- `FileLike` - interface in `types.ts`
- `focusFirstError` - function in `accessibility.ts`
- `focusFormFailure` - function in `accessibility.ts`
- `FormController` - class in `controller.ts`
- `FormControllerOptions` - interface in `types.ts`
- `FormFlashState` - interface in `server.ts`
- `FormFlashStore` - interface in `server.ts`
- `FormHydrationState` - interface in `types.ts`
- `FormInvalidation` - interface in `types.ts`
- `FormPath` - type in `types.ts`
- `FormSnapshot` - interface in `types.ts`
- `FormStatus` - type in `types.ts`
- `FormSubmissionFailure` - interface in `types.ts`
- `FormSubmissionProgress` - interface in `types.ts`
- `FormSubmissionResult` - type in `types.ts`
- `FormSubmissionSuccess` - interface in `types.ts`
- `getPath` - function in `path.ts`
- `parsePath` - function in `path.ts`
- `redirect` - function in `server.ts`
- `refine` - function in `schema.ts`
- `registerServerForm` - function in `server.ts`
- `renderCsrfField` - function in `server.ts`
- `renderErrorSummary` - function in `server.ts`
- `renderFormReturnField` - function in `server.ts`
- `renderMethodOverride` - function in `server.ts`
- `renderMutationField` - function in `server.ts`
- `schema` - const in `schema.ts`
- `Schema` - interface in `types.ts`
- `SchemaDescription` - interface in `types.ts`
- `serverFieldAttributes` - function in `server.ts`
- `serverFieldErrorAttributes` - function in `server.ts`
- `serverFormAttributes` - function in `server.ts`
- `ServerFormAuthorization` - type in `server.ts`
- `ServerFormContext` - interface in `server.ts`
- `ServerFormContract` - interface in `server.ts`
- `ServerFormCsrfPolicy` - type in `server.ts`
- `ServerFormExecution` - interface in `server.ts`
- `ServerFormOptions` - interface in `server.ts`
- `ServerFormSecurityContext` - interface in `server.ts`
- `setPath` - function in `path.ts`
- `SubmitContext` - interface in `types.ts`
- `ValidationContext` - interface in `types.ts`
- `ValidationIssue` - interface in `types.ts`
- `ValidationPhase` - type in `types.ts`
- `ValidationResult` - interface in `types.ts`

## Stability

Only entries listed above are public. Imports from `src`, `dist`, or undeclared files are unsupported and rejected by the official-application gate.
