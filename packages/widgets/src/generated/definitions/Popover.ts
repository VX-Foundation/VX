/**
 * Popover public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Popover",
    "category": "overlay",
    "nativeElement": "div",
    "groups": [
      "container",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop open: Bool = false\n  prop placement: String = \"bottom-start\"\n  prop dismissOnEscape: Bool = true\n  prop ariaLabel: Optional<String>\n\n  output onClose: Void\n  output onOpen: Void\n  content default: optional\n  content trigger: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action close() {\n    emit(\"onClose\")\n  }\n\n  action closeOutside() {\n    if open {\n      emit(\"onClose\")\n    }\n  }\n\n  action toggle() {\n    if open {\n      emit(\"onClose\")\n    } else {\n      emit(\"onOpen\")\n    }\n  }\n\n  action closeOnEscape(key: String) {\n    if key == \"Escape\" && open && dismissOnEscape {\n      emit(\"onClose\")\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @popoverWrapper {\n    dataPlacement: placement\n    keyDown => closeOnEscape($event)\n    pressOutside => closeOutside()\n\n    View @popoverTrigger {\n      ariaExpanded: open\n      click => toggle()\n      Content(trigger)\n    }\n\n    if open {\n      Popover @popoverPanel {\n        role: \"dialog\"\n        ariaLabel: ariaLabel\n\n        Content(default)\n      }\n    }\n  }\n\n  @popoverWrapper {\n    position: relative\n    display: inlineFlex\n    stack: true\n  }\n\n  @popoverTrigger {\n    flow: horizontal\n    items: center\n    cursor: pointer\n  }\n\n  @popoverPanel {\n    flow: vertical\n    gap: sm\n    inset: md\n    corner: lg\n    surface: white\n    border: subtle\n    tone: body\n    elevation: md\n    z: overlay\n  }\n#end view\n",
    "contractSource": "#script\n  prop open: Bool = false\n  prop placement: String = \"bottom-start\"\n  prop dismissOnEscape: Bool = true\n  prop ariaLabel: Optional<String>\n  output onClose: Void\n  output onOpen: Void\n  content default: optional\n  content trigger: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "open",
        "type": "Bool",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "placement",
        "type": "String",
        "required": false,
        "defaultValue": "\"bottom-start\"",
        "event": false
      },
      {
        "name": "dismissOnEscape",
        "type": "Bool",
        "required": false,
        "defaultValue": "true",
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "onClose",
        "type": "Optional<Event<Void>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "onOpen",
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
        "name": "onClose",
        "payloadType": "Void"
      },
      {
        "name": "onOpen",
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
        "name": "trigger",
        "cardinality": "optional",
        "required": false
      }
    ]
  } as const) satisfies WidgetDefinition;
