/**
 * Modal compiler contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from '../contracts.js';

export const definition = Object.freeze({
    "name": "Modal",
    "category": "overlay",
    "nativeElement": "dialog",
    "groups": [
      "container",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {},
    "contractSource": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop closeable: Bool = true\n  prop dismissOnBackdrop: Bool = true\n  prop dismissOnEscape: Bool = true\n  prop ariaLabel: Optional<String>\n  prop ariaDescribedBy: Optional<String>\n  prop slot: String = \"modal\"\n  output onClose: Void\n  content default: optional\n  content header: optional\n  content footer: optional\n  prop class: Optional<String>\n#end script\n",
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
        "name": "closeable",
        "type": "Bool",
        "required": false,
        "event": false
      },
      {
        "name": "dismissOnBackdrop",
        "type": "Bool",
        "required": false,
        "event": false
      },
      {
        "name": "dismissOnEscape",
        "type": "Bool",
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
        "name": "ariaDescribedBy",
        "type": "Optional<String>",
        "required": false,
        "event": false
      },
      {
        "name": "slot",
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
      },
      {
        "name": "header",
        "cardinality": "optional",
        "required": false
      },
      {
        "name": "footer",
        "cardinality": "optional",
        "required": false
      }
    ]
  } as const) satisfies CompilerWidgetDefinition;
