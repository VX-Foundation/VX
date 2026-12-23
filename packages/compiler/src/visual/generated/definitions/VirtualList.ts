/**
 * VirtualList compiler contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from '../contracts.js';

export const definition = Object.freeze({
    "name": "VirtualList",
    "category": "data",
    "nativeElement": "div",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "contractSource": "#script\n  prop itemHeight: Int = 40\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "itemHeight",
        "type": "Int",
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
