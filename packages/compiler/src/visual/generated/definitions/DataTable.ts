/**
 * DataTable compiler contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { CompilerWidgetDefinition } from '../contracts.js';

export const definition = Object.freeze({
    "name": "DataTable",
    "category": "data",
    "nativeElement": "table",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "contractSource": "#script\n  prop items: List<Any> = []\n  prop page: Number = 1\n  prop pageSize: Number = 10\n  prop totalItems: Optional<Number>\n  prop sortBy: Optional<String>\n  prop sortDirection: String = \"asc\"\n  prop ariaLabel: String = \"Data Table\"\n  prop emptyMessage: String = \"No records found\"\n  output onPageChange: Number\n  output onSortChange: String\n  output onRowClick: Any\n  content default: optional\n  content header: optional\n  content pagination: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "items",
        "type": "List<Any>",
        "required": false,
        "event": false
      },
      {
        "name": "page",
        "type": "Number",
        "required": false,
        "event": false
      },
      {
        "name": "pageSize",
        "type": "Number",
        "required": false,
        "event": false
      },
      {
        "name": "totalItems",
        "type": "Optional<Number>",
        "required": false,
        "event": false
      },
      {
        "name": "sortBy",
        "type": "Optional<String>",
        "required": false,
        "event": false
      },
      {
        "name": "sortDirection",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "emptyMessage",
        "type": "String",
        "required": false,
        "event": false
      },
      {
        "name": "onPageChange",
        "type": "Optional<Event<Number>>",
        "required": false,
        "event": true
      },
      {
        "name": "onSortChange",
        "type": "Optional<Event<String>>",
        "required": false,
        "event": true
      },
      {
        "name": "onRowClick",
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
        "name": "onPageChange",
        "payloadType": "Number"
      },
      {
        "name": "onSortChange",
        "payloadType": "String"
      },
      {
        "name": "onRowClick",
        "payloadType": "Any"
      }
    ],
    "content": [
      {
        "name": "default",
        "cardinality": "optional",
        "required": false
      },
      {
        "name": "header",
        "cardinality": "optional",
        "required": false
      },
      {
        "name": "pagination",
        "cardinality": "optional",
        "required": false
      }
    ]
  } as const) satisfies CompilerWidgetDefinition;
