/**
 * Switch public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Switch",
    "category": "control",
    "nativeElement": "input",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {
      "type": "checkbox",
      "role": "switch"
    },
    "source": "#script\n  prop field: Optional<String>\n  prop checked: Optional<Bool> = false\n  prop disabled: Optional<Bool> = false\n  prop label: Optional<String>\n  prop labelPlacement: Optional<String> = \"end\"\n  prop size: Optional<String> = \"medium\"\n  prop color: Optional<String> = \"primary\"\n  prop name: Optional<String>\n  prop ariaLabel: Optional<String>\n\n  output change: Bool\n  part root: container\n  forward attributes\n  forward class\n\n  derive isChecked: Bool = checked ?? false\n  derive isDisabled: Bool = disabled ?? false\n  derive trackWidth: String = size == \"small\" ? \"36px\" : size == \"large\" ? \"54px\" : \"44px\"\n  derive trackHeight: String = size == \"small\" ? \"20px\" : size == \"large\" ? \"30px\" : \"24px\"\n  derive thumbSize: String = size == \"small\" ? \"14px\" : size == \"large\" ? \"22px\" : \"18px\"\n  derive thumbOffset: String = isChecked ? (size == \"small\" ? \"16px\" : size == \"large\" ? \"24px\" : \"20px\") : \"0px\"\n  derive activeTrackBg: String = !isChecked ? \"\" : color == \"success\" ? \"linear-gradient(to right, #059669, #10b981)\" : color == \"danger\" ? \"linear-gradient(to right, #dc2626, #f43f5e)\" : color == \"warning\" ? \"linear-gradient(to right, #d97706, #f59e0b)\" : \"linear-gradient(to right, #2563eb, #07b6d5)\"\n\n  action toggle() {\n    if !isDisabled {\n      emit(\"change\", !isChecked)\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @switchRoot {\n    dataChecked: isChecked\n    dataDisabled: isDisabled\n    dataSize: size\n    dataColor: color\n\n    if isChecked && (field ?? name) != null {\n      Input {\n        type: \"hidden\"\n        name: field ?? name\n        value: \"on\"\n      }\n    }\n\n    if label != null && label != \"\" && labelPlacement == \"start\" {\n      View @switchLabelWrap {\n        click => toggle()\n        Text(label) @switchLabel\n      }\n    }\n\n    Button @switchTrigger {\n      role: \"switch\"\n      type: \"button\"\n      ariaChecked: isChecked\n      ariaLabel: ariaLabel ?? label ?? name ?? \"Toggle\"\n      disabled: isDisabled\n      click => toggle()\n\n      View @switchTrack {\n        width: trackWidth\n        height: trackHeight\n        background: activeTrackBg != \"\" ? activeTrackBg : null\n\n        View @switchThumb {\n          width: thumbSize\n          height: thumbSize\n          margin: \"0 0 0 \" + thumbOffset\n        }\n      }\n    }\n\n    if label != null && label != \"\" && labelPlacement != \"start\" {\n      View @switchLabelWrap {\n        click => toggle()\n        Text(label) @switchLabel\n      }\n    }\n  }\n\n  @switchRoot {\n    display: inlineFlex\n    flow: horizontal\n    items: center\n    gap: sm\n    userSelect: none\n  }\n\n  @switchTrigger {\n    display: inlineFlex\n    padding: none\n    surface: transparent\n    border: none\n    corner: pill\n    cursor: pointer\n    flexShrink: 0\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n    when disabled {\n      opacity: 0.5\n      cursor: blocked\n    }\n  }\n\n  @switchTrack {\n    flow: horizontal\n    items: center\n    padding: 2px\n    corner: pill\n    surface: cloud-200\n    border: cloud-300\n    elevation: inner\n    transition: all\n    when hover {\n      borderColor: sapphire-400\n    }\n  }\n\n  @switchThumb {\n    corner: round\n    surface: white\n    shadow: \"0 1px 3px rgba(15, 23, 42, 0.28), 0 0 0 1px rgba(15, 23, 42, 0.06)\"\n    transition: all\n    flexShrink: 0\n  }\n\n  @switchLabelWrap {\n    display: inlineFlex\n    items: center\n    cursor: pointer\n  }\n\n  @switchLabel {\n    typography: label.md\n    weight: 500\n    tone: strong\n  }\n#end view\n",
    "contractSource": "#script\n  prop field: Optional<String>\n  prop checked: Optional<Bool> = false\n  prop disabled: Optional<Bool> = false\n  prop label: Optional<String>\n  prop labelPlacement: Optional<String> = \"end\"\n  prop size: Optional<String> = \"medium\"\n  prop color: Optional<String> = \"primary\"\n  prop name: Optional<String>\n  prop ariaLabel: Optional<String>\n  output change: Bool\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "field",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "checked",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "disabled",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "label",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "labelPlacement",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"end\"",
        "event": false
      },
      {
        "name": "size",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"medium\"",
        "event": false
      },
      {
        "name": "color",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"primary\"",
        "event": false
      },
      {
        "name": "name",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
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
        "name": "change",
        "type": "Optional<Event<Bool>>",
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
        "name": "change",
        "payloadType": "Bool"
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
