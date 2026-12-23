/**
 * @file packages/icons/src/Icon.ts
 * Official dynamic Icon component for VX applications.
 */

import type { IconProps } from './core/types.js';
import { renderIconByName } from './core/registry.js';
import { escapeHtml } from './core/svg.js';

export interface DynamicIconProps extends IconProps {
  name: string;
}

/**
 * Universal Icon component.
 * Resolves the icon from Font Awesome, Heroicons, or Lucide and renders
 * the visual SVG with `data-icon="<name>"` and full accessibility support.
 */
export function Icon(props: DynamicIconProps): string {
  const { name, ...rest } = props;
  const svg = renderIconByName(name, rest);
  if (!svg) {
    // The placeholder keeps the requested box only for a plain CSS length; anything else would be markup in a style attribute.
    const length = props.size === undefined ? '' : String(typeof props.size === 'number' ? `${props.size}px` : props.size).trim();
    const size = /^\d+(?:\.\d+)?(?:px|rem|em|%)?$/.test(length) ? `width:${/\d$/.test(length) ? `${length}px` : length};height:${/\d$/.test(length) ? `${length}px` : length};` : '';
    return `<span class="vx-icon vx-icon-missing" data-icon="${escapeHtml(name)}" style="display:inline-block;${size}"></span>`;
  }
  return svg;
}
