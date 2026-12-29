export interface VueApplicationLike {
  mount(target: Element, hydrate?: boolean): unknown;
  unmount(): void;
  /** Vue's application configuration. Its `errorHandler` receives what a component of the application throws. */
  config?: { errorHandler?: ((error: unknown, instance: unknown, info: string) => void) | undefined };
}

export interface VueRuntime {
  reactive<T extends object>(value: T): T;
  createApp(component: unknown, props?: Record<string, unknown>): VueApplicationLike;
  createSSRApp?(component: unknown, props?: Record<string, unknown>): VueApplicationLike;
  /** Vue's `h`. With it the island renders through a root that reads the reactive props, so `update()` re-renders. */
  h?(component: unknown, props?: Record<string, unknown>): unknown;
}

export interface VueIslandMountOptions {
  readonly hydrate?: boolean;
  /**
   * Called when the component can no longer show: it failed while it was put on the page, or later
   * while it rendered. VX then puts the fallback of the island back. Without it a failure is thrown.
   */
  readonly onError?: (error: unknown) => void;
}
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
      // Vue hands what a component throws to the error handler of the application and goes on, with
      // nothing where the component would be. While the island is put on the page that is a failure of
      // the island: the application is removed and the error is thrown to VX. Later, Vue keeps the
      // component on the page, so the error is only written to the console, as Vue itself does.
      let mounting = options.onError !== undefined;
      const failures: unknown[] = [];
      if (options.onError && app.config) {
        app.config.errorHandler = (error) => {
          if (mounting) failures.push(error);
          else console.error(error);
        };
      }
      try {
        app.mount(target, hydrate);
      } catch (error) {
        failures.unshift(error);
      } finally {
        mounting = false;
      }
      if (failures.length > 0) {
        try { app.unmount(); } catch { /* The application did not get far enough to be removed. */ }
        throw failures[0];
      }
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
