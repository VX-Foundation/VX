/**
 * Tabs compiler contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from '../contracts.js';

export const definition = Object.freeze({
    "name": "Tabs",
    "category": "navigation",
    "nativeElement": "div",
    "groups": [
      "container",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {},
    "contractSource": "#script\n  prop activeTab: String = \"\"\n  prop orientation: String = \"horizontal\"\n  prop ariaLabel: Optional<String>\n  output onTabChange: String\n  content default: optional\n  content panels: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "activeTab",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "orientation",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "Optional<String>",
        "required": false,
        "event": false
      },
      {
        "name": "onTabChange",
        "type": "Optional<Event<String>>",
        "required": false,
        "event": true
      },
      {
        "name": "class",
        "type": "Optional<String>",
        "required": false,
        "event": false
      }
    ],
    "events": [
      {
        "name": "onTabChange",
        "payloadType": "String"
      }
    ],
    "content": [
      {
        "name": "default",
        "cardinality": "optional",
        "required": false
      },
      {
        "name": "panels",
        "cardinality": "optional",
        "required": false
      }
    ]
  } as const) satisfies CompilerWidgetDefinition;
