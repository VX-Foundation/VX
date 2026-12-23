declare module 'react' {
  export function createElement(component: unknown, props: Record<string, unknown>, ...children: unknown[]): unknown;
}

declare module 'react-dom/client' {
  export interface Root {
    render(node: unknown): void;
    unmount(): void;
  }
  export function createRoot(target: Element): Root;
  export function hydrateRoot(target: Element, node: unknown): Root;
}

declare module 'react-dom/server' {
  export function renderToString(node: unknown): string;
}

declare module '@vitejs/plugin-react' {
  const pluginReact: (options?: Readonly<Record<string, unknown>>) => unknown;
  export default pluginReact;
}
