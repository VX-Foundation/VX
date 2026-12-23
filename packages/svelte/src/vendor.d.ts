declare module '@sveltejs/vite-plugin-svelte' {
  export function svelte(options?: unknown): unknown;
}

declare module 'svelte' {
  export function mount(component: unknown, options: { target: Element; props?: Record<string, unknown> }): unknown;
  export function hydrate(component: unknown, options: { target: Element; props?: Record<string, unknown> }): unknown;
  export function unmount(instance: unknown, options?: { outro?: boolean }): void | Promise<void>;
}

declare module 'svelte/server' {
  export function render(component: unknown, options?: { props?: Record<string, unknown> }): { body: string; head: string };
}

declare module 'svelte/compiler' {
  export interface Warning {
    code?: string;
    message: string;
    start?: { line: number; column: number };
  }
  export interface SourceMapLike { toString?(): string; toJSON?(): unknown; }
  export interface CompileResult {
    js: { code: string; map?: unknown };
    css?: { code: string; map?: unknown } | null;
    warnings?: Warning[];
  }
  export function compile(source: string, options?: Record<string, unknown>): CompileResult;
}
