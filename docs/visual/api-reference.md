# Visual API reference

This chapter summarizes the public data/configuration contracts that back Visual. Enumerated properties/roles/conditions are generated separately under `/visual/properties`, `/visual/roles`, and `/visual/conditions`.

## Project styles

```ts
export type StyleMode = 'static';

export interface StyleConfig {
  mode?: StyleMode;
  files?: readonly string[];
}
```

`VXConfig.styles` accepts `StyleConfig | readonly string[]` and core normalizes it to a static style config.

## Visual role AST

`VisualRoleDeclarationNode` contains a name, `uses`, normal properties, condition states, optional `exported`, optional keyframes, pseudo blocks, relational selector blocks, and optional raw CSS.

`VisualRoleUseNode` contains the role name and named role arguments.

## Resolved Visual contracts

`VisualResolvedProperty` records the VX property, CSS target, expression, `static | dynamic` mode, source role, and optional resolved token/asset data.

`VisualResolvedRole` records category, resolved properties/states, sources, and optional generated keyframe/pseudo/selector/raw-CSS material.

`VisualResolvedNode` binds the widget to optional structural/semantic roles, generated class names, and Visual parts.

## Design System projection

`VisualDesignSystem` currently exposes:

- `name`;
- optional role definitions;
- optional token values;
- optional token kinds;
- optional modes;
- optional breakpoints;
- optional verified assets.

## Program IR

`VisualProgramIR` exposes scope id, nodes, CSS text, role names, optional style chunks/accessibility information/direction/writing mode/density, and optional keyframe blocks.

## Runtime style chunks

`StyleChunk` has id, CSS text, optional layer, critical flag, media/container wrapper, and dependencies. `StyleManifest` contains selected chunks, used ids, critical CSS, and deferred CSS.
