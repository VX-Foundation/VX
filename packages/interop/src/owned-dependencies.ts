/**
 * Dependencies an Official Optional Library installs for itself and a VX project does not list.
 *
 * A project that adds an external framework through VX installs the integration package, and the
 * framework comes with it: the project has no copy of its own. Every import of the framework,
 * from the pages and from the integration's own runtime, must therefore reach the copy the
 * integration installed, and the bundler must never look for it from the project's root.
 */

export interface OwnedDependencyOptions {
  /** Name of the bundler plugin. */
  readonly name: string;
  /** The integration package that installed the dependencies. */
  readonly owner: string;
  /** The packages it owns: an import of one of them, or of a path inside it, is resolved here. */
  readonly packages: readonly string[];
  /** What the browser imports: announced to the development server so it prepares them before the first page. */
  readonly browserEntries: readonly string[];
  /** A file of the integration package: resolution starts where the dependencies are installed. */
  readonly importer: string;
  /** Resolves a specifier to a file from the integration package, as the server runtime would load it. */
  resolve(this: void, specifier: string): string;
  /** The file a built site gives the browser when it is not the one the server loads. */
  browserFile?(this: void, specifier: string, resolved: string): string;
}

interface ResolveContext {
  resolve(source: string, importer?: string, options?: Record<string, unknown>): Promise<{ id: string } | null>;
}

export interface OwnedDependencyResolver {
  readonly name: string;
  readonly enforce: 'pre';
  config(config: unknown, environment: { command: string }): Record<string, unknown> | undefined;
  resolveId(this: unknown, source: string, importer?: string, options?: { ssr?: boolean }): Promise<string | { id: string } | null>;
}

const SAFE_SUBPATH = /^(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/u;

/**
 * In the development server the browser cannot always be handed the files as they are installed:
 * a package published as CommonJS, or one whose entry for Node re-exports CommonJS, does not load
 * in a browser, and the page stays blank. There the development server prepares the dependency
 * itself, as it does for any other, so the entries are announced to it and each import is resolved
 * by it from the integration package. The pages and the integration's runtime then share one
 * prepared copy. A build and a server render keep the installed files: the bundler converts them.
 */
export function createOwnedDependencyResolver(options: OwnedDependencyOptions): OwnedDependencyResolver {
  let serving = false;
  const owns = (source: string): string | undefined => options.packages.find((name) => source === name || source.startsWith(`${name}/`));
  return Object.freeze({
    name: options.name,
    enforce: 'pre' as const,
    config(_config: unknown, environment: { command: string }): Record<string, unknown> | undefined {
      serving = environment.command === 'serve';
      return serving ? { optimizeDeps: { include: options.browserEntries.map((entry) => `${options.owner} > ${entry}`) } } : undefined;
    },
    async resolveId(this: unknown, source: string, _importer?: string, resolveOptions?: { ssr?: boolean }): Promise<string | { id: string } | null> {
      const owned = owns(source);
      if (owned === undefined) return null;
      if (!SAFE_SUBPATH.test(source.slice(owned.length))) {
        throw new TypeError(`VX_EXTERNAL_DEPENDENCY_SPECIFIER_INVALID: Unsafe owned dependency specifier '${source}'.`);
      }
      const browser = resolveOptions?.ssr !== true;
      const context = this as Partial<ResolveContext> | undefined;
      if (serving && browser && typeof context?.resolve === 'function') {
        const prepared = await context.resolve(source, options.importer, { ...resolveOptions, skipSelf: true });
        if (prepared) return prepared;
      }
      let resolved: string;
      try {
        resolved = options.resolve(source);
      } catch (cause) {
        // A module runner that cannot resolve for itself leaves the specifier to whoever loads it.
        if (cause instanceof Error && cause.message.includes('not supported')) return source;
        const detail = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`VX_EXTERNAL_DEPENDENCY_RESOLUTION_FAILED: ${options.owner} could not resolve owned dependency '${source}'. ${detail}`);
      }
      return browser && options.browserFile ? options.browserFile(source, resolved) : resolved;
    }
  });
}

/**
 * The plugin of an external framework usually asks the bundler to find the framework from the
 * project's root, once to keep a single copy (`resolve.dedupe`) and once to prepare it for the
 * browser (`optimizeDeps.include`). In a VX project the framework is not installed there, so both
 * requests fail. The owned-dependency resolver already gives every import the one installed copy
 * and announces it for preparation, so the two settings are left out of what the plugin configures.
 */
export function withoutRootResolution(plugins: unknown): unknown {
  if (Array.isArray(plugins)) return plugins.map(withoutRootResolution);
  if (!plugins || typeof plugins !== 'object') return plugins;
  const plugin = plugins as { config?: unknown };
  const configure = typeof plugin.config === 'function' ? plugin.config as (...args: unknown[]) => unknown : undefined;
  if (!configure) return plugins;
  return {
    ...plugin,
    async config(this: unknown, ...args: unknown[]): Promise<unknown> {
      const result = await configure.apply(this, args);
      if (!result || typeof result !== 'object') return result;
      const settings = { ...(result as Record<string, unknown>) };
      if (settings['resolve'] && typeof settings['resolve'] === 'object') {
        const { dedupe: _dedupe, ...resolve } = settings['resolve'] as Record<string, unknown>;
        settings['resolve'] = resolve;
      }
      if (settings['optimizeDeps'] && typeof settings['optimizeDeps'] === 'object') {
        const { include: _include, ...optimizeDeps } = settings['optimizeDeps'] as Record<string, unknown>;
        settings['optimizeDeps'] = optimizeDeps;
      }
      return settings;
    }
  };
}
