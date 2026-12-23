import * as React from 'react';
import { describeIconSvg } from '@vx-foundation/icons/svg';
import type { IconDefinition, IconProps } from '@vx-foundation/icons/types';

/** Props accepted by VX icons rendered through React. */
export interface VXReactIconProps extends Omit<IconProps, 'class' | 'style' | 'click'> {
  readonly className?: string;
  readonly style?: Readonly<Record<string, string | number>>;
  readonly onClick?: (event: unknown) => void;
}

export interface VXReactDynamicIconProps extends VXReactIconProps {
  /** Icon definition imported from `@vx-foundation/icons/fa`, `/heroic`, or `/lucide`. */
  readonly icon: IconDefinition;
}

export type ReactIconComponent = {
  (props?: VXReactIconProps): unknown;
  readonly definition: IconDefinition;
  readonly displayName: string;
};

/** React spells SVG attributes in camelCase, except for `aria-*` and `data-*`. */
function reactAttributeName(name: string): string {
  if (name === 'class') return 'className';
  if (name.startsWith('aria-') || name.startsWith('data-')) return name;
  return name.replace(/[-:]([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

function reactAttributes(attributes: Readonly<Record<string, string | number>>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(attributes)) output[reactAttributeName(name)] = value;
  return output;
}

/** Renders a VX icon definition as a real React `<svg>` element tree. */
export function renderVXIcon(definition: IconDefinition, props: VXReactIconProps = {}): unknown {
  const { className, style, onClick, ...iconProps } = props;
  const description = describeIconSvg(definition, { ...iconProps, ...(className ? { class: className } : {}) });
  const children: unknown[] = [];
  if (description.title) children.push(React.createElement('title', { key: 'title' }, description.title));
  description.elements.forEach((element, index) => {
    children.push(React.createElement(element.tag, { key: index, ...reactAttributes(element.attrs) }));
  });
  return React.createElement(
    'svg',
    { ...reactAttributes(description.attributes), ...(style ? { style } : {}), ...(onClick ? { onClick } : {}) },
    ...children
  );
}

/** Creates a React component bound to one VX icon definition. */
export function createReactIcon(definition: IconDefinition): ReactIconComponent {
  const component = ((props?: VXReactIconProps) => renderVXIcon(definition, props)) as ReactIconComponent;
  Object.defineProperty(component, 'definition', { value: definition, writable: false });
  Object.defineProperty(component, 'displayName', { value: `VXIcon(${definition.provider}:${definition.name})`, writable: false });
  return component;
}

/** React component that renders the definition passed through its `icon` prop. */
export function VXIcon(props: VXReactDynamicIconProps): unknown {
  const { icon, ...rest } = props;
  return renderVXIcon(icon, rest);
}
