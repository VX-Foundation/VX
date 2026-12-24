/**
 * DataTable public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "DataTable",
    "category": "data",
    "nativeElement": "table",
    "groups": [
      "container"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop items: List<Any> = []\n  prop page: Number = 1\n  prop pageSize: Number = 10\n  prop totalItems: Optional<Number>\n  prop sortBy: Optional<String>\n  prop sortDirection: String = \"asc\"\n  prop ariaLabel: String = \"Data Table\"\n  prop emptyMessage: String = \"No records found\"\n\n  derive total: Number = totalItems ?? items.length\n  derive pageCount: Number = Math.max(1, Math.ceil(total / Math.max(1, pageSize)))\n\n  output onPageChange: Number\n  output onSortChange: String\n  output onRowClick: Any\n  content default: optional\n  content header: optional\n  content pagination: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action nextPage() {\n    if page < pageCount {\n      emit(\"onPageChange\", page + 1)\n    }\n  }\n\n  action prevPage() {\n    if page > 1 {\n      emit(\"onPageChange\", page - 1)\n    }\n  }\n\n  action sort(native: Any) {\n    if native.target.closest(\"[data-sort]\") != null {\n      emit(\"onSortChange\", native.target.closest(\"[data-sort]\").getAttribute(\"data-sort\"))\n    }\n  }\n\n  action rowClick(native: Any) {\n    if native.target.closest(\"[data-row]\") != null {\n      emit(\"onRowClick\", native.target.closest(\"[data-row]\").getAttribute(\"data-row\"))\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @tableContainer {\n    role: \"region\"\n    ariaLabel: ariaLabel\n    dataSortBy: sortBy\n    dataSortDirection: sortDirection\n\n    View @tableHeader {\n      click => sort($nativeEvent)\n      Content(header)\n    }\n\n    View @tableBody {\n      click => rowClick($nativeEvent)\n      if total == 0 {\n        Text(emptyMessage) @tableEmpty\n      } else {\n        Content(default)\n      }\n    }\n\n    View @tablePagination {\n      Content(pagination)\n\n      View @paginationControls {\n        Button(\"Previous\") @prevBtn {\n          type: \"button\"\n          disabled: page <= 1\n          click => prevPage()\n        }\n        Text(\"Page \" + String(page) + \" of \" + String(pageCount)) @pageIndicator\n        Button(\"Next\") @nextBtn {\n          type: \"button\"\n          disabled: page >= pageCount\n          click => nextPage()\n        }\n      }\n    }\n  }\n\n  @tableContainer {\n    flow: vertical\n    width: fill\n    surface: white\n    border: subtle\n    corner: xl\n    elevation: xs\n    overflow: hidden\n  }\n\n  @tableHeader {\n    flow: horizontal\n    content: space-between\n    items: center\n    borderBottom: subtle\n    insetX: md\n    insetY: sm\n    surface: cloud-50\n  }\n\n  @tableBody {\n    flow: vertical\n    width: fill\n    inset: md\n    tone: body\n  }\n\n  @tablePagination {\n    flow: horizontal\n    content: space-between\n    items: center\n    borderTop: subtle\n    insetX: md\n    insetY: sm\n    surface: cloud-50\n  }\n\n  @paginationControls {\n    flow: horizontal\n    items: center\n    gap: sm\n  }\n\n  @prevBtn {\n    surface: white\n    tone: strong\n    border: input\n    shadow: none\n    corner: md\n    insetX: sm\n    insetY: xs\n    typography: label.sm\n    weight: 600\n    cursor: pointer\n    when hover {\n      surface: cloud-100\n    }\n  }\n\n  @pageIndicator {\n    typography: body.sm\n    weight: 500\n    tone: muted\n  }\n\n  @nextBtn {\n    surface: white\n    tone: strong\n    border: input\n    shadow: none\n    corner: md\n    insetX: sm\n    insetY: xs\n    typography: label.sm\n    weight: 600\n    cursor: pointer\n    when hover {\n      surface: cloud-100\n    }\n  }\n\n  @tableEmpty {\n    typography: body.md\n    tone: muted\n    textAlign: center\n    insetY: lg\n  }\n#end view\n",
    "contractSource": "#script\n  prop items: List<Any> = []\n  prop page: Number = 1\n  prop pageSize: Number = 10\n  prop totalItems: Optional<Number>\n  prop sortBy: Optional<String>\n  prop sortDirection: String = \"asc\"\n  prop ariaLabel: String = \"Data Table\"\n  prop emptyMessage: String = \"No records found\"\n  output onPageChange: Number\n  output onSortChange: String\n  output onRowClick: Any\n  content default: optional\n  content header: optional\n  content pagination: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "items",
        "type": "List<Any>",
        "required": false,
        "defaultValue": "[]",
        "event": false
      },
      {
        "name": "page",
        "type": "Number",
        "required": false,
        "defaultValue": "1",
        "event": false
      },
      {
        "name": "pageSize",
        "type": "Number",
        "required": false,
        "defaultValue": "10",
        "event": false
      },
      {
        "name": "totalItems",
        "type": "Optional<Number>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "sortBy",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "sortDirection",
        "type": "String",
        "required": false,
        "defaultValue": "\"asc\"",
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "String",
        "required": false,
        "defaultValue": "\"Data Table\"",
        "event": false
      },
      {
        "name": "emptyMessage",
        "type": "String",
        "required": false,
        "defaultValue": "\"No records found\"",
        "event": false
      },
      {
        "name": "onPageChange",
        "type": "Optional<Event<Number>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "onSortChange",
        "type": "Optional<Event<String>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "onRowClick",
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
  } as const) satisfies WidgetDefinition;
