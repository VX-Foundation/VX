import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { definePipe, type ServerPipe } from './guards.js';
import { badRequestProblem, payloadTooLargeProblem, unprocessableProblem, type ProblemFieldIssue } from './problem.js';
import type { Awaitable } from './types.js';

export interface BodyLimits {
  maxBytes?: number;
  maxFields?: number;
  maxDepth?: number;
}

export type ParsedRequestBody =
  | { type: 'empty'; value: undefined }
  | { type: 'json'; value: unknown }
  | { type: 'text'; value: string }
  | { type: 'urlencoded'; value: URLSearchParams }
  | { type: 'multipart'; value: FormData }
  | { type: 'binary'; value: Uint8Array };

export async function parseRequestBody(request: Request, limits: BodyLimits = {}): Promise<ParsedRequestBody> {
  const maxBytes = normalizeLimit(limits.maxBytes, 1024 * 1024);
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > maxBytes) throw new RangeError('Request body exceeds the configured size limit.');
  if (!request.body) return { type: 'empty', value: undefined };
  const rawContentType = request.headers.get('content-type') ?? 'application/octet-stream';
  const contentType = rawContentType.split(';', 1)[0]?.trim().toLowerCase() ?? 'application/octet-stream';
  const bytes = await readBoundedBytes(request.body, maxBytes);
  if (bytes.byteLength === 0) return { type: 'empty', value: undefined };
  if (contentType === 'multipart/form-data') {
    const bounded = new Request(request.url, { method: 'POST', headers: { 'content-type': rawContentType }, body: bytes as unknown as BodyInit });
    const form = await bounded.formData();
    enforceFieldLimit(form, normalizeLimit(limits.maxFields, 1024));
    return { type: 'multipart', value: form };
  }
  if (contentType === 'application/json' || contentType.endsWith('+json')) {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    assertSafeStructure(value, 0, { nodes: 0, maxDepth: normalizeLimit(limits.maxDepth, 64), maxNodes: 20_000 });
    return { type: 'json', value };
  }
  if (contentType === 'application/x-www-form-urlencoded') {
    const value = new URLSearchParams(new TextDecoder().decode(bytes));
    if ([...value].length > normalizeLimit(limits.maxFields, 1024)) throw new RangeError('Request body contains too many fields.');
    return { type: 'urlencoded', value };
  }
  if (contentType.startsWith('text/')) return { type: 'text', value: new TextDecoder().decode(bytes) };
  return { type: 'binary', value: bytes };
}

export interface UploadedFileDescriptor {
  readonly fieldName: string;
  readonly fileName: string;
  readonly extension: string;
  readonly mimeType: string;
  readonly size: number;
  readonly bytes: Uint8Array;
  readonly sha256: string;
  stream(): ReadableStream<Uint8Array>;
}

export interface MultipartUploadConstraint {
  readonly maxFileSizeBytes?: number;
  readonly maxTotalBytes?: number;
  readonly maxFiles?: number;
  readonly maxFields?: number;
  readonly requiredFields?: readonly string[];
  readonly allowedMimeTypes?: readonly string[];
  readonly allowedExtensions?: readonly string[];
  readonly verifyMagicBytes?: boolean;
}

export interface ParsedMultipartPayload {
  readonly fields: Readonly<Record<string, string | readonly string[]>>;
  readonly files: readonly UploadedFileDescriptor[];
  readonly filesByField: Readonly<Record<string, readonly UploadedFileDescriptor[]>>;
}

