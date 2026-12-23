/**
 * Drawer compiler contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from '../contracts.js';

export const definition = Object.freeze({
    "name": "Drawer",
    "category": "overlay",
    "nativeElement": "aside",
    "groups": [
      "container",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {},
    "contractSource": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop side: String = \"right\"\n  output onClose: Void\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "open",
        "type": "Bool",
        "required": false,
        "event": false
      },
      {
        "name": "title",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "side",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "onClose",
        "type": "Optional<Event<Void>>",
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
        "name": "onClose",
        "payloadType": "Void"
      }
    ],
    "content": [
      {
        "name": "default",
        "cardinality": "optional",
        "required": false
      }
    ]
  } as const) satisfies CompilerWidgetDefinition;
