declare module '@vitejs/plugin-vue' {
  const pluginVue: (options?: Record<string, unknown>) => unknown;
  export default pluginVue;
}

declare module 'vue/compiler-sfc' {
  export interface SFCBlock { content: string; lang?: string; scoped?: boolean; }
  export interface SFCDescriptor {
    script: SFCBlock | null;
    scriptSetup: SFCBlock | null;
    template: SFCBlock | null;
    styles: SFCBlock[];
    customBlocks: SFCBlock[];
  }
  export function parse(source: string, options?: Record<string, unknown>): { descriptor: SFCDescriptor; errors: unknown[] };
  export function compileScript(descriptor: SFCDescriptor, options: Record<string, unknown>): { content: string; map?: unknown; bindings?: Record<string, unknown> };
  export function compileTemplate(options: Record<string, unknown>): { code: string; map?: unknown; errors?: unknown[]; tips?: unknown[] };
  export function rewriteDefault(input: string, as: string, parserPlugins?: readonly unknown[]): string;
}

declare module 'vue' {
  export interface App<ElementType = Element> {
    mount(container: ElementType | string, isHydrate?: boolean): unknown;
    unmount(): void;
  }
  export function reactive<T extends object>(value: T): T;
  export function createApp(component: unknown, props?: Record<string, unknown>): App;
  export function createSSRApp(component: unknown, props?: Record<string, unknown>): App;
  export function defineComponent<T extends Record<string, unknown>>(options: T): T;
  export function h(tag: unknown, props?: Record<string, unknown>, children?: unknown): unknown;
}

declare module 'vue/server-renderer' {
  export function renderToString(input: unknown): Promise<string>;
}