export async function parseMultipartUploads(
  requestOrForm: Request | FormData,
  options: MultipartUploadConstraint = {}
): Promise<ParsedMultipartPayload> {
  const maxFileSizeBytes = normalizeLimit(options.maxFileSizeBytes, 10 * 1024 * 1024);
  const maxTotalBytes = normalizeLimit(options.maxTotalBytes, Math.max(maxFileSizeBytes, 25 * 1024 * 1024));
  const maxFiles = normalizeLimit(options.maxFiles, 16);
  const maxFields = normalizeLimit(options.maxFields, 256);

  let form: FormData;
  if (requestOrForm instanceof FormData) {
    form = requestOrForm;
  } else {
    const contentType = requestOrForm.headers.get('content-type') ?? '';
    if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
      throw badRequestProblem('Expected multipart/form-data request body.', undefined, 'VX_MULTIPART_REQUIRED');
    }
    let parsed: ParsedRequestBody;
    try {
      parsed = await parseRequestBody(requestOrForm, { maxBytes: maxTotalBytes, maxFields: maxFields + maxFiles });
    } catch (error) {
      if (error instanceof RangeError) {
        throw payloadTooLargeProblem(error.message, 'VX_UPLOAD_TOO_LARGE');
      }
      throw badRequestProblem(error instanceof Error ? error.message : 'Malformed multipart body.');
    }
    if (parsed.type !== 'multipart') {
      throw badRequestProblem('Expected multipart/form-data request body.', undefined, 'VX_MULTIPART_REQUIRED');
    }
    form = parsed.value;
  }

  const fields: Record<string, string | readonly string[]> = {};
  const files: UploadedFileDescriptor[] = [];
  const filesByField: Record<string, UploadedFileDescriptor[]> = {};
  const issues: ProblemFieldIssue[] = [];
  let totalFileBytes = 0;
  let fieldCount = 0;

  const allowedMimeSet = options.allowedMimeTypes?.length
    ? new Set(options.allowedMimeTypes.map((m) => m.toLowerCase().trim()))
    : undefined;
  const allowedExtSet = options.allowedExtensions?.length
    ? new Set(options.allowedExtensions.map((e) => (e.startsWith('.') ? e.toLowerCase() : `.${e.toLowerCase()}`)))
    : undefined;

  for (const [key, entry] of form.entries()) {
    if (typeof entry === 'string') {
      fieldCount += 1;
      if (fieldCount > maxFields) {
        throw badRequestProblem(`Multipart request exceeds maxFields (${maxFields}).`, undefined, 'VX_UPLOAD_TOO_MANY_FIELDS');
      }
      const existing = fields[key];
      if (existing === undefined) fields[key] = entry;
      else if (Array.isArray(existing)) fields[key] = [...existing, entry];
      else fields[key] = [existing as string, entry];
      continue;
    }

    const file = entry as File;
    if (files.length >= maxFiles) {
      issues.push({
        path: key,
        message: `Maximum number of uploaded files (${maxFiles}) exceeded.`,
        code: 'max_files'
      });
      continue;
    }

    const safeFileName = sanitizeUploadFileName(file.name || 'upload.bin');
    const extension = path.posix.extname(safeFileName).toLowerCase();
    const mimeType = (file.type || 'application/octet-stream').toLowerCase();

    if (file.size > maxFileSizeBytes) {
      issues.push({
        path: key,
        message: `File '${safeFileName}' (${file.size} bytes) exceeds maxFileSizeBytes (${maxFileSizeBytes}).`,
        code: 'file_too_large'
      });
      continue;
    }

    totalFileBytes += file.size;
    if (totalFileBytes > maxTotalBytes) {
      throw payloadTooLargeProblem(`Total uploaded file bytes exceed maxTotalBytes (${maxTotalBytes}).`, 'VX_UPLOAD_TOO_LARGE');
    }

    if (allowedMimeSet && !matchesAllowedMimeType(mimeType, allowedMimeSet)) {
      issues.push({
        path: key,
        message: `File '${safeFileName}' has disallowed MIME type '${mimeType}'.`,
        code: 'invalid_mime_type'
      });
      continue;
    }

    if (allowedExtSet && (!extension || !allowedExtSet.has(extension))) {
      issues.push({
        path: key,
        message: `File '${safeFileName}' has disallowed file extension '${extension || '(none)'}'.`,
        code: 'invalid_extension'
      });
      continue;
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (options.verifyMagicBytes !== false && !verifyFileMagicBytes(bytes, mimeType)) {
      issues.push({
        path: key,
        message: `File '${safeFileName}' binary signature does not match declared MIME type '${mimeType}'.`,
        code: 'magic_bytes_mismatch'
      });
      continue;
    }

    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const descriptor: UploadedFileDescriptor = Object.freeze({
      fieldName: key,
      fileName: safeFileName,
      extension,
      mimeType,
      size: bytes.byteLength,
      bytes,
      sha256,
      stream() {
        return new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(bytes);
            controller.close();
          }
        });
      }
    });
    files.push(descriptor);
    filesByField[key] ??= [];
    filesByField[key]!.push(descriptor);
  }

  if (options.requiredFields?.length) {
    for (const requiredField of options.requiredFields) {
      if (!(requiredField in fields) && !(requiredField in filesByField)) {
        issues.push({
          path: requiredField,
          message: `Required multipart field or file '${requiredField}' is missing.`,
          code: 'required'
        });
      }
    }
  }

  if (issues.length > 0) {
    throw unprocessableProblem('Multipart upload validation failed.', issues, 'VX_UPLOAD_VALIDATION_FAILED');
  }

  return Object.freeze({
    fields: Object.freeze(fields),
    files: Object.freeze(files),
    filesByField: Object.freeze(filesByField)
  });
}

