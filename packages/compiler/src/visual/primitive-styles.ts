import type { VisualResolvedNode } from '@vx-foundation/types';

/**
 * Zero-specificity (`:where([data-vx-widget="..."])`) base styles for atomic
 * VX primitive widgets plus shared animations/utilities.
 *
 * Rules:
 * - Never use `background` shorthand / `background-image` on `Button` so user
 *   `surface:` (`background-color`) always overrides the default cleanly.
 * - Never gate dark mode on `@media (prefers-color-scheme: dark)` so OS dark
 *   mode never breaks light-themed pages; dark mode activates only under
 *   explicit `[data-vx-mode="dark"]`.
 */
/** Label, helper and error texts added next to Input, TextArea and Select: shipped with each of the three. */
const FIELD_META_STYLES: readonly string[] = [
  ':where(.vx-field-label) { display: block; font-size: 0.875rem; font-weight: 500; color: var(--vx-tone-strong, #0f172a); margin-bottom: 0.375rem; }',
  ':where(.vx-field-helper) { display: block; font-size: 0.8125rem; color: var(--vx-tone-muted, #64748b); margin-top: 0.25rem; }',
  ':where(.vx-field-error) { display: block; font-size: 0.8125rem; font-weight: 500; color: #dc2626; margin-top: 0.25rem; }'
];

