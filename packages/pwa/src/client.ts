import { state, type StateNode } from '@vx-foundation/runtime/client';
import type { PWAUpdateStrategy } from './contract.js';

export type PWAUpdateClientEventType =
  | 'state'
  | 'ready'
  | 'activating'
  | 'activated'
  | 'rejected'
  | 'failed'
  | 'cleanup';

export interface PWAUpdateClientEvent {
  type: PWAUpdateClientEventType;
  revision?: string;
  strategy?: PWAUpdateStrategy | 'legacy';
  state?: string;
  reason?: string;
  deleted?: number;
  clients?: number;
  responses?: number;
  message?: string;
}

export type PWAInstallState = 'installable' | 'installed' | 'standalone' | 'unsupported';
export type PWAInstallOutcome = 'accepted' | 'dismissed' | 'prompted' | 'already-installed' | 'unsupported' | 'failed';

export interface PWAInstallSnapshot {
  state: PWAInstallState;
  /** True only while VX owns a browser-provided install prompt that can still be invoked. */
  installable: boolean;
  /** True after an install is observed in this session or when the current context is standalone. */
  installed: boolean;
  /** True when the current browsing context is running in an installed standalone display mode. */
  standalone: boolean;
  /** True when no programmatic browser install prompt is currently available to VX. */
  unsupported: boolean;
}

export interface PWAInstallResult {
  outcome: PWAInstallOutcome;
  state: PWAInstallState;
  platform?: string;
  reason?: string;
}

export interface PWAInstallController {
  readonly state: PWAInstallState;
  readonly installable: boolean;
  readonly installed: boolean;
  readonly standalone: boolean;
  readonly unsupported: boolean;
  snapshot(): PWAInstallSnapshot;
  /** Invokes only a browser-provided deferred install prompt. VX never fabricates installation UI. */
  install(): Promise<PWAInstallResult>;
  /** Subscribes to installability changes. The current immutable snapshot is delivered immediately. */
  subscribe(listener: PWAInstallListener): () => void;
  /** Re-evaluates standalone state without guessing whether the app is installed in a regular browser tab. */
  refresh(): PWAInstallSnapshot;
  /** Removes browser listeners for controllers created explicitly with createPWAInstallController(). */
  dispose(): void;
}

export type PWAInstallListener = (snapshot: PWAInstallSnapshot) => void;

type Listener = (event: PWAUpdateClientEvent) => void;
type BrowserTarget = {
  addEventListener(type: string, listener: (event: unknown) => void): void;
  removeEventListener(type: string, listener: (event: unknown) => void): void;
  dispatchEvent(event: unknown): boolean;
};
type MediaQueryTarget = {
  readonly matches: boolean;
  addEventListener?(type: 'change', listener: (event: unknown) => void): void;
  removeEventListener?(type: 'change', listener: (event: unknown) => void): void;
  addListener?(listener: (event: unknown) => void): void;
  removeListener?(listener: (event: unknown) => void): void;
};
type InstallBrowserTarget = BrowserTarget & {
  onbeforeinstallprompt?: unknown;
  matchMedia?(query: string): MediaQueryTarget;
  navigator?: { standalone?: boolean };
};
type InstallPromptEvent = {
  preventDefault?(): void;
  prompt(): void | Promise<void>;
  userChoice?: Promise<{ outcome?: unknown; platform?: unknown }>;
};
type CustomEventCtor = new (type: string, init?: { detail?: unknown }) => unknown;

const SHA256_REVISION = /^sha256:[a-f0-9]{64}$/;
const EVENTS = Object.freeze({
  state: 'vx:pwa:update-state',
  ready: 'vx:pwa:update-ready',
  activating: 'vx:pwa:update-activating',
  activated: 'vx:pwa:update-activated',
  rejected: 'vx:pwa:update-rejected',
  failed: 'vx:pwa:update-failed',
  cleanup: 'vx:pwa:update-cleanup'
} satisfies Readonly<Record<PWAUpdateClientEventType, string>>);

/** Requests an explicit Service Worker update check in a browser that has the VX registration bridge. */
export function checkPWAUpdate(): boolean {
  return dispatch('vx:pwa:check-update', undefined);
}

/** Activates exactly one known waiting revision. Mismatched revisions are rejected by both client bridge and worker. */
export function activatePWAUpdate(revision: string): boolean {
  if (!SHA256_REVISION.test(revision)) throw new TypeError('VX PWA update revision must be a sha256 fingerprint.');
  return dispatch('vx:pwa:activate-update', { revision });
}

