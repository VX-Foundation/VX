import pluginVue from '@vitejs/plugin-vue';
import { fileURLToPath } from 'node:url';

export interface VXVueVitePluginOptions {
  readonly include?: string | readonly RegExp[] | RegExp;
  readonly exclude?: string | readonly RegExp[] | RegExp;
  readonly isProduction?: boolean;
}

/** Returns the native Vue SFC Vite plugin owned by @vx-foundation/vue. */
export function createVueVitePlugin(options: VXVueVitePluginOptions = {}): unknown {
  return [createOwnedDependencyResolver(), pluginVue({ ...options })];
}

function createOwnedDependencyResolver(): Readonly<{
  name: string;
  enforce: 'pre';
  resolveId(source: string): string | null;
}> {
  return Object.freeze({
    name: 'vx-vue-owned-dependencies',
    enforce: 'pre' as const,
    resolveId(source: string): string | null {
      if (source !== 'vue' && !source.startsWith('vue/')) return null;
      assertSafeOwnedSpecifier(source, /^vue(?:\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/u);
      return resolveOwnedDependency(source, '@vx-foundation/vue');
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
export { createVueVitePlugin as createExternalFrameworkVitePlugin };
