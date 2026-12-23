import { createSSRApp } from 'vue';
import { renderToString } from 'vue/server-renderer';

/** Renders a Vue component while keeping server-runtime ownership in the optional integration. */
export async function renderVueExternal(
  component: unknown,
  props: Readonly<Record<string, unknown>> = Object.freeze({})
): Promise<string> {
  const app = createSSRApp(component as never, { ...props });
  return renderToString(app);
}

/** Standard VX External Island server renderer consumed by the neutral SSR wrapper. */
export { renderVueExternal as renderExternal };
