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
    "source": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop closeable: Bool = true\n  prop dismissOnBackdrop: Bool = true\n  prop dismissOnEscape: Bool = true\n  prop ariaLabel: Optional<String>\n  prop ariaDescribedBy: Optional<String>\n  prop slot: String = \"modal\"\n\n  output onClose: Void\n  content default: optional\n  content header: optional\n  content footer: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action close() {\n    emit(\"onClose\")\n  }\n#end script\n\n#view\n  if open {\n    Modal @forward @part(name: root) @modalCard {\n      open: open\n      ariaLabel: ariaLabel ?? title\n      ariaDescribedBy: ariaDescribedBy\n      dismissOnBackdrop: dismissOnBackdrop\n      dismissOnEscape: dismissOnEscape\n      dataSlot: slot\n      onClose => close()\n\n      View @modalHeader {\n        Content(header)\n        if title != \"\" {\n          Title(title) @modalTitle {\n            level: 2\n          }\n        }\n        if closeable {\n          Button(\"✕\") @closeButton {\n            type: \"button\"\n            ariaLabel: \"Close\"\n            click => close()\n          }\n        }\n      }\n\n      View @modalBody {\n        Content(default)\n      }\n\n      View @modalFooter {\n        Content(footer)\n      }\n    }\n  }\n\n  @modalCard {\n    surface: white\n    border: subtle\n    corner: xl\n    elevation: lg\n    width: dialog\n    maxWidth: \"92vw\"\n    flow: vertical\n    gap: md\n    inset: lg\n    tone: body\n  }\n\n  @modalHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n    gap: md\n  }\n\n  @modalTitle {\n    typography: heading.md\n    weight: 700\n    tone: strong\n  }\n\n  @closeButton {\n    surface: transparent\n    tone: muted\n    border: none\n    shadow: none\n    corner: md\n    insetX: sm\n    insetY: xs\n    cursor: pointer\n    transition: colors\n    when hover {\n      tone: strong\n      surface: cloud-100\n    }\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n  }\n\n  @modalBody {\n    flow: vertical\n    gap: md\n    tone: body\n    typography: body.md\n  }\n\n  @modalFooter {\n    flow: horizontal\n    content: end\n    items: center\n    gap: sm\n    paddingTop: sm\n  }\n#end view\n",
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
