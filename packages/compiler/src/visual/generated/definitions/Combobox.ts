/**
 * Combobox compiler contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from '../contracts.js';

export const definition = Object.freeze({
    "name": "Combobox",
    "category": "control",
    "nativeElement": "div",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": "value",
    "defaults": {},
    "contractSource": "#script\n  prop value: Optional<String>\n  prop placeholder: String = \"Search...\"\n  prop options: List<Any> = []\n  prop open: Bool = false\n  prop disabled: Bool = false\n  prop required: Bool = false\n  prop ariaLabel: String = \"Combobox\"\n  output onChange: String\n  output onSearch: String\n  output onOpenChange: Bool\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "value",
        "type": "Optional<String>",
        "required": false,
        "event": false
      },
      {
        "name": "placeholder",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "options",
        "type": "List<Any>",
        "required": false,
        "event": false
      },
      {
        "name": "open",
        "type": "Bool",
        "required": false,
        "event": false
      },
      {
        "name": "disabled",
        "type": "Bool",
        "required": false,
        "event": false
      },
      {
        "name": "required",
        "type": "Bool",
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
        "name": "onChange",
        "type": "Optional<Event<String>>",
        "required": false,
        "event": true
      },
      {
        "name": "onSearch",
        "type": "Optional<Event<String>>",
        "required": false,
        "event": true
      },
      {
        "name": "onOpenChange",
        "type": "Optional<Event<Bool>>",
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
        "name": "onChange",
        "payloadType": "String"
      },
      {
        "name": "onSearch",
        "payloadType": "String"
      },
      {
        "name": "onOpenChange",
        "payloadType": "Bool"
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