export function createUploadPipe(options: MultipartUploadConstraint = {}): ServerPipe<unknown, ParsedMultipartPayload> {
  return definePipe('vx.upload.multipart', async (input, pipeContext) => {
    if (input instanceof FormData) {
      return parseMultipartUploads(input, options);
    }
    return parseMultipartUploads(pipeContext.context.request, options);
  });
}

export interface StoredObjectMetadata {
  readonly key: string;
  readonly size: number;
  readonly mimeType: string;
  readonly sha256: string;
  readonly updatedAt: number;
  readonly url?: string;
}

export interface StorageDriver {
  put(key: string, data: Uint8Array | UploadedFileDescriptor, options?: { readonly mimeType?: string }): Awaitable<StoredObjectMetadata>;
  get(key: string): Awaitable<{ readonly bytes: Uint8Array; readonly metadata: StoredObjectMetadata } | undefined>;
  delete(key: string): Awaitable<boolean>;
  exists(key: string): Awaitable<boolean>;
}

export function createMemoryStorageDriver(options: { readonly publicBaseUrl?: string } = {}): StorageDriver {
  const store = new Map<string, { bytes: Uint8Array; metadata: StoredObjectMetadata }>();
  const baseUrl = options.publicBaseUrl === undefined ? undefined : stripTrailing(options.publicBaseUrl, '/');
  const driver: StorageDriver = {
    put(rawKey, data, putOptions) {
      const key = normalizeStorageKey(rawKey);
      const isUpload = isUploadedFileDescriptor(data);
      const bytes = isUpload ? data.bytes : data;
      const mimeType = putOptions?.mimeType ?? (isUpload ? data.mimeType : 'application/octet-stream');
      const sha256 = isUpload ? data.sha256 : createHash('sha256').update(bytes).digest('hex');
      const metadata: StoredObjectMetadata = Object.freeze({
        key,
        size: bytes.byteLength,
        mimeType,
        sha256,
        updatedAt: Date.now(),
        ...(baseUrl ? { url: `${baseUrl}/${key}` } : {})
      });
      store.set(key, { bytes: new Uint8Array(bytes), metadata });
      return metadata;
    },
    get(rawKey) {
      const key = normalizeStorageKey(rawKey);
      const entry = store.get(key);
      if (!entry) return undefined;
      return { bytes: new Uint8Array(entry.bytes), metadata: entry.metadata };
    },
    delete(rawKey) {
      const key = normalizeStorageKey(rawKey);
      return store.delete(key);
    },
    exists(rawKey) {
      const key = normalizeStorageKey(rawKey);
      return store.has(key);
    }
  };
  return Object.freeze(driver);
}

export function createLocalDiskStorageDriver(options: { readonly rootDir: string; readonly publicBaseUrl?: string }): StorageDriver {
  const resolvedRoot = path.resolve(options.rootDir);
  const baseUrl = options.publicBaseUrl === undefined ? undefined : stripTrailing(options.publicBaseUrl, '/');

  const resolveSafeTarget = (rawKey: string): { key: string; fullPath: string } => {
    const key = normalizeStorageKey(rawKey);
    const fullPath = path.resolve(resolvedRoot, key);
    const relative = path.relative(resolvedRoot, fullPath);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      throw new Error(`Invalid storage key '${rawKey}': path traversal rejected.`);
    }
    return { key, fullPath };
  };

  const driver: StorageDriver = {
    async put(rawKey, data, putOptions) {
      const { key, fullPath } = resolveSafeTarget(rawKey);
      const isUpload = isUploadedFileDescriptor(data);
      const bytes = isUpload ? data.bytes : data;
      const mimeType = putOptions?.mimeType ?? (isUpload ? data.mimeType : 'application/octet-stream');
      const sha256 = isUpload ? data.sha256 : createHash('sha256').update(bytes).digest('hex');
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, bytes);
      return Object.freeze({
        key,
        size: bytes.byteLength,
        mimeType,
        sha256,
        updatedAt: Date.now(),
        ...(baseUrl ? { url: `${baseUrl}/${key}` } : {})
      });
    },
    async get(rawKey) {
      const { key, fullPath } = resolveSafeTarget(rawKey);
      try {
        const [buffer, stat] = await Promise.all([fs.readFile(fullPath), fs.stat(fullPath)]);
        const bytes = new Uint8Array(buffer);
        const sha256 = createHash('sha256').update(bytes).digest('hex');
        return {
          bytes,
          metadata: Object.freeze({
            key,
            size: bytes.byteLength,
            mimeType: 'application/octet-stream',
            sha256,
            updatedAt: stat.mtimeMs,
            ...(baseUrl ? { url: `${baseUrl}/${key}` } : {})
          })
        };
      } catch {
        return undefined;
      }
    },
    async delete(rawKey) {
      const { fullPath } = resolveSafeTarget(rawKey);
      try {
        await fs.unlink(fullPath);
        return true;
      } catch {
        return false;
      }
    },
    async exists(rawKey) {
      const { fullPath } = resolveSafeTarget(rawKey);
      try {
        await fs.access(fullPath);
        return true;
      } catch {
        return false;
      }
    }
  };
  return Object.freeze(driver);
}

