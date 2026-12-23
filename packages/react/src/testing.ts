export interface ReactRootLike {
  render(node: unknown): void;
  unmount(): void;
}

export interface ReactClientRuntime {
  createRoot(target: Element): ReactRootLike;
  hydrateRoot?(target: Element, node: unknown): ReactRootLike;
}

export interface ReactRuntime {
  createElement(component: unknown, props: Record<string, unknown>): unknown;
}

export interface ReactIslandMountOptions {
  hydrate?: boolean;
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
      const root = canHydrate
        ? options.client.hydrateRoot!(target, node())
        : options.client.createRoot(target);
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