const PRIMITIVE_WIDGET_STYLES: Readonly<Record<string, string>> = {
  Button: [
    ':where([data-vx-widget="Button"]) { display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; box-sizing: border-box; font-family: inherit; font-size: 0.875rem; font-weight: 600; line-height: 1.25; padding: 0.5625rem 1.0625rem; border-radius: 0.5rem; border: 1px solid transparent; background-color: #2563eb; color: #ffffff; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.12); cursor: pointer; user-select: none; text-decoration: none; transition: background-color 160ms ease, border-color 160ms ease, box-shadow 160ms ease, transform 120ms ease, opacity 160ms ease; }',
    ':where([data-vx-widget="Button"]:hover:not(:disabled)) { background-color: #1d4ed8; box-shadow: 0 4px 12px rgba(37, 99, 235, 0.24); }',
    ':where([data-vx-widget="Button"]:active:not(:disabled)) { transform: scale(0.985); }',
    ':where([data-vx-widget="Button"]:focus-visible) { outline: 2px solid var(--vx-focus, #3b82f6); outline-offset: 2px; }',
    ':where([data-vx-widget="Button"]:disabled, [data-vx-widget="Button"][aria-disabled="true"]) { opacity: 0.5; cursor: not-allowed; pointer-events: none; }',
    ':where([data-vx-widget="Button"][variant="secondary"]) { background-color: #f8fafc; color: #0f172a; border-color: #cbd5e1; box-shadow: 0 1px 2px rgba(15, 23, 42, 0.06); }',
    ':where([data-vx-widget="Button"][variant="secondary"]:hover:not(:disabled)) { background-color: #f1f5f9; border-color: #94a3b8; }',
    ':where([data-vx-widget="Button"][variant="outline"]) { background-color: transparent; color: #0f172a; border-color: #cbd5e1; box-shadow: none; }',
    ':where([data-vx-widget="Button"][variant="outline"]:hover:not(:disabled)) { background-color: rgba(15, 23, 42, 0.04); border-color: #94a3b8; }',
    ':where([data-vx-widget="Button"][variant="ghost"]) { background-color: transparent; color: #334155; border-color: transparent; box-shadow: none; }',
    ':where([data-vx-widget="Button"][variant="ghost"]:hover:not(:disabled)) { background-color: rgba(15, 23, 42, 0.06); color: #0f172a; }',
    ':where([data-vx-widget="Button"][variant="danger"]) { background-color: #dc2626; color: #ffffff; border-color: transparent; }',
    ':where([data-vx-widget="Button"][variant="danger"]:hover:not(:disabled)) { background-color: #b91c1c; box-shadow: 0 4px 12px rgba(220, 38, 38, 0.24); }',
    ':where([data-vx-widget="Button"][size="small"]) { padding: 0.375rem 0.75rem; font-size: 0.8125rem; }',
    ':where([data-vx-widget="Button"][size="large"]) { padding: 0.75rem 1.375rem; font-size: 0.9375rem; }',
    ':where([data-vx-widget="Button"][full-width], [data-vx-widget="Button"][full-width="true"], [data-vx-widget="Button"][fullwidth="true"]) { width: 100%; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="Button"][variant="secondary"]) { background-color: #1e293b; color: #f8fafc; border-color: #334155; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="Button"][variant="outline"]) { color: #f8fafc; border-color: #334155; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="Button"][variant="ghost"]) { color: #cbd5e1; }',
    '@keyframes vx-button-busy { to { transform: rotate(360deg); } }',
    ':where([data-vx-widget="Button"][aria-busy="true"]) { cursor: progress; pointer-events: none; opacity: 0.8; }',
    ':where([data-vx-widget="Button"][aria-busy="true"])::before { content: ""; width: 0.875em; height: 0.875em; flex-shrink: 0; border-radius: 9999px; border: 2px solid currentColor; border-right-color: transparent; animation: vx-button-busy 0.7s linear infinite; }',
    '@media (prefers-reduced-motion: reduce) { :where([data-vx-widget="Button"][aria-busy="true"])::before { animation-duration: 2.4s; } }'
  ].join('\n'),

  Input: [
    ':where([data-vx-widget="Input"]) { display: block; width: 100%; box-sizing: border-box; font-family: inherit; font-size: 0.9375rem; line-height: 1.45; color: var(--vx-tone-strong, #0f172a); background-color: var(--vx-surface-input, #ffffff); border: 1px solid var(--vx-border-input, #cbd5e1); border-radius: 0.5rem; padding: 0.5625rem 0.8125rem; box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.04); transition: border-color 160ms ease, box-shadow 160ms ease, background-color 160ms ease; }',
    ':where([data-vx-widget="Input"])::placeholder { color: var(--vx-tone-muted, #94a3b8); }',
    ':where([data-vx-widget="Input"]:hover:not(:disabled)) { border-color: #94a3b8; }',
    ':where([data-vx-widget="Input"]:focus) { outline: none; border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16); }',
    ':where([data-vx-widget="Input"][aria-invalid="true"], [data-vx-widget="Input"]:user-invalid) { border-color: #dc2626; box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.14); }',
    ':where([data-vx-widget="Input"]:disabled) { opacity: 0.55; cursor: not-allowed; background-color: #f1f5f9; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="Input"]) { color: #f8fafc; background-color: #0f172a; border-color: #334155; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="Input"]:disabled) { background-color: #1e293b; }',
    ...FIELD_META_STYLES
  ].join('\n'),

  TextArea: [
    ':where([data-vx-widget="TextArea"]) { display: block; width: 100%; min-height: 5.5rem; box-sizing: border-box; font-family: inherit; font-size: 0.9375rem; line-height: 1.5; color: var(--vx-tone-strong, #0f172a); background-color: var(--vx-surface-input, #ffffff); border: 1px solid var(--vx-border-input, #cbd5e1); border-radius: 0.5rem; padding: 0.625rem 0.8125rem; resize: vertical; box-shadow: inset 0 1px 2px rgba(15, 23, 42, 0.04); transition: border-color 160ms ease, box-shadow 160ms ease; }',
    ':where([data-vx-widget="TextArea"])::placeholder { color: var(--vx-tone-muted, #94a3b8); }',
    ':where([data-vx-widget="TextArea"]:hover:not(:disabled)) { border-color: #94a3b8; }',
    ':where([data-vx-widget="TextArea"]:focus) { outline: none; border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16); }',
    ':where([data-vx-widget="TextArea"][aria-invalid="true"]) { border-color: #dc2626; box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.14); }',
    ':where([data-vx-widget="TextArea"]:disabled) { opacity: 0.55; cursor: not-allowed; background-color: #f1f5f9; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="TextArea"]) { color: #f8fafc; background-color: #0f172a; border-color: #334155; }',
    ...FIELD_META_STYLES
  ].join('\n'),

  Select: [
    ':where([data-vx-widget="Select"]) { display: block; width: 100%; box-sizing: border-box; font-family: inherit; font-size: 0.9375rem; line-height: 1.45; color: var(--vx-tone-strong, #0f172a); background-color: var(--vx-surface-input, #ffffff); border: 1px solid var(--vx-border-input, #cbd5e1); border-radius: 0.5rem; padding: 0.5625rem 2.25rem 0.5625rem 0.8125rem; cursor: pointer; }',
    ...FIELD_META_STYLES
  ].join('\n'),

  Link: [
    ':where([data-vx-widget="Link"]) { color: var(--vx-tone-link, #2563eb); text-decoration: none; font-weight: 500; text-underline-offset: 0.2em; transition: color 150ms ease; }',
    ':where([data-vx-widget="Link"]:hover) { color: #1d4ed8; text-decoration: underline; }',
    ':where([data-vx-widget="Link"]:focus-visible) { outline: 2px solid var(--vx-focus, #3b82f6); outline-offset: 2px; border-radius: 0.25rem; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="Link"]) { color: #60a5fa; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="Link"]:hover) { color: #93c5fd; }',
    ':where([data-vx-widget="Link"][underline="always"]) { text-decoration: underline; }',
    ':where([data-vx-widget="Link"][underline="none"], [data-vx-widget="Link"][underline="none"]:hover) { text-decoration: none; }'
  ].join('\n'),

  Form: ':where([data-vx-widget="Form"]) { display: flex; flex-direction: column; gap: 1rem; box-sizing: border-box; }',

  FieldGroup: [
    ':where([data-vx-widget="FieldGroup"]) { display: flex; flex-direction: column; gap: 0.75rem; box-sizing: border-box; margin: 0; padding: 1rem 1.25rem; border: 1px solid var(--vx-border-subtle, #e2e8f0); border-radius: 0.75rem; background-color: var(--vx-surface-raised, #ffffff); }',
    ':where([data-vx-mode="dark"] [data-vx-widget="FieldGroup"]) { border-color: #334155; background-color: #0f172a; }',
    ':where(.vx-fieldgroup-legend) { padding: 0 0.375rem; font-size: 0.875rem; font-weight: 600; color: var(--vx-tone-strong, #0f172a); }',
    ':where(.vx-fieldgroup-description) { margin: 0; font-size: 0.8125rem; color: var(--vx-tone-muted, #64748b); }',
    ':where([data-vx-widget="FieldGroup"][required] > .vx-fieldgroup-legend)::after { content: " *"; color: #dc2626; }',
    ':where([data-vx-mode="dark"] .vx-fieldgroup-legend) { color: #f8fafc; }'
  ].join('\n'),

  FieldError: [
    ':where([data-vx-widget="FieldError"]) { display: block; font-size: 0.8125rem; font-weight: 500; line-height: 1.4; color: #dc2626; margin-top: 0.25rem; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="FieldError"]) { color: #f87171; }',
    ':where([data-vx-widget="FieldError"][hidden]) { display: none; }'
  ].join('\n'),

  FormError: [
    ':where([data-vx-widget="FormError"]) { display: flex; align-items: center; gap: 0.5rem; box-sizing: border-box; padding: 0.75rem 1rem; border-radius: 0.5rem; font-size: 0.875rem; font-weight: 500; color: #b91c1c; background-color: #fef2f2; border: 1px solid #fecaca; }',
    ':where([data-vx-mode="dark"] [data-vx-widget="FormError"]) { color: #fca5a5; background-color: rgba(127, 29, 29, 0.35); border-color: rgba(248, 113, 113, 0.35); }',
    ':where([data-vx-widget="FormError"][hidden]) { display: none; }'
  ].join('\n'),

  ErrorSummary: [
    ':where([data-vx-widget="ErrorSummary"] > .vx-error-summary-title) { margin: 0; font-weight: 600; }',
    ':where([data-vx-widget="ErrorSummary"] ul) { margin: 0; padding-left: 1.125rem; }',
    ':where([data-vx-widget="ErrorSummary"] a) { color: inherit; text-decoration: underline; }',
    ':where([data-vx-widget="ErrorSummary"]) { display: flex; flex-direction: column; gap: 0.5rem; box-sizing: border-box; padding: 1rem 1.25rem; border-radius: 0.75rem; font-size: 0.875rem; color: #991b1b; background-color: #fef2f2; border: 1px solid #fca5a5; box-shadow: 0 2px 8px rgba(220, 38, 38, 0.08); }',
    ':where([data-vx-mode="dark"] [data-vx-widget="ErrorSummary"]) { color: #fecaca; background-color: rgba(127, 29, 29, 0.4); border-color: rgba(248, 113, 113, 0.4); }',
    ':where([data-vx-widget="ErrorSummary"][hidden]) { display: none; }'
  ].join('\n'),

  Title: [
    ':where([data-vx-widget="Title"]) { margin: 0; font-weight: 700; letter-spacing: -0.025em; line-height: 1.2; color: var(--vx-tone-strong, #0f172a); }',
    ':where([data-vx-mode="dark"] [data-vx-widget="Title"]) { color: #f8fafc; }'
  ].join('\n'),

  Text: ':where([data-vx-widget="Text"]) { line-height: 1.5; }',

  List: ':where([data-vx-widget="List"]) { display: flex; flex-direction: column; gap: 0.375rem; margin: 0; padding: 0; list-style: none; }',

  ScrollView: ':where([data-vx-widget="ScrollView"]) { overflow: auto; box-sizing: border-box; scrollbar-width: thin; scrollbar-color: rgba(100, 116, 139, 0.45) transparent; }',

  Image: ':where([data-vx-widget="Image"]) { display: block; max-width: 100%; height: auto; border-radius: 0.5rem; }',

  Video: ':where([data-vx-widget="Video"]) { display: block; max-width: 100%; border-radius: 0.75rem; background-color: #090d16; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.14); }',

  Audio: ':where([data-vx-widget="Audio"]) { display: block; width: 100%; border-radius: 9999px; }',

  Canvas: ':where([data-vx-widget="Canvas"]) { display: block; max-width: 100%; border-radius: 0.5rem; }',

  IFrame: [
    ':where([data-vx-widget="IFrame"]) { display: block; width: 100%; box-sizing: border-box; border: 1px solid var(--vx-border-subtle, #e2e8f0); border-radius: 0.75rem; background-color: var(--vx-surface-raised, #ffffff); }',
    ':where([data-vx-mode="dark"] [data-vx-widget="IFrame"]) { border-color: #334155; background-color: #0f172a; }'
  ].join('\n'),

  View: ':where([data-vx-widget="View"]) { box-sizing: border-box; }',

  External: ':where([data-vx-widget="External"]) { display: block; box-sizing: border-box; }'
};

