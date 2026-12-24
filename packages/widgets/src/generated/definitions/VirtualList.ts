/**
 * VirtualList public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "VirtualList",
    "category": "data",
    "nativeElement": "div",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop itemHeight: Int = 40\n\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  ScrollView @forward @part(name: root) @virtualScroll {\n    dataItemHeight: itemHeight\n\n    Content(default)\n  }\n\n  @virtualScroll {\n    flow: vertical\n    height: fill\n    width: fill\n    corner: lg\n    border: subtle\n    surface: white\n  }\n#end view\n",
    "contractSource": "#script\n  prop itemHeight: Int = 40\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "itemHeight",
        "type": "Int",
        "required": false,
        "defaultValue": "40",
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
    "content": [
      {
        "name": "default",
        "cardinality": "optional",
        "required": false
      }
    ]
  } as const) satisfies WidgetDefinition;