function isUploadedFileDescriptor(value: unknown): value is UploadedFileDescriptor {
  return Boolean(value && typeof value === 'object' && 'bytes' in value && 'sha256' in value && 'fileName' in value);
}

function normalizeStorageKey(rawKey: string): string {
  const normalized = rawKey.trim().replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('..') || normalized.includes('\0')) {
    throw new TypeError(`Invalid storage key '${rawKey}'.`);
  }
  return normalized;
}

function sanitizeUploadFileName(rawName: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are replaced on purpose in upload file names
  const base = path.posix.basename(rawName.replace(/\\/g, '/')).replace(/[\0-\x1f<>:"|?*]/g, '_').trim();
  return base || 'upload.bin';
}

function matchesAllowedMimeType(mimeType: string, allowed: ReadonlySet<string>): boolean {
  if (allowed.has(mimeType) || allowed.has('*/*')) return true;
  const slashIndex = mimeType.indexOf('/');
  if (slashIndex > 0) {
    const wildcard = `${mimeType.slice(0, slashIndex)}/*`;
    if (allowed.has(wildcard)) return true;
  }
  return false;
}

export function verifyFileMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.byteLength === 0) return false;
  switch (mimeType) {
    case 'image/png':
      return bytes.byteLength >= 8
        && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
        && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
    case 'image/jpeg':
    case 'image/jpg':
      return bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
    case 'image/gif':
      return bytes.byteLength >= 6
        && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38
        && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61;
    case 'image/webp':
      return bytes.byteLength >= 12
        && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
        && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
    case 'application/pdf':
      return bytes.byteLength >= 5
        && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
    case 'application/zip':
      return bytes.byteLength >= 4
        && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07);
    default:
      return true;
  }
}

function enforceFieldLimit(form: FormData, limit: number): void {
  let count = 0;
  for (const _entry of form) if (++count > limit) throw new RangeError('Request body contains too many fields.');
}

function assertSafeStructure(value: unknown, depth: number, state: { nodes: number; maxDepth: number; maxNodes: number }): void {
  if (++state.nodes > state.maxNodes) throw new RangeError('JSON body contains too many values.');
  if (depth > state.maxDepth) throw new RangeError('JSON body exceeds the nesting limit.');
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) { for (const item of value) assertSafeStructure(item, depth + 1, state); return; }
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (key === '__proto__' || key === 'prototype' || key === 'constructor') throw new TypeError(`Unsafe JSON key '${key}'.`);
    assertSafeStructure(item, depth + 1, state);
  }
}

function normalizeLimit(value: number | undefined, fallback: number): number {
  if (value === undefined) return fallback;
  if (!Number.isSafeInteger(value) || value <= 0) throw new TypeError('Request body limits must be positive safe integers.');
  return value;
}

export async function readBoundedBytes(stream: ReadableStream<Uint8Array>, maxBytes: number): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel('Request body exceeds the configured size limit.').catch(() => undefined);
        throw new RangeError('Request body exceeds the configured size limit.');
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  if (chunks.length === 0) return new Uint8Array(0);
  if (chunks.length === 1) return chunks[0]!;
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

/** Removes every `/` from the end of a text. It reads the text once, whatever it holds. */
function stripTrailing(value: string, char: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === char) end -= 1;
  return value.slice(0, end);
}
