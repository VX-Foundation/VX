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
    "source": "#script\n  prop contentText: String = \"\"\n  prop position: String = \"top\"\n  prop trigger: String = \"hover\"\n\n  state shown: Bool = false\n\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action handleMouseEnter() {\n    if trigger == \"hover\" || trigger == \"both\" {\n      shown = true\n    }\n  }\n\n  action handleMouseLeave() {\n    if trigger == \"hover\" || trigger == \"both\" {\n      shown = false\n    }\n  }\n\n  action handleClick() {\n    if trigger == \"click\" || trigger == \"both\" {\n      shown = !shown\n    }\n  }\n\n  action handleKeyUp(key: String) {\n    // Releasing Escape must not bring back the tip that pressing it has just hidden.\n    if key != \"Escape\" && (trigger == \"hover\" || trigger == \"both\") {\n      shown = true\n    }\n  }\n\n  action hideOnEscape(key: String) {\n    if key == \"Escape\" || key == \"Tab\" {\n      shown = false\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @tooltipContainer {\n    dataPosition: position\n    dataTrigger: trigger\n    mouseEnter => handleMouseEnter()\n    mouseLeave => handleMouseLeave()\n    click => handleClick()\n    keyUp => handleKeyUp($event)\n    keyDown => hideOnEscape($event)\n\n    Content(default)\n\n    if shown && contentText != \"\" {\n      View @tooltipBubble {\n        role: \"tooltip\"\n\n        Text(contentText) @tooltipText\n      }\n    }\n  }\n\n  @tooltipContainer {\n    position: relative\n    display: inlineFlex\n    items: center\n    content: center\n  }\n\n  @tooltipBubble {\n    position: absolute\n    insetX: 0.625rem\n    insetY: 0.375rem\n    corner: md\n    surface: \"#0f172a\"\n    shadow: \"0 6px 18px rgba(15, 23, 42, 0.22)\"\n    z: toast\n    whiteSpace: nowrap\n    pointerEvents: none\n  }\n\n  @tooltipText {\n    typography: body.xs\n    weight: 500\n    tone: white\n  }\n#end view\n",
    "contractSource": "#script\n  prop contentText: String = \"\"\n  prop position: String = \"top\"\n  prop trigger: String = \"hover\"\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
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
        "name": "trigger",
        "type": "String",
        "required": false,
        "defaultValue": "\"hover\"",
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
