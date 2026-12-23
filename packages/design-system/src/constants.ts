import type { DesignTokenKind } from '@vx-foundation/types';

export const DESIGN_SYSTEM_SCHEMA = 'https://vx.veellv.tech/schemas/design-system/v1' as const;
export const DESIGN_SYSTEM_SCHEMA_VERSION = 1 as const;

export const DESIGN_SYSTEM_LIMITS = Object.freeze({
  tokens: 4096,
  aliases: 4096,
  themes: 64,
  variantAxes: 32,
  variantOptionsPerAxis: 64,
  components: 1024,
  assets: 2048,
  roles: 1024,
  breakpoints: 128,
  componentFields: 256,
  stringLength: 16384
});

export const DESIGN_TOKEN_KINDS: readonly DesignTokenKind[] = Object.freeze([
  'color', 'dimension', 'number', 'font-family', 'font-size', 'font-weight', 'line-height',
  'letter-spacing', 'duration', 'easing', 'shadow', 'radius', 'border-width', 'opacity',
  'z-index', 'breakpoint', 'string'
]);

export const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
