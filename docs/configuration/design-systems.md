# Design Systems configuration boundary

Project configuration can select a Design System from one of the framework's governed source paths.

## Inline Visual design system

```ts
designSystem: {
  name: 'Acme',
  tokens: { /* ... */ }
}
```

## Built-in provider

```ts
designSystemProvider: {
  format: 'tokens-studio',
  path: 'design/tokens.json',
  name: '@acme/design',
  version: '1.0.0'
}
```

Provider formats currently are `vx-ir`, `dtcg`, `tokens-studio`, and `figma-variables`.

## Security policy

`designSystemSecurity` controls lockfiles, frozen revisions, signatures, managed signing, asset integrity, source/format/identity allow/deny policy, approvals, import cache, and controlled remote acquisition.

## Plugin publication

An activated Plugin API integration with the `design-system-provider` capability may publish one serialized Design System IR. Core resolves the active design source after integrations run.

## Source conflict

Inline configuration, configured provider output, and plugin-published output are separate source classes. The Design Systems subsystem enforces a single active source and rejects conflicting active sources.

Use the Design Systems manual for all provider, cache, lock, provenance, remote-source, and Plugin API details.

## Provider contrast policy

`designSystemProvider.contrast` can reject an imported design system when configured resolved foreground/background color tokens do not meet `aa-large`, `aa`, `aaa`, or an explicit `minimumRatio`.
