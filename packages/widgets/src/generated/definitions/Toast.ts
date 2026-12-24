/**
 * Toast public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Toast",
    "category": "feedback",
    "nativeElement": "div",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop title: String = \"\"\n  prop message: String = \"\"\n  prop variant: String = \"info\"\n  prop visible: Bool = true\n  prop duration: Optional<Number> = 5000\n  prop dismissible: Bool = true\n  prop ariaLive: String = \"polite\"\n\n  state timer: Any = null\n\n  output onDismiss: Void\n  part root: container\n  forward attributes\n  forward class\n\n  derive accentBg: String = variant == \"success\" ? \"#10b981\" : variant == \"danger\" || variant == \"error\" ? \"#ef4444\" : variant == \"warning\" ? \"#f59e0b\" : \"#2563eb\"\n\n  action dismiss() {\n    emit(\"onDismiss\")\n  }\n\n  action schedule() {\n    if duration != null && duration > 0 {\n      timer = setTimeout(() => dismiss(), duration)\n    }\n  }\n\n  @mount\n    schedule()\n  @end mount\n\n  @unmount\n    clearTimeout(timer)\n  @end unmount\n#end script\n\n#view\n  if visible {\n    View @toastContainer {\n      View @forward @part(name: root) @toastCard {\n        role: ariaLive == \"assertive\" ? \"alert\" : \"status\"\n        ariaLive: ariaLive\n        ariaAtomic: true\n        dataVariant: variant\n\n        View @toastAccent {\n          background: accentBg\n        }\n\n        View @toastContent {\n          if title != \"\" {\n            Text(title) @toastTitle\n          }\n          if message != \"\" {\n            Text(message) @toastMessage\n          }\n        }\n\n        if dismissible {\n          Button(\"✕\") @dismissBtn {\n            type: \"button\"\n            ariaLabel: \"Dismiss\"\n            click => dismiss()\n          }\n        }\n      }\n    }\n  }\n\n  @toastContainer {\n    flow: horizontal\n    items: center\n    content: end\n    inset: sm\n    z: toast\n  }\n\n  @toastCard {\n    flow: horizontal\n    items: center\n    content: space-between\n    gap: md\n    insetX: md\n    insetY: sm\n    corner: lg\n    elevation: md\n    surface: white\n    border: subtle\n  }\n\n  @toastAccent {\n    width: 4px\n    height: 28px\n    corner: pill\n    flexShrink: 0\n  }\n\n  @toastContent {\n    flow: vertical\n    gap: 2px\n    flexGrow: 1\n  }\n\n  @toastTitle {\n    typography: label.md\n    weight: 600\n    tone: strong\n  }\n\n  @toastMessage {\n    typography: body.sm\n    tone: muted\n  }\n\n  @dismissBtn {\n    surface: transparent\n    border: none\n    shadow: none\n    tone: muted\n    corner: md\n    insetX: xs\n    insetY: xs\n    cursor: pointer\n    transition: colors\n    when hover {\n      tone: strong\n      surface: cloud-100\n    }\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n  }\n#end view\n",
    "contractSource": "#script\n  prop title: String = \"\"\n  prop message: String = \"\"\n  prop variant: String = \"info\"\n  prop visible: Bool = true\n  prop duration: Optional<Number> = 5000\n  prop dismissible: Bool = true\n  prop ariaLive: String = \"polite\"\n  output onDismiss: Void\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "title",
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "message",
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "variant",
        "type": "String",
        "required": false,
        "defaultValue": "\"info\"",
        "event": false
      },
      {
        "name": "visible",
        "type": "Bool",
        "required": false,
        "defaultValue": "true",
        "event": false
      },
      {
        "name": "duration",
        "type": "Optional<Number>",
        "required": false,
        "defaultValue": "5000",
        "event": false
      },
      {
        "name": "dismissible",
        "type": "Bool",
        "required": false,
        "defaultValue": "true",
        "event": false
      },
      {
        "name": "ariaLive",
        "type": "String",
        "required": false,
        "defaultValue": "\"polite\"",
        "event": false
      },
      {
        "name": "onDismiss",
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
        "name": "onDismiss",
        "payloadType": "Void"
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
