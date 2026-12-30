import { refine, schema, type Schema as VxSchema } from '@vx-foundation/forms';
import { verifyFileMagicBytes } from './body.js';
import { ProblemException, unprocessableProblem, type ProblemFieldIssue } from './problem.js';
import type { Awaitable } from './types.js';

export { refine, schema, type VxSchema };

export type JsonSchemaObject = Readonly<Record<string, unknown>>;

/**
 * Standard Schema v1 specification interface (`~standard`), natively implemented
 * by Zod (v3.24+ / v4), Valibot, ArkType, and other modern TypeScript validators.
 */
export interface StandardSchemaV1<TInput = unknown, TOutput = TInput> {
  readonly '~standard': {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown
    ) => Awaitable<
      | { readonly value: TOutput; readonly issues?: undefined }
      | {
          readonly issues: ReadonlyArray<{
            readonly message: string;
            readonly path?: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }>;
          }>;
        }
    >;
  };
  readonly '~types'?: {
    readonly input: TInput;
    readonly output: TOutput;
  };
}

/**
 * Structural contract matching VX's own `@vx-foundation/forms` `Schema<T>`.
 */
export interface VxFormSchemaDescription {
  readonly id?: string;
  readonly kind: string;
  readonly optional: boolean;
  readonly integer?: boolean;
  readonly values?: readonly string[];
  readonly rules?: readonly Readonly<Record<string, unknown>>[];
  readonly fields?: Readonly<Record<string, VxFormSchemaDescription>>;
  readonly item?: VxFormSchemaDescription;
}

export interface VxFormSchemaLike<TOutput = unknown> {
  readonly kind: string;
  readonly optional: boolean;
  parse(
    input: unknown,
    context?: Record<string, unknown>
  ): {
    readonly success: boolean;
    readonly value?: TOutput;
    readonly issues: ReadonlyArray<{ readonly path: string; readonly code: string; readonly message: string }>;
  };
  parseAsync(
    input: unknown,
    context?: Record<string, unknown>
  ): Promise<{
    readonly success: boolean;
    readonly value?: TOutput;
    readonly issues: ReadonlyArray<{ readonly path: string; readonly code: string; readonly message: string }>;
  }>;
  describe(): VxFormSchemaDescription;
}

/**
 * Structural contract matching Zod schemas (`z.ZodType`).
 */
export interface ZodSchemaLike<TOutput = unknown> {
  parse(data: unknown): TOutput;
  safeParse?(
    data: unknown
  ):
    | { success: true; data: TOutput }
    | {
        success: false;
        error: {
          issues: ReadonlyArray<{
            path: ReadonlyArray<string | number>;
            message: string;
            code?: string;
          }>;
        };
      };
  safeParseAsync?(
    data: unknown
  ): Promise<
    | { success: true; data: TOutput }
    | {
        success: false;
        error: {
          issues: ReadonlyArray<{
            path: ReadonlyArray<string | number>;
            message: string;
            code?: string;
          }>;
        };
      }
  >;
  toJSONSchema?(): JsonSchemaObject;
  readonly _def?: Record<string, unknown>;
}

/**
 * Structural contract matching TypeBox (`Type.Object(...)`) and standard JSON Schema objects.
 */
export interface JsonSchemaValidatorLike<TOutput = unknown> {
  readonly $id?: string;
  readonly title?: string;
  readonly type?: string | readonly string[];
  readonly properties?: Readonly<Record<string, JsonSchemaValidatorLike>>;
  readonly required?: readonly string[];
  readonly items?: JsonSchemaValidatorLike;
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly anyOf?: readonly JsonSchemaValidatorLike[];
  readonly oneOf?: readonly JsonSchemaValidatorLike[];
  readonly additionalProperties?: boolean | JsonSchemaValidatorLike;
  readonly minLength?: number;
  readonly maxLength?: number;
  readonly minimum?: number;
  readonly maximum?: number;
  readonly pattern?: string;
  readonly format?: string;
  readonly description?: string;
  readonly default?: unknown;
  readonly __output?: TOutput;
}

/**
 * Unified schema contract accepted across VX endpoints, controllers, pipes, OpenAPI 3.1, and jobs.
 * Works natively with `@vx-foundation/forms` schemas, Standard Schema v1 (Zod, Valibot, ArkType),
 * Zod schemas, TypeBox, and JSON Schema objects.
 */
export type UniversalSchema<TOutput = unknown> =
  | VxFormSchemaLike<TOutput>
  | StandardSchemaV1<unknown, TOutput>
  | ZodSchemaLike<TOutput>
  | JsonSchemaValidatorLike<TOutput>;

