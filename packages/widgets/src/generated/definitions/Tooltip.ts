/**
 * Tooltip public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Tooltip",
    "category": "feedback",
    "nativeElement": "span",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop contentText: String = \"\"\n  prop position: String = \"top\"\n\n  state shown: Bool = false\n\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action show() {\n    shown = true\n  }\n\n  action hide() {\n    shown = false\n  }\n\n  action hideOnEscape(key: String) {\n    if key == \"Escape\" {\n      shown = false\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @tooltipContainer {\n    dataPosition: position\n    mouseEnter => show()\n    mouseLeave => hide()\n    keyUp => show()\n    keyDown => hideOnEscape($event)\n\n    Content(default)\n\n    if shown && contentText != \"\" {\n      View @tooltipBubble {\n        role: \"tooltip\"\n\n        Text(contentText) @tooltipText\n      }\n    }\n  }\n\n  @tooltipContainer {\n    display: inline-flex\n    stack: true\n  }\n\n  @tooltipBubble {\n    inset: badge\n    corner: sm\n    surface: rock-950\n    border: steel-800\n    elevation: xs\n    z: toast\n  }\n\n  @tooltipText {\n    tone: cloud-50\n  }\n#end view\n",
    "contractSource": "#script\n  prop contentText: String = \"\"\n  prop position: String = \"top\"\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "contentText",
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "position",
        "type": "String",
        "required": false,
        "defaultValue": "\"top\"",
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
