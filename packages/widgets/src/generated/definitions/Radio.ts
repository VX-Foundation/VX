/**
 * Radio public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Radio",
    "category": "control",
    "nativeElement": "input",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {
      "type": "radio"
    },
    "source": "#script\n  prop field: Optional<String>\n  prop selected: Optional<Bool> = false\n  prop label: Optional<String>\n  prop value: Optional<String>\n  prop name: String\n  prop disabled: Optional<Bool> = false\n  prop required: Optional<Bool> = false\n  prop size: Optional<String> = \"medium\"\n  prop color: Optional<String> = \"primary\"\n  prop error: Optional<String>\n  prop ariaLabel: Optional<String>\n\n  output change: String\n  part root: container\n  forward attributes\n  forward class\n\n  derive isSelected: Bool = selected ?? false\n  derive isDisabled: Bool = disabled ?? false\n  derive hasError: Bool = error != null && error != \"\"\n  derive outerSize: String = size == \"small\" ? \"16px\" : size == \"large\" ? \"24px\" : \"20px\"\n  derive dotSize: String = size == \"small\" ? \"6px\" : size == \"large\" ? \"10px\" : \"8px\"\n  derive activeBg: String = !isSelected ? \"\" : color == \"success\" ? \"linear-gradient(135deg, #059669, #10b981)\" : color == \"danger\" ? \"linear-gradient(135deg, #dc2626, #f43f5e)\" : color == \"warning\" ? \"linear-gradient(135deg, #d97706, #f59e0b)\" : \"linear-gradient(135deg, #2563eb, #07b6d5)\"\n\n  action moveOption(key: String, native: Any) {\n    if key == \"ArrowRight\" || key == \"ArrowDown\" || key == \"ArrowLeft\" || key == \"ArrowUp\" {\n      native.preventDefault()\n      const group = Array.prototype.slice.call(native.target.ownerDocument.querySelectorAll(\"[role=radio][data-radio-name]\")).filter((item) => item.getAttribute(\"data-radio-name\") == name && !item.disabled)\n      const current = group.indexOf(native.target.closest(\"[role=radio]\"))\n      const next = key == \"ArrowRight\" || key == \"ArrowDown\" ? (current + 1) % group.length : (current - 1 + group.length) % group.length\n      group[next].focus()\n      group[next].click()\n    }\n  }\n\n  action selectOption(native: Any) {\n    if !isDisabled {\n      // A click does not focus a button in every browser, and the arrow keys need the focus here.\n      if native != null && native.target.closest(\"[role=radio]\") != null {\n        native.target.closest(\"[role=radio]\").focus()\n      }\n      emit(\"change\", value ?? name)\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @radioWrapper {\n    dataSelected: isSelected\n    dataDisabled: isDisabled\n    dataSize: size\n    dataColor: color\n\n    if isSelected && (field ?? name) != null {\n      Input {\n        type: \"hidden\"\n        name: field ?? name\n        value: value ?? name\n      }\n    }\n\n    View @radioRow {\n      Button @radioTrigger {\n        role: \"radio\"\n        type: \"button\"\n        ariaChecked: isSelected\n        ariaLabel: ariaLabel ?? label ?? value ?? name\n        ariaRequired: required ?? false\n        ariaInvalid: hasError\n        disabled: isDisabled\n        dataRadioName: name\n        click => selectOption($nativeEvent)\n        keyDown => moveOption($event, $nativeEvent)\n\n        View @radioRing {\n          width: outerSize\n          height: outerSize\n          background: activeBg != \"\" ? activeBg : null\n\n          if isSelected {\n            View @radioDot {\n              width: dotSize\n              height: dotSize\n            }\n          }\n        }\n      }\n\n      if label != null && label != \"\" {\n        View @radioLabelWrap {\n          click => selectOption(null)\n          Text(label) @radioLabel\n        }\n      }\n    }\n\n    if hasError {\n      Text(error) @radioError {\n        role: \"alert\"\n      }\n    }\n  }\n\n  @radioWrapper {\n    display: inlineFlex\n    flow: vertical\n    gap: xs\n    userSelect: none\n  }\n\n  @radioRow {\n    flow: horizontal\n    items: center\n    gap: sm\n  }\n\n  @radioTrigger {\n    display: inlineFlex\n    padding: none\n    surface: transparent\n    border: none\n    corner: round\n    cursor: pointer\n    flexShrink: 0\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n    when disabled {\n      opacity: 0.5\n      cursor: blocked\n    }\n  }\n\n  @radioRing {\n    flow: horizontal\n    items: center\n    content: center\n    corner: round\n    surface: white\n    border: input\n    transition: all\n    when hover {\n      borderColor: sapphire-500\n    }\n  }\n\n  @radioDot {\n    corner: round\n    surface: white\n    shadow: \"0 1px 2px rgba(15, 23, 42, 0.25)\"\n  }\n\n  @radioLabelWrap {\n    display: inlineFlex\n    items: center\n    cursor: pointer\n  }\n\n  @radioLabel {\n    typography: label.md\n    weight: 500\n    tone: strong\n  }\n\n  @radioError {\n    typography: body.xs\n    tone: danger\n  }\n#end view\n",
    "contractSource": "#script\n  prop field: Optional<String>\n  prop selected: Optional<Bool> = false\n  prop label: Optional<String>\n  prop value: Optional<String>\n  prop name: String\n  prop disabled: Optional<Bool> = false\n  prop required: Optional<Bool> = false\n  prop size: Optional<String> = \"medium\"\n  prop color: Optional<String> = \"primary\"\n  prop error: Optional<String>\n  prop ariaLabel: Optional<String>\n  output change: String\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "field",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "selected",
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
        "name": "value",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "name",
        "type": "String",
        "required": true,
        "defaultValue": null,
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
        "name": "required",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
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
        "name": "error",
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
        "type": "Optional<Event<String>>",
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
        "payloadType": "String"
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