/** Subscribes to normalized P6 update lifecycle events. Returns an unsubscribe function. */
export function onPWAUpdate(listener: Listener): () => void {
  if (typeof listener !== 'function') throw new TypeError('VX PWA update listener must be a function.');
  const target = browserTarget();
  if (!target) return () => {};
  const removers: Array<() => void> = [];
  for (const [type, eventName] of Object.entries(EVENTS) as Array<[PWAUpdateClientEventType, string]>) {
    const handler = (event: unknown) => {
      const detail = event && typeof event === 'object' && 'detail' in event ? (event as { detail?: unknown }).detail : undefined;
      const record = detail && typeof detail === 'object' && !Array.isArray(detail) ? detail as Record<string, unknown> : {};
      listener(Object.freeze({
        type,
        ...(typeof record['revision'] === 'string' ? { revision: record['revision'] } : {}),
        ...(typeof record['strategy'] === 'string' ? { strategy: record['strategy'] as PWAUpdateStrategy | 'legacy' } : {}),
        ...(typeof record['state'] === 'string' ? { state: record['state'] } : {}),
        ...(typeof record['reason'] === 'string' ? { reason: record['reason'] } : {}),
        ...(typeof record['deleted'] === 'number' ? { deleted: record['deleted'] } : {}),
        ...(typeof record['clients'] === 'number' ? { clients: record['clients'] } : {}),
        ...(typeof record['responses'] === 'number' ? { responses: record['responses'] } : {}),
        ...(typeof record['message'] === 'string' ? { message: record['message'] } : {})
      }));
    };
    target.addEventListener(eventName, handler);
    removers.push(() => target.removeEventListener(eventName, handler));
  }
  return () => { for (const remove of removers) remove(); };
}

/**
 * Creates the P7 installability controller. It captures browser installability capability but never calls prompt()
 * until application code invokes install(), so VX cannot create unsolicited install banners or dialogs.
 */
export function createPWAInstallController(): PWAInstallController {
  const target = installBrowserTarget();
  const listeners = new Set<PWAInstallListener>();
  let deferredPrompt: InstallPromptEvent | undefined;
  let installedObserved = false;
  let disposed = false;
  const removers: Array<() => void> = [];
  const snapshotState: StateNode<PWAInstallSnapshot> = state(createInstallSnapshot(target, deferredPrompt, installedObserved));

  const commit = (): PWAInstallSnapshot => {
    if (disposed) return snapshotState.value;
    const next = createInstallSnapshot(target, deferredPrompt, installedObserved);
    if (!sameInstallSnapshot(snapshotState.value, next)) {
      snapshotState.value = next;
      for (const listener of listeners) listener(next);
    }
    return snapshotState.value;
  };

  if (target) {
    const beforeInstall = (event: unknown) => {
      const prompt = installPromptEvent(event);
      if (!prompt) return;
      eventPreventDefault(event);
      deferredPrompt = prompt;
      installedObserved = false;
      commit();
    };
    const installed = () => {
      deferredPrompt = undefined;
      installedObserved = true;
      commit();
    };
    target.addEventListener('beforeinstallprompt', beforeInstall);
    target.addEventListener('appinstalled', installed);
    removers.push(() => target.removeEventListener('beforeinstallprompt', beforeInstall));
    removers.push(() => target.removeEventListener('appinstalled', installed));

    const media = safeMatchMedia(target, '(display-mode: standalone)');
    if (media) {
      const displayModeChanged = () => commit();
      if (typeof media.addEventListener === 'function' && typeof media.removeEventListener === 'function') {
        media.addEventListener('change', displayModeChanged);
        removers.push(() => media.removeEventListener?.('change', displayModeChanged));
      } else if (typeof media.addListener === 'function' && typeof media.removeListener === 'function') {
        media.addListener(displayModeChanged);
        removers.push(() => media.removeListener?.(displayModeChanged));
      }
    }
  }

  const controller: PWAInstallController = Object.freeze({
    get state() { return snapshotState.value.state; },
    get installable() { return snapshotState.value.installable; },
    get installed() { return snapshotState.value.installed; },
    get standalone() { return snapshotState.value.standalone; },
    get unsupported() { return snapshotState.value.unsupported; },
    snapshot() { return snapshotState.value; },
    async install() {
      const current = commit();
      if (current.standalone || current.installed) {
        return Object.freeze({ outcome: 'already-installed' as const, state: current.state });
      }
      const prompt = deferredPrompt;
      if (!prompt) {
        return Object.freeze({ outcome: 'unsupported' as const, state: current.state });
      }

      // A BeforeInstallPromptEvent is one-shot. Clear it before invoking browser UI so double clicks cannot replay it.
      deferredPrompt = undefined;
      commit();
      let shown = false;
      try {
        await prompt.prompt();
        shown = true;
        if (!prompt.userChoice) {
          return Object.freeze({ outcome: 'prompted' as const, state: commit().state });
        }
        const choice = await prompt.userChoice;
        const platform = typeof choice?.platform === 'string' && choice.platform ? choice.platform : undefined;
        if (choice?.outcome === 'accepted') {
          installedObserved = true;
          const next = commit();
          return Object.freeze({ outcome: 'accepted' as const, state: next.state, ...(platform ? { platform } : {}) });
        }
        if (choice?.outcome === 'dismissed') {
          const next = commit();
          return Object.freeze({ outcome: 'dismissed' as const, state: next.state, ...(platform ? { platform } : {}) });
        }
        return Object.freeze({ outcome: 'prompted' as const, state: commit().state, ...(platform ? { platform } : {}) });
      } catch (error) {
        // The browser refused to show the prompt (for example the user gesture was lost), so the
        // one-shot event was not consumed and the next click can still use it.
        if (!shown && !disposed) deferredPrompt = prompt;
        const next = commit();
        return Object.freeze({ outcome: 'failed' as const, state: next.state, reason: errorName(error) });
      }
    },
    subscribe(listener: PWAInstallListener) {
      if (typeof listener !== 'function') throw new TypeError('VX PWA installability listener must be a function.');
      if (disposed) return () => {};
      listeners.add(listener);
      listener(snapshotState.value);
      return () => listeners.delete(listener);
    },
    refresh() { return commit(); },
    dispose() {
      if (disposed) return;
      disposed = true;
      deferredPrompt = undefined;
      for (const remove of removers) remove();
      removers.length = 0;
      listeners.clear();
      snapshotState.dispose();
    }
  });
  return controller;
}

