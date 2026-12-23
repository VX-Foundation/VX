/**
 * Modal public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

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
    "source": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop closeable: Bool = true\n  prop dismissOnBackdrop: Bool = true\n  prop dismissOnEscape: Bool = true\n  prop ariaLabel: Optional<String>\n  prop ariaDescribedBy: Optional<String>\n  prop slot: String = \"modal\"\n\n  output onClose: Void\n  content default: optional\n  content header: optional\n  content footer: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action close() {\n    emit(\"onClose\")\n  }\n#end script\n\n#view\n  if open {\n    Modal @forward @part(name: root) @modalCard {\n      open: open\n      ariaLabel: ariaLabel ?? title\n      ariaDescribedBy: ariaDescribedBy\n      dismissOnBackdrop: dismissOnBackdrop\n      dismissOnEscape: dismissOnEscape\n      dataSlot: slot\n      onClose => close()\n\n      View @modalHeader {\n        Content(header)\n        if title != \"\" {\n          Title(title) @modalTitle {\n            level: 2\n          }\n        }\n        if closeable {\n          Button(\"✕\") @closeButton {\n            ariaLabel: \"Close\"\n            click => close()\n          }\n        }\n      }\n\n      View @modalBody {\n        Content(default)\n      }\n\n      View @modalFooter {\n        Content(footer)\n      }\n    }\n  }\n\n  @modalCard {\n    surface: steel-900\n    border: steel-800\n    corner: xl\n    elevation: lg\n    width: dialog\n    flow: vertical\n    gap: md\n    inset: lg\n  }\n\n  @modalHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n  }\n\n  @modalTitle {\n    tone: cloud-50\n  }\n\n  @closeButton {\n    surface: transparent\n    tone: cloud-400\n    when hover {\n      tone: cloud-50\n      surface: steel-800\n    }\n  }\n\n  @modalBody {\n    flow: vertical\n    gap: md\n    tone: cloud-200\n  }\n\n  @modalFooter {\n    flow: horizontal\n    content: end\n    gap: sm\n  }\n#end view\n",
    "contractSource": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop closeable: Bool = true\n  prop dismissOnBackdrop: Bool = true\n  prop dismissOnEscape: Bool = true\n  prop ariaLabel: Optional<String>\n  prop ariaDescribedBy: Optional<String>\n  prop slot: String = \"modal\"\n  output onClose: Void\n  content default: optional\n  content header: optional\n  content footer: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "open",
        "type": "Bool",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "title",
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "closeable",
        "type": "Bool",
        "required": false,
        "defaultValue": "true",
        "event": false
      },
      {
        "name": "dismissOnBackdrop",
        "type": "Bool",
        "required": false,
        "defaultValue": "true",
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
        "name": "ariaDescribedBy",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "slot",
        "type": "String",
        "required": false,
        "defaultValue": "\"modal\"",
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
  } as const) satisfies WidgetDefinition;
