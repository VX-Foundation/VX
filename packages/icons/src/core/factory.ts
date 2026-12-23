/**
 * @file packages/icons/src/core/factory.ts
 * Framework-neutral component factory for @vx-foundation/icons.
 */

import type { IconDefinition, IconProps } from './types.js';
import { renderSvgString } from './svg.js';

export type IconComponent = {
  (props?: IconProps): string;
  readonly definition: IconDefinition;
  readonly displayName: string;
};

export function createIcon(definition: IconDefinition): IconComponent {
  const component = ((props?: IconProps) => renderSvgString(definition, props)) as IconComponent;
  Object.defineProperty(component, 'definition', { value: definition, writable: false });
  Object.defineProperty(component, 'displayName', { value: `${definition.provider}:${definition.name}`, writable: false });
  return component;
}