/**
 * Companion styles emitted when specific composite widgets are present:
 * - Spinner / Skeleton keyframe animations
 * - Breadcrumb item separator
 * - VirtualList native content-visibility optimization
 */
const COMPOSITE_COMPANION_STYLES: Readonly<Record<string, string>> = {
  Spinner: [
    '@keyframes vx-spin { to { transform: rotate(360deg); } }',
    '@media (prefers-reduced-motion: reduce) { :where([role="status"][data-size]) { animation-duration: 2.5s !important; } }'
  ].join('\n'),
  ProgressBar: [
    '@keyframes vx-progress-indeterminate { from { margin-left: -40%; } to { margin-left: 100%; } }',
    ':where([data-variant="indeterminate"] > [role="progressbar"]) { overflow: hidden; }',
    ':where([data-variant="indeterminate"] > [role="progressbar"] > *) { animation: vx-progress-indeterminate 1.4s ease-in-out infinite; }',
    '@media (prefers-reduced-motion: reduce) { :where([data-variant="indeterminate"] > [role="progressbar"] > *) { animation-duration: 4s; } }'
  ].join('\n'),
  Popover: [
    ':where([data-placement] > [data-vx-widget="Popover"]) { position: absolute; top: calc(100% + 6px); left: 0; min-width: max-content; }',
    ':where([data-placement="bottom-end"] > [data-vx-widget="Popover"]) { left: auto; right: 0; }',
    ':where([data-placement="bottom"] > [data-vx-widget="Popover"]) { left: 50%; transform: translateX(-50%); }',
    ':where([data-placement^="top"] > [data-vx-widget="Popover"]) { top: auto; bottom: calc(100% + 6px); }',
    ':where([data-placement="top-end"] > [data-vx-widget="Popover"]) { left: auto; right: 0; }',
    ':where([data-placement="top"] > [data-vx-widget="Popover"]) { left: 50%; transform: translateX(-50%); }',
    ':where([data-placement="right"] > [data-vx-widget="Popover"]) { top: 0; left: calc(100% + 6px); }',
    ':where([data-placement="left"] > [data-vx-widget="Popover"]) { top: 0; left: auto; right: calc(100% + 6px); }'
  ].join('\n'),
  Slider: [
    ':where([data-orientation]:has(input[type="range"]:focus-visible)) { outline: 2px solid #2563eb; outline-offset: 6px; border-radius: 9999px; }',
    // The native control is what the pointer and the keyboard move: upright, its low end at the bottom.
    ':where([data-orientation="vertical"] > * > input[type="range"]) { writing-mode: vertical-lr; direction: rtl; }'
  ].join('\n'),
  Skeleton: '@keyframes vx-pulse { 0%, 100% { opacity: 0.45; } 50% { opacity: 0.9; } }',
  Tooltip: [
    '@keyframes vx-tooltip-top { from { opacity: 0; transform: translate(-50%, 4px); } to { opacity: 1; transform: translate(-50%, 0); } }',
    '@keyframes vx-tooltip-bottom { from { opacity: 0; transform: translate(-50%, -4px); } to { opacity: 1; transform: translate(-50%, 0); } }',
    '@keyframes vx-tooltip-left { from { opacity: 0; transform: translate(4px, -50%); } to { opacity: 1; transform: translate(0, -50%); } }',
    '@keyframes vx-tooltip-right { from { opacity: 0; transform: translate(-4px, -50%); } to { opacity: 1; transform: translate(0, -50%); } }',
    ':where([data-position] > [role="tooltip"])::after { content: ""; position: absolute; width: 0; height: 0; border: 5px solid transparent; }',
    ':where([data-position="top"] > [role="tooltip"]) { bottom: calc(100% + 8px); left: 50%; transform: translateX(-50%); animation: vx-tooltip-top 150ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }',
    ':where([data-position="top"] > [role="tooltip"])::after { top: 100%; left: 50%; margin-left: -5px; border-top-color: #0f172a; border-bottom: 0; }',
    ':where([data-position="bottom"] > [role="tooltip"]) { top: calc(100% + 8px); left: 50%; transform: translateX(-50%); animation: vx-tooltip-bottom 150ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }',
    ':where([data-position="bottom"] > [role="tooltip"])::after { bottom: 100%; left: 50%; margin-left: -5px; border-bottom-color: #0f172a; border-top: 0; }',
    ':where([data-position="left"] > [role="tooltip"]) { right: calc(100% + 8px); top: 50%; transform: translateY(-50%); animation: vx-tooltip-left 150ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }',
    ':where([data-position="left"] > [role="tooltip"])::after { left: 100%; top: 50%; margin-top: -5px; border-left-color: #0f172a; border-right: 0; }',
    ':where([data-position="right"] > [role="tooltip"]) { left: calc(100% + 8px); top: 50%; transform: translateY(-50%); animation: vx-tooltip-right 150ms cubic-bezier(0.16, 1, 0.3, 1) forwards; }',
    ':where([data-position="right"] > [role="tooltip"])::after { right: 100%; top: 50%; margin-top: -5px; border-right-color: #0f172a; border-left: 0; }'
  ].join('\n'),
  Accordion: [
    '@keyframes vx-accordion-expand { from { grid-template-rows: 0fr; opacity: 0; } to { grid-template-rows: 1fr; opacity: 1; } }',
    ':where([data-expanded] > button[aria-expanded])::after { content: ""; display: inline-block; width: 0.45rem; height: 0.45rem; flex-shrink: 0; margin-left: auto; border-right: 1.75px solid currentColor; border-bottom: 1.75px solid currentColor; opacity: 0.55; transform: rotate(45deg); transition: transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease; }',
    ':where([data-expanded] > button[aria-expanded]:hover)::after { opacity: 0.9; }',
    ':where([data-expanded="true"] > button[aria-expanded])::after { transform: rotate(-135deg); opacity: 0.9; }',
    ':where([data-expanded="true"] > :not(button)) { grid-template-rows: 1fr; animation: vx-accordion-expand 240ms cubic-bezier(0.22, 1, 0.36, 1); }'
  ].join('\n'),
  Select: [
    '@keyframes vx-select-open { from { opacity: 0; transform: translateY(-4px) scale(0.99); } to { opacity: 1; transform: translateY(0) scale(1); } }',
    ':where([data-select-open] button[role="combobox"])::after { content: ""; display: inline-block; width: 0.45rem; height: 0.45rem; flex-shrink: 0; margin-left: auto; border-right: 1.75px solid #64748b; border-bottom: 1.75px solid #64748b; transform: rotate(45deg) translateY(-1px); transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), border-color 150ms ease; }',
    ':where([data-select-open="true"] button[role="combobox"]) { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.16); }',
    ':where([data-select-open="true"] button[role="combobox"])::after { transform: rotate(-135deg) translateY(-1px); border-color: #2563eb; }',
    ':where([data-select-open][data-has-value="false"] button[role="combobox"]) { color: #64748b; font-weight: 400; }',
    ':where([data-select-open][data-invalid="true"] button[role="combobox"]) { border-color: #dc2626; box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.14); }',
    ':where([data-select-open][data-size="small"] button[role="combobox"]) { padding: 0.375rem 0.75rem; font-size: 0.8125rem; }',
    ':where([data-select-open][data-size="large"] button[role="combobox"]) { padding: 0.75rem 1rem; font-size: 1rem; }',
    ':where([data-select-open="true"] [role="listbox"]) { animation: vx-select-open 150ms cubic-bezier(0.16, 1, 0.3, 1); }',
    ':where([data-select-open] [role="option"][aria-selected="true"])::after { content: "✓"; color: #2563eb; font-weight: 700; margin-left: auto; }'
  ].join('\n'),
  Breadcrumb: [
    ':where([data-separator] > :not(:first-child))::before { content: "/"; margin-right: 0.5rem; opacity: 0.45; pointer-events: none; }',
    ':where([data-separator="›"] > :not(:first-child))::before { content: "›"; }',
    ':where([data-separator=">"] > :not(:first-child))::before { content: ">"; }',
    ':where([data-separator="»"] > :not(:first-child))::before { content: "»"; }',
    ':where([data-separator="·"] > :not(:first-child))::before { content: "·"; }',
    ':where([data-separator="|"] > :not(:first-child))::before { content: "|"; }',
    ':where([data-separator="-"] > :not(:first-child))::before { content: "-"; }',
    ':where([data-separator="→"] > :not(:first-child))::before { content: "→"; }',
    ':where([data-separator="•"] > :not(:first-child))::before { content: "•"; }'
  ].join('\n'),
  VirtualList: ':where([data-item-height] > *) { content-visibility: auto; contain-intrinsic-size: auto 40px; }'
};

