/**
 * Slider public contract generated from the canonical registry.
 * DO NOT EDIT: run `pnpm widgets:generate`.
 */
import type { WidgetDefinition } from '../../contracts.js';

export const definition = Object.freeze({
    "name": "Slider",
    "category": "control",
    "nativeElement": "input",
    "groups": [
      "control",
      "formControl",
      "interactive"
    ],
    "callProperty": null,
    "defaults": {
      "type": "range"
    },
    "source": "#script\n  prop field: Optional<String>\n  prop value: Optional<Float> = 0\n  prop min: Optional<Float> = 0\n  prop max: Optional<Float> = 100\n  prop step: Optional<Float> = 1\n  prop disabled: Optional<Bool> = false\n  prop orientation: Optional<String> = \"horizontal\"\n  prop marks: Optional<Bool> = false\n  prop color: Optional<String> = \"primary\"\n  prop name: Optional<String>\n  prop ariaLabel: Optional<String>\n  prop ariaLabelledBy: Optional<String>\n\n  output change: Float\n  output dragStart: Void\n  output dragEnd: Float\n  part root: container\n  forward attributes\n  forward class\n\n  derive isVertical: Bool = orientation == \"vertical\"\n  derive safeMin: Float = min ?? 0\n  derive safeMax: Float = max ?? 100\n  derive safeValue: Float = value ?? safeMin\n  derive span: Float = safeMax > safeMin ? safeMax - safeMin : 1\n  derive rawPercent: Float = ((safeValue - safeMin) / span) * 100\n  derive clampedPercent: Float = rawPercent < 0 ? 0 : rawPercent > 100 ? 100 : rawPercent\n  derive fillWidth: String = String(clampedPercent) + \"%\"\n  derive fillBackground: String = color == \"success\" ? \"linear-gradient(to right, #059669, #10b981)\" : color == \"danger\" ? \"linear-gradient(to right, #dc2626, #f43f5e)\" : color == \"warning\" ? \"linear-gradient(to right, #d97706, #f59e0b)\" : \"linear-gradient(to right, #2563eb, #07b6d5)\"\n\n  action handleChange(nextValue: Float) {\n    if !(disabled ?? false) {\n      emit(\"change\", Number(nextValue))\n    }\n  }\n\n  action handleDragStart() {\n    if !(disabled ?? false) {\n      emit(\"dragStart\")\n    }\n  }\n\n  action handleDragEnd() {\n    if !(disabled ?? false) {\n      emit(\"dragEnd\", safeValue)\n    }\n  }\n#end script\n\n#view\n  View @forward @part(name: root) @sliderRoot {\n    dataOrientation: isVertical ? \"vertical\" : \"horizontal\"\n    dataDisabled: disabled ?? false\n    dataColor: color\n    opacity: (disabled ?? false) ? 0.55 : 1\n    layout: isVertical ? \"row\" : \"column\"\n    width: isVertical ? \"auto\" : \"100%\"\n    height: isVertical ? \"100%\" : null\n    minHeight: isVertical ? \"120px\" : null\n\n    View @sliderRailWrap {\n      layout: isVertical ? \"column\" : \"row\"\n      width: isVertical ? \"24px\" : \"100%\"\n      height: isVertical ? \"100%\" : \"24px\"\n\n      View @sliderTrack {\n        layout: isVertical ? \"column-reverse\" : \"row\"\n        width: isVertical ? \"6px\" : \"100%\"\n        height: isVertical ? \"100%\" : \"6px\"\n\n        View @sliderFill {\n          width: isVertical ? \"100%\" : fillWidth\n          height: isVertical ? fillWidth : \"100%\"\n          background: fillBackground\n        }\n        View @sliderThumb {\n          margin: isVertical ? \"0 0 -9px 0\" : \"0 0 0 -9px\"\n        }\n      }\n\n      Slider @sliderNative {\n        value: safeValue\n        min: safeMin\n        max: safeMax\n        step: step ?? 1\n        disabled: disabled ?? false\n        name: field ?? name\n        ariaLabel: ariaLabel ?? name ?? \"Slider\"\n        ariaLabelledBy: ariaLabelledBy\n        change => handleChange($event)\n        dragStart => handleDragStart()\n        dragEnd => handleDragEnd()\n      }\n    }\n\n    if marks ?? false {\n      View @sliderMarks {\n        layout: isVertical ? \"column\" : \"row\"\n        width: isVertical ? \"auto\" : \"100%\"\n        height: isVertical ? \"100%\" : null\n        padding: isVertical ? \"2px 0\" : \"0 2px\"\n\n        View @sliderMark {}\n        View @sliderMark {}\n        View @sliderMark {}\n        View @sliderMark {}\n        View @sliderMark {}\n      }\n    }\n  }\n\n  @sliderRoot {\n    flow: vertical\n    gap: xs\n    width: fill\n    userSelect: none\n  }\n\n  @sliderRailWrap {\n    position: relative\n    flow: horizontal\n    items: center\n    width: fill\n    height: 24px\n  }\n\n  @sliderTrack {\n    flow: horizontal\n    items: center\n    width: fill\n    height: 6px\n    corner: pill\n    surface: cloud-200\n    border: subtle\n    elevation: inner\n  }\n\n  @sliderFill {\n    corner: pill\n    transition: fast\n    flexShrink: 0\n  }\n\n  @sliderThumb {\n    width: 18px\n    height: 18px\n    corner: round\n    surface: white\n    border: \"2px solid sapphire-600\"\n    shadow: \"0 2px 6px rgba(15, 23, 42, 0.24)\"\n    marginLeft: -9px\n    flexShrink: 0\n    transition: fast\n    pointerEvents: none\n  }\n\n  @sliderNative {\n    position: absolute\n    top: 0\n    left: 0\n    width: fill\n    height: fill\n    opacity: hidden\n    cursor: pointer\n    z: raised\n    when disabled {\n      cursor: blocked\n    }\n  }\n\n  @sliderMarks {\n    flow: horizontal\n    content: space-between\n    width: fill\n    insetX: 2px\n  }\n\n  @sliderMark {\n    width: 4px\n    height: 4px\n    corner: round\n    surface: cloud-300\n  }\n#end view\n",
    "contractSource": "#script\n  prop field: Optional<String>\n  prop value: Optional<Float> = 0\n  prop min: Optional<Float> = 0\n  prop max: Optional<Float> = 100\n  prop step: Optional<Float> = 1\n  prop disabled: Optional<Bool> = false\n  prop orientation: Optional<String> = \"horizontal\"\n  prop marks: Optional<Bool> = false\n  prop color: Optional<String> = \"primary\"\n  prop name: Optional<String>\n  prop ariaLabel: Optional<String>\n  prop ariaLabelledBy: Optional<String>\n  output change: Float\n  output dragStart: Void\n  output dragEnd: Float\n  prop class: Optional<String>\n#end script\n",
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
        "type": "Optional<Float>",
        "required": false,
        "defaultValue": "0",
        "event": false
      },
      {
        "name": "min",
        "type": "Optional<Float>",
        "required": false,
        "defaultValue": "0",
        "event": false
      },
      {
        "name": "max",
        "type": "Optional<Float>",
        "required": false,
        "defaultValue": "100",
        "event": false
      },
      {
        "name": "step",
        "type": "Optional<Float>",
        "required": false,
        "defaultValue": "1",
        "event": false
      },
      {
        "name": "disabled",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "orientation",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"horizontal\"",
        "event": false
      },
      {
        "name": "marks",
        "type": "Optional<Bool>",
        "required": false,
        "defaultValue": "false",
        "event": false
      },
      {
        "name": "color",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": "\"primary\"",
        "event": false
      },
      {
        "name": "name",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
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
        "name": "ariaLabelledBy",
        "type": "Optional<String>",
        "required": false,
        "defaultValue": null,
        "event": false
      },
      {
        "name": "change",
        "type": "Optional<Event<Float>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "dragStart",
        "type": "Optional<Event<Void>>",
        "required": false,
        "defaultValue": null,
        "event": true
      },
      {
        "name": "dragEnd",
        "type": "Optional<Event<Float>>",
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
        "name": "change",
        "payloadType": "Float"
      },
      {
        "name": "dragStart",
        "payloadType": "Void"
      },
      {
        "name": "dragEnd",
        "payloadType": "Float"
      }
    ],
    "content": []
  } as const) satisfies WidgetDefinition;
