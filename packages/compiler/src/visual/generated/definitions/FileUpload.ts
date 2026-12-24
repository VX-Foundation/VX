/**
 * FileUpload compiler contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from '../contracts.js';

export const definition = Object.freeze({
    "name": "FileUpload",
    "category": "control",
    "nativeElement": "input",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {
      "type": "file"
    },
    "contractSource": "#script\n  prop field: Optional<String>\n  prop accept: String = \"*/*\"\n  prop label: String = \"Drag and drop files here, or click to browse\"\n  prop multiple: Bool = false\n  output onSelect: Any\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "field",
        "type": "Optional<String>",
        "required": false,
        "event": false
      },
      {
        "name": "accept",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "label",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "multiple",
        "type": "Bool",
        "required": false,
        "event": false
      },
      {
        "name": "onSelect",
        "type": "Optional<Event<Any>>",
        "required": false,
        "event": true
      },
      {
        "name": "class",
        "type": "Optional<String>",
        "required": false,
        "event": false
      }
    ],
    "events": [
      {
        "name": "onSelect",
        "payloadType": "Any"
      }
    ],
    "content": []
  } as const) satisfies CompilerWidgetDefinition;