export const STYLED_PRIMITIVE_WIDGETS: readonly string[] = Object.freeze(Object.keys(PRIMITIVE_WIDGET_STYLES));

/**
 * Emits tree-shaken zero-specificity VX base styles for only the primitive
 * widgets (and companion composite helpers) actually referenced by the resolved view nodes.
 */
export function emitPrimitiveWidgetCss(nodes: readonly VisualResolvedNode[]): string {
  const usedPrimitives = new Set<string>();
  const usedCompanions = new Set<string>();
  for (const node of nodes) {
    const name = node.widget.tagName;
    if (Object.hasOwn(PRIMITIVE_WIDGET_STYLES, name)) usedPrimitives.add(name);
    if (Object.hasOwn(COMPOSITE_COMPANION_STYLES, name)) usedCompanions.add(name);
    for (const prop of node.widget.properties) {
      if (prop.kind === 'PropBinding') {
        if (prop.name === 'dataSeparator') usedCompanions.add('Breadcrumb');
        if (prop.name === 'dataItemHeight') usedCompanions.add('VirtualList');
        if (prop.name === 'dataPosition') usedCompanions.add('Tooltip');
        if (prop.name === 'dataExpanded') usedCompanions.add('Accordion');
        if (prop.name === 'dataSelectOpen') usedCompanions.add('Select');
        if (prop.name === 'dataPlacement') usedCompanions.add('Popover');
        if (prop.name === 'dataOrientation') usedCompanions.add('Slider');
        if (prop.name === 'dataVariant') usedCompanions.add('ProgressBar');
        if (prop.name === 'dataSize') usedCompanions.add('Spinner');
      }
    }
  }
  const blocks: string[] = [];
  for (const name of [...usedPrimitives].sort((a, b) => a.localeCompare(b))) {
    blocks.push(PRIMITIVE_WIDGET_STYLES[name]!);
  }
  for (const name of [...usedCompanions].sort((a, b) => a.localeCompare(b))) {
    blocks.push(COMPOSITE_COMPANION_STYLES[name]!);
  }
  return blocks.join('\n');
}
