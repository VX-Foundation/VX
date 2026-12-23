/**
 * `navigator.serviceWorker.ready` never settles on a page that has no registration (development,
 * `serviceWorker: false`, a refused registration). Page APIs must report "unsupported" there
 * instead of hanging, so the registration is looked up first and activation is bounded in time.
 */
export interface WorkerContainerLike<T> {
  ready: Promise<T>;
  getRegistration?(): Promise<T | undefined>;
}

const ACTIVATION_TIMEOUT_MS = 10_000;

export async function settledWorkerRegistration<T>(container: WorkerContainerLike<T> | undefined): Promise<T | undefined> {
  if (!container) return undefined;
  try {
    if (typeof container.getRegistration === 'function') {
      const existing = await container.getRegistration();
      if (!existing) return undefined;
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), ACTIVATION_TIMEOUT_MS); });
    try { return await Promise.race([container.ready, timeout]); }
    finally { if (timer !== undefined) clearTimeout(timer); }
  } catch {
    return undefined;
  }
}
