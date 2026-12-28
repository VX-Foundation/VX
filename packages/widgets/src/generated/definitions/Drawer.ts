/**
 * Drawer public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Drawer",
    "category": "overlay",
    "nativeElement": "aside",
    "groups": [
      "container",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop side: String = \"right\"\n\n  output onClose: Void\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action close() {\n    emit(\"onClose\")\n  }\n\n  action closeFromOverlay(native: Any) {\n    // A press on the dimmed area around the panel, not on the panel or anything inside it.\n    if native.target.closest(\"[role=dialog]\") == null {\n      emit(\"onClose\")\n    }\n  }\n\n  action closeOnEscape(key: String) {\n    if key == \"Escape\" {\n      emit(\"onClose\")\n    }\n  }\n#end script\n\n#view\n  if open {\n    View @drawerOverlay {\n      justify: side == \"left\" ? \"start\" : \"end\"\n      dataSide: side\n      click => closeFromOverlay($nativeEvent)\n      keyDown => closeOnEscape($event)\n\n      Drawer @forward @part(name: root) @drawerPanel {\n        role: \"dialog\"\n        ariaModal: true\n        ariaLabel: title\n        tabIndex: -1\n\n        View @drawerHeader {\n          Title(title) @drawerTitle {\n            level: 2\n          }\n          Button(\"✕\") @closeBtn {\n            type: \"button\"\n            ariaLabel: \"Close\"\n            click => close()\n          }\n        }\n\n        View @drawerBody {\n          Content(default)\n        }\n      }\n    }\n  }\n\n  @drawerOverlay {\n    position: fixed\n    top: 0\n    left: 0\n    right: 0\n    bottom: 0\n    flow: horizontal\n    content: end\n    surface: \"rgba(15, 23, 42, 0.48)\"\n    backdropBlur: 4px\n    z: modal\n  }\n\n  @drawerPanel {\n    flow: vertical\n    gap: md\n    inset: xl\n    surface: white\n    border: subtle\n    height: fill\n    width: \"26rem\"\n    maxWidth: \"90vw\"\n    elevation: lg\n  }\n\n  @drawerHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n    paddingBottom: sm\n    borderBottom: subtle\n  }\n\n  @drawerTitle {\n    typography: heading.md\n    weight: 700\n    tone: strong\n  }\n\n  @closeBtn {\n    surface: transparent\n    tone: muted\n    border: none\n    shadow: none\n    corner: md\n    insetX: sm\n    insetY: xs\n    cursor: pointer\n    transition: colors\n    when hover {\n      tone: strong\n      surface: cloud-100\n    }\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n  }\n\n  @drawerBody {\n    flow: vertical\n    gap: md\n    tone: body\n    typography: body.md\n    overflowY: auto\n  }\n#end view\n",
    "contractSource": "#script\n  prop open: Bool = false\n  prop title: String = \"\"\n  prop side: String = \"right\"\n  output onClose: Void\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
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
        "name": "side",
        "type": "String",
        "required": false,
        "defaultValue": "\"right\"",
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
      }
    ]
  } as const) satisfies WidgetDefinition;
