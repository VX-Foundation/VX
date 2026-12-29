export interface ReactRootLike {
  render(node: unknown): void;
  unmount(): void;
}

/** The option of a React 19 root that receives an error no boundary of the component caught. */
export interface ReactRootOptions {
  onUncaughtError?(error: unknown): void;
}

export interface ReactClientRuntime {
  createRoot(target: Element, options?: ReactRootOptions): ReactRootLike;
  hydrateRoot?(target: Element, node: unknown, options?: ReactRootOptions): ReactRootLike;
}

export interface ReactRuntime {
  createElement(component: unknown, props: Record<string, unknown>): unknown;
}

export interface ReactIslandMountOptions {
  hydrate?: boolean;
  /**
   * Called when the component can no longer show: it failed while it was put on the page, or later
   * while it rendered. VX then puts the fallback of the island back. Without it a failure is thrown.
   */
  onError?(error: unknown): void;
}

export interface ReactIslandInstance<TProps extends Record<string, unknown>> {
  update(props: TProps): void;
  destroy(): void;
}

export interface ReactIsland<TProps extends Record<string, unknown>> {
  readonly framework: 'react';
  mount(target: Element, props: TProps, options?: ReactIslandMountOptions): ReactIslandInstance<TProps>;
}

export interface ReactIslandRuntimeOptions {
  readonly react: ReactRuntime;
  readonly client: ReactClientRuntime;
}

/** Dependency-injected React bridge used by the production client entry and contract tests. */
export function createReactIslandWithRuntime<TProps extends Record<string, unknown>>(
  component: unknown,
  options: ReactIslandRuntimeOptions
): ReactIsland<TProps> {
  if (!options?.react || typeof options.react.createElement !== 'function') {
    throw new TypeError('VX React integration requires React.createElement.');
  }
  if (!options.client || typeof options.client.createRoot !== 'function') {
    throw new TypeError('VX React integration requires createRoot from react-dom/client.');
  }

  return Object.freeze({
    framework: 'react' as const,
    mount(target: Element, props: TProps, mountOptions: ReactIslandMountOptions = {}) {
      let current = { ...props } as TProps;
      const node = () => options.react.createElement(component, current);
      const canHydrate = mountOptions.hydrate === true && typeof options.client.hydrateRoot === 'function';
      // React renders after this call returns, so a failure of the component arrives here and not as
      // a throw. It is passed on once React has finished the work it was in, when the root may be removed.
      const report = mountOptions.onError;
      const rootOptions: ReactRootOptions | undefined = report
        ? { onUncaughtError: (error) => { queueMicrotask(() => report(error)); } }
        : undefined;
      const root = canHydrate
        ? options.client.hydrateRoot!(target, node(), rootOptions)
        : options.client.createRoot(target, rootOptions);
      if (!canHydrate) root.render(node());
      let active = true;

      return Object.freeze({
        update(next: TProps) {
          if (!active) throw new Error('VX React island was updated after unmount.');
          current = { ...next } as TProps;
          root.render(node());
        },
        destroy() {
          if (!active) return;
          active = false;
          root.unmount();
        }
      });
    }
  });
}
