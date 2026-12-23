import { render } from 'svelte/server';

/** Renders a Svelte component while keeping server-runtime ownership in the optional integration. */
export function renderSvelteExternal(component: unknown, props: Readonly<Record<string, unknown>> = Object.freeze({})): string {
  return render(component as never, { props: { ...props } } as never).body;
}

/** Standard VX External Island server renderer consumed by the neutral SSR wrapper. */
export { renderSvelteExternal as renderExternal };
