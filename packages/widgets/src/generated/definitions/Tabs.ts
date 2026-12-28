/**
 * Tabs public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Tabs",
    "category": "navigation",
    "nativeElement": "div",
    "groups": [
      "container",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {},
    "source": "#script\n  prop activeTab: String = \"\"\n  prop orientation: String = \"horizontal\"\n  prop ariaLabel: Optional<String>\n\n  output onTabChange: String\n  content default: optional\n  content panels: optional\n  part root: container\n  forward attributes\n  forward class\n\n  action moveTab(key: String, native: Any) {\n    if native.target.closest(\"[data-tab]\") != null && (key == \"ArrowRight\" || key == \"ArrowDown\" || key == \"ArrowLeft\" || key == \"ArrowUp\" || key == \"Home\" || key == \"End\") {\n      native.preventDefault()\n      const tabs = Array.prototype.slice.call(native.target.closest(\"[role=tablist]\").querySelectorAll(\"[data-tab]\"))\n      const current = tabs.indexOf(native.target.closest(\"[data-tab]\"))\n      const next = key == \"Home\" ? 0 : key == \"End\" ? tabs.length - 1 : key == \"ArrowRight\" || key == \"ArrowDown\" ? (current + 1) % tabs.length : (current - 1 + tabs.length) % tabs.length\n      tabs[next].focus()\n      emit(\"onTabChange\", tabs[next].getAttribute(\"data-tab\"))\n    }\n  }\n\n  action selectTab(native: Any) {\n    if native.target.closest(\"[data-tab]\") != null {\n      // A click does not focus a button in every browser, and the arrow keys need the focus here.\n      native.target.closest(\"[data-tab]\").focus()\n      emit(\"onTabChange\", native.target.closest(\"[data-tab]\").getAttribute(\"data-tab\"))\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @tabsWrapper {\n    layout: orientation == \"vertical\" ? \"row\" : \"column\"\n    dataOrientation: orientation\n    dataActiveTab: activeTab\n\n    View @tabsHeader {\n      role: \"tablist\"\n      ariaLabel: ariaLabel\n      ariaOrientation: orientation\n      layout: orientation == \"vertical\" ? \"column\" : \"row\"\n      click => selectTab($nativeEvent)\n      keyDown => moveTab($event, $nativeEvent)\n\n      Content(default)\n    }\n\n    View @tabsPanels {\n      Content(panels)\n    }\n  }\n\n  @tabsWrapper {\n    flow: vertical\n    gap: md\n    width: fill\n  }\n\n  @tabsHeader {\n    flow: horizontal\n    items: center\n    gap: xs\n    padding: 4px\n    corner: lg\n    surface: cloud-100\n    border: subtle\n    width: fit\n  }\n\n  @tabsPanels {\n    flow: vertical\n    gap: sm\n    tone: body\n    typography: body.md\n  }\n#end view\n",
    "contractSource": "#script\n  prop activeTab: String = \"\"\n  prop orientation: String = \"horizontal\"\n  prop ariaLabel: Optional<String>\n  output onTabChange: String\n  content default: optional\n  content panels: optional\n  prop class: Optional<String>\n#end script\n",
    "properties": [
      {
        "name": "activeTab",
        "type": "String",
        "required": false,
        "defaultValue": "\"\"",
        "event": false
      },
      {
        "name": "orientation",
        "type": "String",
        "required": false,
        "defaultValue": "\"horizontal\"",
        "event": false
      },
      {
        "name": "ariaLabel",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "onTabChange",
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
        "name": "onTabChange",
        "payloadType": "String"
      }
    ],
    "content": [
      {
        "name": "default",
        "cardinality": "optional",
        "required": false
      },
      {
        "name": "panels",
        "cardinality": "optional",
        "required": false
      }
    ]
  } as const) satisfies WidgetDefinition;