export type ServerSchema<TOutput = unknown> = UniversalSchema<TOutput>;

export type InferSchema<TSchema> =
  TSchema extends VxFormSchemaLike<infer TOut> ? TOut :
  TSchema extends StandardSchemaV1<unknown, infer TOut> ? TOut :
  TSchema extends ZodSchemaLike<infer TOut> ? TOut :
  TSchema extends JsonSchemaValidatorLike<infer TOut> ? TOut :
  unknown;

export interface ValidationPipeOptions {
  /** Strip properties that are not declared in the schema. */
  readonly whitelist?: boolean;
  /** Reject requests containing unknown properties not declared in the schema. */
  readonly forbidNonWhitelisted?: boolean;
  /** Coerce primitive string types (such as query/path parameters) into numbers/booleans when expected by the schema. */
  readonly transform?: boolean;
}

export function isVxFormSchema(value: unknown): value is VxFormSchemaLike<unknown> {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record['kind'] === 'string' &&
    typeof record['parseAsync'] === 'function' &&
    typeof record['describe'] === 'function'
  );
}

export function isUniversalSchema(value: unknown): value is UniversalSchema<unknown> {
  if (!value || typeof value !== 'object') return false;
  if (isVxFormSchema(value)) return true;
  const record = value as Record<string, unknown>;
  return Boolean(
    '~standard' in record ||
    typeof record['parse'] === 'function' ||
    typeof record['safeParse'] === 'function' ||
    typeof record['type'] === 'string' ||
    Array.isArray(record['anyOf']) ||
    Array.isArray(record['oneOf']) ||
    Array.isArray(record['enum']) ||
    'properties' in record
  );
}

export const isServerSchema = isUniversalSchema;

/**
 * Validates an arbitrary input against any supported VX or market schema (`@vx-foundation/forms`,
 * Standard Schema v1, Zod, TypeBox, or JSON Schema) and throws an RFC 9457 `422 VX_VALIDATION_FAILED`
 * `ProblemException` on failure.
 */
async function normalizeMultipartFormDataForValidation(input: unknown): Promise<unknown> {
  if (typeof FormData !== 'undefined' && input instanceof FormData) {
    const out: Record<string, unknown> = {};
    for (const [key, val] of input.entries()) {
      if (typeof File !== 'undefined' && val instanceof File && val.type) {
        const bytes = new Uint8Array(await val.arrayBuffer());
        if (!verifyFileMagicBytes(bytes, val.type.toLowerCase())) {
          throw unprocessableProblem('Request validation failed.', [
            {
              path: key,
              code: 'magic_bytes_mismatch',
              message: `File '${val.name || key}' binary signature does not match declared MIME type '${val.type}'.`
            }
          ]);
        }
      }
      if (!(key in out)) {
        out[key] = val;
      } else if (Array.isArray(out[key])) {
        (out[key] as unknown[]).push(val);
      } else {
        out[key] = [out[key], val];
      }
    }
    return out;
  }
  return input;
}

export async function validateWithSchema<TOutput>(
  schema: UniversalSchema<TOutput>,
  rawInput: unknown,
  options: ValidationPipeOptions & { readonly source?: string } = {}
): Promise<TOutput> {
  const input = await normalizeMultipartFormDataForValidation(rawInput);
  if (schema && typeof schema === 'object') {
    if (isVxFormSchema(schema)) {
      const result = await schema.parseAsync(input, { phase: 'server', root: input });
      if (!result.success) {
        const issues: ProblemFieldIssue[] = result.issues.map((issue) => ({
          path: issue.path || options.source || 'root',
          message: issue.message,
          ...(issue.code ? { code: issue.code } : {})
        }));
        throw unprocessableProblem('Request validation failed.', issues);
      }
      return result.value as TOutput;
    }

    if ('~standard' in schema && schema['~standard'] && typeof schema['~standard'].validate === 'function') {
      const result = await schema['~standard'].validate(input);
      if (result.issues && result.issues.length > 0) {
        const issues: ProblemFieldIssue[] = result.issues.map((issue) => ({
          path: formatStandardPath(issue.path) || options.source || 'root',
          message: issue.message
        }));
        throw unprocessableProblem('Request validation failed.', issues);
      }
      return (result as { readonly value: TOutput }).value;
    }

    const zodLike = schema as ZodSchemaLike<TOutput>;
    if (typeof zodLike.safeParseAsync === 'function') {
      const result = await zodLike.safeParseAsync(input);
      if (!result.success) {
        throw unprocessableProblem('Request validation failed.', mapZodIssues(result.error.issues, options.source));
      }
      return result.data;
    }

    if (typeof zodLike.safeParse === 'function') {
      const result = zodLike.safeParse(input);
      if (!result.success) {
        throw unprocessableProblem('Request validation failed.', mapZodIssues(result.error.issues, options.source));
      }
      return result.data;
    }

    if (typeof zodLike.parse === 'function') {
      try {
        return zodLike.parse(input);
      } catch (error) {
        if (error instanceof ProblemException) throw error;
        if (error && typeof error === 'object' && 'issues' in error && Array.isArray((error as { issues: unknown[] }).issues)) {
          const issues = (error as { issues: ReadonlyArray<{ path: ReadonlyArray<string | number>; message: string; code?: string }> }).issues;
          throw unprocessableProblem('Request validation failed.', mapZodIssues(issues, options.source));
        }
        const message = error instanceof Error ? error.message : 'Validation failed.';
        throw unprocessableProblem(message, [{ path: options.source ?? 'root', message }]);
      }
    }

    return validateJsonSchemaObject(schema as JsonSchemaValidatorLike<TOutput>, input, options);
  }

  throw new TypeError('Unsupported VX validation schema.');
}

