/**
 * ProgressBar public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "ProgressBar",
    "category": "feedback",
    "nativeElement": "progress",
    "groups": [],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop value: Float\n  prop max: Optional<Float> = 100\n  prop variant: Optional<String> = \"determinate\"\n  prop size: Optional<String> = \"medium\"\n  prop color: Optional<String> = \"primary\"\n  prop showLabel: Optional<Bool> = false\n  prop ariaLabel: Optional<String>\n\n  part root: container\n  forward attributes\n  forward class\n\n  derive safeMax: Float = (max ?? 100) > 0 ? (max ?? 100) : 100\n  derive rawPercent: Float = (value / safeMax) * 100\n  derive clampedPercent: Float = rawPercent < 0 ? 0 : rawPercent > 100 ? 100 : rawPercent\n  derive fillWidth: String = variant == \"indeterminate\" ? \"40%\" : String(clampedPercent) + \"%\"\n  derive trackHeight: String = size == \"small\" ? \"5px\" : size == \"large\" ? \"12px\" : \"8px\"\n  derive fillBackground: String = color == \"success\" ? \"linear-gradient(to right, #059669, #10b981)\" : color == \"danger\" ? \"linear-gradient(to right, #dc2626, #f43f5e)\" : color == \"warning\" ? \"linear-gradient(to right, #d97706, #f59e0b)\" : \"linear-gradient(to right, #2563eb, #07b6d5)\"\n#end script\n\n#view\n  View @forward @part(name: root) @progressRoot {\n    dataVariant: variant\n    dataSize: size\n    dataColor: color\n\n    View @progressTrack {\n      role: \"progressbar\"\n      ariaValuenow: variant == \"indeterminate\" ? null : value\n      ariaLabel: ariaLabel\n      ariaValuemin: 0\n      ariaValuemax: safeMax\n      height: trackHeight\n\n      View @progressFill {\n        width: fillWidth\n        background: fillBackground\n      }\n    }\n\n    if showLabel ?? false {\n      Text(String(Math.round(clampedPercent)) + \"%\") @progressLabel\n    }\n  }\n\n  @progressRoot {\n    flow: horizontal\n    items: center\n    gap: sm\n    width: fill\n  }\n\n  @progressTrack {\n    flexGrow: 1\n    width: fill\n    corner: pill\n    overflow: hidden\n    surface: cloud-200\n    border: subtle\n    elevation: inner\n  }\n\n  @progressFill {\n    height: 100%\n    corner: pill\n    surface: sapphire-600\n    transition: normal\n  }\n\n  @progressLabel {\n    typography: mono.sm\n    weight: 600\n    tone: body\n    flexShrink: 0\n  }\n#end view\n",
    "contractSource": "#script\n  prop value: Float\n  prop max: Optional<Float> = 100\n  prop variant: Optional<String> = \"determinate\"\n  prop size: Optional<String> = \"medium\"\n  prop color: Optional<String> = \"primary\"\n  prop showLabel: Optional<Bool> = false\n  prop ariaLabel: Optional<String>\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "value",
        "type": "Float",
        "required": true,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "max",
        "type": "Optional<Float>",
        "required": false,
        "defaultValue": "100",
        "event": false
      },
      {
        "name": "variant",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"determinate\"",
        "event": false
      },
      {
        "name": "size",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"medium\"",
        "event": false
      },
      {
        "name": "color",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"primary\"",
        "event": false
      },
      {
        "name": "showLabel",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "class",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      }
    ],
    "events": [],
    "content": []
  } as const) satisfies WidgetDefinition;
