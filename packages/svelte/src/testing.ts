export interface SvelteRuntime {
  mount(component: unknown, options: { target: Element; props: Record<string, unknown> }): unknown;
  hydrate?(component: unknown, options: { target: Element; props: Record<string, unknown> }): unknown;
  unmount(instance: unknown): void | Promise<void>;
  /** `createSubscriber` from `svelte/reactivity`. With it props update in place instead of remounting the component. */
  createSubscriber?(start: (update: () => void) => (() => void) | void): () => void;
}
export interface SvelteIslandOptions {
  update?(instance: unknown, props: Record<string, unknown>): void;
  remountOnUpdate?: boolean;
}
export interface SvelteIslandMountOptions {
  readonly hydrate?: boolean;
  /**
   * Accepted for the contract every integration shares. Svelte throws the failure of a component while
   * it is put on the page, so VX receives it from `mount()` itself.
   */
  readonly onError?: (error: unknown) => void;
}
export interface SvelteIslandInstance<TProps extends Record<string, unknown>> { update(props: TProps): void; destroy(): void; }
export interface SvelteIsland<TProps extends Record<string, unknown>> {
  readonly framework: 'svelte';
  mount(target: Element, props: TProps, options?: SvelteIslandMountOptions): SvelteIslandInstance<TProps>;
}

export function createSvelteIslandWithRuntime<TProps extends Record<string, unknown>>(
  component: unknown,
  runtime: SvelteRuntime,
  options: SvelteIslandOptions = {}
): SvelteIsland<TProps> {
  if (!runtime || typeof runtime.mount !== 'function' || typeof runtime.unmount !== 'function') {
    throw new TypeError('VX Svelte integration requires mount() and unmount() from Svelte 5.');
  }
  return Object.freeze({
    framework: 'svelte' as const,
    mount(target: Element, props: TProps, mountOptions: SvelteIslandMountOptions = {}) {
      const create = mountOptions.hydrate && runtime.hydrate ? runtime.hydrate : runtime.mount;
      let current: Record<string, unknown> = { ...props };
      let notify: (() => void) | undefined;
      const subscribe = options.update ? undefined : runtime.createSubscriber?.((update) => {
        notify = update;
        return () => { notify = undefined; };
      });
      // Every read subscribes the reading effect, so replacing `current` re-runs exactly what used the props.
      const reactiveProps = subscribe ? new Proxy({}, {
        get: (_target, key) => { subscribe(); return typeof key === 'string' ? current[key] : undefined; },
        has: (_target, key) => { subscribe(); return typeof key === 'string' && key in current; },
        ownKeys: () => { subscribe(); return Object.keys(current); },
        getOwnPropertyDescriptor: (_target, key) => {
          subscribe();
          return typeof key === 'string' && key in current ? { value: current[key], enumerable: true, configurable: true, writable: true } : undefined;
        }
      }) as Record<string, unknown> : undefined;
      let instance = create(component, { target, props: reactiveProps ?? current });
      let active = true;
      return Object.freeze({
        update(next: TProps) {
          if (!active) throw new Error('VX Svelte island was updated after unmount.');
          if (options.update) { options.update(instance, { ...next }); return; }
          if (reactiveProps) { current = { ...next }; notify?.(); return; }
          if (options.remountOnUpdate) {
            void runtime.unmount(instance);
            if (typeof (target as { replaceChildren?: () => void }).replaceChildren === 'function') target.replaceChildren();
            instance = runtime.mount(component, { target, props: { ...next } });
            return;
          }
          throw new Error('VX Svelte component does not expose an update contract. Pass update() or enable remountOnUpdate.');
        },
        destroy() { if (active) { active = false; void runtime.unmount(instance); } }
      });
    }
  });
}
