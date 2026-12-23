import type { RouteLocation, RuntimeRouteRecord } from '../types.js';

/** Maintains a single accessible live region for client-side route changes. */
export function announceRouteNavigation(route: RuntimeRouteRecord, location: RouteLocation, documentTarget: Document): void {
  if (route.policy.navigation?.announce === false) return;
  const compatibleDocument = documentTarget as Document & { body?: HTMLElement; getElementById?: (id: string) => HTMLElement | null };
  if (!compatibleDocument.body || typeof compatibleDocument.getElementById !== 'function') return;
  let region = compatibleDocument.getElementById('__vx-route-announcer');
  if (!region) {
    region = documentTarget.createElement('div');
    region.id = '__vx-route-announcer';
    region.setAttribute('role', 'status');
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'true');
    region.setAttribute('data-vx-router-announcer', '');
    region.setAttribute('style', 'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap');
    compatibleDocument.body.appendChild(region);
  }
  region.textContent = '';
  queueMicrotask(() => { region!.textContent = documentTarget.title || location.pathname; });
}
