/**
 * Spinner public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Spinner",
    "category": "feedback",
    "nativeElement": "span",
    "groups": [],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop size: String = \"md\"\n  prop label: String = \"Loading\"\n\n  derive dimension: String = size == \"sm\" ? \"16px\" : size == \"lg\" ? \"40px\" : \"24px\"\n\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @spinnerRing {\n    role: \"status\"\n    ariaLabel: label\n    width: dimension\n    height: dimension\n    dataSize: size\n  }\n\n  @spinnerRing {\n    display: inlineBlock\n    corner: round\n    border: \"3px solid cloud-200\"\n    borderTop: \"3px solid sapphire-600\"\n    animation: \"vx-spin 0.75s linear infinite\"\n    flexShrink: 0\n  }\n#end view\n",
    "contractSource": "#script\n  prop size: String = \"md\"\n  prop label: String = \"Loading\"\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "size",
        "type": "String",
        "required": false,
        "defaultValue": "\"md\"",
        "event": false
      },
      {
        "name": "label",
        "type": "String",
        "required": false,
        "defaultValue": "\"Loading\"",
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
