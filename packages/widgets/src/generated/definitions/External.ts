/**
 * External public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "External",
    "category": "interop",
    "nativeElement": "div",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop component: Any\n  prop props: Optional<Any> = {}\n  prop client: Optional<String> = \"visible\"\n  content default: optional\n#end script\n",
    "contractSource": "#script\n  prop component: Any\n  prop props: Optional<Any> = {}\n  prop client: Optional<String> = \"visible\"\n  content default: optional\n#end script\n",
    "properties": [
      {
        "name": "component",
        "type": "Any",
        "required": true,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "props",
        "type": "Optional<Any>",
        "required": false,
        "defaultValue": "{}",
        "event": false
      },
      {
        "name": "client",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"visible\"",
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
  } as const) satisfies WidgetDefinition;
