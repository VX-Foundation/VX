/**
 * Select public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Select",
    "category": "control",
    "nativeElement": "select",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": "value",
    "defaults": {},
    "source": "#script\n  prop field: Optional<String>\n  prop value: Optional<String>\n  prop options: List<Any> = []\n  prop placeholder: Optional<String> = \"Select an option...\"\n  prop label: Optional<String>\n  prop disabled: Optional<Bool> = false\n  prop required: Optional<Bool> = false\n  prop multiple: Optional<Bool> = false\n  prop name: Optional<String>\n  prop size: Optional<String> = \"medium\"\n  prop ariaLabel: Optional<String>\n  prop ariaLabelledBy: Optional<String>\n  prop error: Optional<String>\n  prop helperText: Optional<String>\n\n  state open: Bool = false\n\n  output change: String\n  output focus: Void\n  output blur: Void\n  part root: container\n  forward attributes\n  forward class\n\n  derive isDisabled: Bool = disabled ?? false\n  derive hasError: Bool = error != null && error != \"\"\n  derive hasValue: Bool = value != null && value != \"\"\n  derive selectedOption: Any = options.find((opt) => String(opt.value ?? opt) == String(value ?? \"\"))\n  derive displayText: String = selectedOption != null ? String(selectedOption.label ?? selectedOption.text ?? selectedOption.name ?? selectedOption.value ?? selectedOption) : (placeholder ?? \"Select an option...\")\n\n  action toggleOpen() {\n    if !isDisabled {\n      open = !open\n    }\n  }\n\n  action pickOption(nextValue: String) {\n    if !isDisabled {\n      emit(\"change\", nextValue)\n      if !(multiple ?? false) {\n        open = false\n      }\n    }\n  }\n\n  action handleKey(key: String) {\n    if key == \"Escape\" && open {\n      open = false\n    }\n    if !open && !isDisabled && (key == \"ArrowDown\" || key == \"Enter\" || key == \" \") {\n      open = true\n    }\n  }\n\n  action handleFocus() {\n    emit(\"focus\")\n  }\n\n  action handleBlur() {\n    emit(\"blur\")\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @selectRoot {\n    dataSelectOpen: open\n    dataSize: size ?? \"medium\"\n    dataHasValue: hasValue\n    dataInvalid: hasError\n    dataDisabled: isDisabled\n\n    if label != null && label != \"\" {\n      Text(label) @selectLabel\n    }\n\n    View @selectControl {\n      keyDown => handleKey($event)\n\n      Button @selectTrigger {\n        type: \"button\"\n        role: \"combobox\"\n        ariaExpanded: open\n        ariaHaspopup: \"listbox\"\n        ariaLabel: ariaLabel ?? label ?? name ?? \"Select\"\n        ariaLabelledBy: ariaLabelledBy\n        ariaRequired: required ?? false\n        ariaInvalid: hasError\n        disabled: isDisabled\n        click => toggleOpen()\n        focus => handleFocus()\n        blur => handleBlur()\n\n        Text(displayText) @selectValue\n      }\n\n      if open {\n        View @selectDropdown {\n          role: \"listbox\"\n          ariaLabel: ariaLabel ?? label ?? \"Options\"\n\n          if options.length == 0 {\n            Text(\"No options available\") @selectEmpty\n          } else {\n            for option in options keyed(String(option.value ?? option)) {\n              Button(String(option.label ?? option.text ?? option.name ?? option.value ?? option)) @selectOption {\n                type: \"button\"\n                role: \"option\"\n                ariaSelected: String(option.value ?? option) == String(value ?? \"\")\n                disabled: option.disabled == true\n                click => pickOption(String(option.value ?? option))\n              }\n            }\n          }\n        }\n      }\n    }\n\n    if helperText != null && helperText != \"\" {\n      Text(helperText) @selectHelper\n    }\n\n    if hasError {\n      Text(error) @selectError {\n        role: \"alert\"\n      }\n    }\n  }\n\n  @selectRoot {\n    flow: vertical\n    gap: xs\n    width: fill\n  }\n\n  @selectLabel {\n    typography: label.md\n    weight: 500\n    tone: strong\n  }\n\n  @selectControl {\n    position: relative\n    width: fill\n  }\n\n  @selectTrigger {\n    flow: horizontal\n    content: space-between\n    items: center\n    gap: sm\n    width: fill\n    insetX: 0.875rem\n    insetY: 0.5625rem\n    surface: white\n    border: input\n    corner: md\n    shadow: \"0 1px 2px rgba(15, 23, 42, 0.05)\"\n    tone: strong\n    typography: body.md\n    weight: 500\n    textAlign: left\n    cursor: pointer\n    transition: all\n    when hover {\n      borderColor: steel-400\n      surface: cloud-50\n    }\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n    when disabled {\n      opacity: 0.55\n      cursor: blocked\n    }\n  }\n\n  @selectValue {\n    flexGrow: 1\n    overflow: hidden\n    textOverflow: ellipsis\n    whiteSpace: nowrap\n  }\n\n  @selectDropdown {\n    position: absolute\n    top: \"calc(100% + 6px)\"\n    left: 0\n    right: 0\n    flow: vertical\n    gap: 2px\n    padding: 0.375rem\n    maxHeight: 240px\n    overflowY: auto\n    surface: white\n    border: subtle\n    corner: lg\n    shadow: \"0 12px 32px -4px rgba(15, 23, 42, 0.14), 0 4px 12px -2px rgba(15, 23, 42, 0.06)\"\n    z: overlay\n  }\n\n  @selectOption {\n    flow: horizontal\n    content: space-between\n    items: center\n    gap: sm\n    width: fill\n    insetX: 0.625rem\n    insetY: 0.5rem\n    surface: transparent\n    border: none\n    shadow: none\n    corner: md\n    tone: body\n    typography: label.md\n    weight: 500\n    textAlign: left\n    cursor: pointer\n    transition: colors\n    when hover {\n      surface: cloud-100\n      tone: strong\n    }\n    when selected {\n      surface: sapphire-50\n      tone: sapphire-700\n    }\n    when focusVisible {\n      outline: focus\n      outlineOffset: -2px\n    }\n    when disabled {\n      opacity: 0.45\n      cursor: blocked\n    }\n  }\n\n  @selectEmpty {\n    insetX: sm\n    insetY: md\n    typography: body.sm\n    tone: muted\n    textAlign: center\n  }\n\n  @selectHelper {\n    typography: body.xs\n    tone: muted\n  }\n\n  @selectError {\n    typography: body.xs\n    weight: 500\n    tone: danger\n  }\n#end view\n",
    "contractSource": "#script\n  prop field: Optional<String>\n  prop value: Optional<String>\n  prop options: List<Any> = []\n  prop placeholder: Optional<String> = \"Select an option...\"\n  prop label: Optional<String>\n  prop disabled: Optional<Bool> = false\n  prop required: Optional<Bool> = false\n  prop multiple: Optional<Bool> = false\n  prop name: Optional<String>\n  prop size: Optional<String> = \"medium\"\n  prop ariaLabel: Optional<String>\n  prop ariaLabelledBy: Optional<String>\n  prop error: Optional<String>\n  prop helperText: Optional<String>\n  output change: String\n  output focus: Void\n  output blur: Void\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "field",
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
        "name": "options",
        "type": "List<Any>",
        "required": false,
        "defaultValue": "[]",
        "event": false
      },
      {
        "name": "placeholder",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"Select an option...\"",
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
        "name": "multiple",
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
        "name": "size",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"medium\"",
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
        "name": "ariaLabelledBy",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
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
        "name": "helperText",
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
        "payloadType": "String"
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