/**
 * Browser singleton intended for application UI. Its boolean getters are backed by VX reactive state, so reading
 * pwa.installable/pwa.installed/pwa.standalone/pwa.unsupported from a reactive VX view tracks future changes.
 */
export const pwa: PWAInstallController = createPWAInstallController();

/** Convenience subscription for applications that prefer an explicit callback over reactive property reads. */
export function onPWAInstallability(listener: PWAInstallListener): () => void {
  return pwa.subscribe(listener);
}

function createInstallSnapshot(target: InstallBrowserTarget | undefined, prompt: InstallPromptEvent | undefined, installedObserved: boolean): PWAInstallSnapshot {
  const standalone = isStandalone(target);
  const installed = installedObserved || standalone;
  const installable = !installed && prompt !== undefined;
  const installState: PWAInstallState = standalone ? 'standalone' : installed ? 'installed' : installable ? 'installable' : 'unsupported';
  return Object.freeze({
    state: installState,
    installable,
    installed,
    standalone,
    unsupported: installState === 'unsupported'
  });
}

function sameInstallSnapshot(left: PWAInstallSnapshot, right: PWAInstallSnapshot): boolean {
  return left.state === right.state && left.installable === right.installable && left.installed === right.installed && left.standalone === right.standalone && left.unsupported === right.unsupported;
}

function isStandalone(target: InstallBrowserTarget | undefined): boolean {
  if (!target) return false;
  if (target.navigator?.standalone === true) return true;
  return safeMatchMedia(target, '(display-mode: standalone)')?.matches === true;
}

function safeMatchMedia(target: InstallBrowserTarget, query: string): MediaQueryTarget | undefined {
  if (typeof target.matchMedia !== 'function') return undefined;
  try { return target.matchMedia(query); } catch { return undefined; }
}

function installPromptEvent(value: unknown): InstallPromptEvent | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const candidate = value as Partial<InstallPromptEvent>;
  return typeof candidate.prompt === 'function' ? candidate as InstallPromptEvent : undefined;
}

function eventPreventDefault(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  const preventDefault = (value as { preventDefault?: unknown }).preventDefault;
  if (typeof preventDefault === 'function') preventDefault.call(value);
}

function errorName(error: unknown): string {
  if (error && typeof error === 'object' && 'name' in error && typeof (error as { name?: unknown }).name === 'string') {
    const name = (error as { name: string }).name.trim();
    if (name) return name;
  }
  return 'prompt-failed';
}

function dispatch(type: string, detail: unknown): boolean {
  const target = browserTarget();
  const ctor = customEventCtor();
  if (!target || !ctor) return false;
  return target.dispatchEvent(new ctor(type, detail === undefined ? undefined : { detail }));
}

function browserTarget(): BrowserTarget | undefined {
  const value = browserWindowValue();
  if (!value) return undefined;
  const candidate = value as Partial<BrowserTarget>;
  return typeof candidate.addEventListener === 'function' && typeof candidate.removeEventListener === 'function' && typeof candidate.dispatchEvent === 'function' ? candidate as BrowserTarget : undefined;
}

function installBrowserTarget(): InstallBrowserTarget | undefined {
  const value = browserWindowValue();
  if (!value) return undefined;
  const candidate = value as Partial<InstallBrowserTarget>;
  return typeof candidate.addEventListener === 'function' && typeof candidate.removeEventListener === 'function' && typeof candidate.dispatchEvent === 'function' ? candidate as InstallBrowserTarget : undefined;
}

function browserWindowValue(): Record<string, unknown> | undefined {
  const value = (globalThis as unknown as { window?: unknown }).window;
  return value && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

function customEventCtor(): CustomEventCtor | undefined {
  const value = (globalThis as unknown as { CustomEvent?: unknown }).CustomEvent;
  return typeof value === 'function' ? value as CustomEventCtor : undefined;
}
