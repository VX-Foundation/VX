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
    "source": "#script\n  prop field: Optional<String>\n  prop accept: String = \"*/*\"\n  prop label: String = \"Drag and drop files here, or click to browse\"\n\n  output onSelect: Void\n  part root: container\n  forward attributes\n  forward class\n\n  action selectFiles() {\n    emit(\"onSelect\")\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @uploadZone {\n    Text(label) @uploadLabel\n\n    Input @fileInput {\n      type: \"file\"\n      accept: accept\n      ariaLabel: label\n      change => selectFiles()\n    }\n  }\n\n  @uploadZone {\n    position: relative\n    flow: vertical\n    items: center\n    content: center\n    gap: sm\n    inset: xl\n    corner: xl\n    surface: cloud-50\n    border: \"2px dashed cloud-300\"\n    cursor: pointer\n    transition: colors\n    when hover {\n      surface: sapphire-50\n      borderColor: sapphire-500\n    }\n  }\n\n  @uploadLabel {\n    typography: label.md\n    weight: 500\n    tone: body\n    textAlign: center\n  }\n\n  @fileInput {\n    position: absolute\n    top: 0\n    left: 0\n    width: fill\n    height: fill\n    opacity: hidden\n    cursor: pointer\n  }\n#end view\n",
    "contractSource": "#script\n  prop field: Optional<String>\n  prop accept: String = \"*/*\"\n  prop label: String = \"Drag and drop files here, or click to browse\"\n  output onSelect: Void\n  prop class: Optional<String>\n#end script\n",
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
        "name": "onSelect",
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
        "name": "onSelect",
        "payloadType": "Void"
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