export * from './schema-json.js';

function formatStandardPath(
  path: ReadonlyArray<PropertyKey | { readonly key: PropertyKey }> | undefined
): string {
  if (!path || path.length === 0) return '';
  return path
    .map((segment) => (typeof segment === 'object' && segment !== null && 'key' in segment ? String(segment.key) : String(segment)))
    .join('.');
}

function mapZodIssues(
  issues: ReadonlyArray<{ path: ReadonlyArray<string | number>; message: string; code?: string }>,
  fallbackSource?: string
): ProblemFieldIssue[] {
  return issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.map(String).join('.') : (fallbackSource ?? 'root'),
    message: issue.message,
    ...(issue.code ? { code: issue.code } : {})
  }));
}

const MAX_EMAIL_LENGTH = 320;

/**
 * Says whether a text has the shape of an email address: no white space, one `@` with text before it,
 * and after it a dot with text on both sides. It is the rule of `email()` in `@vx-foundation/forms`,
 * and the test of this package keeps the two answering the same.
 *
 * The text comes from a request, so the check reads it once, from start to end. The pattern used
 * before, `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, tried every way of splitting a text full of dots, and one
 * request of a megabyte held the server for minutes.
 */
function isEmailAddress(value: string): boolean {
  if (value.length > MAX_EMAIL_LENGTH || /\s/.test(value)) return false;
  const at = value.indexOf('@');
  if (at <= 0 || at !== value.lastIndexOf('@')) return false;
  const dot = value.indexOf('.', at + 2);
  return dot !== -1 && dot < value.length - 1;
}

function validateJsonSchemaObject<TOutput>(
  schema: JsonSchemaValidatorLike<TOutput>,
  input: unknown,
  options: ValidationPipeOptions & { readonly source?: string }
): TOutput {
  const issues: ProblemFieldIssue[] = [];
  const transformed = validateJsonNode(schema, input, '', issues, options);
  if (issues.length > 0) {
    throw unprocessableProblem('Request validation failed.', issues);
  }
  return transformed as TOutput;
}

