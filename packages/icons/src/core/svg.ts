/**
 * @file packages/icons/src/core/svg.ts
 * Deterministic SVG emission for @vx-foundation/icons.
 */

import type { IconDefinition, IconProps, IconPathElement } from './types.js';

export function normalizeSize(size: string | number | undefined, defaultSize = '24px'): string {
  if (size === undefined || size === null || size === '') return defaultSize;
  if (typeof size === 'number') return `${size}px`;
  return size;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderElement(el: IconPathElement): string {
  const attrs = Object.entries(el.attrs)
    .map(([key, value]) => ` ${escapeHtml(key)}="${escapeHtml(String(value))}"`)
    .join('');
  return `<${el.tag}${attrs} />`;
}

export interface IconSvgDescription {
  /** Attributes of the root `<svg>`, in emission order. */
  readonly attributes: Readonly<Record<string, string>>;
  /** Accessible title, present only for non-decorative icons that declare one. */
  readonly title?: string;
  readonly elements: readonly IconPathElement[];
}

/**
 * Resolves an icon and its props to plain data. `renderSvgString` serializes it; framework
 * integrations turn it into their own element trees, so the markup stays identical everywhere.
 */
export function describeIconSvg(definition: IconDefinition, props: IconProps = {}): IconSvgDescription {
  const size = normalizeSize(props.size);
  const color = props.color ?? 'currentColor';
  const isDecorative = props.decorative ?? true;
  const isStroke = definition.stroke ?? false;
  const strokeWidth = props.strokeWidth ?? definition.defaultStrokeWidth ?? (isStroke ? 1.5 : undefined);
  const baseClass = `vx-icon vx-icon-${definition.provider}-${definition.name}`;

  const attributes: Record<string, string> = {
    xmlns: 'http://www.w3.org/2000/svg',
    width: size,
    height: size,
    viewBox: definition.viewBox,
    class: props.class ? `${baseClass} ${props.class}` : baseClass,
    'data-icon': definition.name
  };
  if (isDecorative) {
    attributes['aria-hidden'] = 'true';
    attributes['focusable'] = 'false';
  } else {
    attributes['role'] = 'img';
    attributes['aria-label'] = props.title ?? definition.name;
  }
  if (isStroke) {
    attributes['fill'] = 'none';
    attributes['stroke'] = color;
    if (strokeWidth !== undefined) attributes['stroke-width'] = String(strokeWidth);
    attributes['stroke-linecap'] = 'round';
    attributes['stroke-linejoin'] = 'round';
  } else {
    attributes['fill'] = color;
  }

  return {
    attributes,
    ...(!isDecorative && props.title ? { title: props.title } : {}),
    elements: definition.elements
  };
}

export function renderSvgString(definition: IconDefinition, props: IconProps = {}): string {
  const description = describeIconSvg(definition, props);
  const attributes = Object.entries(description.attributes)
    .map(([key, value]) => ` ${key}="${escapeHtml(value)}"`)
    .join('');
  const titleNode = description.title ? `<title>${escapeHtml(description.title)}</title>` : '';
  const children = description.elements.map(renderElement).join('');
  return `<svg${attributes}>${titleNode}${children}</svg>`;
}
