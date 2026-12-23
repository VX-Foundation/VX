import { deserializeServerValue } from '@vx-foundation/runtime/client';
import type { RouteLocation, RuntimeRouteRecord } from '../types.js';
import type { NavigationPayload } from './navigation-payload.js';

export type NavigationPayloadTransport = boolean | Readonly<{ endpoint?: string }>;

/** Fetches a server-composed transition payload only when the route can safely use it. */
export async function fetchNavigationPayload(options: {
  transport: NavigationPayloadTransport | undefined;
  route: RuntimeRouteRecord;
  location: RouteLocation;
  window: Window;
  signal?: AbortSignal;
}): Promise<NavigationPayload | undefined> {
  if (!options.transport || options.route.policy.render === 'client' || (options.route.forms?.length ?? 0) > 0) return undefined;
  const endpoint = typeof options.transport === 'object' ? options.transport.endpoint ?? '/_vx/navigation' : '/_vx/navigation';
  const payloadURL = new URL(endpoint, options.window.location.origin);
  payloadURL.searchParams.set('href', options.location.url.pathname + options.location.url.search);
  const response = await options.window.fetch(payloadURL, {
    method: 'GET',
    credentials: 'same-origin',
    ...(options.signal ? { signal: options.signal } : {})
  });
  if (!response.ok) throw new Error(`VX navigation payload request failed with status ${response.status}.`);
  const value = deserializeServerValue(await response.text());
  if (!isNavigationPayload(value, options.route.id, options.location)) {
    throw new TypeError(`VX navigation payload for route '${options.route.id}' is invalid.`);
  }
  return value;
}

function isNavigationPayload(value: unknown, routeId: string, location: RouteLocation): value is NavigationPayload {
  if (!isRecord(value) || value['version'] !== 1 || value['routeId'] !== routeId) return false;
  if (value['href'] !== location.url.pathname + location.url.search) return false;
  if (!isRecord(value['data']) || !isRecord(value['queries'])) return false;
  return Array.isArray(value['fragmentIds']) && Array.isArray(value['tags']);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
