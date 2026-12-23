import { diffDesignSystems } from '@vx-foundation/design-system';
import type { DesignSystemProviderResult, DesignSystemProviderSessionOptions, DesignSystemProviderUpdate } from './types.js';

/**
 * Serial commit queue for provider updates. Importers may finish concurrently, but
 * observer callbacks never overlap and `current` advances only after successful apply.
 */
export class DesignSystemProviderSession {
  #current: DesignSystemProviderResult | undefined;
  #closed = false;
  #tail: Promise<void> = Promise.resolve();

  constructor(readonly options: DesignSystemProviderSessionOptions) {}

  get current(): DesignSystemProviderResult | undefined { return this.#current; }

  publish(next: DesignSystemProviderResult): Promise<DesignSystemProviderUpdate | undefined> {
    if (this.#closed) return Promise.reject(new Error('VX design-system provider session is closed.'));
    const task = this.#tail.then(async () => {
      if (this.#closed) return undefined;
      const previous = this.#current;
      if (previous?.revision === next.revision) return undefined;
      const changes = previous ? Object.freeze(diffDesignSystems(previous.system, next.system)) : Object.freeze([]);
      const update: DesignSystemProviderUpdate = Object.freeze({ ...(previous ? { previous } : {}), current: next, changes });
      // Apply is serialized. The session revision advances only after the consumer
      // accepted the update, so a failed side effect cannot commit provider state.
      await Promise.resolve(this.options.onUpdate(update));
      this.#current = next;
      return update;
    });
    this.#tail = task.then(() => undefined, () => undefined);
    return task;
  }

  async fail(error: unknown): Promise<void> {
    const normalized = error instanceof Error ? error : new Error(String(error));
    if (this.options.onError) await Promise.resolve(this.options.onError(normalized));
  }

  close(): void { this.#closed = true; }
}
