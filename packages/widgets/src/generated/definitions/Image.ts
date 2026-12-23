/**
 * Image public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Image",
    "category": "media",
    "nativeElement": "img",
    "groups": [
      "media"
    ],
    "callProperty": null,
    "defaults": {
      "loading": "lazy",
      "decoding": "async"
    },
    "source": "#script\n  prop src: String\n  prop alt: Optional<String> = \"\"\n  prop decorative: Optional<Bool> = false\n  prop intrinsicWidth: Optional<Int>\n  prop intrinsicHeight: Optional<Int>\n  prop optimize: Optional<Bool> = false\n  prop quality: Optional<Int> = 75\n  prop responsive: Optional<Bool> = false\n  prop sizes: Optional<String>\n  prop placeholder: Optional<String> = \"none\"\n  prop loading: Optional<String> = \"lazy\"\n  prop decoding: Optional<String> = \"async\"\n  prop priority: Optional<String> = \"auto\"\n  prop crossOrigin: Optional<String>\n  prop referrerPolicy: Optional<String>\n  prop fallbackSrc: Optional<String>\n\n  prop load: Optional<Event<Void>>\n  prop error: Optional<Event<Void>>\n#end script\n",
    "contractSource": "#script\n  prop src: String\n  prop alt: Optional<String> = \"\"\n  prop decorative: Optional<Bool> = false\n  prop intrinsicWidth: Optional<Int>\n  prop intrinsicHeight: Optional<Int>\n  prop optimize: Optional<Bool> = false\n  prop quality: Optional<Int> = 75\n  prop responsive: Optional<Bool> = false\n  prop sizes: Optional<String>\n  prop placeholder: Optional<String> = \"none\"\n  prop loading: Optional<String> = \"lazy\"\n  prop decoding: Optional<String> = \"async\"\n  prop priority: Optional<String> = \"auto\"\n  prop crossOrigin: Optional<String>\n  prop referrerPolicy: Optional<String>\n  prop fallbackSrc: Optional<String>\n  prop load: Optional<Event<Void>>\n  prop error: Optional<Event<Void>>\n#end script\n",
    "properties": [
      {
        "name": "src",
        "type": "String",
        "required": true,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "alt",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "decorative",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "intrinsicWidth",
        "type": "Optional<Int>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "intrinsicHeight",
        "type": "Optional<Int>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "optimize",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "quality",
        "type": "Optional<Int>",
        "required": false,
        "defaultValue": "75",
        "event": false
      },
      {
        "name": "responsive",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "sizes",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "placeholder",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"none\"",
        "event": false
      },
      {
        "name": "loading",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"lazy\"",
        "event": false
      },
      {
        "name": "decoding",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"async\"",
        "event": false
      },
      {
        "name": "priority",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"auto\"",
        "event": false
      },
      {
        "name": "crossOrigin",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "referrerPolicy",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "fallbackSrc",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "load",
        "type": "Optional<Event<Void>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "error",
        "type": "Optional<Event<Void>>",
        "required": false,
        "defaultValue": null,
        "event": true
      }
    ],
    "events": [
      {
        "name": "load",
        "payloadType": "Void"
      },
      {
        "name": "error",
        "payloadType": "Void"
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
