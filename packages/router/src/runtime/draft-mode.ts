/**
 * VX Draft Mode controller and signed cookie verification for Headless CMS
 * and live preview workflows. Integrates directly with the VX Render Fabric
 * to bypass static/incremental caches safely when enabled.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { requestCookie } from './server-http.js';

export const VX_DRAFT_COOKIE_NAME = '__vx_draft';
export const VX_DRAFT_HEADER_NAME = 'x-vx-draft-mode';

export interface DraftModeOptions {
  /** HMAC secret used to sign and verify the draft mode bypass cookie. */
  readonly secret?: string | Uint8Array;
  /** Cookie name. Defaults to '__vx_draft'. */
  readonly cookieName?: string;
  /** Cookie lifetime in seconds. Defaults to 3600 (1 hour). */
  readonly maxAgeSeconds?: number;
  /** Base path for the cookie. Defaults to '/'. */
  readonly path?: string;
  /** Optional preview metadata or branch/token identifier bound into the signed payload. */
  readonly previewData?: Readonly<Record<string, string | number | boolean>>;
}

export interface DraftModeStatus {
  readonly isEnabled: boolean;
  readonly issuedAt?: number;
  readonly expiresAt?: number;
  readonly previewData?: Readonly<Record<string, string | number | boolean>>;
}

export interface DraftModeController {
  readonly isEnabled: boolean;
  readonly previewData: Readonly<Record<string, string | number | boolean>>;
  enable(previewData?: Readonly<Record<string, string | number | boolean>>): string;
  disable(): string;
  applyToHeaders(headers: Headers): void;
}

const FALLBACK_PROCESS_SECRET = randomBytes(32);

function normalizeSecret(secret?: string | Uint8Array): Uint8Array {
  if (!secret) return FALLBACK_PROCESS_SECRET;
  return typeof secret === 'string' ? Buffer.from(secret, 'utf8') : secret;
}

function signDraftPayload(payloadBase64Url: string, secret: Uint8Array): string {
  return createHmac('sha256', secret).update(`vx-draft:v1:${payloadBase64Url}`).digest('base64url');
}

export function createDraftModeToken(options: DraftModeOptions = {}): string {
  const now = Date.now();
  const maxAgeMs = Math.max(1, options.maxAgeSeconds ?? 3600) * 1000;
  const payload = {
    v: 1,
    iat: now,
    exp: now + maxAgeMs,
    ...(options.previewData ? { data: options.previewData } : {})
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signDraftPayload(encoded, normalizeSecret(options.secret));
  return `${encoded}.${signature}`;
}

export function verifyDraftModeToken(
  token: string | undefined,
  secret?: string | Uint8Array,
  now = Date.now()
): DraftModeStatus {
  if (!token || typeof token !== 'string') return Object.freeze({ isEnabled: false });
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return Object.freeze({ isEnabled: false });
  const encoded = token.slice(0, dot);
  const signature = token.slice(dot + 1);
  const expected = signDraftPayload(encoded, normalizeSecret(secret));
  const actualBuf = Buffer.from(signature, 'utf8');
  const expectedBuf = Buffer.from(expected, 'utf8');
  if (actualBuf.byteLength !== expectedBuf.byteLength || !timingSafeEqual(actualBuf, expectedBuf)) {
    return Object.freeze({ isEnabled: false });
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      v?: number;
      iat?: number;
      exp?: number;
      data?: Readonly<Record<string, string | number | boolean>>;
    };
    if (parsed.v !== 1 || typeof parsed.exp !== 'number' || parsed.exp <= now) {
      return Object.freeze({ isEnabled: false });
    }
    return Object.freeze({
      isEnabled: true,
      ...(typeof parsed.iat === 'number' ? { issuedAt: parsed.iat } : {}),
      expiresAt: parsed.exp,
      ...(parsed.data && typeof parsed.data === 'object' ? { previewData: Object.freeze({ ...parsed.data }) } : {})
    });
  } catch {
    return Object.freeze({ isEnabled: false });
  }
}

export function resolveDraftModeStatus(request: Request, options: DraftModeOptions = {}): DraftModeStatus {
  const cookieName = options.cookieName ?? VX_DRAFT_COOKIE_NAME;
  const token = requestCookie(request, cookieName);
  return verifyDraftModeToken(token, options.secret);
}

export function serializeDraftModeCookie(
  token: string | null,
  requestURL: URL,
  options: DraftModeOptions = {}
): string {
  const cookieName = options.cookieName ?? VX_DRAFT_COOKIE_NAME;
  const cookiePath = options.path ?? '/';
  const secure = requestURL.protocol === 'https:' ? '; Secure' : '';
  if (token === null) {
    return `${cookieName}=; Path=${cookiePath}; Max-Age=0; HttpOnly; SameSite=Lax${secure}`;
  }
  const maxAge = Math.max(1, options.maxAgeSeconds ?? 3600);
  return `${cookieName}=${encodeURIComponent(token)}; Path=${cookiePath}; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

export function createDraftModeController(
  request: Request,
  options: DraftModeOptions = {}
): DraftModeController {
  const requestURL = new URL(request.url, 'http://vx.local');
  const initial = resolveDraftModeStatus(request, options);
  let enabled = initial.isEnabled;
  let currentData: Readonly<Record<string, string | number | boolean>> = initial.previewData ?? Object.freeze({});
  let pendingSetCookie: string | undefined;

  return {
    get isEnabled() {
      return enabled;
    },
    get previewData() {
      return currentData;
    },
    enable(previewData) {
      enabled = true;
      if (previewData) currentData = Object.freeze({ ...previewData });
      const token = createDraftModeToken({ ...options, previewData: currentData });
      pendingSetCookie = serializeDraftModeCookie(token, requestURL, options);
      return pendingSetCookie;
    },
    disable() {
      enabled = false;
      currentData = Object.freeze({});
      pendingSetCookie = serializeDraftModeCookie(null, requestURL, options);
      return pendingSetCookie;
    },
    applyToHeaders(headers: Headers) {
      if (pendingSetCookie) {
        headers.append('set-cookie', pendingSetCookie);
      }
      if (enabled) {
        headers.set(VX_DRAFT_HEADER_NAME, 'active');
        headers.set('cache-control', 'private, no-store, no-cache, must-revalidate');
      }
    }
  };
}
