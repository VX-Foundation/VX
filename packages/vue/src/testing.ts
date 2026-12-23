export interface VueApplicationLike {
  mount(target: Element, hydrate?: boolean): unknown;
  unmount(): void;
}

export interface VueRuntime {
  reactive<T extends object>(value: T): T;
  createApp(component: unknown, props?: Record<string, unknown>): VueApplicationLike;
  createSSRApp?(component: unknown, props?: Record<string, unknown>): VueApplicationLike;
  /** Vue's `h`. With it the island renders through a root that reads the reactive props, so `update()` re-renders. */
  h?(component: unknown, props?: Record<string, unknown>): unknown;
}

export interface VueIslandMountOptions { readonly hydrate?: boolean; }
export interface VueIslandInstance<TProps extends Record<string, unknown>> {
  update(props: TProps): void;
  destroy(): void;
}
export interface VueIsland<TProps extends Record<string, unknown>> {
  readonly framework: 'vue';
  mount(target: Element, props: TProps, options?: VueIslandMountOptions): VueIslandInstance<TProps>;
}

/** Dependency-injected Vue bridge used by the production entry and contract tests. */
export function createVueIslandWithRuntime<TProps extends Record<string, unknown>>(
  component: unknown,
  runtime: VueRuntime
): VueIsland<TProps> {
  if (!runtime || typeof runtime.reactive !== 'function' || typeof runtime.createApp !== 'function') {
    throw new TypeError('VX Vue integration requires reactive() and createApp() from Vue 3.');
  }

  return Object.freeze({
    framework: 'vue' as const,
    mount(target: Element, props: TProps, options: VueIslandMountOptions = {}) {
      const state = runtime.reactive({ ...props } as TProps);
      const hydrate = options.hydrate === true && typeof runtime.createSSRApp === 'function';
      // Root props are copied out of their proxy when the app is created, so later writes to `state` would reach nothing.
      // A render function that reads `state` is what subscribes the island to it.
      const createElement = runtime.h;
      const root = typeof createElement === 'function'
        ? { render: () => createElement(component, { ...(state as Record<string, unknown>) }) }
        : undefined;
      const app = root
        ? (hydrate ? runtime.createSSRApp!(root) : runtime.createApp(root))
        : (hydrate ? runtime.createSSRApp!(component, state) : runtime.createApp(component, state));
      app.mount(target, hydrate);
      let active = true;
      return Object.freeze({
        update(next: TProps) {
          if (!active) throw new Error('VX Vue island was updated after unmount.');
          const mutable = state as Record<string, unknown>;
          for (const key of Object.keys(mutable)) if (!(key in next)) delete mutable[key];
          Object.assign(state, next);
        },
        destroy() {
          if (!active) return;
          active = false;
          app.unmount();
        }
      });
    }
  });
}
