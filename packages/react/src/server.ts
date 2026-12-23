import * as React from 'react';
import { renderToString } from 'react-dom/server';

/**
 * Renders a React component to HTML while keeping React server runtime ownership
 * inside the optional integration. VX decides whether an External boundary uses
 * this helper; the package never takes over application routing or server lifecycle.
 */
export function renderReactExternal(
  component: unknown,
  props: Readonly<Record<string, unknown>> = Object.freeze({})
): string {
  return renderToString(React.createElement(component, { ...props }));
}

/** Standard VX External Island server renderer consumed by the neutral SSR wrapper. */
export { renderReactExternal as renderExternal };
