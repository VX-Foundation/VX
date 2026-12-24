/**
 * Combobox public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Combobox",
    "category": "control",
    "nativeElement": "div",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": "value",
    "defaults": {},
    "source": "#script\n  prop value: Optional<String>\n  prop placeholder: String = \"Search...\"\n  prop options: List<Any> = []\n  prop open: Bool = false\n  prop disabled: Bool = false\n  prop required: Bool = false\n  prop ariaLabel: String = \"Combobox\"\n\n  output onChange: String\n  output onSearch: String\n  output onOpenChange: Bool\n  content default: optional\n  part root: container\n  forward attributes\n  forward class\n\n  derive displayValue: String = String((options.find((option) => String(option.value ?? option) == value) ?? {}).label ?? value ?? \"\")\n\n  action search(text: String) {\n    emit(\"onSearch\", text)\n    if !open {\n      emit(\"onOpenChange\", true)\n    }\n  }\n\n  action openList() {\n    if !open && !disabled {\n      emit(\"onOpenChange\", true)\n    }\n  }\n\n  action choose(next: String) {\n    emit(\"onChange\", next)\n    emit(\"onOpenChange\", false)\n  }\n\n  action closeOutside() {\n    if open {\n      emit(\"onOpenChange\", false)\n    }\n  }\n\n  action handleKey(key: String, native: Any) {\n    if key == \"Escape\" && open {\n      emit(\"onOpenChange\", false)\n    }\n    if key == \"ArrowDown\" {\n      native.preventDefault()\n      if !open && !disabled {\n        emit(\"onOpenChange\", true)\n      }\n      if open && native.target.parentElement.querySelector(\"[role=option]\") != null {\n        native.target.parentElement.querySelector(\"[role=option]\").focus()\n      }\n    }\n  }\n\n  action optionKey(key: String, native: Any) {\n    if key == \"ArrowDown\" {\n      native.preventDefault()\n      if native.target.nextElementSibling != null {\n        native.target.nextElementSibling.focus()\n      }\n    }\n    if key == \"ArrowUp\" {\n      native.preventDefault()\n      if native.target.previousElementSibling != null {\n        native.target.previousElementSibling.focus()\n      } else {\n        native.target.closest(\"[role=listbox]\").parentElement.querySelector(\"input\").focus()\n      }\n    }\n    if key == \"Escape\" {\n      native.target.closest(\"[role=listbox]\").parentElement.querySelector(\"input\").focus()\n      emit(\"onOpenChange\", false)\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @comboboxWrapper {\n    pressOutside => closeOutside()\n    Input @comboboxInput {\n      role: \"combobox\"\n      value: displayValue\n      placeholder: placeholder\n      ariaLabel: ariaLabel\n      ariaExpanded: open\n      ariaAutocomplete: \"list\"\n      disabled: disabled\n      required: required\n      autoComplete: \"off\"\n      change => search($event)\n      focus => openList()\n      keyDown => handleKey($event, $nativeEvent)\n    }\n\n    if open {\n      View @comboboxDropdown {\n        role: \"listbox\"\n        ariaLabel: ariaLabel\n\n        for option in options keyed(String(option.value ?? option)) {\n          Button(String(option.label ?? option.value ?? option)) @comboboxOption {\n            type: \"button\"\n            role: \"option\"\n            ariaSelected: String(option.value ?? option) == value\n            click => choose(String(option.value ?? option))\n            keyDown => optionKey($event, $nativeEvent)\n          }\n        }\n\n        Content(default)\n      }\n    }\n  }\n\n  @comboboxWrapper {\n    position: relative\n    flow: vertical\n    gap: xs\n    width: fill\n  }\n\n  @comboboxInput {\n    surface: white\n    border: input\n    tone: strong\n    corner: md\n    insetX: sm\n    insetY: sm\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n  }\n\n  @comboboxDropdown {\n    position: absolute\n    top: \"calc(100% + 4px)\"\n    left: 0\n    right: 0\n    flow: vertical\n    surface: white\n    border: subtle\n    corner: lg\n    elevation: md\n    z: overlay\n    inset: xs\n    gap: 2px\n  }\n\n  @comboboxOption {\n    flow: horizontal\n    content: start\n    width: fill\n    surface: transparent\n    border: none\n    shadow: none\n    tone: body\n    corner: md\n    insetX: sm\n    insetY: xs\n    typography: label.md\n    weight: 500\n    cursor: pointer\n    transition: colors\n    when hover {\n      surface: cloud-100\n      tone: strong\n    }\n    when selected {\n      surface: sapphire-50\n      tone: sapphire-700\n    }\n  }\n#end view\n",
    "contractSource": "#script\n  prop value: Optional<String>\n  prop placeholder: String = \"Search...\"\n  prop options: List<Any> = []\n  prop open: Bool = false\n  prop disabled: Bool = false\n  prop required: Bool = false\n  prop ariaLabel: String = \"Combobox\"\n  output onChange: String\n  output onSearch: String\n  output onOpenChange: Bool\n  content default: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "value",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "placeholder",
        "type": "String",
        "required": false,
        "defaultValue": "\"Search...\"",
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
        "name": "open",
        "type": "Bool",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "disabled",
        "type": "Bool",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "required",
        "type": "Bool",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "String",
        "required": false,
        "defaultValue": "\"Combobox\"",
        "event": false
      },
      {
        "name": "onChange",
        "type": "Optional<Event<String>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "onSearch",
        "type": "Optional<Event<String>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "onOpenChange",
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
        "name": "onChange",
        "payloadType": "String"
      },
      {
        "name": "onSearch",
        "payloadType": "String"
      },
      {
        "name": "onOpenChange",
        "payloadType": "Bool"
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
