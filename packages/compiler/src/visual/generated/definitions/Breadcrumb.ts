/**
 * Breadcrumb compiler contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from '../contracts.js';

export const definition = Object.freeze({
    "name": "Breadcrumb",
    "category": "navigation",
    "nativeElement": "nav",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "contractSource": "#script\n  prop separator: String = \"/\"\n  prop ariaLabel: String = \"Breadcrumb\"\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "separator",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "class",
        "type": "Optional<String>",
        "required": false,
        "event": false
      }
    ],
    "events": [],
    "content": [
      {
        "name": "default",
        "cardinality": "optional",
        "required": false
      }
    ]
  } as const) satisfies CompilerWidgetDefinition;
