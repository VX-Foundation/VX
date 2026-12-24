/**
 * Checkbox public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Checkbox",
    "category": "control",
    "nativeElement": "input",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {
      "type": "checkbox"
    },
    "source": "#script\n  prop field: Optional<String>\n  prop checked: Optional<Bool> = false\n  prop label: Optional<String>\n  prop disabled: Optional<Bool> = false\n  prop required: Optional<Bool> = false\n  prop indeterminate: Optional<Bool> = false\n  prop name: Optional<String>\n  prop value: Optional<String>\n  prop size: Optional<String> = \"medium\"\n  prop color: Optional<String> = \"primary\"\n  prop error: Optional<String>\n  prop ariaLabel: Optional<String>\n\n  output change: Bool\n  output focus: Void\n  output blur: Void\n  part root: container\n  forward attributes\n  forward class\n\n  derive isChecked: Bool = checked ?? false\n  derive isIndeterminate: Bool = indeterminate ?? false\n  derive isActive: Bool = isChecked || isIndeterminate\n  derive isDisabled: Bool = disabled ?? false\n  derive hasError: Bool = error != null && error != \"\"\n  derive boxSize: String = size == \"small\" ? \"16px\" : size == \"large\" ? \"24px\" : \"20px\"\n  derive activeBg: String = !isActive ? \"\" : color == \"success\" ? \"linear-gradient(135deg, #059669, #10b981)\" : color == \"danger\" ? \"linear-gradient(135deg, #dc2626, #f43f5e)\" : color == \"warning\" ? \"linear-gradient(135deg, #d97706, #f59e0b)\" : \"linear-gradient(135deg, #2563eb, #07b6d5)\"\n\n  action toggle() {\n    if !isDisabled {\n      emit(\"change\", !isChecked)\n    }\n  }\n\n  action handleFocus() {\n    emit(\"focus\")\n  }\n\n  action handleBlur() {\n    emit(\"blur\")\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @checkboxWrapper {\n    dataChecked: isChecked\n    dataDisabled: isDisabled\n    dataSize: size\n    dataColor: color\n\n    if isChecked && (field ?? name) != null {\n      Input {\n        type: \"hidden\"\n        name: field ?? name\n        value: value ?? \"on\"\n      }\n    }\n\n    View @checkboxRow {\n      Button @checkboxTrigger {\n        role: \"checkbox\"\n        type: \"button\"\n        ariaChecked: isIndeterminate ? \"mixed\" : isChecked\n        ariaLabel: ariaLabel ?? label ?? name ?? \"Checkbox\"\n        ariaRequired: required ?? false\n        ariaInvalid: hasError\n        disabled: isDisabled\n        click => toggle()\n        focus => handleFocus()\n        blur => handleBlur()\n\n        View @checkboxBox {\n          width: boxSize\n          height: boxSize\n          background: activeBg != \"\" ? activeBg : null\n\n          if isIndeterminate {\n            Text(\"−\") @checkboxGlyph\n          } else if isChecked {\n            Text(\"✓\") @checkboxGlyph\n          }\n        }\n      }\n\n      if label != null && label != \"\" {\n        View @checkboxLabelWrap {\n          click => toggle()\n          Text(label) @checkboxLabel\n        }\n      }\n    }\n\n    if hasError {\n      Text(error) @checkboxError {\n        role: \"alert\"\n      }\n    }\n  }\n\n  @checkboxWrapper {\n    display: inlineFlex\n    flow: vertical\n    gap: xs\n    userSelect: none\n  }\n\n  @checkboxRow {\n    flow: horizontal\n    items: center\n    gap: sm\n  }\n\n  @checkboxTrigger {\n    display: inlineFlex\n    padding: none\n    surface: transparent\n    border: none\n    corner: sm\n    cursor: pointer\n    flexShrink: 0\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n    when disabled {\n      opacity: 0.5\n      cursor: blocked\n    }\n  }\n\n  @checkboxBox {\n    flow: horizontal\n    items: center\n    content: center\n    corner: sm\n    surface: white\n    border: input\n    transition: all\n    when hover {\n      borderColor: sapphire-500\n    }\n  }\n\n  @checkboxGlyph {\n    typography: label.sm\n    weight: 700\n    lineHeight: 1\n    tone: white\n  }\n\n  @checkboxLabelWrap {\n    display: inlineFlex\n    items: center\n    cursor: pointer\n  }\n\n  @checkboxLabel {\n    typography: label.md\n    weight: 500\n    tone: strong\n  }\n\n  @checkboxError {\n    typography: body.xs\n    tone: danger\n  }\n#end view\n",
    "contractSource": "#script\n  prop field: Optional<String>\n  prop checked: Optional<Bool> = false\n  prop label: Optional<String>\n  prop disabled: Optional<Bool> = false\n  prop required: Optional<Bool> = false\n  prop indeterminate: Optional<Bool> = false\n  prop name: Optional<String>\n  prop value: Optional<String>\n  prop size: Optional<String> = \"medium\"\n  prop color: Optional<String> = \"primary\"\n  prop error: Optional<String>\n  prop ariaLabel: Optional<String>\n  output change: Bool\n  output focus: Void\n  output blur: Void\n  prop class: Optional<String>\n#end script\n",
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
        "name": "label",
        "type": "Optional<String>",
        "required": false,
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
        "name": "indeterminate",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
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
        "name": "value",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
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
        "type": "Optional<Event<Bool>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "focus",
        "type": "Optional<Event<Void>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "blur",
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
        "name": "change",
        "payloadType": "Bool"
      },
      {
        "name": "focus",
        "payloadType": "Void"
      },
      {
        "name": "blur",
        "payloadType": "Void"
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
