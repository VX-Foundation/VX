import { describe, expect, it } from 'vitest';
import { authenticatingSessionId, evaluateRouteAccess, hasAuthenticatedPrincipal } from '../src/runtime/server-access.js';
import { isCrossOriginMutation } from '../src/runtime/server-handlers.js';

const url = new URL('https://app.example.com/account');

function access(sessionId: string | undefined, locals: Record<string, unknown>, anonymousSessions?: boolean): Response | undefined {
  return evaluateRouteAccess({
    access: { auth: 'authenticated' },
    request: new Request(url),
    url,
    basePath: '',
    sessionId: authenticatingSessionId(sessionId, anonymousSessions),
    locals
  });
}

describe('anonymous sessions do not authenticate', () => {
  it('keeps treating a session id as authentication by default', () => {
    expect(access('session-1', {})).toBeUndefined();
    expect(access(undefined, {})?.status).toBe(401);
  });

  it('requires a principal once the application declares anonymous sessions', () => {
    expect(access('guest-cart-session', {}, true)?.status).toBe(401);
    expect(access('guest-cart-session', { principal: {} }, true)?.status).toBe(401);
    expect(access('user-session', { principal: { id: 'usr_1' } }, true)).toBeUndefined();
  });

  it('recognizes only identified principals', () => {
    expect(hasAuthenticatedPrincipal(undefined)).toBe(false);
    expect(hasAuthenticatedPrincipal({ principal: null })).toBe(false);
    expect(hasAuthenticatedPrincipal({ principal: 'usr_1' })).toBe(false);
    expect(hasAuthenticatedPrincipal({ principal: { id: 'usr_1' } })).toBe(true);
  });
});

describe('endpoint cross-origin mutation check', () => {
  const endpoint = new URL('http://app.example.com/api/orders');
  const request = (method: string, headers: Record<string, string> = {}): Request => new Request(endpoint, { method, headers });

  it('never blocks safe methods or non-browser clients', () => {
    expect(isCrossOriginMutation(request('GET', { origin: 'https://evil.example' }), endpoint, undefined)).toBe(false);
    expect(isCrossOriginMutation(request('POST'), endpoint, undefined)).toBe(false);
    expect(isCrossOriginMutation(request('DELETE', { 'sec-fetch-site': 'same-origin' }), endpoint, undefined)).toBe(false);
  });

  it('blocks state-changing requests from another site', () => {
    expect(isCrossOriginMutation(request('POST', { origin: 'https://evil.example' }), endpoint, undefined)).toBe(true);
    expect(isCrossOriginMutation(request('PUT', { origin: 'null' }), endpoint, undefined)).toBe(true);
    expect(isCrossOriginMutation(request('PATCH', { 'sec-fetch-site': 'cross-site' }), endpoint, undefined)).toBe(true);
    expect(isCrossOriginMutation(request('DELETE', { origin: 'https://app.example.com.evil.example' }), endpoint, undefined)).toBe(true);
  });

  it('accepts the same host behind a TLS-terminating proxy and explicitly trusted origins', () => {
    expect(isCrossOriginMutation(request('POST', { origin: 'https://app.example.com' }), endpoint, undefined)).toBe(false);
    expect(isCrossOriginMutation(request('POST', { origin: 'https://admin.example.com' }), endpoint, ['https://admin.example.com'])).toBe(false);
    expect(isCrossOriginMutation(request('POST', { origin: 'https://admin.example.com' }), endpoint, ['https://other.example.com'])).toBe(true);
  });
});
