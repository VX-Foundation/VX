import pluginReact from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export interface VXReactVitePluginOptions {
  readonly include?: string | readonly string[];
  readonly exclude?: string | readonly string[];
  readonly jsxImportSource?: string;
}

/**
 * Returns the native React Vite plugin owned by @vx-foundation/react.
 * The VX bundler loads this generic toolchain entrypoint only after the
 * Official Optional Library registry has selected and security-validated the
 * single active external-framework integration.
 */
export function createReactVitePlugin(options: VXReactVitePluginOptions = {}): unknown {
  return [createOwnedDependencyResolver(), pluginReact({ ...options })];
}

function createOwnedDependencyResolver(): Readonly<{
  name: string;
  enforce: 'pre';
  resolveId(source: string): string | null;
}> {
  return Object.freeze({
    name: 'vx-react-owned-dependencies',
    enforce: 'pre' as const,
    resolveId(source: string): string | null {
      if (source !== 'react' && source !== 'react-dom' && !source.startsWith('react/') && !source.startsWith('react-dom/')) return null;
      assertSafeOwnedSpecifier(source, /^(?:react|react-dom)(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/u);
      return resolveOwnedDependency(source, '@vx-foundation/react');
    }
  });
}

function assertSafeOwnedSpecifier(source: string, pattern: RegExp): void {
  if (!pattern.test(source)) {
    throw new TypeError(`VX_EXTERNAL_DEPENDENCY_SPECIFIER_INVALID: Unsafe owned dependency specifier '${source}'.`);
  }
}

function resolveOwnedDependency(source: string, owner: string): string {
  try {
    try {
      return fileURLToPath(import.meta.resolve(source));
    } catch (cause) {
      if (cause instanceof Error && cause.message.includes('not supported')) {
        return source;
      }
      throw cause;
    }
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`VX_EXTERNAL_DEPENDENCY_RESOLUTION_FAILED: ${owner} could not resolve owned dependency '${source}'. ${detail}`);
  }
}

/** Standard VX bundler toolchain factory consumed through the adapter identity. */
export { createReactVitePlugin as createExternalFrameworkVitePlugin };
