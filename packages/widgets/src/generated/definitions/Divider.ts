/**
 * Divider public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Divider",
    "category": "layout",
    "nativeElement": "hr",
    "groups": [],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop orientation: Optional<String> = \"horizontal\"\n  prop thickness: Optional<String> = \"1px\"\n  prop color: Optional<String>\n  prop margin: Optional<String>\n  prop variant: Optional<String> = \"solid\"\n\n  part root: container\n  forward attributes\n  forward class\n\n  derive isVertical: Bool = orientation == \"vertical\"\n  derive lineThickness: String = thickness ?? \"1px\"\n  derive isGradient: Bool = variant == \"gradient\"\n  derive lineBackground: String = isGradient ? (isVertical ? \"linear-gradient(to bottom, transparent, #2563eb, transparent)\" : \"linear-gradient(to right, transparent, #2563eb, transparent)\") : (color ?? \"\")\n#end script\n\n#view\n  View @forward @part(name: root) @dividerLine {\n    role: \"separator\"\n    ariaOrientation: orientation ?? \"horizontal\"\n    dataOrientation: orientation ?? \"horizontal\"\n    dataVariant: variant ?? \"solid\"\n    width: isVertical ? lineThickness : \"100%\"\n    height: isVertical ? \"100%\" : lineThickness\n    margin: margin\n    background: lineBackground != \"\" ? lineBackground : null\n  }\n\n  @dividerLine {\n    surface: cloud-200\n    corner: pill\n    flexShrink: 0\n  }\n#end view\n",
    "contractSource": "#script\n  prop orientation: Optional<String> = \"horizontal\"\n  prop thickness: Optional<String> = \"1px\"\n  prop color: Optional<String>\n  prop margin: Optional<String>\n  prop variant: Optional<String> = \"solid\"\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "orientation",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"horizontal\"",
        "event": false
      },
      {
        "name": "thickness",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"1px\"",
        "event": false
      },
      {
        "name": "color",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "margin",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "variant",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"solid\"",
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