function validateJsonNode(
  schema: JsonSchemaValidatorLike,
  value: unknown,
  path: string,
  issues: ProblemFieldIssue[],
  options: ValidationPipeOptions
): unknown {
  const currentPath = path || 'root';
  let current = value === undefined && schema.default !== undefined ? schema.default : value;

  if (options.transform && typeof current === 'string') {
    if (schema.type === 'number' || schema.type === 'integer') {
      const trimmed = current.trim();
      if (trimmed !== '') {
        const parsed = Number(trimmed);
        if (!Number.isNaN(parsed)) current = parsed;
      }
    } else if (schema.type === 'boolean') {
      const normalized = current.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') current = true;
      else if (normalized === 'false' || normalized === '0') current = false;
    }
  }

  if (schema.const !== undefined && current !== schema.const) {
    issues.push({ path: currentPath, message: `Expected constant value ${JSON.stringify(schema.const)}.`, code: 'const' });
    return current;
  }

  if (schema.enum && !schema.enum.includes(current)) {
    issues.push({
      path: currentPath,
      message: `Expected one of: ${schema.enum.map(String).join(', ')}.`,
      code: 'enum'
    });
    return current;
  }

  if (schema.anyOf || schema.oneOf) {
    const branches = schema.anyOf ?? schema.oneOf ?? [];
    for (const branch of branches) {
      const branchIssues: ProblemFieldIssue[] = [];
      const candidate = validateJsonNode(branch, current, path, branchIssues, options);
      if (branchIssues.length === 0) return candidate;
    }
    issues.push({ path: currentPath, message: 'Value did not match any allowed schema branch.', code: 'union' });
    return current;
  }

  const expectedType = schema.type;
  if (expectedType === 'string') {
    if (typeof current !== 'string') {
      issues.push({ path: currentPath, message: 'Expected a string.', code: 'invalid_type' });
      return current;
    }
    if (schema.minLength !== undefined && current.length < schema.minLength) {
      issues.push({ path: currentPath, message: `String must contain at least ${schema.minLength} character(s).`, code: 'min_length' });
    }
    if (schema.maxLength !== undefined && current.length > schema.maxLength) {
      issues.push({ path: currentPath, message: `String must contain at most ${schema.maxLength} character(s).`, code: 'max_length' });
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(current)) {
      issues.push({ path: currentPath, message: 'String does not match required pattern.', code: 'pattern' });
    }
    if (schema.format === 'email' && !isEmailAddress(current)) {
      issues.push({ path: currentPath, message: 'Invalid email address.', code: 'invalid_email' });
    }
    if (schema.format === 'uuid' && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(current)) {
      issues.push({ path: currentPath, message: 'Invalid UUID.', code: 'invalid_uuid' });
    }
    return current;
  }

  if (expectedType === 'number' || expectedType === 'integer') {
    if (typeof current !== 'number' || !Number.isFinite(current)) {
      issues.push({ path: currentPath, message: 'Expected a finite number.', code: 'invalid_type' });
      return current;
    }
    if (expectedType === 'integer' && !Number.isInteger(current)) {
      issues.push({ path: currentPath, message: 'Expected an integer.', code: 'invalid_integer' });
    }
    if (schema.minimum !== undefined && current < schema.minimum) {
      issues.push({ path: currentPath, message: `Number must be greater than or equal to ${schema.minimum}.`, code: 'min_value' });
    }
    if (schema.maximum !== undefined && current > schema.maximum) {
      issues.push({ path: currentPath, message: `Number must be less than or equal to ${schema.maximum}.`, code: 'max_value' });
    }
    return current;
  }

  if (expectedType === 'boolean') {
    if (typeof current !== 'boolean') {
      issues.push({ path: currentPath, message: 'Expected a boolean.', code: 'invalid_type' });
    }
    return current;
  }

  if (expectedType === 'array') {
    if (options.transform && current !== undefined && !Array.isArray(current)) {
      current = [current];
    }
    if (!Array.isArray(current)) {
      issues.push({ path: currentPath, message: 'Expected an array.', code: 'invalid_type' });
      return current;
    }
    if (schema.minLength !== undefined && current.length < schema.minLength) {
      issues.push({ path: currentPath, message: `Array must contain at least ${schema.minLength} item(s).`, code: 'min_items' });
    }
    if (schema.maxLength !== undefined && current.length > schema.maxLength) {
      issues.push({ path: currentPath, message: `Array must contain at most ${schema.maxLength} item(s).`, code: 'max_items' });
    }
    if (!schema.items) return current;
    return current.map((item, idx) =>
      validateJsonNode(schema.items!, item, path ? `${path}[${idx}]` : `[${idx}]`, issues, options)
    );
  }

  if (expectedType === 'object' || schema.properties) {
    if (!current || typeof current !== 'object' || Array.isArray(current)) {
      issues.push({ path: currentPath, message: 'Expected an object.', code: 'invalid_type' });
      return current;
    }
    const record = current as Record<string, unknown>;
    const properties = schema.properties ?? {};
    const requiredSet = new Set(schema.required ?? []);
    const output: Record<string, unknown> = {};

    for (const reqKey of requiredSet) {
      if (record[reqKey] === undefined && properties[reqKey]?.default === undefined) {
        issues.push({
          path: path ? `${path}.${reqKey}` : reqKey,
          message: 'Field is required.',
          code: 'required'
        });
      }
    }

    for (const [propKey, propSchema] of Object.entries(properties)) {
      const rawVal = record[propKey];
      if (rawVal === undefined && propSchema.default === undefined) continue;
      const childPath = path ? `${path}.${propKey}` : propKey;
      output[propKey] = validateJsonNode(propSchema, rawVal, childPath, issues, options);
    }

    for (const [key, val] of Object.entries(record)) {
      if (Object.prototype.hasOwnProperty.call(properties, key)) continue;
      if (options.forbidNonWhitelisted || schema.additionalProperties === false) {
        issues.push({
          path: path ? `${path}.${key}` : key,
          message: `Unknown property '${key}' is not allowed.`,
          code: 'unrecognized_key'
        });
      } else if (!options.whitelist) {
        output[key] = val;
      }
    }

    return Object.freeze(output);
  }

  return current;
}

