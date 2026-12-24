/**
 * DatePicker public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "DatePicker",
    "category": "control",
    "nativeElement": "input",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": "value",
    "defaults": {
      "type": "date"
    },
    "source": "#script\n  prop field: Optional<String>\n  prop value: String = \"\"\n  prop placeholder: String = \"Select date...\"\n  prop label: String = \"Select date\"\n\n  output onChange: String\n  part root: control\n  forward attributes\n  forward class\n\n  action notifyChange(nextValue: String) {\n    emit(\"onChange\", nextValue)\n  }\n#end script\n\n#view\n  Input @forward @part(name: root) @dateInput {\n    value: value\n    placeholder: placeholder\n    ariaLabel: label\n    type: \"date\"\n    name: field\n    change => notifyChange($event)\n  }\n\n  @dateInput {\n    surface: white\n    border: input\n    tone: strong\n    corner: md\n    inset: control.md\n    transition: colors\n    when hover {\n      borderColor: sapphire-400\n    }\n    when focusVisible {\n      outline: focus\n      outlineOffset: 2px\n    }\n  }\n#end view\n",
    "contractSource": "#script\n  prop field: Optional<String>\n  prop value: String = \"\"\n  prop placeholder: String = \"Select date...\"\n  prop label: String = \"Select date\"\n  output onChange: String\n  prop class: Optional<String>\n#end script\n",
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
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "placeholder",
        "type": "String",
        "required": false,
        "defaultValue": "\"Select date...\"",
        "event": false
      },
      {
        "name": "label",
        "type": "String",
        "required": false,
        "defaultValue": "\"Select date\"",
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
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
