/**
 * Accordion public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Accordion",
    "category": "composite",
    "nativeElement": "details",
    "groups": [
      "container",
      "interactive"
    ],
    "callProperty": "title",
    "defaults": {},
    "source": "#script\n  prop title: String = \"\"\n  prop expanded: Bool = false\n\n  output onToggle: Void\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action toggle() {\n    emit(\"onToggle\")\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @accordionCard {\n    dataExpanded: expanded ? \"true\" : \"false\"\n\n    Button(title) @accordionHeader {\n      type: \"button\"\n      ariaExpanded: expanded\n      click => toggle()\n    }\n\n    if expanded {\n      View @accordionPanel {\n        View @accordionBody {\n          role: \"region\"\n          ariaLabel: title\n\n          Content(default)\n        }\n      }\n    }\n  }\n\n  @accordionCard {\n    flow: vertical\n    width: fill\n    surface: white\n    border: subtle\n    corner: lg\n    overflow: hidden\n    transition: colors\n  }\n\n  @accordionHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n    gap: md\n    width: fill\n    insetX: 1rem\n    insetY: 0.875rem\n    surface: transparent\n    tone: strong\n    border: none\n    shadow: none\n    corner: none\n    typography: label.lg\n    weight: 600\n    textAlign: left\n    cursor: pointer\n    transition: colors\n    when hover {\n      surface: cloud-50\n    }\n    when focusVisible {\n      outline: focus\n      outlineOffset: -2px\n    }\n  }\n\n  @accordionPanel {\n    display: grid\n    overflow: hidden\n  }\n\n  @accordionBody {\n    flow: vertical\n    gap: sm\n    minHeight: 0\n    overflow: hidden\n    insetX: 1rem\n    insetY: 0.875rem\n    borderTop: subtle\n    tone: body\n    typography: body.md\n    lineHeight: 1.6\n  }\n#end view\n",
    "contractSource": "#script\n  prop title: String = \"\"\n  prop expanded: Bool = false\n  output onToggle: Void\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "title",
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "expanded",
        "type": "Bool",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "onToggle",
        "type": "Optional<Event<Void>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "class",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      }
    ],
    "events": [
      {
        "name": "onToggle",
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
  } as const) satisfies WidgetDefinition;
