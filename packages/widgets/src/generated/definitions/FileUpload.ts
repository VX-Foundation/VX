/**
 * FileUpload public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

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
    "source": "#script\n  prop field: Optional<String>\n  prop accept: String = \"*/*\"\n  prop label: String = \"Drag and drop files here, or click to browse\"\n  prop multiple: Bool = false\n\n  state chosen: String = \"\"\n\n  output onSelect: Any\n  part root: container\n  forward attributes\n  forward class\n\n  action selectFiles(files: Any) {\n    chosen = files == null || files.length == 0 ? \"\" : files.length == 1 ? files[0].name : String(files.length) + \" files selected\"\n    emit(\"onSelect\", files)\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @uploadZone {\n    Text(chosen != \"\" ? chosen : label) @uploadLabel\n\n    Input @fileInput {\n      type: \"file\"\n      accept: accept\n      ariaLabel: label\n      name: field\n      multiple: multiple\n      change => selectFiles($event)\n    }\n  }\n\n  @uploadZone {\n    position: relative\n    flow: vertical\n    items: center\n    content: center\n    gap: sm\n    inset: xl\n    corner: xl\n    surface: cloud-50\n    border: \"2px dashed cloud-300\"\n    cursor: pointer\n    transition: colors\n    when hover {\n      surface: sapphire-50\n      borderColor: sapphire-500\n    }\n  }\n\n  @uploadLabel {\n    typography: label.md\n    weight: 500\n    tone: body\n    textAlign: center\n  }\n\n  @fileInput {\n    position: absolute\n    top: 0\n    left: 0\n    width: fill\n    height: fill\n    opacity: hidden\n    cursor: pointer\n  }\n#end view\n",
    "contractSource": "#script\n  prop field: Optional<String>\n  prop accept: String = \"*/*\"\n  prop label: String = \"Drag and drop files here, or click to browse\"\n  prop multiple: Bool = false\n  output onSelect: Any\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "field",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "accept",
        "type": "String",
        "required": false,
        "defaultValue": "\"*/*\"",
        "event": false
      },
      {
        "name": "label",
        "type": "String",
        "required": false,
        "defaultValue": "\"Drag and drop files here, or click to browse\"",
        "event": false
      },
      {
        "name": "multiple",
        "type": "Bool",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "onSelect",
        "type": "Optional<Event<Any>>",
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
        "name": "onSelect",
        "payloadType": "Any"
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
