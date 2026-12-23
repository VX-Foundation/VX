import { svelte } from '@sveltejs/vite-plugin-svelte';
import { dirname, resolve as resolvePath } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface VXSvelteVitePluginOptions { readonly compilerOptions?: Readonly<Record<string, unknown>>; readonly emitCss?: boolean; readonly hot?: boolean; }
/** Returns the native Svelte Vite plugin owned by @vx-foundation/svelte. */
export function createSvelteVitePlugin(options: VXSvelteVitePluginOptions = {}): unknown {
  return [createOwnedDependencyResolver(), svelte({ ...options } as never)];
}

function createOwnedDependencyResolver(): Readonly<{
  name: string;
  enforce: 'pre';
  resolveId(source: string): string | null;
}> {
  return Object.freeze({
    name: 'vx-svelte-owned-dependencies',
    enforce: 'pre' as const,
    resolveId(source: string, _importer?: string, options?: Readonly<{ ssr?: boolean }>): string | null {
      if (source !== 'svelte' && !source.startsWith('svelte/')) return null;
      assertSafeOwnedSpecifier(source, /^svelte(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/u);
      const resolved = resolveOwnedDependency(source, '@vx-foundation/svelte');
      if (source === 'svelte' && options?.ssr !== true) return resolvePath(dirname(resolved), 'index-client.js');
      return resolved;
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
export { createSvelteVitePlugin as createExternalFrameworkVitePlugin };
