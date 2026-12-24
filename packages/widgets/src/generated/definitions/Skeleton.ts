/**
 * Skeleton public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Skeleton",
    "category": "feedback",
    "nativeElement": "div",
    "groups": [],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop width: String = \"fill\"\n  prop height: String = \"md\"\n\n  derive boxWidth: String = width == \"fill\" ? \"100%\" : width\n  derive boxHeight: String = height == \"sm\" ? \"12px\" : height == \"md\" ? \"20px\" : height == \"lg\" ? \"32px\" : height\n\n  part root: container\n  forward attributes\n  forward class\n#end script\n\n#view\n  View @forward @part(name: root) @skeletonBox {\n    ariaHidden: true\n    width: boxWidth\n    height: boxHeight\n  }\n\n  @skeletonBox {\n    surface: cloud-200\n    corner: md\n    opacity: loading\n    animation: \"vx-pulse 1.5s ease-in-out infinite\"\n    transition: opacity\n  }\n#end view\n",
    "contractSource": "#script\n  prop width: String = \"fill\"\n  prop height: String = \"md\"\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "width",
        "type": "String",
        "required": false,
        "defaultValue": "\"fill\"",
        "event": false
      },
      {
        "name": "height",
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
