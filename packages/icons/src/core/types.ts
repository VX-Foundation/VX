/**
 * @file packages/icons/src/core/types.ts
 * Core types and contracts for @vx-foundation/icons.
 */

export type IconVariant = 'solid' | 'regular' | 'brands' | 'outline' | 'micro';

export interface IconProps {
  /**
   * Width and height dimension (e.g. "24px", "1.5rem", 20).
   * @default "24px"
   */
  size?: string | number;

  /**
   * Color applied to stroke or fill.
   * @default "currentColor"
   */
  color?: string;

  /**
   * Stroke width for outline/line-based icons.
   * @default 2
   */
  strokeWidth?: number;

  /**
   * Icon variant (solid, outline, brands, etc.).
   */
  variant?: IconVariant;

  /**
   * If true, applies aria-hidden="true" for accessibility.
   * @default true
   */
  decorative?: boolean;

  /**
   * Accessible text title emitted when decorative is false.
   */
  title?: string;

  /**
   * Additional CSS classes.
   */
  class?: string;

  /**
   * Inline style string or record.
   */
  style?: string | Record<string, string | number>;

  /**
   * Click event handler.
   */
  click?: () => void;
}

export interface IconPathElement {
  readonly tag: string;
  readonly attrs: Readonly<Record<string, string | number>>;
}

export interface IconDefinition {
  readonly name: string;
  readonly provider: 'fa' | 'heroic' | 'lucide';
  readonly viewBox: string;
  readonly elements: readonly IconPathElement[];
  readonly stroke?: boolean;
  readonly defaultStrokeWidth?: number;
}
