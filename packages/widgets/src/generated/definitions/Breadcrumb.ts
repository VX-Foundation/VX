/**
 * Breadcrumb public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Breadcrumb",
    "category": "navigation",
    "nativeElement": "nav",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop separator: String = \"/\"\n  prop ariaLabel: String = \"Breadcrumb\"\n\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @breadcrumbPath {\n    role: \"navigation\"\n    ariaLabel: ariaLabel\n    dataSeparator: separator\n\n    Content(default)\n  }\n\n  @breadcrumbPath {\n    flow: horizontal\n    items: center\n    wrap: true\n    gap: sm\n    typography: body.sm\n    weight: 500\n    tone: muted\n  }\n#end view\n",
    "contractSource": "#script\n  prop separator: String = \"/\"\n  prop ariaLabel: String = \"Breadcrumb\"\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "separator",
        "type": "String",
        "required": false,
        "defaultValue": "\"/\"",
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "String",
        "required": false,
        "defaultValue": "\"Breadcrumb\"",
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
