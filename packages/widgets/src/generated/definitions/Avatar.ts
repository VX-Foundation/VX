/**
 * Avatar public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Avatar",
    "category": "display",
    "nativeElement": "span",
    "groups": [
      "text"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop name: String = \"User\"\n  prop src: String = \"\"\n  prop size: String = \"md\"\n\n  state failedSrc: String = \"\"\n\n  derive dimension: String = size == \"sm\" ? \"28px\" : size == \"lg\" ? \"56px\" : size == \"xl\" ? \"72px\" : \"40px\"\n\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @avatarWrapper {\n    width: dimension\n    height: dimension\n    dataSize: size\n\n    if src != \"\" && failedSrc != src {\n      Image @avatarImage {\n        src: src\n        alt: name\n        error => failedSrc = src\n      }\n    } else {\n      Text(name.slice(0, 2).toUpperCase()) @avatarInitials {\n        ariaLabel: name\n      }\n    }\n  }\n\n  @avatarWrapper {\n    display: inlineFlex\n    flow: horizontal\n    items: center\n    content: center\n    corner: round\n    overflow: hidden\n    gradient: \"topRight sapphire-600 sky-500\"\n    border: \"2px solid white\"\n    shadow: \"0 2px 8px rgba(37, 99, 235, 0.24)\"\n    flexShrink: 0\n  }\n\n  @avatarImage {\n    width: fill\n    height: fill\n    objectFit: cover\n    corner: round\n  }\n\n  @avatarInitials {\n    typography: label.sm\n    weight: 700\n    letterSpacing: 0.02em\n    tone: white\n  }\n#end view\n",
    "contractSource": "#script\n  prop name: String = \"User\"\n  prop src: String = \"\"\n  prop size: String = \"md\"\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "name",
        "type": "String",
        "required": false,
        "defaultValue": "\"User\"",
        "event": false
      },
      {
        "name": "src",
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "size",
        "type": "String",
        "required": false,
        "defaultValue": "\"md\"",
        "event": false
      },
      {
        "name": "class",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      }
    ],
    "events": [],
    "content": []
  } as const) satisfies WidgetDefinition;
