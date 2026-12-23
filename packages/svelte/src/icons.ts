import { renderSvgString } from '@vx-foundation/icons/svg';
import type { IconDefinition, IconProps } from '@vx-foundation/icons/types';
import type { SvelteActionReturn } from './primitives.js';

/** Options of the `use:vxIcon` action: the icon definition plus its visual props. */
export interface VXSvelteIconOptions extends Omit<IconProps, 'click'> {
  /** Icon definition imported from `@vx-foundation/icons/fa`, `/heroic`, or `/lucide`. */
  readonly icon: IconDefinition;
}

/** Returns the icon markup for `{@html renderVXIcon(icon, props)}` in a Svelte template. */
export function renderVXIcon(definition: IconDefinition, props: Omit<IconProps, 'click'> = {}): string {
  return renderSvgString(definition, props);
}

function paint(node: Element, options: VXSvelteIconOptions): void {
  const { icon, ...props } = options;
  node.innerHTML = renderSvgString(icon, props);
}

/** Svelte `use:vxIcon` action: renders a VX icon inside the host element and keeps it in sync. */
export function vxIcon(node: Element, initialOptions: VXSvelteIconOptions): SvelteActionReturn<VXSvelteIconOptions> {
  paint(node, initialOptions);
  return {
    update(nextOptions: VXSvelteIconOptions) {
      paint(node, nextOptions);
    },
    destroy() {
      node.replaceChildren();
    }
  };
}
