/**
 * Badge public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Badge",
    "category": "display",
    "nativeElement": "span",
    "groups": [
      "text"
    ],
    "callProperty": "label",
    "defaults": {},
    "source": "#script\n  prop label: String = \"\"\n  prop variant: String = \"default\"\n\n  part root: container\n  forward attributes\n  forward class\n\n  derive badgeBg: String = variant == \"success\" ? \"linear-gradient(135deg, #059669, #10b981)\" : variant == \"danger\" ? \"linear-gradient(135deg, #dc2626, #f43f5e)\" : variant == \"warning\" ? \"linear-gradient(135deg, #d97706, #f59e0b)\" : variant == \"neutral\" ? \"#475569\" : \"linear-gradient(135deg, #2563eb, #07b6d5)\"\n#end script\n\n#view\n  View @forward @part(name: root) @badgeWrapper {\n    dataVariant: variant\n    background: badgeBg\n\n    Text(label) @badgeLabel\n  }\n\n  @badgeWrapper {\n    display: inlineFlex\n    flow: horizontal\n    items: center\n    content: center\n    insetX: sm\n    insetY: 2px\n    corner: pill\n    surface: sapphire-600\n    shadow: \"0 1px 3px rgba(15, 23, 42, 0.16)\"\n  }\n\n  @badgeLabel {\n    typography: body.xs\n    weight: 600\n    letterSpacing: 0.01em\n    tone: white\n  }\n#end view\n",
    "contractSource": "#script\n  prop label: String = \"\"\n  prop variant: String = \"default\"\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "label",
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "variant",
        "type": "String",
        "required": false,
        "defaultValue": "\"default\"",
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
